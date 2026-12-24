// Extra Journey 2: Student Union Academic Advisor Review (Article 18).
// - Review is optional; approval is mandatory ONLY above 18 credit hours (with GPA >= 3.0).
// - Per Article 18: "لا يطّلع المرشد الأكاديمي على جدول الطالب إلا إذا طلب الطالب المراجعة بنفسه."
//   The server sends the advisor only the submitted schedules.
import { CheckCircle2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { CitationCard } from '../components/CitationCard';
import { TimetableGrid } from '../components/TimetableGrid';
import { pick } from '../lib/i18n';
import { useAppStore } from '../store/useAppStore';

export function UnionAdvisorPage() {
  const { lang, dataset, schedules, decide } = useAppStore();
  const [notes, setNotes] = useState<Record<string, string>>({});

  if (!dataset) return null;

  const art18 = dataset.quotes.Advisor;
  const art18Opt = dataset.quotes.AdvisorOptional;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              {lang === 'ar' ? 'رحلة إضافية · المادة 18' : 'Extra Journey · Article 18'}
            </span>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              {lang === 'ar'
                ? 'مراجعة المرشد الأكاديمي من اتحاد الطلبة'
                : 'Student Union Academic Advisor Review'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {lang === 'ar'
                ? 'المراجعة اختيارية وتلزم الموافقة فقط فوق 18 ساعة معتمدة. لا يطّلع المرشد على أي جدول لم يطلب صاحبه مراجعته، وتظهر الجداول باسم مستعار بدون الاسم أو الرقم الجامعي.'
                : 'Review is optional; approval is required only above 18 credit hours. The advisor sees ONLY schedules explicitly submitted for review, identified strictly by pseudonym.'}
            </p>
          </div>

        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {art18Opt && <CitationCard citation={art18Opt} lang={lang} compact />}
          {art18 && <CitationCard citation={art18} lang={lang} compact />}
        </div>

      </div>

      {schedules.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {lang === 'ar'
            ? 'لا توجد جداول مرسلة للمراجعة حالياً.'
            : 'No schedules have been submitted for review yet.'}
        </div>
      ) : (
        <div className="space-y-5">
          {schedules.map((rec) => (
            <div key={rec.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-base text-slate-900">
                      {pick(rec.ownerPseudonym, lang)}
                    </span>
                    <span className="rounded-full bg-[#C9E8FB] px-2.5 py-0.5 text-xs font-bold text-[#0E3D68]">
                      {rec.option.credits} {lang === 'ar' ? 'ساعة' : 'cr'}
                    </span>
                    {rec.option.credits > 18 ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                        {lang === 'ar' ? 'موافقة إلزامية (> 18 س)' : 'Mandatory Approval (> 18 cr)'}
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {lang === 'ar' ? 'مراجعة استشارية اختيارية' : 'Optional Advisory Review'}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {lang === 'ar' ? 'المعدل التراكمي:' : 'GPA:'}{' '}
                    <strong>{rec.gpaAtSubmission?.toFixed(2) ?? '—'}</strong> ·{' '}
                    {lang === 'ar' ? 'طلب الطالب:' : 'Student request:'} «{rec.requestText}»
                  </div>
                </div>

                <div>
                  {rec.advisorStatus === 'approved' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" />
                      {lang === 'ar' ? 'تمت الموافقة' : 'Approved'}
                    </span>
                  )}
                  {rec.advisorStatus === 'rejected' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800">
                      <XCircle className="h-4 w-4" />
                      {lang === 'ar' ? 'طُلب التعديل' : 'Changes Requested'}
                    </span>
                  )}
                </div>
              </div>

              <TimetableGrid items={rec.option.items} lang={lang} />

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={notes[rec.id] ?? rec.advisorNote}
                  onChange={(e) => setNotes((n) => ({ ...n, [rec.id]: e.target.value }))}
                  placeholder={
                    lang === 'ar'
                      ? 'ملاحظة المرشد الأكاديمي للطالب...'
                      : 'Advisor note for the student...'
                  }
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() =>
                      decide(
                        rec.id,
                        true,
                        notes[rec.id] || (lang === 'ar' ? 'جدول متوازن وموافق عليه.' : 'Balanced schedule, approved.'),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{lang === 'ar' ? 'موافقة على الجدول' : 'Approve Schedule'}</span>
                  </button>
                  <button
                    onClick={() =>
                      decide(
                        rec.id,
                        false,
                        notes[rec.id] || (lang === 'ar' ? 'يُنصح بتخفيف العبء.' : 'Consider reducing load.'),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>{lang === 'ar' ? 'طلب تعديل' : 'Request Changes'}</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
