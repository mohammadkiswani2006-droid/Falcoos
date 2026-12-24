import type { Bi } from './types';

export type Lang = 'ar' | 'en';

export const pick = (bi: Bi, lang: Lang): string => (lang === 'ar' ? bi.ar : bi.en);
