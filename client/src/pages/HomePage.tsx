// Ascend-style Overview Dashboard (Home):
// - 4 soft sky-slate KPI tiles (GPA, Allowed This Term, Courses Completed, Credits Completed)
// - Left/Start vertical timeline card ("Suggested Schedule" / "جدولي المقترح") with sky-blue blocks & red indicator line
// - Main 2x2 visual Course Cards grid ("Your Eligible Courses" + "See all >")
// - Bottom "Explore More Courses" horizontal card strip
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Sparkles, Upload } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CourseCover } from '../components/CourseCover';
import { buildRecord } from '../lib/grades';
import { evaluateAllCourses } from '../lib/rules';
import { buildSchedules } from '../lib/scheduler';
import { fmtTime } from '../lib/text';
import { ACTORS, useAppStore } from '../store/useAppStore';

export function HomePage() {
  const { lang, currentActorId, dataset, workspaces, savedSchedules } = useAppStore();

  const actor = ACTORS.find((a) => a.id === currentActorId) ?? ACTORS[0];
  const ws = workspaces[currentActorId];
  const plan = actor.role === 'student' ? ws?.confirmedPlan ?? null : null;

  const record = useMemo(
    () => (plan && dataset ? buildRecord(plan, dataset.catalog) : null),
    [plan, dataset],
  );

  const eligList = useMemo(
    () => (plan && dataset ? evaluateAllCourses(dataset, plan) : []),
    [plan, dataset],
  );

  // Active schedule for the vertical timeline: saved schedule if any, otherwise instant default suggestion!
  const previewSchedule = useMemo(() => {
    if (!dataset || !plan) return null;
    if (ws?.savedScheduleId && savedSchedules[ws.savedScheduleId]) {
      return savedSchedules[ws.savedScheduleId].option;
    }
    const res = buildSchedules(dataset, plan, ws?.lastRequest || '');
    return res.options[0] ?? null;
  }, [dataset, plan, ws, savedSchedules]);

  if (!dataset) return null;

  const allowedCourses = eligList.filter((e) => e.status === 'allowed' || e.status === 'conditional');
  const completedCount = record ? [...record.byCode.values()].filter((s) => s.passed).length : 0;

  // Pick 4 featured cards for "Your Courses" and 4 for "Explore More Courses"
  const featured = plan
    ? allowedCourses.slice(0, 4).map((e) => ({
        course: e.course,
        badge:
          e.status === 'conditional'
            ? lang === 'ar'
              ? 'مشروط'
              : 'Conditional'
            : lang === 'ar'
              ? 'متاح'
              : 'Allowed',
        subtitle:
          dataset.sections.find((s) => s.code === e.course.code)?.instructor ||
          (lang === 'ar' ? `صعوبة ${e.course.difficulty ?? '—'}/5` : `Difficulty ${e.course.difficulty ?? '—'}/5`),
      }))
    : dataset.catalog.slice(0, 4).map((c) => ({
        course: c,
        badge: `${c.credits} ${lang === 'ar' ? 'س' : 'cr'}`,
        subtitle:
          dataset.sections.find((s) => s.code === c.code)?.instructor ||
          (lang === 'ar' ? 'في دليل المواد' : 'In course catalog'),
      }));

  const exploreMore = (plan
    ? eligList.filter((e) => !featured.some((f) => f.course.code === e.course.code)).slice(0, 4).map((e) => e.course)
    : dataset.catalog.slice(4, 8));

  // Build timeline slots from the active schedule (picking Sun/Tue/Thu or all timed sections sorted by start)
  const timelineSlots = (previewSchedule?.items ?? [])
    .filter((it) => it.section.start != null && it.section.end != null)
    .sort((a, b) => (a.section.start ?? 0) - (b.section.start ?? 0))
    .slice(0, 4);

  const ArrowChevron = lang === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-7">
      {/* Section 1: Overview (4 Ascend soft-blue KPI tiles) */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <h2 className="text-lg font-bold text-slate-900">
            {lang === 'ar' ? 'نظرة عامة' : 'Overview'}
          </h2>
          {!plan && (
            <Link
              to="/plan"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E3D68] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A2E50] transition shadow-2xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'ارفع خطتك الدراسية للبدء' : 'Upload Study Plan to Start'}</span>
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#EBF3F8] p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-600">
              {lang === 'ar' ? 'المعدل التراكمي' : 'Cumulative GPA'}
            </div>
            <div className={`mt-2 text-2xl font-bold tracking-tight ${record?.probation ? 'text-rose-600' : 'text-slate-900'}`}>
              {record?.gpa != null ? record.gpa.toFixed(2) : '—'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#EBF3F8] p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-600">
              {lang === 'ar' ? 'المواد المتاحة هذا الفصل' : 'Allowed This Term'}
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {plan ? String(allowedCourses.length).padStart(2, '0') : String(dataset.catalog.length).padStart(2, '0')}
            </div>
          </div>

          <div className="rounded-2xl bg-[#EBF3F8] p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-600">
              {lang === 'ar' ? 'المواد المنجزة' : 'Courses Completed'}
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {plan ? String(completedCount).padStart(2, '0') : '00'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#EBF3F8] p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-600">
              {lang === 'ar' ? 'الساعات المنجزة' : 'Credits Completed'}
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {record ? `${record.completedHours}/${record.planHours}` : `0/132`}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Two-column Ascend Main Grid (Timeline + 2x2 Visual Course Cards) */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Left/Start Column: Schedule Timeline (4 cols) */}
        <div className="lg:col-span-4 flex flex-col">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="text-base font-bold text-slate-900">
              {lang === 'ar' ? 'جدولي المقترح' : "Today's Schedule"}
            </h3>
            <Link
              to="/schedule"
              className="text-xs font-semibold text-[#0E3D68] hover:underline inline-flex items-center gap-0.5"
            >
              <span>{lang === 'ar' ? 'تخصيص' : 'Build'}</span>
              <ArrowChevron className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex-1 rounded-2xl bg-white p-5 border border-slate-200/70 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
            {timelineSlots.length > 0 ? (
              <div className="relative space-y-3">
                {['08:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00'].map((hourLabel, idx) => {
                  const slot = timelineSlots[idx];
                  const isHighlighted = idx === 1;
                  return (
                    <div key={hourLabel} className="relative flex items-start gap-3 min-h-[54px]">
                      <span className="w-11 shrink-0 pt-1 font-mono text-[11px] text-slate-400">
                        {slot ? fmtTime(slot.section.start) : hourLabel}
                      </span>
                      <div className="relative flex-1">
                        {/* Signature red time-indicator line on the highlighted slot */}
                        {isHighlighted && (
                          <div className="absolute -top-1.5 inset-x-0 z-10 h-[2px] rounded-full bg-rose-500" />
                        )}
                        {slot ? (
                          <div
                            className={`rounded-xl px-3.5 py-2.5 transition ${
                              isHighlighted
                                ? 'bg-[#BCE4FA] text-[#0E3D68]'
                                : 'bg-[#EAF5FD] text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span className="font-mono">{slot.course.code}</span>
                              <span>
                                {lang === 'ar' ? `ش${slot.section.section}` : `s${slot.section.section}`}
                              </span>
                            </div>
                            <div className="mt-0.5 font-bold text-xs leading-snug truncate">
                              {slot.course.name}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500 font-mono">
                              {slot.section.days.join(' · ')} · {fmtTime(slot.section.start)}–{fmtTime(slot.section.end)}
                            </div>
                          </div>
                        ) : (
                          <div className="h-10 border-t border-dashed border-slate-100 mt-2" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center px-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF3F8] text-[#0E3D68]">
                  <CalendarDays className="h-6 w-6" />
                </div>
                <div className="mt-3 font-bold text-sm text-slate-900">
                  {lang === 'ar' ? 'لا يوجد جدول مقترح بعد' : 'No schedule generated yet'}
                </div>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  {lang === 'ar'
                    ? 'ارفع خطتك الدراسية ثم اكتب تفضيلاتك بكلماتك ليقترح النظام لك جدولاً بلا أي تعارض.'
                    : 'Upload your study plan, then describe your preferences to generate a clash-free timetable.'}
                </p>
                <Link
                  to={plan ? '/schedule' : '/plan'}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0E3D68] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2E50]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {plan
                      ? lang === 'ar'
                        ? 'ابْنِ جدولي الآن'
                        : 'Build My Schedule'
                      : lang === 'ar'
                        ? 'رفع الخطة الدراسية'
                        : 'Upload Study Plan'}
                  </span>
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Right/Main Column: 2x2 Course Cards Grid (8 cols) */}
        <div className="lg:col-span-8 flex flex-col">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="text-base font-bold text-slate-900">
              {plan
                ? lang === 'ar'
                  ? 'موادك المتاحة هذا الفصل'
                  : 'Your Eligible Courses'
                : lang === 'ar'
                  ? 'مواد دليل التخصص'
                  : 'Your Courses'}
            </h3>
            <Link
              to={plan ? '/eligible' : '/admin'}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0E3D68] hover:underline"
            >
              <span>{lang === 'ar' ? 'عرض الكل' : 'See all'}</span>
              <ArrowChevron className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {featured.map(({ course, badge, subtitle }) => (
              <Link
                key={course.code}
                to={plan ? '/eligible' : '/plan'}
                className="group flex flex-col overflow-hidden rounded-2xl bg-white border border-slate-200/70 shadow-[0_1px_4px_rgba(15,23,42,0.03)] hover:shadow-md hover:border-sky-300 transition"
              >
                <CourseCover name={course.name} code={course.code} badge={badge} height="h-32" />
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono">{course.code}</span>
                      <span className="font-medium">
                        {course.credits} {lang === 'ar' ? 'ساعات' : 'credits'}
                      </span>
                    </div>
                    <h4 className="mt-1.5 font-bold text-[15px] text-slate-900 group-hover:text-[#0E3D68] transition line-clamp-1">
                      {course.name}
                    </h4>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 truncate">{subtitle}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Explore More Courses (Ascend bottom strip) */}
      <section>
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-base font-bold text-slate-900">
            {lang === 'ar' ? 'استكشف المزيد من المواد' : 'Explore More Courses'}
          </h3>
          <Link
            to="/what-if"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E3D68] hover:underline"
          >
            <span>{lang === 'ar' ? 'جرّب محاكاة «ماذا لو؟»' : 'Try What-If Simulator'}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {exploreMore.map((course) => (
            <Link
              key={course.code}
              to={plan ? '/eligible' : '/admin'}
              className="group overflow-hidden rounded-2xl bg-white border border-slate-200/70 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:shadow-md hover:border-sky-300 transition"
            >
              <CourseCover name={course.name} code={course.code} height="h-24" />
              <div className="p-3.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-mono">{course.code}</span>
                  <span>
                    {course.credits} {lang === 'ar' ? 'س' : 'cr'}
                  </span>
                </div>
                <div className="mt-1 font-bold text-xs text-slate-900 truncate group-hover:text-[#0E3D68]">
                  {course.name}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
