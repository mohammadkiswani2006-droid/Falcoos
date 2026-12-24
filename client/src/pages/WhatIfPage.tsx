// Extra Journey 1: "What if? What happens to my plan if I fail or postpone 'Databases'?"
import { AlertTriangle, ArrowRight, GitBranch, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CitationCard } from '../components/CitationCard';
import { pick } from '../lib/i18n';
import type { Grade } from '../lib/types';
import { simulateWhatIf, type WhatIfAction } from '../lib/whatIf';
import { ACTORS, useAppStore } from '../store/useAppStore';

const SIM_GRADES: Grade[] = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D'];

export function WhatIfPage() {
  const { lang, currentActorId, dataset, workspaces } = useAppStore();
  const actor = ACTORS.find((a) => a.id === currentActorId) ?? ACTORS[0];
  const plan = actor.role === 'student' ? workspaces[currentActorId]?.confirmedPlan ?? null : null;

  // Default to "Databases" (151002240 or 7704041104) when available in the catalog!
  const defaultCode = useMemo(() => {
    if (!dataset) return '';
    const db = dataset.catalog.find((c) => c.name.includes('قواعد البيانات') && !c.name.includes('مختبر'));
    return db?.code ?? dataset.catalog[0]?.code ?? '';
  }, [dataset]);

  const [selectedCode, setSelectedCode] = useState('');
  const [action, setAction] = useState<WhatIfAction>('fail');
  const [grade, setGrade] = useState<Grade>('B');

  if (!dataset) return null;

  if (!plan) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
        <Lock className="mx-auto h-10 w-10 text-sky-600" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">
          {lang === 'ar'
            ? 'أكّد خطتك الدراسية أولاً لتجربة محاكاة «ماذا لو؟»'
            : 'Confirm your study plan first to simulate "What If?" scenarios'}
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

  const activeCode =
    selectedCode && dataset.catalog.some((c) => c.code === selectedCode) ? selectedCode : defaultCode;
  const sim = activeCode ? simulateWhatIf(dataset, plan, activeCode, action, grade) : null;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <span className="inline-block rounded-full bg-[#C9E8FB] px-2.5 py-0.5 text-xs font-bold text-[#0E3D68]">
          {lang === 'ar' ? 'رحلة إضافية · ماذا لو؟' : 'Extra Journey · What If?'}
        </span>
        <h2 className="mt-1 text-xl font-bold text-slate-900">
          {lang === 'ar'
            ? 'ماذا يحدث لخطتي ومعدلي لو رسبت في مادة أو أجّلتها؟'
            : 'What Happens to My Plan & GPA If I Fail or Postpone a Course?'}
        </h2>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'ar' ? 'اختر المادة:' : 'Select Course:'}
            </label>
            <select
              value={activeCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium"
            >
              {dataset.catalog.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.credits} {lang === 'ar' ? 'س' : 'cr'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'ar' ? 'السيناريو الافتراضي:' : 'Hypothetical Scenario:'}
            </label>
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
              {(['fail', 'postpone', 'grade'] as const).map((act) => (
                <button
                  key={act}
                  onClick={() => setAction(act)}
                  className={`flex-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
                    action === act ? 'bg-[#0E3D68] text-white shadow-2xs' : 'text-slate-700'
                  }`}
                >
                  {act === 'fail'
                    ? lang === 'ar'
                      ? 'رسوب (F)'
                      : 'Fail (F)'
                    : act === 'postpone'
                      ? lang === 'ar'
                        ? 'تأجيل المادة'
                        : 'Postpone'
                      : lang === 'ar'
                        ? 'تقدير معيّن'
                        : 'Target Grade'}
                </button>
              ))}
            </div>
          </div>

          {action === 'grade' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {lang === 'ar' ? 'التقدير المتوقع:' : 'Expected Grade:'}
              </label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as Grade)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold"
              >
                {SIM_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {sim && (
        <div className="space-y-5">
          {/* Metrics Before -> After */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'أثر المعدل التراكمي' : 'Cumulative GPA Impact'}
              </div>
              <div className="mt-2 flex items-center gap-3 text-2xl font-bold">
                <span className="text-slate-600">{sim.currentGpa?.toFixed(2) ?? '—'}</span>
                <ArrowRight className="h-5 w-5 text-slate-400 rtl:rotate-180" />
                <span
                  className={
                    (sim.projectedGpa ?? 0) < 2.0
                      ? 'text-rose-600'
                      : (sim.projectedGpa ?? 0) < (sim.currentGpa ?? 0)
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  }
                >
                  {sim.projectedGpa?.toFixed(2) ?? '—'}
                </span>
              </div>
              {sim.entersProbation && (
                <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {lang === 'ar' ? 'يدخل في الإنذار الأكاديمي!' : 'Triggers Academic Probation!'}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'المواد المحجوبة في الشجرة' : 'Downstream Blocked Courses'}
              </div>
              <div className="mt-2 text-2xl font-bold text-[#0E3D68]">
                {action === 'grade' ? 0 : sim.blockedChain.length}{' '}
                <span className="text-xs font-normal text-slate-500">
                  {lang === 'ar' ? 'مادة لاحقة' : 'downstream courses'}
                </span>
              </div>
              {sim.linkedCoreqs.length > 0 && action !== 'grade' && (
                <div className="mt-1 text-[11px] text-amber-800">
                  + {sim.linkedCoreqs.length}{' '}
                  {lang === 'ar' ? 'متطلب متزامن مرتبط' : 'linked corequisite'}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">
                {lang === 'ar' ? 'الأثر التقديري على التخرج' : 'Estimated Graduation Delay'}
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {sim.termDelayEstimate === 0
                  ? lang === 'ar'
                    ? '0 فصول (بلا تأخير)'
                    : '0 terms (on track)'
                  : lang === 'ar'
                    ? `+${sim.termDelayEstimate} فصل دراسي`
                    : `+${sim.termDelayEstimate} term(s)`}
              </div>
            </div>
          </div>

          {/* Detailed Impact Summary + Dependency Chain */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#0E3D68]" />
              <span>
                {lang === 'ar'
                  ? `تحليل الأثر الكامل لمادة «${sim.target.name}» (${sim.target.code})`
                  : `Full Impact Analysis for "${sim.target.name}" (${sim.target.code})`}
              </span>
            </h3>

            <ul className="space-y-2 text-xs text-slate-800">
              {sim.summary.map((s, idx) => (
                <li key={idx} className="rounded-xl bg-slate-50 border border-slate-200 p-3 leading-relaxed">
                  {pick(s, lang)}
                </li>
              ))}
            </ul>

            {action !== 'grade' && sim.blockedChain.length > 0 && (
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  {lang === 'ar'
                    ? 'سلسلة المواد التي تعتمد عليها (مباشرة ومتسلسلة):'
                    : 'Prerequisite Dependency Chain (Direct & Transitive):'}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {sim.blockedChain.map((b) => (
                    <div
                      key={b.course.code}
                      className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{b.course.name}</span>
                        <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-800">
                          {b.depth === 1
                            ? lang === 'ar'
                              ? 'حجب مباشر (المستوى 1)'
                              : 'Direct (Level 1)'
                            : lang === 'ar'
                              ? `حجب متسلسل (المستوى ${b.depth})`
                              : `Transitive (Level ${b.depth})`}
                        </span>
                      </div>
                      <div className="mt-1 text-slate-600">
                        {lang === 'ar'
                          ? `الرمز: ${b.course.code} · تتطلب: ${b.via.name} (${b.via.code})`
                          : `Code: ${b.course.code} · Requires: ${b.via.name} (${b.via.code})`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sim.citations.length > 0 && (
              <div className="grid gap-2.5 md:grid-cols-2">
                {sim.citations.map((c, i) => (
                  <CitationCard key={i} citation={c} lang={lang} compact />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
