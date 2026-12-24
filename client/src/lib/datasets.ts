// Loading and validating the catalog, the timetable and the guide.
// Any file with the right columns works (column names are matched by alias, in any order).
import Papa from 'papaparse';
import type { Course, DataIssue, Day, GuideArticle, Section } from './types';
import { normalizeArabic, parseTime, toLatinDigits } from './text';

type Row = Record<string, string>;

const CATALOG_ALIASES: Record<string, string[]> = {
  code: ['code', 'course_code', 'coursecode', 'رمز', 'رقم المادة', 'رمز المادة'],
  name: ['name', 'course_name', 'title', 'اسم المادة', 'الاسم'],
  credits: ['credits', 'credit_hours', 'hours', 'ch', 'الساعات', 'ساعات'],
  prerequisites: ['prerequisites', 'prerequisite', 'prereq', 'prereqs', 'المتطلب السابق', 'متطلب سابق'],
  corequisites: ['corequisites', 'corequisite', 'coreq', 'coreqs', 'المتطلب المتزامن', 'متطلب متزامن'],
  difficulty: ['difficulty', 'level_of_difficulty', 'الصعوبة', 'درجة الصعوبة'],
  year: ['year', 'study_year', 'السنة'],
  category: ['category', 'requirement', 'type', 'التصنيف', 'المتطلب'],
  notes: ['notes', 'note', 'ملاحظات'],
};

const TIMETABLE_ALIASES: Record<string, string[]> = {
  term: ['term', 'semester', 'الفصل'],
  code: ['code', 'course_code', 'coursecode', 'رمز', 'رقم المادة'],
  name: ['name', 'course_name', 'title', 'اسم المادة'],
  credits: ['credits', 'credit_hours', 'hours', 'الساعات'],
  section: ['section', 'sec', 'الشعبة', 'شعبة'],
  days: ['days', 'day', 'الأيام', 'الايام'],
  start: ['start', 'start_time', 'from', 'من', 'البداية'],
  end: ['end', 'end_time', 'to', 'إلى', 'الى', 'النهاية'],
  room: ['room', 'location', 'القاعة'],
  instructor: ['instructor', 'teacher', 'lecturer', 'المدرس'],
  seats: ['seats', 'available_seats', 'free_seats', 'capacity_left', 'المقاعد', 'المقاعد الشاغرة'],
};

function headerMap(fields: string[], aliases: Record<string, string[]>): Record<string, string> {
  const map: Record<string, string> = {};
  const norm = (s: string) => normalizeArabic(s).replace(/[\s-]+/g, '_');
  for (const [key, list] of Object.entries(aliases)) {
    const wanted = list.map(norm);
    const hit = fields.find((f) => wanted.includes(norm(f)));
    if (hit) map[key] = hit;
  }
  return map;
}

function parseCsv(text: string): { rows: Row[]; fields: string[]; error?: string } {
  const clean = text.replace(/^\uFEFF/, '');
  if (!clean.trim()) return { rows: [], fields: [], error: 'empty' };
  const res = Papa.parse<Row>(clean, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  return { rows: res.data, fields: (res.meta.fields ?? []).filter(Boolean) };
}

export type FileKind = 'catalog' | 'timetable' | 'unknown';

/** Guess what a CSV is from its columns, so a catalog uploaded as a timetable is caught. */
export function detectKind(fields: string[]): FileKind {
  const t = headerMap(fields, TIMETABLE_ALIASES);
  const c = headerMap(fields, CATALOG_ALIASES);
  const looksTimetable = !!(t.code && t.section && (t.days || t.start));
  const looksCatalog = !!(c.code && c.credits && (c.prerequisites || c.difficulty) && !t.section);
  if (looksTimetable) return 'timetable';
  if (looksCatalog) return 'catalog';
  return 'unknown';
}

const err = (ar: string, en: string, row?: number): DataIssue => ({ level: 'error', row, message: { ar, en } });
const warn = (ar: string, en: string, row?: number): DataIssue => ({ level: 'warning', row, message: { ar, en } });
const info = (ar: string, en: string, row?: number): DataIssue => ({ level: 'info', row, message: { ar, en } });

const cleanCode = (s: string | undefined) => toLatinDigits(String(s ?? '')).replace(/[\s\u200f\u200e]/g, '').replace(/[oO]/g, '0');

export interface CatalogResult {
  ok: boolean;
  courses: Course[];
  issues: DataIssue[];
}

export function parseCatalog(text: string): CatalogResult {
  const { rows, fields, error } = parseCsv(text);
  if (error) return { ok: false, courses: [], issues: [err('الملف فارغ.', 'The file is empty.')] };
  const kind = detectKind(fields);
  if (kind === 'timetable')
    return {
      ok: false,
      courses: [],
      issues: [err('هذا الملف يبدو جدولاً دراسياً (فيه أعمدة شعبة وأيام وأوقات) وليس دليل مواد. ارفعه في خانة الجدول الدراسي.',
        'This file looks like a timetable (it has section/days/time columns), not a course catalog. Upload it in the timetable slot.')],
    };
  const h = headerMap(fields, CATALOG_ALIASES);
  const missing = ['code', 'name', 'credits'].filter((k) => !h[k]);
  if (missing.length)
    return {
      ok: false,
      courses: [],
      issues: [err(`ملف دليل المواد ينقصه الأعمدة: ${missing.join('، ')}. الأعمدة الموجودة: ${fields.join(', ')}`,
        `The catalog is missing the columns: ${missing.join(', ')}. Found: ${fields.join(', ')}`)],
    };

  const issues: DataIssue[] = [];
  const courses: Course[] = [];
  const seen = new Map<string, number>();
  rows.forEach((r, i) => {
    const line = i + 2;
    const code = cleanCode(r[h.code]);
    if (!code) return issues.push(warn('سطر بلا رمز مادة، تم تجاهله.', 'Row without a course code was skipped.', line));
    if (!/^\d{5,12}$/.test(code)) issues.push(warn(`رمز غير مألوف "${r[h.code]}".`, `Unusual course code "${r[h.code]}".`, line));
    const credits = Number(toLatinDigits(String(r[h.credits] ?? '').trim()));
    if (!Number.isFinite(credits) || credits < 0 || credits > 12) {
      issues.push(warn(`ساعات غير صالحة للمادة ${code}: "${r[h.credits]}" — تم تجاهل السطر.`, `Invalid credits for ${code}: "${r[h.credits]}" — row skipped.`, line));
      return;
    }
    if (seen.has(code)) {
      issues.push(warn(`الرمز ${code} مكرر (السطر ${seen.get(code)}). اعتُمد أول ظهور.`, `Code ${code} is duplicated (row ${seen.get(code)}). The first one is used.`, line));
      return;
    }
    seen.set(code, line);
    const prereqTokens = String(h.prerequisites ? r[h.prerequisites] ?? '' : '').split(/[|;,\s/]+/).map((t) => t.trim()).filter(Boolean);
    let minCompletedHours: number | null = null;
    const prerequisites: string[] = [];
    for (const t of prereqTokens) {
      const ch = toLatinDigits(t).match(/^(\d+)\s*(CH|ساعة|ساعه)$/i);
      if (ch) minCompletedHours = Number(ch[1]);
      else prerequisites.push(cleanCode(t));
    }
    const corequisites = String(h.corequisites ? r[h.corequisites] ?? '' : '').split(/[|;,\s/]+/).map(cleanCode).filter(Boolean);
    const diffRaw = h.difficulty ? toLatinDigits(String(r[h.difficulty] ?? '').trim()) : '';
    let difficulty: number | null = diffRaw ? Number(diffRaw) : null;
    if (difficulty != null && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5)) {
      issues.push(warn(`درجة صعوبة غير صالحة للمادة ${code}: "${diffRaw}" (اعتُبرت غير معروفة).`, `Invalid difficulty for ${code}: "${diffRaw}" (treated as unknown).`, line));
      difficulty = null;
    }
    const yearRaw = h.year ? Number(toLatinDigits(String(r[h.year] ?? ''))) : NaN;
    courses.push({
      code,
      name: String(r[h.name] ?? '').trim(),
      credits,
      prerequisites,
      minCompletedHours,
      corequisites,
      difficulty,
      year: Number.isFinite(yearRaw) && yearRaw > 0 ? yearRaw : null,
      category: h.category ? String(r[h.category] ?? '').trim() || null : null,
      notes: h.notes ? String(r[h.notes] ?? '').trim() : '',
    });
  });

  // Integrity: references to unknown courses
  const codes = new Set(courses.map((c) => c.code));
  for (const c of courses) {
    for (const p of [...c.prerequisites, ...c.corequisites]) {
      if (!codes.has(p))
        issues.push(warn(`المادة ${c.code} تشير إلى متطلب ${p} غير موجود في الدليل.`, `Course ${c.code} references ${p}, which is not in the catalog.`));
    }
  }
  if (!courses.length) issues.push(err('لا توجد أي مادة صالحة في الملف.', 'No valid course rows in the file.'));
  else issues.push(info(`تم تحميل ${courses.length} مادة.`, `${courses.length} courses loaded.`));
  return { ok: courses.length > 0, courses, issues };
}

const DAY_ALIASES: Record<string, Day> = {
  sat: 'Sat', saturday: 'Sat', سبت: 'Sat', السبت: 'Sat',
  sun: 'Sun', sunday: 'Sun', احد: 'Sun', الاحد: 'Sun', ح: 'Sun',
  mon: 'Mon', monday: 'Mon', اثنين: 'Mon', الاثنين: 'Mon', ن: 'Mon',
  tue: 'Tue', tues: 'Tue', tuesday: 'Tue', ثلاثاء: 'Tue', الثلاثاء: 'Tue', ث: 'Tue',
  wed: 'Wed', wednesday: 'Wed', اربعاء: 'Wed', الاربعاء: 'Wed', ر: 'Wed',
  thu: 'Thu', thur: 'Thu', thurs: 'Thu', thursday: 'Thu', خميس: 'Thu', الخميس: 'Thu', خ: 'Thu',
  fri: 'Fri', friday: 'Fri', جمعه: 'Fri', الجمعه: 'Fri',
};

export function parseDays(s: string): Day[] | null {
  const raw = String(s ?? '').trim();
  if (!raw) return [];
  const parts = raw.split(/[|,;/\s\-]+/).filter(Boolean);
  const out: Day[] = [];
  for (const p of parts) {
    const d = DAY_ALIASES[normalizeArabic(p)];
    if (!d) return null;
    if (!out.includes(d)) out.push(d);
  }
  return out;
}

export interface TimetableResult {
  ok: boolean;
  sections: Section[];
  issues: DataIssue[];
  term: string;
  hasSeats: boolean;
}

export function parseTimetable(text: string, catalog: Course[] = []): TimetableResult {
  const fail = (i: DataIssue): TimetableResult => ({ ok: false, sections: [], issues: [i], term: '', hasSeats: false });
  const { rows, fields, error } = parseCsv(text);
  if (error) return fail(err('الملف فارغ.', 'The file is empty.'));
  const kind = detectKind(fields);
  if (kind === 'catalog')
    return fail(err('هذا الملف يبدو دليل مواد (فيه متطلبات سابقة وصعوبة، ولا يوجد أيام أو أوقات) وليس جدولاً دراسياً. ارفعه في خانة دليل المواد.',
      'This file looks like a course catalog (prerequisites/difficulty, no days or times), not a timetable. Upload it in the catalog slot.'));
  const h = headerMap(fields, TIMETABLE_ALIASES);
  const missing = ['code', 'section', 'days', 'start', 'end'].filter((k) => !h[k]);
  if (missing.length)
    return fail(err(`ملف الجدول ينقصه الأعمدة: ${missing.join('، ')}. الأعمدة الموجودة: ${fields.join(', ')}`,
      `The timetable is missing the columns: ${missing.join(', ')}. Found: ${fields.join(', ')}`));

  const issues: DataIssue[] = [];
  const sections: Section[] = [];
  const seen = new Set<string>();
  const terms = new Map<string, number>();
  const hasSeats = !!h.seats;
  const catalogMap = new Map(catalog.map((c) => [c.code, c]));
  rows.forEach((r, i) => {
    const line = i + 2;
    const code = cleanCode(r[h.code]);
    if (!code) return issues.push(warn('سطر بلا رمز مادة، تم تجاهله.', 'Row without a course code was skipped.', line));
    const sec = String(r[h.section] ?? '').trim() || '1';
    const key = `${code}#${sec}`;
    if (seen.has(key)) return issues.push(warn(`الشعبة ${sec} للمادة ${code} مكررة، اعتُمد أول ظهور.`, `Section ${sec} of ${code} is duplicated; the first is used.`, line));
    const days = parseDays(r[h.days]);
    if (days === null) return issues.push(warn(`أيام غير مفهومة "${r[h.days]}" للمادة ${code} ش${sec} — تم تجاهل الشعبة.`, `Unreadable days "${r[h.days]}" for ${code} s${sec} — section skipped.`, line));
    const sRaw = String(r[h.start] ?? '').trim();
    const eRaw = String(r[h.end] ?? '').trim();
    const start = parseTime(sRaw);
    const end = parseTime(eRaw);
    const noTime = !days.length && !sRaw && !eRaw;
    if (!noTime) {
      if (!days.length || start == null || end == null) return issues.push(warn(`وقت أو يوم ناقص/غير صالح للمادة ${code} ش${sec} — تم تجاهل الشعبة.`, `Missing/invalid day or time for ${code} s${sec} — section skipped.`, line));
      if (end <= start) return issues.push(warn(`وقت النهاية قبل البداية للمادة ${code} ش${sec} — تم تجاهل الشعبة.`, `End time is before start for ${code} s${sec} — section skipped.`, line));
    }
    let seats: number | null = null;
    if (hasSeats) {
      const raw = toLatinDigits(String(r[h.seats] ?? '').trim());
      if (raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) seats = n;
        else issues.push(warn(`عدد مقاعد غير صالح "${raw}" للمادة ${code} ش${sec} (اعتُبر غير معروف).`, `Invalid seats "${raw}" for ${code} s${sec} (treated as unknown).`, line));
      }
    }
    const term = h.term ? String(r[h.term] ?? '').trim() : '';
    if (term) terms.set(term, (terms.get(term) ?? 0) + 1);
    const creditsRaw = h.credits ? Number(toLatinDigits(String(r[h.credits] ?? ''))) : NaN;
    const credits = Number.isFinite(creditsRaw) ? creditsRaw : null;
    const cat = catalogMap.get(code);
    if (cat && credits != null && credits !== cat.credits)
      issues.push(warn(`ساعات المادة ${code} في الجدول (${credits}) تختلف عن دليل المواد (${cat.credits}). يُعتمد دليل المواد.`, `Credits of ${code} in the timetable (${credits}) differ from the catalog (${cat.credits}). The catalog is used.`, line));
    seen.add(key);
    sections.push({
      term,
      code,
      name: h.name ? String(r[h.name] ?? '').trim() : '',
      credits,
      section: sec,
      days: noTime ? [] : days,
      start: noTime ? null : start,
      end: noTime ? null : end,
      room: h.room ? String(r[h.room] ?? '').trim() : '',
      instructor: h.instructor ? String(r[h.instructor] ?? '').trim() : '',
      seats,
    });
  });
  const term = [...terms.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  if (terms.size > 1) issues.push(warn(`الملف يحتوي أكثر من فصل (${[...terms.keys()].join('، ')}). اعتُمد ${term}.`, `The file has more than one term (${[...terms.keys()].join(', ')}). Using ${term}.`));
  const filtered = terms.size > 1 ? sections.filter((s) => !s.term || s.term === term) : sections;
  if (catalog.length) {
    const notInCatalog = new Set(filtered.filter((s) => !catalogMap.has(s.code)).map((s) => s.code));
    if (notInCatalog.size)
      issues.push(info(`${notInCatalog.size} مادة في الجدول غير موجودة في دليل المواد (مواد أقسام أخرى أو برموز مختلفة) — لن تُقترح.`, `${notInCatalog.size} timetable courses are not in the catalog (other departments or different codes) — they will not be suggested.`));
  }
  if (!filtered.length) issues.push(err('لا توجد أي شعبة صالحة في الملف.', 'No valid sections in the file.'));
  else issues.push(info(`تم تحميل ${filtered.length} شعبة${hasSeats ? ' مع المقاعد' : ''}.`, `${filtered.length} sections loaded${hasSeats ? ' with seats' : ''}.`));
  return { ok: filtered.length > 0, sections: filtered, issues, term, hasSeats };
}

/** Parses the registration guide markdown into articles with exact sentences (used for word-for-word quotes). */
export function parseGuide(md: string): { ok: boolean; articles: GuideArticle[]; error?: string } {
  const lines = md.replace(/^\uFEFF/, '').split(/\r?\n/);
  const articles: GuideArticle[] = [];
  let page = 1;
  let chapter = '';
  let cur: GuideArticle | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const pm = line.match(/<!--\s*page:\s*(\d+)\s*-->/i);
    if (pm) {
      page = Number(pm[1]);
      continue;
    }
    const ch = line.match(/^##\s+(.+)$/);
    if (ch && !line.startsWith('###')) {
      chapter = ch[1].trim();
      cur = null;
      continue;
    }
    const am = toLatinDigits(line).match(/^###\s*(?:المادة|Article)\s*(\d+)\s*[:：\-–]\s*(.+)$/i);
    if (am) {
      cur = { number: Number(am[1]), title: am[2].trim(), chapter, page, sentences: [] };
      articles.push(cur);
      continue;
    }
    if (cur && line && !line.startsWith('#')) cur.sentences.push(line);
  }
  if (!articles.length) return { ok: false, articles, error: 'no articles' };
  return { ok: true, articles };
}
