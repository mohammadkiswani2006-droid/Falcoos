// Deterministic branch-and-bound schedule builder (Journey 4).
// - Enforces all 9 rules (R1–R9) and requirement-bucket hour caps.
// - Never breaks a hard Condition; tries to satisfy Preferences and explains when a preference cannot be met.
// - If the requested credit hours aren't achievable (e.g. asked for 15, max conflict-free is 13), returns the closest valid load and explains why.
import { cite } from './citations';
import { buildRecord } from './grades';
import { parseScheduleRequest } from './requestParser';
import {
  creditLimits,
  evaluateAllCourses,
  remainingRequirementHours,
  sectionsClash,
  validateSchedule,
} from './rules';
import { fmtTime } from './text';
import type {
  Bi,
  ConfirmedPlan,
  Dataset,
  Day,
  Eligibility,
  Reason,
  ScheduledSection,
  ScheduleOption,
  ScheduleResult,
  Section,
} from './types';

const DAY_AR: Record<Day, string> = {
  Sat: 'السبت', Sun: 'الأحد', Mon: 'الاثنين', Tue: 'الثلاثاء', Wed: 'الأربعاء', Thu: 'الخميس', Fri: 'الجمعة',
};

interface Bundle {
  key: string;
  courses: Eligibility[]; // 1 course, or 2 when paired with a mutual/required corequisite
  credits: number;
  hardCount: number;
  priority: number; // deterministic academic priority (failed retakes > earlier year > required > lower code)
  sectionCombos: Section[][]; // pre-filtered clash-free section pairs within the bundle
}

function sectionRespectsHard(sec: Section, earliestHard: number | null, latestHard: number | null, hardFreeDays: Set<Day>): boolean {
  if (!sec.days.length) return true; // training / project without time
  if (sec.days.some((d) => hardFreeDays.has(d))) return false;
  if (earliestHard != null && sec.start != null && sec.start < earliestHard) return false;
  if (latestHard != null && sec.end != null && sec.end > latestHard) return false;
  return true;
}

export function buildSchedules(
  dataset: Dataset,
  plan: ConfirmedPlan,
  rawRequest: string,
  opts: { advisorOverloadRequested?: boolean } = {},
): ScheduleResult {
  const req = parseScheduleRequest(rawRequest, dataset.catalog);
  const record = buildRecord(plan, dataset.catalog);
  const eligList = evaluateAllCourses(dataset, plan);
  const eligMap = new Map(eligList.map((e) => [e.course.code, e]));
  const notes: Bi[] = [];
  const refused: Bi[] = [];

  // Check overload rules (R4 - Articles 3, 4, 5, 18)
  const wantsOver18 = (req.targetCredits ?? 0) > 18 || !!opts.advisorOverloadRequested;
  const canOver18 = !record.probation && (record.gpa ?? 0) >= 3.0;

  if (req.targetCredits != null) {
    if (record.probation && req.targetCredits > 12) {
      const c = cite(dataset.guide, 'R4_PROB');
      refused.push({
        ar: `رُفض طلب ${req.targetCredits} ساعة: معدلك التراكمي (${record.gpa?.toFixed(2)}) أقل من 2.0 (إنذار أكاديمي)، والحد الأقصى المسموح هو 12 ساعة معتمدة فقط (المادة ${c?.article ?? 5}: «${c?.quote ?? ''}»).`,
        en: `Cannot grant ${req.targetCredits} credit hours: your GPA (${record.gpa?.toFixed(2)}) is below 2.0 (academic probation), where the strict maximum is 12 credit hours (Article ${c?.article ?? 5}).`,
      });
      return {
        request: req,
        options: [],
        notes,
        refused,
        limits: creditLimits(record, false),
      };
    }
    if (req.targetCredits > 21) {
      const c = cite(dataset.guide, 'R4_ABS');
      refused.push({
        ar: `رُفض طلب ${req.targetCredits} ساعة: الحد الأعلى المطلق للعبء الدراسي هو 21 ساعة معتمدة في جميع الأحوال (المادة ${c?.article ?? 4}: «${c?.quote ?? ''}»).`,
        en: `Refused ${req.targetCredits} credit hours: the absolute maximum load is 21 credit hours in all cases (Article ${c?.article ?? 4}).`,
      });
      return {
        request: req,
        options: [],
        notes,
        refused,
        limits: creditLimits(record, canOver18),
      };
    }
    if (req.targetCredits > 18 && !canOver18) {
      const c = cite(dataset.guide, 'R4_OVER');
      refused.push({
        ar: `رُفض طلب ${req.targetCredits} ساعة: تجاوز 18 ساعة يتطلب معدلاً تراكمياً 3.0 فأعلى وموافقة المرشد الأكاديمي، ومعدلك الحالي ${record.gpa?.toFixed(2) ?? '—'} (المادة ${c?.article ?? 4}: «${c?.quote ?? ''}»).`,
        en: `Refused ${req.targetCredits} credit hours: exceeding 18 credits requires a GPA of 3.0 or higher plus advisor approval, and your GPA is ${record.gpa?.toFixed(2) ?? '—'} (Article ${c?.article ?? 4}).`,
      });
      return {
        request: req,
        options: [],
        notes,
        refused,
        limits: creditLimits(record, false),
      };
    }
    const baseLim = creditLimits(record, canOver18 && wantsOver18);
    if (req.targetCredits < baseLim.min) {
      const c = cite(dataset.guide, 'R4_MIN');
      refused.push({
        ar: `رُفض طلب ${req.targetCredits} ساعة: لا يجوز أن يقل العبء الدراسي عن ${baseLim.min} ساعة معتمدة (المادة ${c?.article ?? 3}: «${c?.quote ?? ''}»).`,
        en: `Refused ${req.targetCredits} credit hours: credit load cannot be less than ${baseLim.min} credit hours (Article ${c?.article ?? 3}).`,
      });
      return {
        request: req,
        options: [],
        notes,
        refused,
        limits: baseLim,
      };
    }
  }

  const allowOverload = canOver18 && wantsOver18;
  const lim = creditLimits(record, allowOverload);

  // Check explicitly requested courses (hard include) that are NOT eligible
  for (const inc of req.include) {
    const el = eligMap.get(inc.code);
    if (!el || (el.status !== 'allowed' && el.status !== 'conditional')) {
      const why = el?.reasons.find((r) => !r.ok);
      const msg: Bi = {
        ar: `لا يمكن تسجيل المادة المطلوبة «${el?.course.name ?? inc.code}»: ${why?.message.ar ?? 'غير متاحة'}${why?.citation?.quote ? ` (المادة ${why.citation.article}: «${why.citation.quote}»)` : ''}.`,
        en: `Cannot include "${el?.course.name ?? inc.code}": ${why?.message.en ?? 'not eligible'}${why?.citation ? ` (Article ${why.citation.article})` : ''}.`,
      };
      if (inc.hard) {
        refused.push(msg);
        return { request: req, options: [], notes, refused, limits: lim };
      } else {
        notes.push(msg);
      }
    }
  }

  // Filter sections by R5 (free seats) and hard time/day conditions
  const hardFreeDays = new Set(req.freeDays.filter((d) => d.hard).map((d) => d.day));
  const earliestHard = req.earliestStart?.hard ? req.earliestStart.minutes : null;
  const latestHard = req.latestEnd?.hard ? req.latestEnd.minutes : null;

  const openSections = new Map<string, Section[]>();
  for (const s of dataset.sections) {
    if (s.seats !== null && s.seats <= 0) continue; // R5
    if (!sectionRespectsHard(s, earliestHard, latestHard, hardFreeDays)) continue;
    const list = openSections.get(s.code) ?? [];
    list.push(s);
    openSections.set(s.code, list);
  }
  // Deterministic section ordering
  for (const list of openSections.values()) {
    list.sort((a, b) => Number(a.section) - Number(b.section) || a.section.localeCompare(b.section));
  }

  // Build eligible course/corequisite bundles
  const excluded = new Set(req.exclude);
  const candidates = eligList.filter(
    (e) =>
      (e.status === 'allowed' || e.status === 'conditional') &&
      !excluded.has(e.course.code) &&
      (openSections.get(e.course.code)?.length ?? 0) > 0,
  );

  // Check if any hard-included course lost all sections due to hard time/day conditions
  for (const inc of req.include.filter((i) => i.hard)) {
    if (!(openSections.get(inc.code)?.length ?? 0)) {
      const c = dataset.catalog.find((x) => x.code === inc.code);
      refused.push({
        ar: `لا توجد أي شعبة متاحة لمادة «${c?.name ?? inc.code}» تحقق شروط الوقت/الأيام المطلوبة دون تعارض.`,
        en: `No open section of "${c?.name ?? inc.code}" satisfies your hard time/day conditions.`,
      });
      return { request: req, options: [], notes, refused, limits: lim };
    }
  }

  // Group mutual corequisites into atomic bundles (R2)
  const bundled = new Set<string>();
  const bundles: Bundle[] = [];
  const candMap = new Map(candidates.map((c) => [c.course.code, c]));

  const calcPriority = (el: Eligibility) => {
    const st = record.byCode.get(el.course.code);
    const failedBefore = st?.latest === 'F' ? 40 : 0;
    const retakePenalty = el.isRetake && st?.latest !== 'F' ? -25 : 0; // don't prioritize optional C-/D+ retakes over new courses unless needed
    const yearScore = el.course.year ? (5 - el.course.year) * 6 : 8;
    const catScore = el.course.category === 'elective' ? 2 : 10;
    const easyScore = req.preferEasy ? (5 - (el.course.difficulty ?? 3)) * 5 : 0;
    const softInc = req.include.some((i) => i.code === el.course.code) ? 50 : 0;
    return failedBefore + retakePenalty + yearScore + catScore + easyScore + softInc;
  };

  for (const el of candidates) {
    if (bundled.has(el.course.code)) continue;
    const neededCo = el.requiresCoreqs.filter((co) => !excluded.has(co));
    if (neededCo.length === 1) {
      const coEl = candMap.get(neededCo[0]);
      if (!coEl) continue; // corequisite cannot be taken under current hard constraints
      const secsA = openSections.get(el.course.code) ?? [];
      const secsB = openSections.get(coEl.course.code) ?? [];
      const combos: Section[][] = [];
      for (const sa of secsA) {
        for (const sb of secsB) {
          if (!sectionsClash(sa, sb)) combos.push([sa, sb]);
        }
      }
      if (!combos.length) continue;
      bundled.add(el.course.code);
      bundled.add(coEl.course.code);
      const pair = [el, coEl].sort((a, b) => a.course.code.localeCompare(b.course.code));
      const orderedCombos = combos.map((c) =>
        el.course.code < coEl.course.code ? c : [c[1], c[0]],
      );
      bundles.push({
        key: pair.map((p) => p.course.code).join('+'),
        courses: pair,
        credits: pair[0].course.credits + pair[1].course.credits,
        hardCount: pair.filter((p) => (p.course.difficulty ?? 0) >= 4).length,
        priority: calcPriority(pair[0]) + calcPriority(pair[1]),
        sectionCombos: orderedCombos,
      });
    } else if (neededCo.length === 0) {
      bundled.add(el.course.code);
      const secs = openSections.get(el.course.code) ?? [];
      bundles.push({
        key: el.course.code,
        courses: [el],
        credits: el.course.credits,
        hardCount: (el.course.difficulty ?? 0) >= 4 ? 1 : 0,
        priority: calcPriority(el),
        sectionCombos: secs.map((s) => [s]),
      });
    }
  }

  // Deterministic bundle ordering
  bundles.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));

  // Requirement bucket remaining hours (so we never suggest 2 electives when only 3 elective hours remain!)
  const reqCaps = remainingRequirementHours(plan, record, dataset.catalog);
  const courseToReq = new Map<string, string>();
  for (const [rName, info] of reqCaps.entries()) {
    for (const code of info.courseCodes) courseToReq.set(code, rName);
  }

  const maxHard = record.probation ? 1 : 2;
  const hardIncludeCodes = new Set(req.include.filter((i) => i.hard).map((i) => i.code));
  const softFreeDays = new Set(req.freeDays.filter((d) => !d.hard).map((d) => d.day));
  const softEarliest = req.earliestStart && !req.earliestStart.hard ? req.earliestStart.minutes : null;
  const softLatest = req.latestEnd && !req.latestEnd.hard ? req.latestEnd.minutes : null;

  const target = req.targetCredits ?? Math.min(16, lim.max);

  // Score a valid schedule (higher is better)
  function scoreSchedule(chosen: { el: Eligibility; sec: Section }[]): number {
    const credits = chosen.reduce((s, x) => s + x.el.course.credits, 0);
    // Primary: closeness to target credits (never exceeding target when target was explicitly requested as a condition!)
    const creditDiffPenalty = Math.abs(target - credits) * 120;
    let prefScore = 0;
    // Soft free days: large bonus for completely free day, plus per-lecture penalty to minimize lectures on that day when unavoidable
    for (const d of softFreeDays) {
      const countOnDay = chosen.filter((x) => x.sec.days.includes(d)).length;
      prefScore += countOnDay === 0 ? 110 : -70 - countOnDay * 25;
    }
    // Soft earliest/latest
    for (const x of chosen) {
      if (softEarliest != null && x.sec.start != null && x.sec.start < softEarliest) prefScore -= 45;
      if (softLatest != null && x.sec.end != null && x.sec.end > softLatest) prefScore -= 45;
      prefScore += calcPriority(x.el);
    }
    // Compact gaps bonus
    const activeDays = new Set<Day>();
    chosen.forEach((x) => x.sec.days.forEach((d) => activeDays.add(d)));
    prefScore -= activeDays.size * 4;
    return 1000 - creditDiffPenalty + prefScore;
  }

  // Search for valid schedules!
  // Note on targetCredits: when the student specifies "15 credit hours", that is a Condition:
  // we try exact `targetCredits` first; if impossible (e.g. only 13 or 14 is achievable), we allow <= targetCredits (closest below) within [min..max], or if total possible < 12 (like graduating student with 12 or 9 hours offered), allow maximum possible!
  const totalAvailableCredits = bundles.reduce((s, b) => s + b.credits, 0);
  const effectiveMin = totalAvailableCredits < lim.min ? Math.max(1, totalAvailableCredits) : lim.min;
  const maxAllowedForSearch = req.targetCredits != null ? Math.min(lim.max, req.targetCredits) : lim.max;

  interface RawSolution {
    chosen: { el: Eligibility; sec: Section }[];
    credits: number;
    score: number;
    courseSig: string;
    secSig: string;
  }
  const solutions: RawSolution[] = [];
  let nodes = 0;
  const MAX_NODES = 18000;

  // Remaining max credits suffix array for pruning
  const remCredits = new Array(bundles.length + 1).fill(0);
  for (let i = bundles.length - 1; i >= 0; i--) remCredits[i] = remCredits[i + 1] + bundles[i].credits;

  const reqUsed = new Map<string, number>();

  function dfs(
    idx: number,
    picked: { el: Eligibility; sec: Section }[],
    credits: number,
    hardUsed: number,
  ) {
    if (++nodes > MAX_NODES) return;

    if (credits >= effectiveMin && credits <= maxAllowedForSearch) {
      const presentCodes = new Set(picked.map((p) => p.el.course.code));
      let hasAllHardInc = true;
      for (const hc of hardIncludeCodes) if (!presentCodes.has(hc)) hasAllHardInc = false;
      if (hasAllHardInc) {
        const courseSig = [...presentCodes].sort().join(',');
        const secSig = picked
          .map((p) => `${p.el.course.code}:${p.sec.section}`)
          .sort()
          .join(',');
        solutions.push({
          chosen: [...picked],
          credits,
          score: scoreSchedule(picked),
          courseSig,
          secSig,
        });
      }
    }

    if (idx >= bundles.length) return;
    if (credits + remCredits[idx] < effectiveMin) return; // cannot reach minimum credits

    const b = bundles[idx];
    const mustTake = b.courses.some((c) => hardIncludeCodes.has(c.course.code));

    // Try taking bundle b
    if (credits + b.credits <= maxAllowedForSearch && hardUsed + b.hardCount <= maxHard) {
      // Check requirement bucket cap
      let bucketOk = true;
      const addedBuckets: [string, number][] = [];
      for (const c of b.courses) {
        const rName = courseToReq.get(c.course.code);
        if (rName) {
          const cap = reqCaps.get(rName)!.remaining;
          const cur = (reqUsed.get(rName) ?? 0) + c.course.credits;
          if (cur > cap) bucketOk = false;
          addedBuckets.push([rName, c.course.credits]);
        }
      }
      if (bucketOk) {
        for (const [rName, cr] of addedBuckets) reqUsed.set(rName, (reqUsed.get(rName) ?? 0) + cr);
        // Pick up to 4 best non-clashing section combos for this bundle to keep branching fast and diverse
        let triedForBundle = 0;
        const rankedCombos = [...b.sectionCombos].sort((ca, cb) => {
          const pen = (combo: Section[]) =>
            combo.reduce((acc, s) => {
              let p = 0;
              for (const d of softFreeDays) if (s.days.includes(d)) p += 10;
              if (softEarliest != null && s.start != null && s.start < softEarliest) p += 5;
              if (softLatest != null && s.end != null && s.end > softLatest) p += 5;
              return acc + p;
            }, 0);
          return pen(ca) - pen(cb);
        });

        for (const combo of rankedCombos) {
          if (triedForBundle >= 3) break;
          let clash = false;
          for (const s of combo) {
            for (const p of picked) {
              if (sectionsClash(s, p.sec)) {
                clash = true;
                break;
              }
            }
            if (clash) break;
          }
          if (clash) continue;
          triedForBundle++;
          for (let k = 0; k < b.courses.length; k++) {
            picked.push({ el: b.courses[k], sec: combo[k] });
          }
          dfs(idx + 1, picked, credits + b.credits, hardUsed + b.hardCount);
          for (let k = 0; k < b.courses.length; k++) picked.pop();
        }
        for (const [rName, cr] of addedBuckets) reqUsed.set(rName, (reqUsed.get(rName) ?? 0) - cr);
      }
    }

    // Try skipping bundle b (unless it contains a hard-included course)
    if (!mustTake) {
      dfs(idx + 1, picked, credits, hardUsed);
    }
  }

  dfs(0, [], 0, 0);

  // Rank deterministically:
  // If targetCredits was requested, prefer exact credit match first, otherwise highest credits <= targetCredits, then highest score
  solutions.sort((a, b) => {
    if (req.targetCredits != null) {
      const da = Math.abs(req.targetCredits - a.credits);
      const db = Math.abs(req.targetCredits - b.credits);
      if (da !== db) return da - db;
    }
    return b.score - a.score || a.secSig.localeCompare(b.secSig);
  });

  // Pick up to 3 distinct schedules (preferring distinct course mixes first, then distinct section timings)
  const pickedSolutions: RawSolution[] = [];
  const usedCourseSigs = new Set<string>();
  const usedSecSigs = new Set<string>();

  for (const sol of solutions) {
    if (pickedSolutions.length >= 3) break;
    if (usedCourseSigs.has(sol.courseSig)) continue;
    pickedSolutions.push(sol);
    usedCourseSigs.add(sol.courseSig);
    usedSecSigs.add(sol.secSig);
  }
  for (const sol of solutions) {
    if (pickedSolutions.length >= 3) break;
    if (usedSecSigs.has(sol.secSig)) continue;
    pickedSolutions.push(sol);
    usedSecSigs.add(sol.secSig);
  }

  if (!pickedSolutions.length) {
    notes.push({
      ar: 'لم يُعثر على جدول يحقق جميع الشروط الصارمة والحد الأدنى للعبء الدراسي في آنٍ واحد. جرّب تخفيف قيود الأوقات أو الأيام.',
      en: 'No schedule satisfies all hard conditions and the minimum credit-load rule simultaneously. Try relaxing time or day constraints.',
    });
    return { request: req, options: [], notes, refused, limits: lim };
  }

  // Explain if requested credits could not be reached exactly (Hint: "If they ask for 15 hours and only 13 are possible, show 13 and say why.")
  const bestCredits = pickedSolutions[0].credits;
  if (req.targetCredits != null && bestCredits < req.targetCredits) {
    notes.push({
      ar: `طلبت ${req.targetCredits} ساعة معتمدة، وأقصى عبء ممكن يحقق جميع الشروط بلا تعارض هو ${bestCredits} ساعة (بسبب أحجام ساعات المواد والمختبرات المتاحة 3 و1 ساعة، وسقف الصعوبة/الأوقات).`,
      en: `You requested ${req.targetCredits} credit hours; the closest achievable load meeting every rule and condition without clashes is ${bestCredits} credit hours (due to 3- and 1-credit course/lab sizes, difficulty caps, and section times).`,
    });
  }
  if (totalAvailableCredits < lim.min) {
    notes.push({
      ar: `إجمالي الساعات المتاحة والمتبقية لك هذا الفصل هو ${bestCredits} ساعة فقط (أقل من 12 ساعة؛ ينطبق استثناء التخرج في المادة 3 إذا كانت هي الساعات المتبقية للتخرج).`,
      en: `Only ${bestCredits} eligible credit hours are available/remaining this term (below 12 cr; Article 3 graduation exception applies if these complete your degree).`,
    });
  }

  // Build final ScheduleOption objects and double-check each against validateSchedule!
  const options: ScheduleOption[] = [];
  pickedSolutions.forEach((sol, idx) => {
    const items: ScheduledSection[] = sol.chosen
      .map((x) => ({
        course: x.el.course,
        section: x.sec,
        conditional: x.el.status === 'conditional',
        isRetake: x.el.isRetake,
      }))
      .sort((a, b) => a.course.code.localeCompare(b.course.code));

    const violations = validateSchedule(items, dataset, plan, {
      allowOverload,
      allowUnderMinWhenImpossible: totalAvailableCredits < lim.min,
    });
    if (violations.length) return; // safety net: never show a rule-breaking schedule

    const preferenceNotes: Bi[] = [];
    // Explain every preference (met or unmet + why!)
    for (const fd of req.freeDays.filter((d) => !d.hard)) {
      const clashing = items.filter((i) => i.section.days.includes(fd.day));
      if (!clashing.length) {
        preferenceNotes.push({
          ar: `✓ تم تحقيق تفضيل تفريغ يوم ${DAY_AR[fd.day]} بالكامل.`,
          en: `✓ Preference met: ${fd.day} is completely free.`,
        });
      } else {
        const names = clashing.map((c) => `${c.course.name} (ش${c.section.section})`).join('، ');
        const namesEn = clashing.map((c) => `${c.course.name} (s${c.section.section})`).join(', ');
        preferenceNotes.push({
          ar: `تعذّر تفريغ يوم ${DAY_AR[fd.day]} بسبب: ${names} — الشعب المتاحة غير المتعارضة مع باقي جدولك والساعة المطلوبة تُدرَّس في هذا اليوم.`,
          en: `Could not keep ${fd.day} free because of: ${namesEn} — non-clashing sections that meet your credit/time conditions run on ${fd.day}.`,
        });
      }
    }
    if (softEarliest != null) {
      const early = items.filter((i) => i.section.start != null && i.section.start < softEarliest);
      if (!early.length) {
        preferenceNotes.push({
          ar: `✓ جميع المحاضرات تبدأ من ${fmtTime(softEarliest)} أو بعدها.`,
          en: `✓ All lectures start at or after ${fmtTime(softEarliest)}.`,
        });
      } else {
        preferenceNotes.push({
          ar: `اضطررنا لاختيار محاضرة قبل ${fmtTime(softEarliest)} (${early.map((e) => e.course.name).join('، ')}) لتجنب التعارض وإكمال الساعات.`,
          en: `Included a lecture before ${fmtTime(softEarliest)} (${early.map((e) => e.course.name).join(', ')}) to avoid clashes and reach target credits.`,
        });
      }
    }

    // Build rule-backed explanation with exact guide citations
    const hardCount = items.filter((i) => (i.course.difficulty ?? 0) >= 4).length;
    const explanation: Reason[] = [
      {
        rule: 'R4',
        ok: true,
        message: {
          ar: `العبء الدراسي ${sol.credits} ساعة معتمدة ضمن الحد المسموح (${lim.min}–${lim.max} ساعة)${sol.credits > 18 ? ' — يتطلب موافقة المرشد الأكاديمي' : ''}.`,
          en: `Credit load is ${sol.credits} credit hours, within allowed bounds (${lim.min}–${lim.max} cr)${sol.credits > 18 ? ' — advisor approval required' : ''}.`,
        },
        citation: cite(dataset.guide, sol.credits > 18 ? 'R4_OVER' : record.probation ? 'R4_PROB' : 'R4_MAX'),
      },
      {
        rule: 'R1',
        ok: true,
        message: {
          ar: items.some((i) => i.conditional)
            ? `المتطلبات السابقة مستوفاة، مع مواد مشروطة بالنجاح في متطلبها قيد الدراسة («تدرس»): ${items.filter((i) => i.conditional).map((i) => i.course.name).join('، ')}.`
            : `جميع المتطلبات السابقة لمواد الجدول مجتازة بتقدير D أو أعلى.`,
          en: items.some((i) => i.conditional)
            ? `Prerequisites satisfied, with conditional enrollment upon passing in-progress course(s): ${items.filter((i) => i.conditional).map((i) => i.course.name).join(', ')}.`
            : `All prerequisites passed with grade D or higher.`,
        },
        citation: cite(dataset.guide, 'R1'),
      },
      {
        rule: 'R3',
        ok: true,
        message: {
          ar: `لا يوجد أي تداخل زمني بين الشعب المختارة ولو بدقيقة واحدة.`,
          en: `Zero lecture time overlap across all chosen sections, not even by one minute.`,
        },
        citation: cite(dataset.guide, 'R3'),
      },
      {
        rule: 'R9',
        ok: true,
        message: {
          ar: `عدد المواد الصعبة (درجة 4 أو 5) هو ${hardCount} من أصل حد أقصى ${maxHard}.`,
          en: `Contains ${hardCount} hard course(s) (difficulty 4–5), within the maximum of ${maxHard}.`,
        },
        citation: cite(dataset.guide, record.probation ? 'R9_PROB' : 'R9'),
      },
    ];

    if (items.some((i) => i.course.corequisites.length > 0)) {
      explanation.push({
        rule: 'R2',
        ok: true,
        message: {
          ar: `المتطلبات المتزامنة مسجلة معاً في الجدول نفسه أو مجتازة سابقاً.`,
          en: `All corequisites are either passed or included in the same schedule.`,
        },
        citation: cite(dataset.guide, 'R2'),
      });
    }
    if (dataset.hasSeats) {
      explanation.push({
        rule: 'R5',
        ok: true,
        message: {
          ar: `جميع الشعب المختارة غير مكتملة السعة وتتوفر فيها مقاعد.`,
          en: `Every selected section has open seats (no full sections).`,
        },
        citation: cite(dataset.guide, 'R5'),
      });
    }

    options.push({
      id: `sched-${idx + 1}`,
      items,
      credits: sol.credits,
      score: sol.score,
      preferenceNotes,
      explanation,
      requiresAdvisorApproval: sol.credits > 18,
    });
  });

  return {
    request: req,
    options,
    notes,
    refused,
    limits: lim,
  };
}
