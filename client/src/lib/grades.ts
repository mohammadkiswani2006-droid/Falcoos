// Grades, GPA and the student's academic record, following articles 6, 12, 14 and 15 of the guide.
import type { ConfirmedPlan, Course, Grade, PlanEntry } from './types';
import { normalizeArabic, round2 } from './text';

export const GRADE_POINTS: Record<string, number> = {
  A: 4.0, 'A-': 3.7, 'B+': 3.3, B: 3.0, 'B-': 2.7, 'C+': 2.3, C: 2.0, 'C-': 1.7, 'D+': 1.3, D: 1.0, F: 0,
};
const ORDER = ['F', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A'];

export const isLetter = (g: Grade | null | undefined): g is Grade => !!g && g in GRADE_POINTS;
export const isPassing = (g: Grade | null | undefined): boolean =>
  g === 'P' || g === 'EX' || (isLetter(g) && g !== 'F');
export const gradeAtLeast = (g: Grade | null | undefined, min: string) =>
  isLetter(g) && ORDER.indexOf(g) >= ORDER.indexOf(min);

export type GradeParse =
  | { kind: 'ok'; grade: Grade | null; previous?: Grade | null }
  | { kind: 'unknown'; raw: string } // looks like a grade but not on the guide's scale (e.g. A+)
  | { kind: 'compound'; raw: string; grade: Grade | null; previous?: Grade | null } // e.g. "تدرس/هـ"
  | { kind: 'unreadable'; raw: string };

const AR_LETTER: Record<string, string> = { ا: 'A', ب: 'B', ج: 'C', د: 'D', ه: 'F', هـ: 'F' };

function single(token: string): Grade | null | 'unknown' | 'bad' {
  const t = normalizeArabic(token).replace(/\s+/g, '').replace(/[*$#]+/g, '');
  if (!t) return null;
  if (/^(تدرس|قيدالدراسه|ip|inprogress)$/.test(t)) return 'IP';
  if (/^(ناجح|pass|p)$/.test(t)) return 'P';
  if (/^(معفي|exempt|ex)$/.test(t)) return 'EX';
  if (/^(منسحب|w)$/.test(t)) return 'W';
  if (/^(غيرمكتمل|i)$/.test(t)) return 'I';
  if (/^(راسب)$/.test(t)) return 'F';
  // Latin letters, either "B+" or reversed "+B" (RTL extraction)
  let letter = '';
  let sign = '';
  let m = t.match(/^([a-f])([+-]?)$/);
  if (m) [letter, sign] = [m[1].toUpperCase(), m[2]];
  else if ((m = t.match(/^([+-])([a-f])$/))) [letter, sign] = [m[2].toUpperCase(), m[1]];
  else if ((m = t.match(/^([ابجده])([+-]?)$/))) [letter, sign] = [AR_LETTER[m[1]], m[2]];
  else if ((m = t.match(/^([+-])([ابجده])$/))) [letter, sign] = [AR_LETTER[m[2]], m[1]];
  if (!letter) return 'bad';
  const g = letter + sign;
  if (g in GRADE_POINTS) return g as Grade;
  return 'unknown'; // A+, E, F-, D- ... not on the guide's scale (article 15)
}

/** Parses a grade cell. Never guesses: anything unclear is reported for a question. */
export function parseGrade(raw: string): GradeParse {
  const r = (raw ?? '').trim();
  if (!r) return { kind: 'ok', grade: null };
  if (r.includes('/')) {
    const parts = r.split('/').map((p) => single(p));
    if (parts.some((p) => p === 'bad' || p === 'unknown')) return { kind: 'unreadable', raw: r };
    const gs = parts as (Grade | null)[];
    if (gs.includes('IP')) {
      const prev = gs.find((g) => g && g !== 'IP') ?? null;
      return { kind: 'compound', raw: r, grade: 'IP', previous: prev };
    }
    if (gs.includes('EX')) {
      const prev = gs.find((g) => g && g !== 'EX') ?? null;
      return { kind: 'compound', raw: r, grade: 'EX', previous: prev };
    }
    return { kind: 'unreadable', raw: r };
  }
  const g = single(r);
  if (g === 'bad') return { kind: 'unreadable', raw: r };
  if (g === 'unknown') return { kind: 'unknown', raw: r };
  return { kind: 'ok', grade: g };
}

export interface CourseStatus {
  code: string;
  attempts: PlanEntry[];
  latest: Grade | null; // latest final grade (W/IP ignored)
  passed: boolean;
  inProgress: boolean;
  credits: number;
}

export interface StudentRecord {
  byCode: Map<string, CourseStatus>;
  gpa: number | null;
  gpaHours: number;
  completedHours: number;
  probation: boolean;
  planHours: number;
  remainingHours: number;
  inProgress: string[];
}

const termKey = (t: string) => {
  // "2024-1", "2024-S", "الأول 2022" → sortable
  const m = (t || '').match(/(\d{4})\s*[-/]?\s*(\d|s|S)?/);
  if (!m) return 0;
  const n = m[2] ? (m[2].toLowerCase() === 's' ? 3 : Number(m[2])) : 0;
  return Number(m[1]) * 10 + n;
};

/**
 * Article 12: when a course is repeated the LAST grade counts and its hours count once.
 * Article 15: F counts in the GPA; W, I and P do not. In-progress counts in neither.
 */
export function buildRecord(plan: ConfirmedPlan | null, catalog: Course[]): StudentRecord {
  const byCode = new Map<string, CourseStatus>();
  const credOf = (e: PlanEntry) => e.credits ?? catalog.find((c) => c.code === e.code)?.credits ?? 0;
  for (const e of plan?.entries ?? []) {
    if (!e.code || (!e.grade && !e.previousGrade)) continue;
    const s = byCode.get(e.code) ?? { code: e.code, attempts: [], latest: null, passed: false, inProgress: false, credits: credOf(e) };
    s.attempts.push(e);
    byCode.set(e.code, s);
  }
  let q = 0;
  let gpaHours = 0;
  let completed = 0;
  for (const s of byCode.values()) {
    const sorted = [...s.attempts].sort((a, b) => termKey(a.term) - termKey(b.term));
    const finals: Grade[] = [];
    for (const a of sorted) {
      if (a.previousGrade && a.previousGrade !== 'W') finals.push(a.previousGrade);
      if (a.grade && a.grade !== 'IP' && a.grade !== 'W') finals.push(a.grade);
      if (a.grade === 'IP') s.inProgress = true;
    }
    s.latest = finals.length ? finals[finals.length - 1] : null;
    s.passed = isPassing(s.latest);
    if (isLetter(s.latest)) {
      q += GRADE_POINTS[s.latest] * s.credits;
      gpaHours += s.credits;
    }
    if (s.passed) completed += s.credits;
  }
  const gpa = gpaHours ? round2(q / gpaHours) : null;
  const planHours = plan?.planHours ?? 132;
  return {
    byCode,
    gpa,
    gpaHours,
    completedHours: completed,
    probation: gpa != null && gpa < 2.0,
    planHours,
    remainingHours: Math.max(0, planHours - completed),
    inProgress: [...byCode.values()].filter((s) => s.inProgress).map((s) => s.code),
  };
}

/** Exact GPA (unrounded) — for comparing with the printed value. */
export function exactGpa(plan: ConfirmedPlan, catalog: Course[]): number | null {
  const r = buildRecord(plan, catalog);
  return r.gpa;
}
