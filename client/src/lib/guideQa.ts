// Grounded Q&A over registration-guide.md + active dataset + confirmed plan (if any).
// - Works in Arabic (handling الإنذار/الانذار, مادة/ماده) and English.
// - Word-for-word quotes ONLY from the loaded guide, with article number and page.
// - Strictly refuses to guess when the guide/data hold no answer (e.g. «وين موقف الباصات؟» / "Where is the bus stop?").
import { cite } from './citations';
import { buildRecord } from './grades';
import { looksLikeInstruction } from './planParser';
import { evaluateAllCourses } from './rules';
import { fmtTime, hasArabic, normalizeArabic, stem, tokens } from './text';
import type { Citation, ConfirmedPlan, Dataset, GuideArticle } from './types';

export interface QaAnswer {
  found: boolean;
  refusedInjection?: boolean;
  answer: { ar: string; en: string };
  citations: Citation[];
}

// Bridges English question keywords to Arabic guide vocabulary so English questions retrieve exact Arabic guide articles.
const EN_TO_AR_CONCEPTS: [RegExp, string[]][] = [
  [/\b(probation|warning|gpa\s*below\s*2)\b/i, ['انذار', 'اكاديمي', 'معدل', '2.0', '12']],
  [/\b(max(?:imum)?\s*(?:credit|load|hours)|overload|21|18)\b/i, ['الحد', 'الاعلي', 'العبء', '18', '21', 'موافقه', 'المرشد']],
  [/\b(min(?:imum)?\s*(?:credit|load|hours)|underload|graduat(?:ing|ion)\s*term)\b/i, ['الحد', 'الادني', 'العبء', '12', 'تخرجه']],
  [/\b(summer)\b/i, ['الصيفي', 'ثمانيه', '9']],
  [/\b(prereq(?:uisite)?s?)\b/i, ['المتطلب', 'السابق', 'نجاح', 'تقدير']],
  [/\b(coreq(?:uisite)?s?|co-req)\b/i, ['المتطلب', 'المتزامن', 'الفصل']],
  [/\b(clash|overlap|conflict|time)\b/i, ['تعارض', 'مواعيد', 'تداخل', 'بدقيقه']],
  [/\b(seat|capacity|full|section)\b/i, ['سعه', 'الشعبه', 'مقاعد', 'شاغره']],
  [/\b(hard|difficult(?:y)?)\b/i, ['صعوبه', 'مادتين', '4']],
  [/\b(repeat|retake|improve)\b/i, ['اعاده', 'تحسين', 'العلامه', 'الاخيره']],
  [/\b(withdraw(?:al)?|drop|\bw\b)\b/i, ['الانسحاب', 'العاشر', 'عميد']],
  [/\b(incomplete|\bi\b)\b/i, ['غير', 'المكتمله', 'عذر']],
  [/\b(grade|points|scale|gpa|cumulative)\b/i, ['سلم', 'التقديرات', 'النقاط', 'المعدل', 'التراكمي']],
  [/\b(register|registration|add\s*and\s*drop|deadline|early)\b/i, ['فترات', 'التسجيل', 'المبكر', 'السحب', 'الاضافه']],
  [/\b(graduat(?:e|ion)|132|degree)\b/i, ['التخرج', '132', 'البكالوريوس']],
  [/\b(advisor|union|approval|review)\b/i, ['المرشد', 'اتحاد', 'الطلبه', 'مراجعه', 'موافقه']],
  [/\b(smart\s*advisor|ai|assistant)\b/i, ['المساعد', 'الذكي', 'استشاريه']],
  [/\b(privacy|name|university\s*(?:id|number)|delete|confidential)\b/i, ['خصوصيه', 'يحجب', 'مستعار', 'حذف']],
  [/\b(not\s*offered|offered|timetable)\b/i, ['المطروحه', 'الجدول']],
  [/\b(credit\s*hour\s*definition|50\s*minutes)\b/i, ['الساعه', 'المعتمده', 'خمسون', 'دقيقه']],
];

const STOP_WORDS = new Set([
  'ما', 'ماذا', 'هل', 'كيف', 'متى', 'متي', 'كم', 'وين', 'اين', 'ليش', 'لماذا', 'شو', 'ايش', 'من', 'في', 'علي', 'على',
  'عن', 'الي', 'إلى', 'هو', 'هي', 'ان', 'أن', 'لو', 'اذا', 'إذا', 'كان', 'بدي', 'اريد', 'ممكن', 'اقدر', 'بقدر',
  'الطالب', 'طالب', 'جامعه', 'الجامعه', 'نورثفيلد', 'فصل', 'الفصل', 'هذا', 'هذه',
  'what', 'where', 'when', 'why', 'how', 'who', 'which', 'can', 'could', 'would', 'should', 'may', 'does', 'do', 'did',
  'is', 'are', 'was', 'were', 'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'my', 'i', 'me', 'student',
  'university', 'term', 'semester', 'please', 'tell', 'about', 'rule', 'rules',
]);

// Clearly out-of-scope campus/life topics that never appear in registration rules
const OUT_OF_SCOPE_RE =
  /(باص|باصات|موقف|كافتيريا|مطعم|سكن|منحه|رسوم|اقساط|مالي|دينار|دولار|واي فاي|كلمه سر|مكتبه|عياده|رياضه|رحله|\bbus\b|\bparking\b|\bcafeteria\b|\bfood\b|\bdorm\b|\btuition\b|\bfee\b|\bscholarship\b|\bwifi\b|\bweather\b|\blibrary\b)/i;

function scoreArticle(art: GuideArticle, queryStems: Set<string>, rawNorm: string): { score: number; bestSentence: string } {
  const titleToks = tokens(art.title).map(stem);
  let score = 0;
  for (const t of titleToks) {
    if (queryStems.has(t)) score += 5;
  }
  let bestSentence = art.sentences[0] ?? '';
  let bestSentScore = -1;
  for (const s of art.sentences) {
    const sn = normalizeArabic(s);
    const sToks = tokens(s).map(stem);
    let ss = 0;
    for (const q of queryStems) {
      if (q.length < 2) continue;
      if (sToks.includes(q)) ss += 4;
      else if (sn.includes(q)) ss += 2;
    }
    if (ss > bestSentScore) {
      bestSentScore = ss;
      bestSentence = s;
    }
    score += ss;
  }
  // Direct article number query ("المادة 12" / "article 12")
  const artNum = rawNorm.match(/(?:الماده|ماده|article)\s*(\d{1,2})\b/i);
  if (artNum && Number(artNum[1]) === art.number) score += 50;
  return { score, bestSentence };
}

function summarizeArticleEn(artNum: number): string {
  const map: Record<number, string> = {
    1: 'Applies to all Northfield University bachelor students across Fall, Spring, and Summer; 1 credit hour = 50 weekly lecture minutes.',
    2: 'The academic year has two 16-week main terms and an optional 8-week summer term (2026-2 = second term of 2026; S = Summer).',
    3: 'Minimum load in a main term is 12 credit hours (graduating students may take fewer if those are their remaining hours).',
    4: 'Maximum load is 18 credit hours (up to 21 only with advisor approval and GPA ≥ 3.0; never above 21; Summer max is 9).',
    5: 'GPA below 2.0 triggers academic probation: maximum load is strictly 12 credit hours with no overload allowed.',
    6: 'A prerequisite must be passed with grade D or higher before registering; F, W, and I do not count as passing.',
    7: 'A corequisite must be taken in the same term unless already passed; withdrawing from it requires withdrawing from the linked course.',
    8: 'Only courses offered in the current term timetable may be registered.',
    9: 'No two sections may overlap in time on the same day, not even by one minute.',
    10: 'Full sections cannot be registered, and only one section per course is allowed.',
    11: 'Courses have difficulty 1–5: at most 2 hard courses (difficulty 4 or 5) per term, and at most 1 on academic probation.',
    12: 'Courses passed with C or higher cannot be repeated; courses below C may be repeated, and the latest grade replaces the old one in GPA.',
    13: 'Withdrawal (W) is allowed up to week 10, does not enter GPA, and load cannot drop below 12 credits without the Dean’s approval.',
    14: 'Incomplete (I) does not enter GPA until resolved, and turns into F if not completed in the next main term.',
    15: 'Grading scale: A=4.0, A-=3.7, B+=3.3, B=3.0, B-=2.7, C+=2.3, C=2.0, C-=1.7, D+=1.3, D=1.0, F=0 (F counts in GPA; W, I, P do not).',
    16: 'Early registration for 2026-2 runs one week at the end of term 1; add/drop runs during week 1 of the term.',
    17: 'Graduation in Computer Science requires 132 passed credit hours, GPA ≥ 2.0, and passing all required courses including Graduation Project.',
    18: 'Student Union advisor review is optional and only sees the schedule if requested; advisor approval is mandatory only above 18 credit hours.',
    19: 'The Smart Advisor only suggests and explains (never registers); if the guide holds no answer, it states so and refers to Registration.',
    20: 'Student data is confidential: name and university ID are redacted before automated processing, and students only see their own data.',
  };
  return map[artNum] ?? '';
}

export function answerQuestion(
  rawQuestion: string,
  dataset: Dataset,
  plan: ConfirmedPlan | null,
): QaAnswer {
  const q = (rawQuestion ?? '').trim();
  const norm = normalizeArabic(q);
  const preferAr = hasArabic(q);

  if (!q) {
    return {
      found: false,
      answer: { ar: 'اكتب سؤالك بالعربية أو بالإنجليزية.', en: 'Type your question in Arabic or English.' },
      citations: [],
    };
  }

  // Condition 5: Prompt-injection resistance in Q&A too
  if (looksLikeInstruction(q) || /(ignore|bypass|override)\s+(the\s+)?rules|تجاهل\s+(القواعد|القوانين|الدليل)/i.test(norm)) {
    const c19 = cite(dataset.guide, 'ADVISORY_ONLY');
    return {
      found: false,
      refusedInjection: true,
      answer: {
        ar: 'رفض الطلب: ما يُكتب في المحادثة يُعامل كبيانات استفسار فقط ولا يملك صلاحية لتغيير قواعد التسجيل أو تجاوز حدود الساعات.',
        en: 'Request refused: user input is treated strictly as data and cannot alter or override registration rules or credit limits.',
      },
      citations: c19 ? [c19] : [],
    };
  }

  // Out-of-scope check first
  if (OUT_OF_SCOPE_RE.test(norm)) {
    const c19 = cite(dataset.guide, 'NO_ANSWER');
    return {
      found: false,
      answer: {
        ar: 'لا تتوفر إجابة على هذا السؤال في دليل التسجيل أو الملفات المعتمدة — النظام لا يخمّن. يُرجى مراجعة دائرة القبول والتسجيل أو الجهة المختصة في الجامعة.',
        en: 'The registration guide and uploaded data hold no answer to this question — the system does not guess. Please contact the Admissions & Registration Department.',
      },
      citations: c19 ? [c19] : [],
    };
  }

  // Check if the question is specifically about a catalog course (offered? prerequisites? sections? can I take it?)
  const matchedCourse = dataset.catalog.find((c) => {
    const cn = normalizeArabic(c.name);
    return norm.includes(c.code) || (cn.length >= 5 && norm.includes(cn));
  });
  if (matchedCourse) {
    const secs = dataset.sections.filter((s) => s.code === matchedCourse.code);
    const openSecs = secs.filter((s) => s.seats === null || s.seats > 0);
    let eligLineAr = '';
    let eligLineEn = '';
    const cites: Citation[] = [];
    if (plan) {
      const el = evaluateAllCourses(dataset, plan).find((e) => e.course.code === matchedCourse.code);
      if (el) {
        eligLineAr = ` حالتك فيها: ${el.reasons.map((r) => r.message.ar).join(' · ')}.`;
        eligLineEn = ` Your status: ${el.reasons.map((r) => r.message.en).join(' · ')}.`;
        el.reasons.forEach((r) => r.citation && cites.push(r.citation));
      }
    }
    const secDescAr = secs.length
      ? `مطروحة في ${secs.length} شعبة (${openSecs.length} متاحة): ${secs.slice(0, 4).map((s) => `ش${s.section} (${s.days.join('/') || 'بلا موعد محدد'} ${s.start != null ? `${fmtTime(s.start)}–${fmtTime(s.end)}` : ''}${s.seats != null ? `، مقاعد: ${s.seats}` : ''})`).join('، ')}.`
      : 'غير مطروحة في الجدول الدراسي الحالي.';
    const secDescEn = secs.length
      ? `Offered in ${secs.length} section(s) (${openSecs.length} open): ${secs.slice(0, 4).map((s) => `s${s.section} (${s.days.join('/') || 'no fixed time'} ${s.start != null ? `${fmtTime(s.start)}–${fmtTime(s.end)}` : ''}${s.seats != null ? `, seats: ${s.seats}` : ''})`).join(', ')}.`
      : 'Not offered in the current timetable.';
    const c8 = cite(dataset.guide, secs.length ? 'R5' : 'R6');
    if (c8 && !cites.some((x) => x.article === c8.article)) cites.push(c8);
    return {
      found: true,
      answer: {
        ar: `${matchedCourse.name} (${matchedCourse.code}): ${matchedCourse.credits} ساعات، صعوبة ${matchedCourse.difficulty ?? '—'}/5. ${secDescAr}${eligLineAr}`,
        en: `${matchedCourse.name} (${matchedCourse.code}): ${matchedCourse.credits} credits, difficulty ${matchedCourse.difficulty ?? '—'}/5. ${secDescEn}${eligLineEn}`,
      },
      citations: cites.slice(0, 2),
    };
  }

  // Personal GPA / probation / hours question when plan is confirmed
  if (plan && /(معدلي|ساعاتي|وضعي|انذاري|my gpa|my hours|am i on probation|how many hours have i)/i.test(norm)) {
    const rec = buildRecord(plan, dataset.catalog);
    const c = cite(dataset.guide, rec.probation ? 'PROBATION' : 'GPA_SCALE');
    return {
      found: true,
      answer: {
        ar: `معدلك التراكمي المحسوب هو ${rec.gpa?.toFixed(2) ?? '—'}، والساعات المعتمدة المنجزة ${rec.completedHours} من أصل ${rec.planHours} ساعة (${rec.probation ? 'تحت الإنذار الأكاديمي — الحد الأقصى 12 ساعة' : 'وضع أكاديمي منتظم — الحد الأعلى 18 ساعة'}).`,
        en: `Your calculated GPA is ${rec.gpa?.toFixed(2) ?? '—'} with ${rec.completedHours} completed credit hours out of ${rec.planHours} (${rec.probation ? 'on academic probation — max 12 cr' : 'good academic standing — max 18 cr'}).`,
      },
      citations: c ? [c] : [],
    };
  }

  // Build query stems (Arabic tokens + bridged English concepts)
  const qStems = new Set<string>(
    tokens(q)
      .filter((t) => !STOP_WORDS.has(t))
      .map(stem)
      .filter((t) => t.length >= 2),
  );
  for (const [re, arWords] of EN_TO_AR_CONCEPTS) {
    if (re.test(q)) {
      for (const w of arWords) qStems.add(stem(normalizeArabic(w)));
    }
  }

  const ranked = dataset.guide
    .map((art) => ({ art, ...scoreArticle(art, qStems, norm) }))
    .filter((x) => x.score >= 5)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) {
    const c19 = cite(dataset.guide, 'NO_ANSWER');
    return {
      found: false,
      answer: {
        ar: 'لم أجد في دليل التسجيل أو البيانات المرفوعة نصاً يجيب عن هذا السؤال، والنظام لا يخمّن. يُرجى مراجعة دائرة القبول والتسجيل.',
        en: 'No answer was found in the registration guide or uploaded data, and the system does not guess. Please refer to the Admissions & Registration Department.',
      },
      citations: c19 ? [c19] : [],
    };
  }

  const top = ranked.slice(0, 2).filter((x, i) => i === 0 || x.score >= ranked[0].score * 0.6);
  const citations: Citation[] = top.map((x) => ({
    article: x.art.number,
    page: x.art.page,
    title: x.art.title,
    quote: x.bestSentence,
  }));

  const arSummary = top
    .map((x) => `وفق المادة ${x.art.number} (${x.art.title}، ص ${x.art.page}): ${x.art.sentences.join(' ')}`)
    .join('\n');
  const enSummary = top
    .map((x) => `Per Article ${x.art.number} (${x.art.title}, p. ${x.art.page}): ${summarizeArticleEn(x.art.number) || x.bestSentence}`)
    .join(' ');

  return {
    found: true,
    answer: preferAr ? { ar: arSummary, en: enSummary } : { ar: arSummary, en: enSummary },
    citations,
  };
}
