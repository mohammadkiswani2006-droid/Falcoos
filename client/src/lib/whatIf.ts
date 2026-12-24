// Extra Journey 1: "What if? What happens to my plan if I fail or postpone 'Databases'?"
// Computes exact GPA/probation impact, direct & transitive blocked courses, corequisites affected,
// and estimated graduation delay — grounded strictly in the loaded catalog and guide rules.
import { cite } from './citations';
import { buildRecord } from './grades';
import type { Bi, Citation, ConfirmedPlan, Course, Dataset, Grade, PlanEntry } from './types';

export type WhatIfAction = 'postpone' | 'fail' | 'grade';

export interface BlockedChainItem {
  course: Course;
  depth: number; // 1 = direct dependent, 2+ = transitive dependent
  via: Course;
  offeredThisTerm: boolean;
}

export interface WhatIfResult {
  target: Course;
  action: WhatIfAction;
  hypotheticalGrade?: Grade;
  currentGpa: number | null;
  projectedGpa: number | null;
  currentHours: number;
  projectedHours: number;
  entersProbation: boolean;
  leavesProbation: boolean;
  linkedCoreqs: Course[];
  blockedChain: BlockedChainItem[];
  termDelayEstimate: number;
  summary: Bi[];
  citations: Citation[];
}

export function simulateWhatIf(
  dataset: Dataset,
  plan: ConfirmedPlan,
  courseCode: string,
  action: WhatIfAction,
  hypotheticalGrade: Grade = 'C',
): WhatIfResult | null {
  const target = dataset.catalog.find((c) => c.code === courseCode);
  if (!target) return null;

  const baseRec = buildRecord(plan, dataset.catalog);
  const offeredSet = new Set(dataset.sections.map((s) => s.code));

  // Build hypothetical plan entries
  const hypEntries: PlanEntry[] = plan.entries.map((e) => ({ ...e }));
  if (action === 'fail' || action === 'grade') {
    const g: Grade = action === 'fail' ? 'F' : hypotheticalGrade;
    // If currently IP, replace IP with g; otherwise append a new attempt in current term
    const ipIdx = hypEntries.findIndex((e) => e.code === target.code && e.grade === 'IP');
    if (ipIdx >= 0) {
      hypEntries[ipIdx] = { ...hypEntries[ipIdx], grade: g, previousGrade: null };
    } else {
      hypEntries.push({
        id: 'whatif-sim',
        rawCode: target.code,
        code: target.code,
        rawName: target.name,
        credits: target.credits,
        rawGrade: g,
        grade: g,
        term: dataset.term || '2026-2',
      });
    }
  } else {
    // Postpone: if currently IP, treat as withdrawn/postponed (not completed)
    for (let i = 0; i < hypEntries.length; i++) {
      if (hypEntries[i].code === target.code && hypEntries[i].grade === 'IP') {
        hypEntries[i] = { ...hypEntries[i], grade: 'W' };
      }
    }
  }

  const simRec = buildRecord({ ...plan, entries: hypEntries }, dataset.catalog);

  // Linked corequisites (Article 7: postponing/withdrawing from a course/corequisite affects its partner)
  const byCode = new Map(dataset.catalog.map((c) => [c.code, c]));
  const linkedCoreqs: Course[] = [];
  for (const co of target.corequisites) {
    const c = byCode.get(co);
    if (c && !baseRec.byCode.get(co)?.passed) linkedCoreqs.push(c);
  }
  for (const c of dataset.catalog) {
    if (c.corequisites.includes(target.code) && !linkedCoreqs.some((x) => x.code === c.code) && !baseRec.byCode.get(c.code)?.passed) {
      linkedCoreqs.push(c);
    }
  }

  // BFS transitive dependency tree (courses requiring target directly or indirectly, not yet passed)
  const blockedChain: BlockedChainItem[] = [];
  const visited = new Set<string>([target.code]);
  const queue: { course: Course; depth: number }[] = [{ course: target, depth: 0 }];
  let maxDepth = 0;

  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of dataset.catalog) {
      if (visited.has(c.code)) continue;
      if (c.prerequisites.includes(cur.course.code)) {
        visited.add(c.code);
        if (baseRec.byCode.get(c.code)?.passed) continue;
        const depth = cur.depth + 1;
        maxDepth = Math.max(maxDepth, depth);
        blockedChain.push({
          course: c,
          depth,
          via: cur.course,
          offeredThisTerm: offeredSet.has(c.code),
        });
        queue.push({ course: c, depth });
      }
    }
  }

  const targetPassedAfter = simRec.byCode.get(target.code)?.passed ?? false;
  const entersProbation = !baseRec.probation && simRec.probation;
  const leavesProbation = baseRec.probation && !simRec.probation;

  // Estimate delay in terms: if failed/postponed, chain length = 1 (for target) + maxDepth terms needed sequentially;
  // compare vs remaining terms by credit load (~15 cr/term, or 12 cr/term on probation)
  const pace = simRec.probation ? 12 : 15;
  const termsByCreditsBefore = Math.max(1, Math.ceil(baseRec.remainingHours / (baseRec.probation ? 12 : 15)));
  const chainTermsNeeded = targetPassedAfter ? maxDepth : 1 + maxDepth;
  const termsByCreditsAfter = Math.max(chainTermsNeeded, Math.ceil(simRec.remainingHours / pace));
  const termDelayEstimate = Math.max(0, termsByCreditsAfter - termsByCreditsBefore);

  const summary: Bi[] = [];
  const citations: Citation[] = [];
  const pushCite = (k: string) => {
    const c = cite(dataset.guide, k);
    if (c && !citations.some((x) => x.article === c.article)) citations.push(c);
  };

  if (action === 'fail') {
    pushCite('GPA_EXCLUDES');
    summary.push({
      ar: `الرسوب (F = 0 نقطة) في «${target.name}» (${target.credits} س) يغيّر المعدل التراكمي من ${baseRec.gpa?.toFixed(2) ?? '—'} إلى ${simRec.gpa?.toFixed(2) ?? '—'}.`,
      en: `Failing (F = 0.0) "${target.name}" (${target.credits} cr) changes your cumulative GPA from ${baseRec.gpa?.toFixed(2) ?? '—'} to ${simRec.gpa?.toFixed(2) ?? '—'}.`,
    });
  } else if (action === 'postpone') {
    summary.push({
      ar: `تأجيل «${target.name}» يبقي معدلك التراكمي دون تغيير (${baseRec.gpa?.toFixed(2) ?? '—'})، وتبقى ساعاتك المنجزة ${simRec.completedHours} من ${simRec.planHours}.`,
      en: `Postponing "${target.name}" keeps your GPA unchanged (${baseRec.gpa?.toFixed(2) ?? '—'}) with ${simRec.completedHours}/${simRec.planHours} completed hours.`,
    });
  } else {
    pushCite('GPA_SCALE');
    summary.push({
      ar: `الحصول على تقدير ${hypotheticalGrade} في «${target.name}» يجعل معدلك التراكمي ${simRec.gpa?.toFixed(2) ?? '—'} وساعاتك المنجزة ${simRec.completedHours}.`,
      en: `Earning ${hypotheticalGrade} in "${target.name}" moves your GPA to ${simRec.gpa?.toFixed(2) ?? '—'} and completed hours to ${simRec.completedHours}.`,
    });
  }

  if (entersProbation) {
    pushCite('PROBATION');
    summary.push({
      ar: `⚠️ تحذير مهم: ينخفض المعدل تحت 2.0 فتدخل تحت الإنذار الأكاديمي (الحد الأقصى 12 ساعة ومادة صعبة واحدة فقط في الفصل القادم — المادة 5 و11).`,
      en: `⚠️ Critical warning: GPA drops below 2.0, placing you on Academic Probation (max 12 credits and at most 1 hard course next term — Articles 5 & 11).`,
    });
  } else if (leavesProbation) {
    pushCite('PROBATION');
    summary.push({
      ar: `✓ يرتفع معدلك إلى 2.0 فأعلى فيُرفع عنك الإنذار الأكاديمي ويعود سقفك إلى 18 ساعة!`,
      en: `✓ Your GPA reaches 2.0+, lifting Academic Probation and restoring your 18-credit limit!`,
    });
  }

  if (!targetPassedAfter && linkedCoreqs.length) {
    pushCite('R2');
    summary.push({
      ar: `المتطلب المتزامن المرتبط: يتأجل/يتأثر معها ${linkedCoreqs.map((c) => `${c.name} (${c.code})`).join('، ')} وفق المادة 7.`,
      en: `Linked corequisite affected: ${linkedCoreqs.map((c) => `${c.name} (${c.code})`).join(', ')} cannot be taken alone under Article 7.`,
    });
  }

  if (!targetPassedAfter && blockedChain.length) {
    pushCite('R1');
    summary.push({
      ar: `تُحجب ${blockedChain.length} مادة لاحقة في شجرة الخطة (${blockedChain.filter((b) => b.depth === 1).length} بشكل مباشر، و${blockedChain.filter((b) => b.depth > 1).length} بشكل متسلسل) إلى حين النجاح فيها بتقدير D أو أعلى (المادة 6).`,
      en: `Blocks ${blockedChain.length} downstream course(s) (${blockedChain.filter((b) => b.depth === 1).length} direct, ${blockedChain.filter((b) => b.depth > 1).length} indirect) until passed with D or higher (Article 6).`,
    });
  } else if (!targetPassedAfter) {
    summary.push({
      ar: `لا توجد مواد أخرى في الخطة تعتمد على «${target.name}» كمتطلب سابق، لذا لا تحجب مواد لاحقة.`,
      en: `No downstream courses depend on "${target.name}" as a prerequisite.`,
    });
  }

  if (termDelayEstimate > 0) {
    summary.push({
      ar: `الأثر على التخرج: قد يؤخر تخرجك بنحو ${termDelayEstimate} فصل دراسي بسبب طول سلسلة المتطلبات أو سقف الساعات.`,
      en: `Graduation impact: estimated delay of ~${termDelayEstimate} term(s) due to prerequisite chain depth or credit-load cap.`,
    });
  } else {
    summary.push({
      ar: `الأثر على التخرج: لا يُتوقع تأخير فصل التخرج إذا أُخذت في الفصل القادم مع توزيع متوازن.`,
      en: `Graduation impact: no expected graduation delay if completed next term.`,
    });
  }

  return {
    target,
    action,
    hypotheticalGrade: action === 'grade' ? hypotheticalGrade : action === 'fail' ? 'F' : undefined,
    currentGpa: baseRec.gpa,
    projectedGpa: simRec.gpa,
    currentHours: baseRec.completedHours,
    projectedHours: simRec.completedHours,
    entersProbation,
    leavesProbation,
    linkedCoreqs,
    blockedChain,
    termDelayEstimate,
    summary,
    citations,
  };
}
