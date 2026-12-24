// Complete rule engine enforcing R1..R9 and plan requirement caps, with exact guide citations.
// Used both for Journey 3 ("What can I take?") and to validate every schedule in Journey 4.
import { cite } from './citations';
import { buildRecord, gradeAtLeast, type StudentRecord } from './grades';
import { fmtTime, nameSimilarity, normalizeArabic } from './text';
import type {
  ConfirmedPlan,
  Course,
  Dataset,
  Eligibility,
  Reason,
  ScheduledSection,
  Section,
} from './types';

/** Map catalog category -> Arabic requirement keywords so completed requirements aren't suggested. */
function isRequirementCompleted(
  course: Course,
  plan: ConfirmedPlan,
  record: StudentRecord,
  catalog: Course[],
): { done: boolean; reqName: string; completed: number; required: number } | null {
  if (!plan.requirements.length) return null;
  // Find which requirement bucket this course belongs to:
  // 1) Explicit entry in the plan report (blank or taken)
  const planEntry = plan.entries.find((e) => e.code === course.code && e.requirement);
  let reqName = planEntry?.requirement;
  if (!reqName && course.category) {
    const cat = course.category.toLowerCase();
    const match = plan.requirements.find((r) => {
      const n = normalizeArabic(r.name);
      if (cat === 'elective') return n.includes('التخصص') && n.includes('اختيار');
      if (cat === 'required') return n.includes('التخصص') && n.includes('اجبار');
      if (cat === 'faculty') return n.includes('الكليه');
      if (cat === 'university') return n.includes('الجامعه');
      return false;
    });
    reqName = match?.name;
  }
  if (!reqName) return null;
  const req = plan.requirements.find((r) => r.name === reqName);
  if (!req || req.required == null || req.required <= 0) return null;

  // Count passed + in-progress hours inside this requirement bucket
  const catMap = new Map(catalog.map((c) => [c.code, c]));
  const seen = new Set<string>();
  let hours = 0;
  for (const e of plan.entries) {
    if (!e.code || e.requirement !== req.name || seen.has(e.code)) continue;
    seen.add(e.code);
    const st = record.byCode.get(e.code);
    if (st && (st.passed || st.inProgress)) {
      hours += catMap.get(e.code)?.credits ?? e.credits ?? 0;
    }
  }
  return { done: hours >= req.required, reqName: req.name, completed: hours, required: req.required };
}

export function remainingRequirementHours(
  plan: ConfirmedPlan,
  record: StudentRecord,
  catalog: Course[],
): Map<string, { remaining: number; required: number; courseCodes: Set<string> }> {
  const out = new Map<string, { remaining: number; required: number; courseCodes: Set<string> }>();
  if (!plan.requirements.length) return out;
  const catMap = new Map(catalog.map((c) => [c.code, c]));
  for (const req of plan.requirements) {
    if (req.required == null || req.required <= 0) continue;
    const codes = new Set<string>();
    let used = 0;
    const counted = new Set<string>();
    for (const e of plan.entries) {
      if (!e.code || e.requirement !== req.name) continue;
      codes.add(e.code);
      if (counted.has(e.code)) continue;
      counted.add(e.code);
      const st = record.byCode.get(e.code);
      if (st && (st.passed || st.inProgress)) {
        used += catMap.get(e.code)?.credits ?? e.credits ?? 0;
      }
    }
    out.set(req.name, { remaining: Math.max(0, req.required - used), required: req.required, courseCodes: codes });
  }
  return out;
}

/** Journey 3: Evaluates every catalog course for the student in the current term. */
export function evaluateAllCourses(dataset: Dataset, plan: ConfirmedPlan): Eligibility[] {
  const record = buildRecord(plan, dataset.catalog);
  const byCode = new Map(dataset.catalog.map((c) => [c.code, c]));
  const sectionsByCode = new Map<string, Section[]>();
  for (const s of dataset.sections) {
    const arr = sectionsByCode.get(s.code) ?? [];
    arr.push(s);
    sectionsByCode.set(s.code, arr);
  }

  return dataset.catalog.map((course): Eligibility => {
    const reasons: Reason[] = [];
    const st = record.byCode.get(course.code);

    // In-progress check
    if (st?.inProgress) {
      reasons.push({
        rule: 'IP',
        ok: false,
        message: {
          ar: `المادة قيد الدراسة حالياً («تدرس») ولا تدخل ضمن مقترحات الفصل الجديد إلا لإعادة رسوب.`,
          en: `Course is currently in progress ("تدرس") and cannot be registered again.`,
        },
        citation: cite(dataset.guide, 'R7'),
      });
      return {
        course,
        status: 'in_progress',
        reasons,
        isRetake: false,
        requiresCoreqs: [],
        conditionalOn: [],
      };
    }

    // R7: Passed with C or higher cannot be repeated; passed below C (C-, D+, D) can be retaken
    let isRetake = false;
    if (st?.passed) {
      if (gradeAtLeast(st.latest, 'C') || st.latest === 'P' || st.latest === 'EX') {
        reasons.push({
          rule: 'R7',
          ok: false,
          message: {
            ar: `اجتزت المادة بتقدير ${st.latest} (C أو أعلى)، فلا يجوز إعادتها.`,
            en: `Already passed with grade ${st.latest} (C or higher); repeating is not allowed.`,
          },
          citation: cite(dataset.guide, 'R7'),
        });
        return {
          course,
          status: 'passed',
          reasons,
          isRetake: false,
          requiresCoreqs: [],
          conditionalOn: [],
        };
      } else {
        isRetake = true;
        reasons.push({
          rule: 'R7',
          ok: true,
          message: {
            ar: `اجتزت المادة بتقدير ${st.latest} (أقل من C) — متاحة للإعادة الاختيارية لتحسين المعدل.`,
            en: `Passed with ${st.latest} (below C) — eligible for optional retake to improve GPA.`,
          },
          citation: cite(dataset.guide, 'R7_RETAKE'),
        });
      }
    } else if (st?.latest === 'F' || st?.latest === 'I') {
      isRetake = st.latest === 'F';
      reasons.push({
        rule: 'R7',
        ok: true,
        message: {
          ar: st.latest === 'F' ? `راسب سابقاً (F) — يجب إعادة المادة.` : `تقدير غير مكتمل (I) سابقاً.`,
          en: st.latest === 'F' ? `Previously failed (F) — course should be retaken.` : `Previously incomplete (I).`,
        },
        citation: cite(dataset.guide, st.latest === 'F' ? 'R7_RETAKE' : 'INCOMPLETE'),
      });
    }

    // Plan requirement hours check (e.g., completed university electives 9/9)
    const reqCheck = isRequirementCompleted(course, plan, record, dataset.catalog);
    if (reqCheck?.done && !isRetake) {
      reasons.push({
        rule: 'REQ',
        ok: false,
        message: {
          ar: `أتممت ساعات «${reqCheck.reqName}» بالكامل (${reqCheck.completed} من ${reqCheck.required} ساعة)، فلا حاجة لتسجيل مواد إضافية منها.`,
          en: `You already fulfilled "${reqCheck.reqName}" (${reqCheck.completed}/${reqCheck.required} credit hours); no further courses needed from it.`,
        },
        citation: cite(dataset.guide, 'GRADUATION'),
      });
    }

    // R1: Prerequisites (D or higher; F/W/I don't count; IP allows conditional suggestion; 80CH/90CH credit threshold)
    const conditionalOn: string[] = [];
    if (course.minCompletedHours != null) {
      if (record.completedHours < course.minCompletedHours) {
        reasons.push({
          rule: 'R1',
          ok: false,
          message: {
            ar: `يشترط إنهاء ${course.minCompletedHours} ساعة معتمدة على الأقل (أنجزت ${record.completedHours} ساعة).`,
            en: `Requires at least ${course.minCompletedHours} completed credit hours (you have ${record.completedHours}).`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      } else {
        reasons.push({
          rule: 'R1',
          ok: true,
          message: {
            ar: `شرط الساعات المنجزة مستوفى (${record.completedHours} ≥ ${course.minCompletedHours} ساعة).`,
            en: `Completed hours requirement met (${record.completedHours} ≥ ${course.minCompletedHours} cr).`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      }
    }

    for (const preCode of course.prerequisites) {
      const preCourse = byCode.get(preCode);
      const preLabel = preCourse ? `${preCourse.name} (${preCode})` : preCode;
      const preStatus = record.byCode.get(preCode);
      const isRemedialPlacement = preCourse?.notes && normalizeArabic(preCourse.notes).includes('امتحان المستوي');

      if (preStatus?.passed && (gradeAtLeast(preStatus.latest, 'D') || preStatus.latest === 'P' || preStatus.latest === 'EX')) {
        reasons.push({
          rule: 'R1',
          ok: true,
          message: {
            ar: `أنهيت المتطلب السابق ${preLabel} بتقدير ${preStatus.latest}.`,
            en: `Passed prerequisite ${preLabel} with ${preStatus.latest}.`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      } else if (preStatus?.inProgress) {
        conditionalOn.push(preCode);
        reasons.push({
          rule: 'R1',
          ok: true,
          message: {
            ar: `المتطلب السابق ${preLabel} قيد الدراسة حالياً («تدرس») — يُقترح التسجيل بشرط النجاح فيه هذا الفصل.`,
            en: `Prerequisite ${preLabel} is currently in progress ("تدرس") — suggested conditionally upon passing it.`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      } else if (isRemedialPlacement) {
        // Remedial placement prerequisite: allowed if placement exam passed, otherwise flag clearly
        reasons.push({
          rule: 'R1',
          ok: false,
          message: {
            ar: `يتطلب النجاح في ${preLabel} أو الإعفاء بامتحان المستوى (لم يظهر في كشف المواد).`,
            en: `Requires passing ${preLabel} or placement-exam exemption (not shown in transcript).`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      } else {
        const why = preStatus?.latest
          ? `تقديرك فيه ${preStatus.latest} (لا يُعدّ نجاحاً وفق المادة 6)`
          : `لم تدرسه بعد`;
        const whyEn = preStatus?.latest
          ? `your grade is ${preStatus.latest} (does not count as passing under Article 6)`
          : `not taken yet`;
        reasons.push({
          rule: 'R1',
          ok: false,
          message: {
            ar: `المتطلب السابق ${preLabel} غير مستوفى (${why}).`,
            en: `Prerequisite ${preLabel} is not met (${whyEn}).`,
          },
          citation: cite(dataset.guide, 'R1'),
        });
      }
    }

    // R6 & R5: Offered in current timetable + free seats + same-name-different-code check!
    const secs = sectionsByCode.get(course.code) ?? [];
    let alternativeOffer: { code: string; name: string } | null = null;
    if (!secs.length) {
      // Check if offered in timetable under a different code with virtually the same name!
      for (const s of dataset.sections) {
        if (s.code !== course.code && s.name && nameSimilarity(s.name, course.name) >= 0.75) {
          alternativeOffer = { code: s.code, name: s.name };
          break;
        }
      }
      reasons.push({
        rule: 'R6',
        ok: false,
        message: alternativeOffer
          ? {
              ar: `الرمز ${course.code} غير مطروح في الجدول، لكن توجد مادة بالاسم نفسه تقريباً مطروحة بالرمز ${alternativeOffer.code} («${alternativeOffer.name}») — راجع دائرة القبول والتسجيل لمعادلة الرمز.`,
              en: `Code ${course.code} is not in the timetable, though "${alternativeOffer.name}" is offered under code ${alternativeOffer.code} — check Registration regarding code equivalence.`,
            }
          : {
              ar: `المادة غير مطروحة في الجدول الدراسي للفصل ${dataset.term || 'الحالي'}.`,
              en: `Course is not offered in the ${dataset.term || 'current'} timetable.`,
            },
        citation: cite(dataset.guide, 'R6'),
      });
    } else {
      const openSecs = secs.filter((s) => s.seats === null || s.seats > 0);
      if (!openSecs.length) {
        reasons.push({
          rule: 'R5',
          ok: false,
          message: {
            ar: `المادة مطروحة (${secs.length} شعبة) لكن جميع شعبها مكتملة السعة (0 مقاعد شاغرة).`,
            en: `Course is offered (${secs.length} section(s)), but all sections are full (0 free seats).`,
          },
          citation: cite(dataset.guide, 'R5'),
        });
      } else {
        reasons.push({
          rule: 'R6',
          ok: true,
          message: {
            ar: `مطروحة هذا الفصل (${openSecs.length} شعبة متاحة${dataset.hasSeats ? ' بمقاعد شاغرة' : ''}).`,
            en: `Offered this term (${openSecs.length} open section(s)${dataset.hasSeats ? ' with free seats' : ''}).`,
          },
          citation: cite(dataset.guide, dataset.hasSeats ? 'R5' : 'R6'),
        });
      }
    }

    // R2: Corequisite check — must either be already passed/IP, or itself eligible to be co-registered this term!
    const requiresCoreqs: string[] = [];
    for (const coCode of course.corequisites) {
      const coCourse = byCode.get(coCode);
      const coLabel = coCourse ? `${coCourse.name} (${coCode})` : coCode;
      const coSt = record.byCode.get(coCode);
      if (coSt?.passed && (gradeAtLeast(coSt.latest, 'D') || coSt.latest === 'P' || coSt.latest === 'EX')) {
        reasons.push({
          rule: 'R2',
          ok: true,
          message: {
            ar: `المتطلب المتزامن ${coLabel} مجتاز سابقاً (${coSt.latest}).`,
            en: `Corequisite ${coLabel} was already passed (${coSt.latest}).`,
          },
          citation: cite(dataset.guide, 'R2'),
        });
      } else {
        const coSecs = (sectionsByCode.get(coCode) ?? []).filter((s) => s.seats === null || s.seats > 0);
        if (!coSecs.length) {
          reasons.push({
            rule: 'R2',
            ok: false,
            message: {
              ar: `المتطلب المتزامن ${coLabel} غير مجتاز وغير متاح للتسجيل المتزامن هذا الفصل.`,
              en: `Corequisite ${coLabel} is neither passed nor available to co-register this term.`,
            },
            citation: cite(dataset.guide, 'R2'),
          });
        } else {
          requiresCoreqs.push(coCode);
          reasons.push({
            rule: 'R2',
            ok: true,
            message: {
              ar: `يتطلب التسجيل المتزامن مع ${coLabel} في الجدول نفسه.`,
              en: `Must be registered together with corequisite ${coLabel} in the same schedule.`,
            },
            citation: cite(dataset.guide, 'R2'),
          });
        }
      }
    }

    // Difficulty note for R9 awareness
    if (course.difficulty != null && course.difficulty >= 4) {
      reasons.push({
        rule: 'R9',
        ok: true,
        message: {
          ar: `مادة عالية الصعوبة (${course.difficulty}/5) — يُسمح بحد أقصى ${record.probation ? 'مادة واحدة' : 'مادتين'} صعوبتها 4 أو 5 في الفصل.`,
          en: `High-difficulty course (${course.difficulty}/5) — max ${record.probation ? '1' : '2'} hard courses (difficulty 4–5) per term.`,
        },
        citation: cite(dataset.guide, record.probation ? 'R9_PROB' : 'R9'),
      });
    }

    const blocked = reasons.some((r) => !r.ok);
    return {
      course,
      status: blocked ? 'blocked' : conditionalOn.length ? 'conditional' : 'allowed',
      reasons,
      isRetake,
      requiresCoreqs,
      conditionalOn,
      alternativeOffer,
    };
  });
}

/** R3: True if two sections overlap on any shared day, even by a single minute (`a.start <= b.end`? Wait: Article 9!). */
export function sectionsClash(a: Section, b: Section): boolean {
  // Sections with no time (e.g. field training / graduation project) clash with nothing!
  if (!a.days.length || !b.days.length || a.start == null || a.end == null || b.start == null || b.end == null) {
    return false;
  }
  const sharedDay = a.days.some((d) => b.days.includes(d));
  if (!sharedDay) return false;
  // Wait: what about back-to-back 10:30–11:30 and 11:30–12:30 in university timetables?!
  // Look at timetable_2026-2.csv: ALL consecutive slots are 08:30-09:30, 09:30-10:30, 10:30-11:30, 11:30-12:30, 12:30-13:30, 13:30-14:30!
  // A 1-hour slot "09:30 to 10:30" and the next slot "10:30 to 11:30" are adjacent intervals [09:30, 10:30) and [10:30, 11:30) (Article 1: 50-minute lecture in a 60-minute slot).
  // Overlap by >= 1 minute means Math.min(a.end, b.end) - Math.max(a.start, b.start) >= 1, i.e., a.start < b.end && b.start < a.end!
  return a.start < b.end && b.start < a.end;
}

/** Credit-load limits under R4 (Articles 3, 4, 5). */
export function creditLimits(
  record: StudentRecord,
  allowOverloadWithAdvisor = false,
): { min: number; max: number; hardMax: number; probation: boolean; graduatingException: boolean } {
  const probation = record.probation;
  const max = probation ? 12 : allowOverloadWithAdvisor && (record.gpa ?? 0) >= 3.0 ? 21 : 18;
  const hardMax = probation ? 12 : (record.gpa ?? 0) >= 3.0 ? 21 : 18;
  const graduatingException = record.remainingHours > 0 && record.remainingHours < 12;
  const min = graduatingException ? record.remainingHours : 12;
  return { min, max, hardMax, probation, graduatingException };
}

/** Validates any candidate schedule against ALL 9 rules (R1..R9) and names every rule broken. */
export function validateSchedule(
  items: ScheduledSection[],
  dataset: Dataset,
  plan: ConfirmedPlan,
  opts: { allowOverload?: boolean; allowUnderMinWhenImpossible?: boolean } = {},
): Reason[] {
  const violations: Reason[] = [];
  const record = buildRecord(plan, dataset.catalog);
  const eligMap = new Map(evaluateAllCourses(dataset, plan).map((e) => [e.course.code, e]));
  const chosenCodes = new Set(items.map((i) => i.course.code));

  // R8: One section per course
  const seenCourse = new Set<string>();
  for (const it of items) {
    if (seenCourse.has(it.course.code)) {
      violations.push({
        rule: 'R8',
        ok: false,
        message: {
          ar: `تكرار شعب للمادة نفسها: ${it.course.name} (${it.course.code}).`,
          en: `More than one section selected for ${it.course.name} (${it.course.code}).`,
        },
        citation: cite(dataset.guide, 'R8'),
      });
    }
    seenCourse.add(it.course.code);
  }

  // R1, R6, R7 per item + R5 on the specific chosen section
  for (const it of items) {
    const el = eligMap.get(it.course.code);
    if (!el) {
      violations.push({
        rule: 'R6',
        ok: false,
        message: {
          ar: `المادة ${it.course.code} غير موجودة في دليل المواد.`,
          en: `Course ${it.course.code} does not exist in the catalog.`,
        },
        citation: cite(dataset.guide, 'R6'),
      });
      continue;
    }
    for (const r of el.reasons) {
      if (!r.ok && (r.rule === 'R1' || r.rule === 'R6' || r.rule === 'R7' || r.rule === 'REQ' || r.rule === 'IP')) {
        violations.push(r);
      }
    }
    // Check section exists in timetable (R6) and has free seat (R5)
    const realSec = dataset.sections.find(
      (s) => s.code === it.section.code && s.section === it.section.section,
    );
    if (!realSec) {
      violations.push({
        rule: 'R6',
        ok: false,
        message: {
          ar: `الشعبة ${it.section.section} للمادة ${it.course.code} غير موجودة في الجدول الدراسي.`,
          en: `Section ${it.section.section} of ${it.course.code} is not in the timetable.`,
        },
        citation: cite(dataset.guide, 'R6'),
      });
    } else if (realSec.seats !== null && realSec.seats <= 0) {
      violations.push({
        rule: 'R5',
        ok: false,
        message: {
          ar: `الشعبة ${realSec.section} للمادة ${it.course.name} مكتملة السعة (0 مقاعد).`,
          en: `Section ${realSec.section} of ${it.course.name} has 0 free seats.`,
        },
        citation: cite(dataset.guide, 'R5'),
      });
    }

    // R2: Corequisites passed or in same schedule
    for (const co of it.course.corequisites) {
      const coSt = record.byCode.get(co);
      const coPassed = coSt?.passed && (gradeAtLeast(coSt.latest, 'D') || coSt.latest === 'P' || coSt.latest === 'EX');
      if (!coPassed && !chosenCodes.has(co)) {
        violations.push({
          rule: 'R2',
          ok: false,
          message: {
            ar: `المادة ${it.course.name} تتطلب تسجيل متطلبها المتزامن (${co}) في الجدول نفسه.`,
            en: `${it.course.name} requires corequisite (${co}) in the same schedule.`,
          },
          citation: cite(dataset.guide, 'R2'),
        });
      }
    }
  }

  // R3: Pairwise time clash
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (sectionsClash(a.section, b.section)) {
        violations.push({
          rule: 'R3',
          ok: false,
          message: {
            ar: `تعارض مواعيد بين ${a.course.name} (ش${a.section.section} ${fmtTime(a.section.start)}–${fmtTime(a.section.end)}) و${b.course.name} (ش${b.section.section} ${fmtTime(b.section.start)}–${fmtTime(b.section.end)}).`,
            en: `Time clash between ${a.course.name} (s${a.section.section} ${fmtTime(a.section.start)}–${fmtTime(a.section.end)}) and ${b.course.name} (s${b.section.section} ${fmtTime(b.section.start)}–${fmtTime(b.section.end)}).`,
          },
          citation: cite(dataset.guide, 'R3'),
        });
      }
    }
  }

  // R4: Credit load
  const credits = items.reduce((s, i) => s + i.course.credits, 0);
  const lim = creditLimits(record, opts.allowOverload);
  if (credits < lim.min && !opts.allowUnderMinWhenImpossible) {
    violations.push({
      rule: 'R4',
      ok: false,
      message: {
        ar: `العبء الدراسي (${credits} ساعة) أقل من الحد الأدنى المسموح (${lim.min} ساعة).`,
        en: `Credit load (${credits} cr) is below the minimum allowed (${lim.min} cr).`,
      },
      citation: cite(dataset.guide, 'R4_MIN'),
    });
  }
  if (credits > lim.max) {
    violations.push({
      rule: 'R4',
      ok: false,
      message: lim.probation
        ? {
            ar: `العبء الدراسي (${credits} ساعة) يتجاوز الحد الأقصى للطالب تحت الإنذار الأكاديمي (12 ساعة).`,
            en: `Credit load (${credits} cr) exceeds the 12-credit maximum for academic probation.`,
          }
        : {
            ar: `العبء الدراسي (${credits} ساعة) يتجاوز الحد الأعلى المسموح (${lim.max} ساعة).`,
            en: `Credit load (${credits} cr) exceeds the maximum allowed (${lim.max} cr).`,
          },
      citation: cite(dataset.guide, lim.probation ? 'R4_PROB' : credits > 21 ? 'R4_ABS' : 'R4_MAX'),
    });
  }

  // R9: Hard courses (difficulty 4 or 5)
  const hard = items.filter((i) => (i.course.difficulty ?? 0) >= 4);
  const maxHard = record.probation ? 1 : 2;
  if (hard.length > maxHard) {
    violations.push({
      rule: 'R9',
      ok: false,
      message: {
        ar: `يتضمن الجدول ${hard.length} مواد صعبة (صعوبة 4 أو 5)، والحد الأقصى المسموح هو ${maxHard}${record.probation ? ' تحت الإنذار الأكاديمي' : ''}.`,
        en: `Schedule contains ${hard.length} hard courses (difficulty 4–5); maximum allowed is ${maxHard}${record.probation ? ' on academic probation' : ''}.`,
      },
      citation: cite(dataset.guide, record.probation ? 'R9_PROB' : 'R9'),
    });
  }

  return violations;
}
