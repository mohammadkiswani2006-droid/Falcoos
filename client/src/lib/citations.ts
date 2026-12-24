// Maps each rule to the article of the guide that states it, and pulls the exact sentence from the
// LOADED guide (never from hard-coded text) so every quote is word-for-word.
import type { Citation, GuideArticle, RuleCode } from './types';
import { normalizeArabic } from './text';

interface Ref {
  article: number;
  contains?: string; // normalised substring to pick the right sentence
}

export const RULE_REFS: Record<string, Ref[]> = {
  R1: [{ article: 6, contains: 'لا يجوز للطالب تسجيل ماده قبل' }, { article: 6, contains: 'تقدير d' }, { article: 6, contains: 'f' }],
  R2: [{ article: 7, contains: 'يجب تسجيل المتطلب المتزامن' }],
  R3: [{ article: 9, contains: 'بدقيقه' }, { article: 9 }],
  R4_MIN: [{ article: 3, contains: 'لا يجوز ان يقل' }],
  R4_GRAD: [{ article: 3, contains: 'المتوقع تخرجه' }],
  R4_MAX: [{ article: 4, contains: 'الحد الاعلى' }],
  R4_OVER: [{ article: 4, contains: 'الا بموافقه المرشد' }],
  R4_ABS: [{ article: 4, contains: '21' }],
  R4_PROB: [{ article: 5, contains: '12 ساعه معتمده كحد اقصي' }, { article: 5, contains: 'لا يجوز للطالب الموضوع' }],
  R5: [{ article: 10, contains: 'اكتملت سعتها' }],
  R6: [{ article: 8, contains: 'غير مطروحه' }],
  R7: [{ article: 12, contains: 'لا يجوز للطالب اعاده' }],
  R7_RETAKE: [{ article: 12, contains: 'اقل من c' }],
  R8: [{ article: 10, contains: 'اكثر من شعبه' }],
  R9: [{ article: 11, contains: 'اكثر من مادتين' }],
  R9_PROB: [{ article: 11, contains: 'الانذار' }],
  REPEAT_GPA: [{ article: 12, contains: 'العلامه الاخيره' }],
  PROBATION: [{ article: 5, contains: 'يوضع الطالب' }],
  ADVISOR: [{ article: 18, contains: 'تلزم موافقه' }],
  ADVISOR_OPTIONAL: [{ article: 18, contains: 'اختياريه' }],
  ADVISORY_ONLY: [{ article: 19, contains: 'لا تعد اقتراحات' }],
  NO_ANSWER: [{ article: 19, contains: 'اذا لم يجد' }],
  GPA_SCALE: [{ article: 15, contains: 'a = 4' }],
  GPA_EXCLUDES: [{ article: 15, contains: 'w' }],
  GRADUATION: [{ article: 17, contains: '132' }],
  INCOMPLETE: [{ article: 14, contains: 'لا تدخل' }],
  PRIVACY: [{ article: 20, contains: 'يحجب' }],
};

export function cite(guide: GuideArticle[], key: RuleCode | keyof typeof RULE_REFS | string): Citation | null {
  const refs = RULE_REFS[key];
  if (!refs) return null;
  for (const ref of refs) {
    const art = guide.find((a) => a.number === ref.article);
    if (!art) continue;
    const sentence = ref.contains
      ? art.sentences.find((s) => normalizeArabic(s).includes(normalizeArabic(ref.contains!)))
      : art.sentences[0];
    if (sentence) return { article: art.number, page: art.page, title: art.title, quote: sentence };
  }
  // Article missing in the uploaded guide: say so, never invent a quote.
  const first = refs[0];
  const art = guide.find((a) => a.number === first.article);
  return art ? { article: art.number, page: art.page, title: art.title, quote: null } : null;
}

export const RULE_LABELS: Record<RuleCode, { ar: string; en: string; article: string }> = {
  R1: { ar: 'المتطلب السابق ناجح بتقدير D أو أعلى', en: 'Prerequisite passed with D or higher', article: '6' },
  R2: { ar: 'المتطلب المتزامن ناجح أو في الجدول نفسه', en: 'Corequisite passed or in the same schedule', article: '7' },
  R3: { ar: 'لا تعارض بين المحاضرات ولو بدقيقة', en: 'No overlapping lectures, not even by a minute', article: '9' },
  R4: { ar: 'العبء بين 12 و18 ساعة (12 كحد أقصى تحت الإنذار)', en: '12–18 credit hours (max 12 on probation)', article: '3، 4، 5' },
  R5: { ar: 'في الشعبة مقعد شاغر', en: 'Section has a free seat', article: '10' },
  R6: { ar: 'المادة مطروحة هذا الفصل', en: 'Course offered this term', article: '8' },
  R7: { ar: 'لا إعادة لمادة ناجحة بـ C أو أعلى', en: 'No repeating a course passed with C or higher', article: '12' },
  R8: { ar: 'شعبة واحدة لكل مادة', en: 'One section per course', article: '10' },
  R9: { ar: 'مادتان صعبتان كحد أقصى (واحدة تحت الإنذار)', en: 'At most two hard courses (one on probation)', article: '11' },
};
