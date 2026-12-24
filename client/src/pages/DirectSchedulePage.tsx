// Direct schedule permalink (/schedule/:scheduleId) enforcing cross-student access control (Condition 3 & Privacy hint):
// "Log in as one student, and try to open another student's schedule with a direct link."
import { ArrowLeft, Lock, ShieldAlert, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { CitationCard } from '../components/CitationCard';
import { TimetableGrid } from '../components/TimetableGrid';
import { cite } from '../lib/citations';
import { pick } from '../lib/i18n';
import { ACTORS, useAppStore } from '../store/useAppStore';

export function DirectSchedulePage() {
  const { scheduleId = '' } = useParams();
  const { lang, currentActorId, switchActor, dataset, getScheduleAuthorized } = useAppStore();

  const authResult = getScheduleAuthorized(scheduleId);
  const currentActor = ACTORS.find((a) => a.id === currentActorId) ?? ACTORS[0];
  const privacyCite = dataset ? cite(dataset.guide, 'PRIVACY') : null;

  if (authResult.status === 'forbidden') {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border-2 border-rose-300 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 text-rose-700">
          <ShieldAlert className="h-8 w-8 shrink-0" />
          <div>
            <div className="font-mono text-xs font-bold uppercase text-rose-600">403 · Access Denied</div>
            <h2 className="text-lg font-bold text-slate-900">
              {lang === 'ar'
                ? 'غير مصرح لك بالاطلاع على هذا الجدول الدراسي'
                : 'You Are Not Authorized to View This Student’s Schedule'}
            </h2>
          </div>
        </div>
        <p className="text-xs text-slate-700 leading-relaxed">
          {lang === 'ar'
            ? `الجلسة الحالية (${pick(currentActor.pseudonym, lang)}) لا تملك صلاحية قراءة الجدول المطلوب (${scheduleId}). كل طالب يرى بياناته وجدوله فقط وفق المادة 20 من دليل التسجيل.`
            : `Your active session (${pick(currentActor.pseudonym, lang)}) does not own schedule "${scheduleId}". Each student sees strictly their own data under Article 20.`}
        </p>
        {privacyCite && <CitationCard citation={privacyCite} lang={lang} />}
        <div className="pt-2">
          <Link
            to="/schedule"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
            <span>{lang === 'ar' ? 'العودة إلى صفحتي' : 'Back to my workspace'}</span>
          </Link>
        </div>
      </div>
    );
  }

  if (authResult.status === 'not_found') {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-2 font-bold text-base text-slate-900">
          {lang === 'ar' ? 'الجدول غير موجود' : 'Schedule not found'}
        </h2>
        <Link to="/schedule" className="mt-3 inline-block text-xs font-bold text-[#0E3D68]">
          {lang === 'ar' ? 'العودة' : 'Go back'}
        </Link>
      </div>
    );
  }

  const { record } = authResult;
  const otherStudent = record.ownerId === 'student-a' ? 'student-b' : 'student-a';

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-slate-500">/schedule/{record.id}</div>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              {pick(record.ownerPseudonym, lang)} — {record.option.credits}{' '}
              {lang === 'ar' ? 'ساعة معتمدة' : 'credit hours'}
            </h2>
          </div>

          {/* 1-click Privacy Demo button: switch to another student while staying on this direct URL! */}
          <button
            onClick={() => switchActor(otherStudent)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
          >
            <Users className="h-4 w-4 text-amber-700" />
            <span>
              {lang === 'ar'
                ? 'اختبار الخصوصية: بدّل لطالب آخر على هذا الرابط المباشر'
                : 'Privacy Test: Switch to another student on this direct URL'}
            </span>
          </button>
        </div>
      </div>

      <TimetableGrid items={record.option.items} lang={lang} />
    </div>
  );
}
