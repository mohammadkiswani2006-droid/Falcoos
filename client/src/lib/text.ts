// Text helpers: Arabic normalisation, digits, fuzzy matching, time.

export function toLatinDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',');
}

/** Normalises Arabic spelling variants so "الإنذار" == "الانذار" and "مادة" == "ماده". */
export function normalizeArabic(s: string): string {
  return toLatinDigits((s ?? '').normalize('NFKC'))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u200c-\u200f\u202a-\u202e]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

const AR_PREFIXES = ['وبال', 'وال', 'بال', 'كال', 'فال', 'لل', 'ال', 'و', 'ب', 'ل', 'ف'];
const AR_SUFFIXES = ['ات', 'ين', 'ون', 'يه', 'ه'];

/** Very light stemmer used for keyword search (not linguistics, just recall). */
export function stem(word: string): string {
  let w = word;
  for (const p of AR_PREFIXES) {
    if (w.startsWith(p) && w.length - p.length >= 3) {
      w = w.slice(p.length);
      break;
    }
  }
  for (const s of AR_SUFFIXES) {
    if (w.endsWith(s) && w.length - s.length >= 3) {
      w = w.slice(0, -s.length);
      break;
    }
  }
  if (/^[a-z]+$/.test(w)) {
    if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
    else if (w.endsWith('es') && w.length > 4) w = w.slice(0, -2);
    else if (w.endsWith('s') && w.length > 3) w = w.slice(0, -1);
  }
  return w;
}

export function tokens(s: string): string[] {
  return normalizeArabic(s)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

const NAME_STOP = new Set(['في', 'و', 'من', 'الى', 'على', 'مقدمه', 'مبادي', 'اساسيات', 'مختبر']);

/** Similarity of two course names, 0..1 (token Jaccard over normalised stems). */
export function nameSimilarity(a: string, b: string): number {
  const ta = new Set(tokens(a).map(stem).filter((t) => !NAME_STOP.has(t)));
  const tb = new Set(tokens(b).map(stem).filter((t) => !NAME_STOP.has(t)));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  ta.forEach((t) => tb.has(t) && inter++);
  return inter / (ta.size + tb.size - inter);
}

export function parseTime(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = toLatinDigits(String(s)).trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm|ص|م)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toLowerCase();
  if ((ap === 'pm' || ap === 'م') && h < 12) h += 12;
  if ((ap === 'am' || ap === 'ص') && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function fmtTime(m: number | null): string {
  if (m == null) return '—';
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Deterministic short hash (FNV-1a) for ids / pseudonyms. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
