// Bilingual dictionary (Arabic RTL primary + English LTR toggle).
import type { Bi } from './types';

export type Lang = 'ar' | 'en';

export const pick = (bi: Bi, lang: Lang): string => (lang === 'ar' ? bi.ar : bi.en);

export const UI_TEXT = {
  appName: { ar: 'فالكوس · المرشد الذكي للتسجيل', en: 'Falcoos · Smart Registration Advisor' },
  university: { ar: 'جامعة نورثفيلد (مؤسسة افتراضية)', en: 'Northfield University (Fictional)' },
  advisoryBanner: {
    ar: 'أداة استشارية فقط: النظام يقترح الجداول ويشرح القواعد بمصادرها، ولا يقوم بتسجيل الطالب فعلياً (المادة 19).',
    en: 'Advisory only: suggests schedules and cites the registration guide; never registers you in a course (Article 19).',
  },
  nav: {
    admin: { ar: '1. بيانات التسجيل', en: '1. Upload Data' },
    plan: { ar: '2. الخطة الدراسية', en: '2. Study Plan' },
    eligible: { ar: '3. ماذا أستطيع تسجيله؟', en: '3. What Can I Take?' },
    schedule: { ar: '4. ابْنِ جدولي', en: '4. Build Schedule' },
    qa: { ar: 'اسأل الدليل', en: 'Ask the Guide' },
    whatif: { ar: 'ماذا لو؟', en: 'What If?' },
    union: { ar: 'مرشد الاتحاد', en: 'Union Advisor' },
  },
  roles: {
    studentA: { ar: 'طالب (أ) — جلسة 1', en: 'Student A — Session 1' },
    studentB: { ar: 'طالب (ب) — جلسة 2', en: 'Student B — Session 2' },
    admin: { ar: 'مسؤول التسجيل', en: 'Registration Admin' },
    advisor: { ar: 'مرشد اتحاد الطلبة', en: 'Union Advisor' },
  },
} as const;
