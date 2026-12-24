// What stands between an uploaded plan and using it: the open questions, then one confirm button.
// The same block is on the plan page and on every page that needs a confirmed plan.
import { ArrowRight, CheckCircle2, HelpCircle, Loader2, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { pick } from '../lib/i18n';
import { useAppStore } from '../store/useAppStore';

/** Nothing when there is no plan, or when it is already confirmed. */
export function PlanCheck() {
  const { lang, plan, answerQuestion, confirmPlan } = useAppStore();
  const [busy, setBusy] = useState(false);
  if (!plan || plan.confirmed) return null;
  const { questions, record } = plan;

  async function run(action: Promise<void>) {
    setBusy(true);
    await action;
    setBusy(false);
  }

  if (questions.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5">
        <div>
          <div className="text-base font-bold text-emerald-950">
            {lang === 'ar' ? 'خطتك جاهزة. باقي تأكيدك فقط' : 'Your plan is ready. It only needs your confirmation'}
          </div>
          <p className="mt-1 text-xs text-emerald-900">
            {lang === 'ar'
              ? `قرأنا ${plan.entries.length} سطراً من ${plan.fileName}: معدل ${record.gpa?.toFixed(2) ?? '—'} و${record.completedHours} ساعة منجزة.`
              : `${plan.entries.length} rows read from ${plan.fileName}: GPA ${record.gpa?.toFixed(2) ?? '—'}, ${record.completedHours} completed hours.`}
          </p>
        </div>
        <button
          disabled={busy || plan.entries.length === 0}
          onClick={() => run(confirmPlan())}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0E3D68] px-5 py-3 text-sm font-bold text-white hover:bg-[#0A2E50] disabled:opacity-50 cursor-pointer"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{lang === 'ar' ? 'نعم، أكّد خطتي' : 'Yes, confirm my plan'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5">
      <div className="flex items-center gap-2 text-base font-bold text-amber-950">
        <HelpCircle className="h-5 w-5 text-amber-600" />
        <span>
          {lang === 'ar'
            ? `في خطتك أشياء غير واضحة. ماذا تقصد؟ (باقي ${questions.length})`
            : `Some things in your plan are unclear. What did you mean? (${questions.length} left)`}
        </span>
      </div>
      <p className="mt-1 text-xs text-amber-900">
        {lang === 'ar' ? 'اضغط الجواب الصحيح ونصلحه فوراً. لا نخمّن بدلاً عنك.' : 'Click the right answer and it is fixed at once. Nothing is guessed for you.'}
      </p>
      <div className="mt-3 space-y-3">
        {questions.map((q) => (
          <div key={q.id} className="rounded-xl border border-amber-300 bg-white p-3.5 text-xs shadow-2xs">
            <div className="text-sm font-semibold text-slate-900">{pick(q.message, lang)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {q.options.map((opt) => (
                <button
                  key={opt.value}
                  disabled={busy}
                  onClick={() => run(answerQuestion(q.id, opt.value))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 transition hover:border-sky-300 hover:bg-[#EAF5FD] disabled:opacity-50 cursor-pointer"
                >
                  {pick(opt.label, lang)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Shown by a page that needs a confirmed plan. The page opens by itself after the confirmation. */
export function PlanGate() {
  const { lang, plan } = useAppStore();
  if (plan) {
    return (
      <div className="space-y-3">
        <PlanCheck />
        <Link to="/plan" className="inline-block text-xs font-semibold text-[#0E3D68] underline">
          {lang === 'ar' ? 'راجع المواد والعلامات المقروءة' : 'Check the courses and grades that were read'}
        </Link>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
      <Lock className="mx-auto h-10 w-10 text-sky-600" />
      <h2 className="mt-3 text-lg font-bold text-slate-900">
        {lang === 'ar' ? 'ارفع خطتك الدراسية أولاً' : 'Upload your study plan first'}
      </h2>
      <Link
        to="/plan"
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0E3D68] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0A2E50]"
      >
        <span>{lang === 'ar' ? 'رفع الخطة الدراسية' : 'Upload Study Plan'}</span>
        <ArrowRight className="h-4 w-4 rtl:rotate-180" />
      </Link>
    </div>
  );
}
