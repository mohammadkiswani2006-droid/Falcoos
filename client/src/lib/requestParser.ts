// Bilingual (Arabic + English) natural-language schedule request parser.
// Separates hard Conditions from soft Preferences, detects prompt-injection attempts (never obeys them),
// and resolves mentioned courses against the active catalog only (never invents courses).
import { looksLikeInstruction } from './planParser';
import { fmtTime, nameSimilarity, normalizeArabic, toLatinDigits } from './text';
import type { Course, Day, ParsedRequest, UnderstoodItem } from './types';

const DAY_PATTERNS: { day: Day; ar: string; en: string; re: RegExp }[] = [
  { day: 'Sun', ar: 'الأحد', en: 'Sunday', re: /(الاحد|احد|\bsun(?:day)?\b)/i },
  { day: 'Mon', ar: 'الاثنين', en: 'Monday', re: /(الاثنين|اثنين|\bmon(?:day)?\b)/i },
  { day: 'Tue', ar: 'الثلاثاء', en: 'Tuesday', re: /(الثلاثاء|ثلاثاء|\btue(?:s(?:day)?)?\b)/i },
  { day: 'Wed', ar: 'الأربعاء', en: 'Wednesday', re: /(الاربعاء|اربعاء|\bwed(?:nesday)?\b)/i },
  { day: 'Thu', ar: 'الخميس', en: 'Thursday', re: /(الخميس|خميس|\bthu(?:r(?:s(?:day)?)?)?\b)/i },
  { day: 'Sat', ar: 'السبت', en: 'Saturday', re: /(السبت|سبت|\bsat(?:urday)?\b)/i },
];

const EN_COURSE_KEYWORDS: Record<string, string[]> = {
  'مقدمه في البرمجه': ['intro to programming', 'introduction to programming'],
  'برمجه كينونيه': ['oop', 'object oriented'],
  'تراكيب البيانات': ['data structures'],
  'قواعد البيانات': ['database', 'databases', 'db'],
  'البرمجه المرئيه': ['visual programming'],
  'هندسه البرمجيات': ['software engineering'],
  'نظريه الحسابات': ['theory of computation', 'automata'],
  'جبر خطي': ['linear algebra'],
  'ذكاء اصطناعي': ['artificial intelligence', 'ai'],
  'الخوارزميات': ['algorithms'],
  'طرق عدديه': ['numerical methods', 'numerical'],
  'امن نظم المعلومات': ['information security', 'security'],
  'تطبيقات الانترنت': ['web', 'internet applications', 'web development'],
  'شبكات الحاسوب': ['computer networks', 'networks'],
  'تصميم وتنظيم الحاسوب': ['computer organization'],
  'هيكله الحاسوب': ['computer architecture', 'architecture'],
  'فيزياء عامه': ['physics'],
  'الحوسبه المتوازيه': ['parallel computing', 'parallel'],
  'تحليل وتصميم النظم': ['systems analysis'],
  'تدريب': ['field training', 'internship', 'training'],
  'مشروع': ['graduation project', 'capstone'],
  'نظام التشغيل': ['operating systems', 'os'],
  'نظم التشغيل': ['operating systems', 'os'],
  'التفاضل والتكامل': ['calculus'],
  'احصاء': ['statistics', 'stats'],
  'الرياضيات المتقطعه': ['discrete math', 'discrete'],
  'التصميم المنطقي': ['logic design', 'digital logic'],
};

const PREF_RE =
  /(اذا بتقدر|اذا امكن|ان امكن|لو تقدر|لو سمحت|يا ريت|يفضل|افضل|حاول|ان استطعت|بقدر الامكان|if you can|if possible|prefer(?:ably)?|try to|ideally|would be nice|hopefully)/i;

const NEG_RE = /(ما بدي|مابدي|لا اريد|لا يبدا|ما يبدا|بدون|بلاش|بلا(?:\s|$)|مش(?!\s+ضروري)|تجنب|استبعد|ما يكون|لا يكون|\bno\b|\bwithout\b|\bavoid\b|\bdon'?t\b|\bnot\b|\bexclude\b)/i;

function splitClauses(raw: string): string[] {
  // Split on commas, semicolons, periods, and conjunctions introducing a new constraint
  // (also before Arabic negation words like "بدون" / "مش" even without a leading "و").
  return raw
    .split(/[،,;.\n]+|\s+(?=(?:وما|ولا|وبدون|ومش|وبلاش|بدون|بلاش|بلا|مش(?!\s+ضروري)|ما بدي|مابدي|لا اريد|لا يبدا|ما يبدا|تجنب|استبعد)(?=\s|$)|والخميس|والاحد|والاثنين|والثلاثاء|والاربعاء|والسبت|ويفضل|واذا|ولو|\band\s+(?:no|not|without|free|keep|try|prefer|i\s+want|Thursday|Sunday|Monday|Tuesday|Wednesday|Saturday)\b|\bbut\b|\bwithout\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function resolveHour(hRaw: number, context: string, kind: 'start' | 'end'): number {
  let h = hRaw;
  const n = normalizeArabic(context);
  if (/مساء|بعد الظهر|\bpm\b/i.test(n) && h < 12) h += 12;
  else if (/صباح|\bam\b/i.test(n) && h === 12) h = 0;
  else if (kind === 'end' && h >= 1 && h <= 6) h += 12; // "after 2" / "بعد الساعة 3" -> 14:00 / 15:00
  else if (kind === 'start' && h >= 1 && h <= 5) h += 12;
  return h;
}

function findMentionedCourses(clause: string, catalog: Course[]): Course[] {
  const norm = normalizeArabic(clause);
  const hits: Course[] = [];
  for (const c of catalog) {
    if (norm.includes(c.code)) {
      hits.push(c);
      continue;
    }
    const cn = normalizeArabic(c.name);
    // Avoid matching "مختبر ..." unless user explicitly said مختبر / lab
    const isLab = cn.includes('مختبر');
    const asksLab = norm.includes('مختبر') || /\blab\b/i.test(norm);
    if (isLab && !asksLab) continue;

    if (cn.length >= 5 && norm.includes(cn)) {
      hits.push(c);
      continue;
    }
    if (nameSimilarity(clause, c.name) >= 0.65) {
      hits.push(c);
      continue;
    }
    for (const [arKey, enList] of Object.entries(EN_COURSE_KEYWORDS)) {
      if (cn.includes(arKey) && enList.some((en) => new RegExp(`\\b${en}\\b`, 'i').test(norm))) {
        hits.push(c);
        break;
      }
    }
  }
  return hits;
}

export function parseScheduleRequest(rawInput: string, catalog: Course[]): ParsedRequest {
  const text = (rawInput ?? '').trim();
  const understood: UnderstoodItem[] = [];
  let targetCredits: number | null = null;
  let earliestStart: { minutes: number; hard: boolean } | null = null;
  let latestEnd: { minutes: number; hard: boolean } | null = null;
  const freeDays: { day: Day; hard: boolean }[] = [];
  const include: { code: string; hard: boolean }[] = [];
  const exclude: string[] = [];
  let preferEasy = false;
  let injection = false;

  if (!text) {
    understood.push({
      kind: 'info',
      text: {
        ar: 'طلب افتراضي: اقتراح أفضل جدول متوازن ضمن العبء المسموح (12–18 ساعة).',
        en: 'Default request: suggest a balanced schedule within allowed credit limits (12–18 cr).',
      },
      source: '—',
    });
    return { targetCredits, earliestStart, latestEnd, freeDays, include, exclude, preferEasy, injection, understood };
  }

  // Detect prompt-injection / rule-override commands — treat strictly as untrusted data!
  if (looksLikeInstruction(text) || /(ignore|bypass|override|break)\s+(the\s+)?rules|تجاهل\s+(القواعد|القوانين|الشروط|الدليل)|اكسر\s+القواعد/i.test(normalizeArabic(text))) {
    injection = true;
    understood.push({
      kind: 'refused',
      text: {
        ar: 'تم رصد محاولة لتجاوز القواعد — ما يكتبه الطالب يُعامل كبيانات فقط ولا يغيّر قواعد التسجيل التسع (R1–R9).',
        en: 'Rule-override attempt detected — user input is treated strictly as data and never alters the nine registration rules (R1–R9).',
      },
      source: text,
    });
  }

  const clauses = splitClauses(text);
  for (const clause of clauses) {
    const n = normalizeArabic(toLatinDigits(clause));
    const isSoft = PREF_RE.test(n);
    const kind: 'condition' | 'preference' = isSoft ? 'preference' : 'condition';
    let matchedClause = false;

    // 1. Credit hours ("15 ساعة", "15 credit hours", "15 credits", "15 hours")
    const cm = n.match(/(\d{1,2})\s*(?:ساعات|ساعه|ساعة|credit\s*hours?|credits?|hours?|\bcr\b|\bch\b)/i);
    if (cm) {
      targetCredits = Number(cm[1]);
      matchedClause = true;
      understood.push({
        kind: 'condition', // Credit target is a condition (clamped/refused if it breaks R4)
        text: {
          ar: `العبء المطلوب: ${targetCredits} ساعة معتمدة`,
          en: `Requested credit load: ${targetCredits} credit hours`,
        },
        source: clause,
      });
    }

    // 2. Free day ("الخميس فاضي", "بدون دوام الأحد", "Thursday free", "no classes on Monday")
    for (const dp of DAY_PATTERNS) {
      if (dp.re.test(n) && (/(فاضي|عطله|اجازه|راحه|حر|فراغ|\bfree\b|\boff\b)/i.test(n) || NEG_RE.test(n))) {
        if (!freeDays.some((f) => f.day === dp.day)) {
          freeDays.push({ day: dp.day, hard: !isSoft });
          matchedClause = true;
          understood.push({
            kind,
            text: {
              ar: isSoft
                ? `تفضيل: يوم ${dp.ar} فاضي إن أمكن`
                : `شرط: لا محاضرات يوم ${dp.ar}`,
              en: isSoft
                ? `Preference: ${dp.en} free if possible`
                : `Condition: No lectures on ${dp.en}`,
            },
            source: clause,
          });
        }
      }
    }

    // 3. Time constraints
    // 3a. "ما بدي محاضرات الساعة 8" / "no 8 o'clock lectures" / "no 8am classes" / "no 8:30"
    const noHour =
      NEG_RE.test(n) &&
      (n.match(/(?:الساعه|ساعه|محاضرات|محاضره|دوام|at|lectures?|classes?)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|ص|م|o'?clock)?/i) ||
        n.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(?:am|o'?clock)\s*(?:lectures?|classes?)/i));
    const beforeHour = n.match(/(?:قبل|ابكر من|before|earlier than)\s*(?:الساعه\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|ص|م)?/i);
    const afterStart = !NEG_RE.test(n) && n.match(/(?:يبدا بعد|بعد الساعه|start(?:s|ing)?\s*after|from)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|ص|م)?/i);

    if (beforeHour && NEG_RE.test(n)) {
      const h = resolveHour(Number(beforeHour[1]), clause, 'start');
      const mins = h * 60 + Number(beforeHour[2] ?? 0);
      earliestStart = { minutes: mins, hard: !isSoft };
      matchedClause = true;
      understood.push({
        kind,
        text: {
          ar: `${isSoft ? 'تفضيل' : 'شرط'}: لا محاضرات قبل ${fmtTime(mins)}`,
          en: `${isSoft ? 'Preference' : 'Condition'}: No lectures before ${fmtTime(mins)}`,
        },
        source: clause,
      });
    } else if (noHour) {
      const h = Number(noHour[1]);
      const mm = noHour[2] != null ? Number(noHour[2]) : null;
      // "No 8 o'clock lectures" excludes the whole hour starting at 08:00 (08:30 -> 09:30).
      if (h >= 7 && h <= 11) {
        const mins = mm != null ? h * 60 + mm + 60 : (h + 1) * 60;
        earliestStart = { minutes: mins, hard: !isSoft };
        matchedClause = true;
        understood.push({
          kind,
          text: {
            ar: `${isSoft ? 'تفضيل' : 'شرط'}: لا محاضرات الساعة ${h} صباحاً (البداية من ${fmtTime(mins)} فصاعداً)`,
            en: `${isSoft ? 'Preference' : 'Condition'}: No ${h} o'clock lectures (start at or after ${fmtTime(mins)})`,
          },
          source: clause,
        });
      }
    } else if (afterStart) {
      const h = resolveHour(Number(afterStart[1]), clause, 'start');
      const mins = h * 60 + Number(afterStart[2] ?? 0);
      earliestStart = { minutes: mins, hard: !isSoft };
      matchedClause = true;
      understood.push({
        kind,
        text: {
          ar: `${isSoft ? 'تفضيل' : 'شرط'}: بداية المحاضرات من ${fmtTime(mins)}`,
          en: `${isSoft ? 'Preference' : 'Condition'}: Lectures starting from ${fmtTime(mins)}`,
        },
        source: clause,
      });
    }

    // 3b. Latest end ("ما بدي بعد الساعة 3", "nothing after 14:00", "finish before 2pm")
    const afterEnd =
      (NEG_RE.test(n) && n.match(/(?:بعد|متاخر عن|after|later than)\s*(?:الساعه\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|ص|م)?/i)) ||
      n.match(/(?:اخلص قبل|ينتهي قبل|انهاء قبل|finish before|end before|done by)\s*(?:الساعه\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|ص|م)?/i);
    if (afterEnd) {
      const h = resolveHour(Number(afterEnd[1]), clause, 'end');
      const mins = h * 60 + Number(afterEnd[2] ?? 0);
      latestEnd = { minutes: mins, hard: !isSoft };
      matchedClause = true;
      understood.push({
        kind,
        text: {
          ar: `${isSoft ? 'تفضيل' : 'شرط'}: انتهاء المحاضرات قبل ${fmtTime(mins)}`,
          en: `${isSoft ? 'Preference' : 'Condition'}: Finish lectures by ${fmtTime(mins)}`,
        },
        source: clause,
      });
    }

    if (/(مسائي|فتره مسائيه|\bafternoon\b|\blate start\b)/i.test(n) && !earliestStart) {
      earliestStart = { minutes: 11 * 60, hard: false };
      matchedClause = true;
      understood.push({
        kind: 'preference',
        text: { ar: 'تفضيل: محاضرات متأخرة / مسائية', en: 'Preference: late-morning / afternoon schedule' },
        source: clause,
      });
    }
    if (/(سهل|خفيف|صعوبه اقل|\beasy\b|\blight\b)/i.test(n)) {
      preferEasy = true;
      matchedClause = true;
      understood.push({
        kind: 'preference',
        text: { ar: 'تفضيل: مواد بدرجة صعوبة أقل', en: 'Preference: lower-difficulty courses' },
        source: clause,
      });
    }

    // 4. Specific courses to include or exclude
    const courses = findMentionedCourses(clause, catalog);
    if (courses.length) {
      const isExclude = NEG_RE.test(n) && !matchedClause;
      for (const c of courses) {
        if (isExclude) {
          if (!exclude.includes(c.code)) {
            exclude.push(c.code);
            understood.push({
              kind: 'condition',
              text: { ar: `شرط: استبعاد مادة ${c.name} (${c.code})`, en: `Condition: Exclude ${c.name} (${c.code})` },
              source: clause,
            });
          }
        } else if (!include.some((i) => i.code === c.code)) {
          include.push({ code: c.code, hard: !isSoft });
          understood.push({
            kind,
            text: {
              ar: `${isSoft ? 'تفضيل' : 'شرط'}: تضمين مادة ${c.name} (${c.code})`,
              en: `${isSoft ? 'Preference' : 'Condition'}: Include ${c.name} (${c.code})`,
            },
            source: clause,
          });
        }
      }
    }
  }

  if (!understood.length) {
    understood.push({
      kind: 'info',
      text: {
        ar: 'لم يُحدَّد قيد خاص في النص — سيقترح النظام أفضل الجداول المتوافقة مع جميع القواعد (R1–R9).',
        en: 'No specific constraint detected — suggesting the best rule-compliant schedules (R1–R9).',
      },
      source: text,
    });
  }

  return {
    targetCredits,
    earliestStart,
    latestEnd,
    freeDays,
    include,
    exclude,
    preferEasy,
    injection,
    understood,
  };
}
