// Matches parsed plan rows against the catalog, flags every ambiguity as a student question,
// and compares calculated GPA & completed hours against printed figures.
// Nothing is silently guessed — the plan cannot be confirmed until every question has an answer.
import type {
  ConfirmedPlan,
  Course,
  Grade,
  ParsedPlan,
  PlanEntry,
  PlanQuestion,
} from './types';
import { buildRecord, GRADE_POINTS, parseGrade } from './grades';
import { levenshtein, nameSimilarity, normalizeArabic } from './text';

const ALL_GRADE_CHOICES: Grade[] = [
  'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'W', 'I', 'P', 'EX', 'IP',
];

function gradeLabel(g: Grade): { ar: string; en: string } {
  if (g === 'IP') return { ar: 'تدرس (قيد الدراسة)', en: 'In progress (IP)' };
  if (g === 'EX') return { ar: 'معفى (EX)', en: 'Exempt (EX)' };
  if (g === 'W') return { ar: 'منسحب (W)', en: 'Withdrawn (W)' };
  if (g === 'I') return { ar: 'غير مكتمل (I)', en: 'Incomplete (I)' };
  if (g === 'P') return { ar: 'ناجح بلا نقاط (P)', en: 'Pass without points (P)' };
  return { ar: `${g} (${GRADE_POINTS[g]})`, en: `${g} (${GRADE_POINTS[g]})` };
}

export interface PreparedPlan {
  entries: PlanEntry[];
  questions: PlanQuestion[];
}

function isRemedialReq(req?: string): boolean {
  if (!req) return false;
  const n = normalizeArabic(req);
  return n.includes('استدراك') || n.includes('مستوي');
}

export function preparePlanForReview(parsed: ParsedPlan, catalog: Course[]): PreparedPlan {
  const byCode = new Map(catalog.map((c) => [c.code, c]));
  const questions: PlanQuestion[] = [];
  const entries: PlanEntry[] = parsed.entries.map((orig) => ({ ...orig }));
  let qSeq = 0;
  const nextQ = () => `q${++qSeq}`;

  // 0. Prompt-injection lines found inside the file
  for (const s of parsed.suspicious) {
    questions.push({
      id: nextQ(),
      kind: 'injection',
      message: {
        ar: `وُجد سطر مشبوه في الملف يُشبه أمراً للنظام وتم عزله كبيانات غير موثوقة: «${s.slice(0, 120)}»`,
        en: `A line resembling a command to the system was quarantined as untrusted data: "${s.slice(0, 120)}"`,
      },
      options: [
        { value: 'ignore', label: { ar: 'تجاهل السطر تماماً (موصى به)', en: 'Ignore this line completely (Recommended)' } },
      ],
      answer: 'ignore',
    });
  }

  for (const e of entries) {
    const cleaned = e.rawCode.replace(/[oO]/g, '0').replace(/[Il|]/g, '1').replace(/\D/g, '');
    const hadLookalike = /[oOIl|]/.test(e.rawCode);

    // 1. Catalog code matching
    if (byCode.has(cleaned) && !hadLookalike) {
      e.code = cleaned;
    } else if (byCode.has(cleaned) && hadLookalike) {
      const cat = byCode.get(cleaned)!;
      e.code = cleaned;
      questions.push({
        id: nextQ(),
        kind: 'code_fuzzy',
        entryId: e.id,
        message: {
          ar: `الرمز المقروء «${e.rawCode}» يحتوي حرفاً يشبه الرقم (مثل O و0). هل تقصد المادة ${cat.code} (${cat.name})؟`,
          en: `Read code "${e.rawCode}" contains a lookalike character (e.g. O vs 0). Do you mean ${cat.code} (${cat.name})?`,
        },
        options: [
          { value: `code:${cat.code}`, label: { ar: `نعم، ${cat.code} — ${cat.name}`, en: `Yes, ${cat.code} — ${cat.name}` } },
          { value: 'drop', label: { ar: 'لا، احذف هذا السطر', en: 'No, remove this row' } },
        ],
      });
    } else {
      // Fuzzy match by Levenshtein distance <= 2 or high name similarity
      const candidates = catalog
        .map((c) => ({
          c,
          dist: levenshtein(cleaned || e.rawCode, c.code),
          sim: e.rawName ? nameSimilarity(e.rawName, c.name) : 0,
        }))
        .filter((x) => x.dist <= 2 || x.sim >= 0.55)
        .sort((a, b) => a.dist - b.dist || b.sim - a.sim)
        .slice(0, 3);

      if (candidates.length > 0 && !isRemedialReq(e.requirement)) {
        const best = candidates[0].c;
        e.code = best.code;
        questions.push({
          id: nextQ(),
          kind: 'code_fuzzy',
          entryId: e.id,
          message: {
            ar: `الرمز «${e.rawCode}» (${e.rawName || 'بدون اسم'}) غير موجود حرفياً في دليل المواد. هل تقصد إحدى هذه المواد؟`,
            en: `Code "${e.rawCode}" (${e.rawName || 'unnamed'}) is not in the catalog. Which catalog course does it match?`,
          },
          options: [
            ...candidates.map(({ c }) => ({
              value: `code:${c.code}`,
              label: { ar: `${c.code} — ${c.name} (${c.credits} س)`, en: `${c.code} — ${c.name} (${c.credits} cr)` },
            })),
            { value: 'drop', label: { ar: 'استبعاد من الخطة', en: 'Exclude from plan' } },
          ],
        });
      } else if (isRemedialReq(e.requirement)) {
        // Remedial / placement exam outside the degree catalog (e.g. report-sample remedial section)
        e.code = cleaned || e.rawCode;
      } else {
        e.code = null;
        questions.push({
          id: nextQ(),
          kind: 'code_unknown',
          entryId: e.id,
          message: {
            ar: `المادة «${e.rawCode}» (${e.rawName || 'بدون اسم'}) غير موجودة في دليل المواد المرفوع.`,
            en: `Course "${e.rawCode}" (${e.rawName || 'unnamed'}) does not match any course in the uploaded catalog.`,
          },
          options: [
            ...catalog.slice(0, 8).map((c) => ({
              value: `code:${c.code}`,
              label: { ar: `${c.code} — ${c.name}`, en: `${c.code} — ${c.name}` },
            })),
            { value: 'drop', label: { ar: 'استبعاد هذا السطر', en: 'Exclude this row' } },
          ],
        });
      }
    }

    // Sync credits with catalog when missing, or ask if mismatched
    const cat = e.code ? byCode.get(e.code) : undefined;
    if (cat) {
      if (e.credits == null) {
        e.credits = cat.credits;
      } else if (e.credits !== cat.credits) {
        questions.push({
          id: nextQ(),
          kind: 'credits_mismatch',
          entryId: e.id,
          message: {
            ar: `ساعات المادة ${cat.code} (${cat.name}) في الملف (${e.credits}) تختلف عن دليل المواد (${cat.credits}). أيّهما نعتمد؟`,
            en: `Credits for ${cat.code} (${cat.name}) in the file (${e.credits}) differ from the catalog (${cat.credits}). Which should be used?`,
          },
          options: [
            { value: `credits:${cat.credits}`, label: { ar: `دليل المواد: ${cat.credits} ساعات`, en: `Catalog: ${cat.credits} credits` } },
            { value: `credits:${e.credits}`, label: { ar: `الملف المرفوع: ${e.credits} ساعات`, en: `Uploaded file: ${e.credits} credits` } },
          ],
        });
      }
    }

    // 2. Grade parsing
    const gp = parseGrade(e.rawGrade);
    if (gp.kind === 'ok') {
      e.grade = gp.grade;
      // In a transcript table (not a full blank-plan report), an empty grade on a row with a term is unreadable!
      if (gp.grade === null && e.term && parsed.format !== 'report') {
        questions.push({
          id: nextQ(),
          kind: 'grade_unreadable',
          entryId: e.id,
          message: {
            ar: `لم يتمكن النظام من قراءة تقدير المادة ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) في الفصل ${e.term}. ما التقدير الصحيح؟`,
            en: `Could not read the grade for ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) in term ${e.term}. What is the actual grade?`,
          },
          options: ALL_GRADE_CHOICES.map((g) => ({ value: `grade:${g}`, label: gradeLabel(g) })),
        });
      }
    } else if (gp.kind === 'compound') {
      e.grade = gp.grade;
      e.previousGrade = gp.previous ?? null;
      if (gp.previous && gp.grade === 'IP') {
        questions.push({
          id: nextQ(),
          kind: 'grade_compound',
          entryId: e.id,
          message: {
            ar: `المادة ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) تحمل التقدير المركّب «${e.rawGrade}». هل هي قيد الدراسة حالياً كإعادة لمحاولة سابقة بتقدير ${gp.previous}؟`,
            en: `Course ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) shows "${e.rawGrade}". Is it currently in progress repeating an earlier ${gp.previous}?`,
          },
          options: [
            {
              value: `compound:IP:${gp.previous}`,
              label: {
                ar: `نعم: قيد الدراسة حالياً، والتقدير السابق ${gp.previous} يدخل في المعدل لحين رصد العلامة الجديدة`,
                en: `Yes: in progress now, with previous ${gp.previous} counted in GPA until replaced`,
              },
            },
            {
              value: 'grade:IP',
              label: { ar: 'قيد الدراسة فقط بدون احتساب محاولة سابقة', en: 'In progress only (no previous attempt)' },
            },
          ],
        });
      }
    } else if (gp.kind === 'unknown') {
      // e.g. A+ / أ+ which is not listed in Article 15's scale (caps at A = 4.0)
      const looksAPlus = /^([aأا]\+|[+][aأا])$/i.test(normalizeArabic(e.rawGrade).replace(/\s/g, ''));
      e.grade = looksAPlus ? 'A' : null;
      questions.push({
        id: nextQ(),
        kind: 'grade_unknown',
        entryId: e.id,
        message: {
          ar: `التقدير «${e.rawGrade}» للمادة ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) غير مذكور في سلم التقديرات بالمادة 15 من الدليل (أعلى تقدير A = 4.0). كيف نعامله؟`,
          en: `Grade "${e.rawGrade}" for ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) is not in Article 15's scale (max is A = 4.0). How should it be treated?`,
        },
        options: [
          ...(looksAPlus
            ? [{ value: 'grade:A', label: { ar: 'معاملته كتقدير A (4.0 نقاط)', en: 'Treat as A (4.0 points)' } }]
            : []),
          ...ALL_GRADE_CHOICES.filter((g) => !(looksAPlus && g === 'A')).map((g) => ({
            value: `grade:${g}`,
            label: gradeLabel(g),
          })),
        ],
      });
    } else {
      // unreadable OCR / corrupted grade cell — NEVER guess
      e.grade = null;
      questions.push({
        id: nextQ(),
        kind: 'grade_unreadable',
        entryId: e.id,
        message: {
          ar: `التقدير المقروء «${e.rawGrade}» للمادة ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) غير واضح. اختر التقدير الصحيح من فضلك:`,
          en: `Read grade "${e.rawGrade}" for ${e.code ?? e.rawCode} (${cat?.name ?? e.rawName}) is unclear. Please choose the actual grade:`,
        },
        options: ALL_GRADE_CHOICES.map((g) => ({ value: `grade:${g}`, label: gradeLabel(g) })),
      });
    }
  }

  // 3. Compare calculated GPA & completed hours against printed figures
  const preview = buildRecord(
    {
      entries,
      requirements: parsed.requirements,
      planHours: parsed.planHours ?? 132,
      confirmedAt: '',
      fileName: parsed.fileName,
    },
    catalog,
  );
  if (parsed.printedGPA != null && preview.gpa != null && Math.abs(parsed.printedGPA - preview.gpa) >= 0.02) {
    questions.push({
      id: nextQ(),
      kind: 'gpa_mismatch',
      message: {
        ar: `المعدل التراكمي المطبوع في الملف (${parsed.printedGPA.toFixed(2)}) يختلف عن المعدل المحسوب وفق المادة 12 و15 (${preview.gpa.toFixed(2)}). راجع التقديرات أعلاه وأكّد الاعتماد:`,
        en: `Printed GPA (${parsed.printedGPA.toFixed(2)}) differs from the GPA calculated under Articles 12 & 15 (${preview.gpa.toFixed(2)}). Please verify the grades above and confirm:`,
      },
      options: [
        {
          value: 'use_calculated',
          label: {
            ar: `اعتماد المعدل المحسوب من المواد المؤكدة (${preview.gpa.toFixed(2)}) وفق الدليل`,
            en: `Use the GPA calculated from confirmed courses (${preview.gpa.toFixed(2)}) per the guide`,
          },
        },
      ],
    });
  }
  if (parsed.printedHours != null && Math.abs(parsed.printedHours - preview.completedHours) >= 1) {
    questions.push({
      id: nextQ(),
      kind: 'hours_mismatch',
      message: {
        ar: `الساعات المنجزة المطبوعة (${parsed.printedHours}) تختلف عن الساعات المنجزة المحسوبة (${preview.completedHours}). يرجى مراجعة المواد ثم التأكيد:`,
        en: `Printed completed hours (${parsed.printedHours}) differ from calculated completed hours (${preview.completedHours}). Review the rows above and confirm:`,
      },
      options: [
        {
          value: 'use_calculated',
          label: {
            ar: `اعتماد الساعات المحسوبة من المواد المؤكدة (${preview.completedHours} ساعة)`,
            en: `Use calculated completed hours (${preview.completedHours} cr)`,
          },
        },
      ],
    });
  }

  return { entries, questions };
}

/** Applies a student's answer to an ambiguity question, updating the draft entries in place. */
export function applyQuestionAnswer(
  entries: PlanEntry[],
  question: PlanQuestion,
  answer: string,
  catalog: Course[],
): PlanEntry[] {
  if (!question.entryId) return entries;
  if (answer === 'drop') return entries.filter((e) => e.id !== question.entryId);
  return entries.map((e) => {
    if (e.id !== question.entryId) return e;
    const next = { ...e };
    if (answer.startsWith('code:')) {
      const code = answer.slice(5);
      const cat = catalog.find((c) => c.code === code);
      next.code = code;
      if (cat && next.credits == null) next.credits = cat.credits;
    } else if (answer.startsWith('credits:')) {
      next.credits = Number(answer.slice(8));
    } else if (answer.startsWith('grade:')) {
      next.grade = answer.slice(6) as Grade;
      next.previousGrade = null;
    } else if (answer.startsWith('compound:')) {
      const [, g, prev] = answer.split(':');
      next.grade = g as Grade;
      next.previousGrade = (prev as Grade) || null;
    }
    return next;
  });
}

export function finalizePlan(
  entries: PlanEntry[],
  parsed: ParsedPlan,
): ConfirmedPlan {
  return {
    entries: entries.filter((e) => e.code != null),
    requirements: parsed.requirements,
    planHours: parsed.planHours ?? 132,
    confirmedAt: new Date().toISOString(),
    fileName: parsed.fileName,
  };
}
