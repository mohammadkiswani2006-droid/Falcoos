// Visual weekly timetable grid (Sun–Thu + Sat if present) + no-time training/project banner.
import { Clock, MapPin, User } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import { fmtTime } from '../lib/text';
import type { Day, ScheduledSection } from '../lib/types';

const DAY_LABELS: Record<Day, { ar: string; en: string }> = {
  Sun: { ar: 'الأحد', en: 'Sun' },
  Mon: { ar: 'الاثنين', en: 'Mon' },
  Tue: { ar: 'الثلاثاء', en: 'Tue' },
  Wed: { ar: 'الأربعاء', en: 'Wed' },
  Thu: { ar: 'الخميس', en: 'Thu' },
  Sat: { ar: 'السبت', en: 'Sat' },
  Fri: { ar: 'الجمعة', en: 'Fri' },
};

const PALETTE = [
  'bg-[#E6F4FD] border-[#9AD2F5] text-[#0E3D68]',
  'bg-[#BCE4FA] border-[#7BC4EE] text-[#0A2E50]',
  'bg-[#EBF3F8] border-slate-300 text-slate-900',
  'bg-emerald-50 border-emerald-200 text-emerald-950',
  'bg-amber-50 border-amber-200 text-amber-950',
  'bg-cyan-50 border-cyan-200 text-cyan-950',
  'bg-sky-50 border-sky-200 text-sky-950',
];

export function TimetableGrid({ items, lang }: { items: ScheduledSection[]; lang: Lang }) {
  const hasSat = items.some((i) => i.section.days.includes('Sat'));
  const days: Day[] = hasSat ? ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

  const timed = items.filter((i) => i.section.days.length > 0 && i.section.start != null && i.section.end != null);
  const untimed = items.filter((i) => !i.section.days.length || i.section.start == null);

  const minHour = Math.min(8, ...timed.map((i) => Math.floor((i.section.start ?? 480) / 60)));
  const maxHour = Math.max(16, ...timed.map((i) => Math.ceil((i.section.end ?? 960) / 60)));
  const hours = Array.from({ length: maxHour - minHour }, (_, idx) => minHour + idx);
  const totalMins = (maxHour - minHour) * 60;

  const colorMap = new Map<string, string>();
  items.forEach((it, idx) => colorMap.set(it.course.code, PALETTE[idx % PALETTE.length]));

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <div className="min-w-[640px]">
          {/* Header */}
          <div
            className="grid border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600"
            style={{ gridTemplateColumns: `68px repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="p-2.5 text-center">{lang === 'ar' ? 'الوقت' : 'Time'}</div>
            {days.map((d) => {
              const count = timed.filter((i) => i.section.days.includes(d)).length;
              return (
                <div key={d} className="flex items-center justify-center gap-1.5 border-s border-slate-200 p-2.5">
                  <span>{DAY_LABELS[d][lang]}</span>
                  {count === 0 && (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                      {lang === 'ar' ? 'فاضي' : 'Free'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Body */}
          <div
            className="grid"
            style={{ gridTemplateColumns: `68px repeat(${days.length}, minmax(0, 1fr))` }}
          >
            {/* Hour labels */}
            <div className="relative bg-slate-50/50" style={{ height: `${hours.length * 52}px` }}>
              {hours.map((h, i) => (
                <div
                  key={h}
                  className="border-b border-slate-100 px-2 pt-1 text-center text-[11px] font-mono text-slate-500"
                  style={{ height: '52px' }}
                >
                  {String(h).padStart(2, '0')}:00
                  {i === hours.length - 1 ? '' : ''}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((d) => {
              const dayItems = timed.filter((i) => i.section.days.includes(d));
              return (
                <div
                  key={d}
                  className="relative border-s border-slate-200"
                  style={{ height: `${hours.length * 52}px` }}
                >
                  {hours.map((h) => (
                    <div key={h} className="border-b border-slate-100" style={{ height: '52px' }} />
                  ))}
                  {dayItems.map((it) => {
                    const topPct = (((it.section.start ?? 0) - minHour * 60) / totalMins) * 100;
                    const heightPct = (((it.section.end ?? 0) - (it.section.start ?? 0)) / totalMins) * 100;
                    return (
                      <div
                        key={`${it.course.code}-${it.section.section}-${d}-${it.section.start}`}
                        className={`absolute inset-x-1 overflow-hidden rounded-lg border p-1.5 text-[11px] shadow-xs ${colorMap.get(it.course.code)}`}
                        style={{ top: `${topPct}%`, height: `calc(${heightPct}% - 2px)` }}
                        title={`${it.course.name} (${it.course.code}) - ${fmtTime(it.section.start)}–${fmtTime(it.section.end)}`}
                      >
                        <div className="font-bold leading-tight truncate">{it.course.name}</div>
                        <div className="mt-0.5 flex items-center justify-between text-[10px] opacity-80">
                          <span>{lang === 'ar' ? `ش${it.section.section}` : `s${it.section.section}`}</span>
                          <span className="font-mono">
                            {fmtTime(it.section.start)}–{fmtTime(it.section.end)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sections without fixed lecture times (e.g. Field Training / Graduation Project) */}
      {untimed.length > 0 && (
        <div className="rounded-xl border border-dashed border-sky-300 bg-[#EAF5FD]/40 p-3">
          <div className="text-xs font-semibold text-[#0E3D68]">
            {lang === 'ar'
              ? 'مواد في الجدول بدون وقت محاضرات أسبوعي محدد (لا تتعارض مع أي مادة):'
              : 'Courses in schedule without fixed weekly lecture hours (clash with nothing):'}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {untimed.map((it) => (
              <div
                key={`${it.course.code}-${it.section.start}`}
                className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs shadow-2xs"
              >
                <Clock className="h-3.5 w-3.5 text-[#0E3D68]" />
                <span className="font-semibold text-slate-800">{it.course.name}</span>
                <span className="font-mono text-slate-500">({it.course.code})</span>
                <span className="rounded bg-[#C9E8FB] px-1.5 py-0.5 text-[#0E3D68]">
                  {it.course.credits} {lang === 'ar' ? 'س' : 'cr'}
                </span>
                {it.section.instructor && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <User className="h-3 w-3" /> {it.section.instructor}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detailed section table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الرمز' : 'Code'}</th>
              <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المادة' : 'Course'}</th>
              <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الساعات' : 'Cr'}</th>
              <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الصعوبة' : 'Diff'}</th>
              <th className="px-3 py-2 text-center">{lang === 'ar' ? 'الشعبة' : 'Sec'}</th>
              <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الأيام والوقت' : 'Days & Time'}</th>
              <th className="px-3 py-2 text-start">{lang === 'ar' ? 'القاعة / المدرس' : 'Room / Instructor'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((it) => (
              <tr key={`${it.course.code}-${it.section.start}`} className="hover:bg-slate-50/70">
                <td className="px-3 py-2 font-mono text-slate-600">{it.course.code}</td>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {it.course.name}
                  {it.conditional && (
                    <span className="ms-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      {lang === 'ar' ? 'مشروط بنجاح متطلبه الحالي' : 'Conditional on IP prereq'}
                    </span>
                  )}
                  {it.isRetake && (
                    <span className="ms-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                      {lang === 'ar' ? 'إعادة' : 'Retake'}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-center font-semibold">{it.course.credits}</td>
                <td className="px-3 py-2 text-center">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      (it.course.difficulty ?? 0) >= 4
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {it.course.difficulty ?? '—'}/5
                  </span>
                </td>
                <td className="px-3 py-2 text-center font-mono">{it.section.section}</td>
                <td className="px-3 py-2 text-slate-700">
                  {it.section.days.length ? (
                    <>
                      <span>{it.section.days.map((d) => DAY_LABELS[d][lang]).join(' · ')}</span>
                      <span className="ms-1.5 font-mono text-slate-500">
                        {fmtTime(it.section.start)}–{fmtTime(it.section.end)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#0E3D68]">{lang === 'ar' ? 'بلا وقت محاضرات محدد' : 'No fixed lecture time'}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-slate-500">
                  <div className="flex flex-col gap-0.5">
                    {it.section.room && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[220px]" title={it.section.room}>
                        <MapPin className="h-3 w-3 shrink-0" /> {it.section.room}
                      </span>
                    )}
                    {it.section.instructor && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                        <User className="h-3 w-3 shrink-0" /> {it.section.instructor}
                      </span>
                    )}
                    {it.section.seats != null && (
                      <span className="text-[10px] text-emerald-700">
                        {lang === 'ar' ? `المقاعد الشاغرة: ${it.section.seats}` : `Free seats: ${it.section.seats}`}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
