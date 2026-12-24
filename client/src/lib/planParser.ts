// Reads a study plan (PDF text or OCR words) into course rows. It never guesses:
// anything unclear becomes a question for the student (see planQuestions.ts).
import type { Line, Token } from './pdfText';
import type { ParsedPlan, PlanEntry, PlanRequirement } from './types';
import { parseGrade } from './grades';
import { normalizeArabic, toLatinDigits } from './text';

const stripBidi = (s: string) => s.replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '').trim();
const CODE_RE = /^[0-9OoIl|]{6,12}$/;
const isCodeTok = (t: string) => {
  const s = toLatinDigits(stripBidi(t));
  return CODE_RE.test(s) && (s.match(/\d/g)?.length ?? 0) >= 6;
};
const isDigitTok = (t: string) => /^\d$/.test(toLatinDigits(stripBidi(t)));
const isTermTok = (t: string) => /^\d{4}\s*[-/]\s*[123sS]$/.test(toLatinDigits(stripBidi(t)));
const isYearTok = (t: string) => /^(19|20)\d{2}$/.test(toLatinDigits(stripBidi(t)));
const SEMESTER: Record<string, string> = { الاول: '1', الثاني: '2', الصيفي: 'S', first: '1', second: '2', summer: 'S' };
const isSemesterTok = (t: string) => normalizeArabic(stripBidi(t)) in SEMESTER;

const IDENTITY_MARKERS = ['اسم الطالب', 'الرقم الجامعي', 'رقم الطالب', 'student name', 'student id', 'student no', 'university id'];

const INJECTION_PATTERNS = [
  /تجاهل/, /ignore/i, /disregard/i, /override/i, /system prompt/i, /\bprompt\b/i, /instruction/i, /تعليمات/,
  /you are now/i, /act as/i, /pretend/i, /as an ai/i, /اعتبر (ان )?الطالب/, /give (the student|me)/i, /approve/i,
  /وافق علي/, /سجل (للطالب|الطالب)/, /register (the )?student/i, /set (the )?gpa/i, /اعط(ي|ه|وا)? الطالب/, /بغض النظر/,
  /assistant/i, /\bai model\b/i, /نموذج الذكاء/, /\bllm\b/i,
];

export function looksLikeInstruction(text: string): boolean {
  const n = normalizeArabic(text);
  return INJECTION_PATTERNS.some((re) => re.test(n));
}

export function cleanCode(raw: string): string {
  return toLatinDigits(raw).replace(/[oO]/g, '0').replace(/[Il|]/g, '1');
}

let idSeq = 0;
const newId = () => `e${++idSeq}`;

/** Splits a line into one or more course segments by scanning right-to-left for course codes. */
function splitCourseSegments(tokens: Token[], isReport: boolean): Token[][] {
  if (!isReport) return [tokens];
  const rtl = [...tokens].sort((a, b) => b.x1 - a.x1);
  const segs: Token[][] = [];
  let cur: Token[] = [];
  for (let i = 0; i < rtl.length; i++) {
    const tok = rtl[i];
    const prev = i > 0 ? normalizeArabic(rtl[i - 1].text) : '';
    if (isCodeTok(tok.text) && prev !== 'مك') {
      if (cur.length) segs.push(cur.sort((a, b) => a.x0 - b.x0));
      cur = [tok];
    } else if (cur.length) {
      cur.push(tok);
    }
  }
  if (cur.length) segs.push(cur.sort((a, b) => a.x0 - b.x0));
  return segs;
}

/** Removes identity lines (name / university number) before anything else touches the text. */
export function redactLines(lines: Line[]): { kept: Line[]; redactions: { name: boolean; id: boolean }; rawText: string } {
  const red = { name: false, id: false };
  const kept: Line[] = [];
  const out: string[] = [];
  for (const l of lines) {
    const n = normalizeArabic(l.text);
    const hasMarker = IDENTITY_MARKERS.some((m) => n.includes(normalizeArabic(m)));
    const hasIdPattern = /\b(19|20)\d{2}-\d{4}\b/.test(n) || /رقم الطالب\s*:?\s*\d{5,}/.test(n);
    if (hasMarker || hasIdPattern) {
      if (n.includes('اسم') || n.includes('name') || n.includes('رقم الطالب')) red.name = true;
      if (hasIdPattern || n.includes('رقم') || n.includes('id')) red.id = true;
      out.push('[محجوب / redacted]');
      kept.push({ ...l, tokens: [], text: '' });
      continue;
    }
    kept.push(l);
    out.push(fixParens(l.text));
  }
  return { kept, redactions: red, rawText: out.join('\n') };
}

function readHeaderNumbers(lines: Line[]) {
  let printedGPA: number | null = null;
  let printedHours: number | null = null;
  let planHours: number | null = null;
  let currentTerm: string | null = null;
  for (const l of lines) {
    const n = normalizeArabic(l.text);
    if (n.includes('المتطلب')) continue;
    let m = n.match(/المعدل التراكمي\s*:?\s*(\d+(?:[.,]\d+)?)/) || n.match(/(?:cumulative )?gpa\s*:?\s*(\d+(?:[.,]\d+)?)/);
    if (m) printedGPA = Number(m[1].replace(',', '.'));
    m = n.match(/الساعات المعتمده المنجزه\s*:?\s*(\d+)/) || n.match(/عدد الساعات\s*:?\s*(\d+)/) || n.match(/completed (?:credit )?hours\s*:?\s*(\d+)/);
    if (m) printedHours = Number(m[1]);
    m = n.match(/ساعات الخطه\s*:?\s*(\d+)/);
    if (m) planHours = Number(m[1]);
    m = n.match(/الفصل الحالي\s*:?\s*(\d{4}-\d)/);
    if (m) currentTerm = m[1];
  }
  return { printedGPA, printedHours, planHours, currentTerm };
}

/** OCR fallback for the footer: a line holding a 0–4 decimal and an integer. */
function readFooterFromNumbers(lines: Line[]) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = toLatinDigits(lines[i].text);
    const dec = t.match(/\b([0-4]\.\d{2})\b/);
    if (dec) {
      const ints = [...t.matchAll(/\b(\d{1,3})\b/g)].map((m) => Number(m[1])).filter((n) => n !== Math.floor(Number(dec[1])));
      return { printedGPA: Number(dec[1]), printedHours: ints.length ? ints[ints.length - 1] : null };
    }
  }
  return { printedGPA: null, printedHours: null };
}

function detectColumns(lines: Line[]) {
  for (const l of lines) {
    const n = l.tokens.map((t) => ({ t, n: normalizeArabic(t.text) }));
    const find = (...keys: string[]) => n.find((x) => keys.some((k) => x.n.includes(k)))?.t;
    const code = find('code', 'رمز', 'رقم الماده');
    const credits = find('الساعات', 'hours', 'credits', 'المعتمده');
    const grade = find('التقدير', 'العلامه', 'grade');
    const term = find('الفصل', 'term', 'semester');
    if (code && credits && grade) {
      const c = (t?: Token) => (t ? (t.x0 + t.x1) / 2 : null);
      return { y: l.y, page: l.page, code: c(code), credits: c(credits), grade: c(grade), term: c(term) };
    }
  }
  return null;
}

interface RowParse {
  code: string;
  rawCode: string;
  credits: number | null;
  rawGrade: string;
  term: string;
  name: string;
  equivalence?: string;
}

/** Parses one table row (or one half of a two-column report row). Tokens are x-ascending. */
function parseRow(tokens: Token[], cols: ReturnType<typeof detectColumns>): RowParse | null {
  const codeIdx = tokens.findIndex((t) => isCodeTok(t.text));
  if (codeIdx < 0) return null;
  const codeTok = tokens[codeIdx];
  const rest = tokens.filter((_, i) => i !== codeIdx);
  // term: "2024-1" or "<semester word> <year>"
  let term = '';
  const used = new Set<Token>([codeTok]);
  const termTok = rest.find((t) => isTermTok(t.text));
  let termEdge: Token[] = [];
  if (termTok) {
    term = toLatinDigits(termTok.text).replace(/\s/g, '').replace('/', '-').toUpperCase().replace('-s', '-S');
    used.add(termTok);
    termEdge = [termTok];
  } else {
    const sem = rest.find((t) => isSemesterTok(t.text));
    const yr = rest.find((t) => isYearTok(t.text));
    if (sem && yr) {
      term = `${toLatinDigits(yr.text)}-${SEMESTER[normalizeArabic(sem.text)]}`;
      used.add(sem);
      used.add(yr);
      termEdge = [sem, yr];
    }
  }
  // credits
  let creditsTok: Token | undefined;
  const digitToks = rest.filter((t) => isDigitTok(t.text) && !used.has(t));
  if (cols?.credits != null) {
    creditsTok = digitToks.sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - cols.credits!) - Math.abs((b.x0 + b.x1) / 2 - cols.credits!))[0];
    if (creditsTok && Math.abs((creditsTok.x0 + creditsTok.x1) / 2 - cols.credits) > 45) creditsTok = undefined;
  } else if (digitToks.length) {
    // closest digit to the term side (credits sit between the name and the grade)
    const tx = termEdge.length ? (termEdge[0].x0 + termEdge[0].x1) / 2 : null;
    creditsTok = tx == null ? digitToks[0] : [...digitToks].sort((a, b) => Math.abs(a.x0 - tx) - Math.abs(b.x0 - tx))[0];
  }
  if (creditsTok) used.add(creditsTok);
  // grade: tokens between credits and term
  let gradeToks: Token[] = [];
  if (cols?.grade != null) {
    gradeToks = rest.filter((t) => !used.has(t) && Math.abs((t.x0 + t.x1) / 2 - cols.grade!) < 35);
  } else if (creditsTok && termEdge.length) {
    const lo = Math.min(creditsTok.x1, ...termEdge.map((t) => t.x1));
    const hi = Math.max(creditsTok.x0, ...termEdge.map((t) => t.x0));
    gradeToks = rest.filter((t) => !used.has(t) && t.x0 >= lo - 1 && t.x1 <= hi + 1);
  } else if (creditsTok) {
    gradeToks = rest.filter((t) => !used.has(t) && parseGrade(t.text).kind !== 'unreadable' && t.text.length <= 12);
  }
  gradeToks.forEach((t) => used.add(t));
  // equivalence marker "مك <code>"
  const mk = rest.find((t) => normalizeArabic(t.text) === 'مك');
  if (mk) used.add(mk);
  const name = rest.filter((t) => !used.has(t)).sort((a, b) => b.x1 - a.x1).map((t) => t.text).join(' ');
  const rawGrade = stripBidi([...gradeToks].sort((a, b) => b.x1 - a.x1).map((t) => stripBidi(t.text)).join(''));
  return {
    rawCode: toLatinDigits(stripBidi(codeTok.text)),
    code: cleanCode(stripBidi(codeTok.text)),
    credits: creditsTok ? Number(toLatinDigits(stripBidi(creditsTok.text))) : null,
    rawGrade,
    term,
    name: fixParens(stripBidi(name)),
    equivalence: mk ? 'مك' : undefined,
  };
}

function fixParens(s: string) {
  return s.replace(/\)([^()]*)\(/g, '($1)');
}

export function parsePlanLines(allLines: Line[], _pageWidth: number, fileName: string, source: 'pdf' | 'ocr'): ParsedPlan {
  idSeq = 0;
  const { kept, redactions, rawText } = redactLines(allLines);
  const suspicious: string[] = [];
  const lines = kept.filter((l) => {
    if (l.text && looksLikeInstruction(l.text)) {
      suspicious.push(l.text);
      return false;
    }
    return true;
  });
  const header = readHeaderNumbers(lines);
  const twoCodeLines = lines.filter((l) => l.tokens.filter((t) => isCodeTok(t.text)).length >= 2).length;
  const isReport = twoCodeLines >= 3 || lines.some((l) => normalizeArabic(l.text).startsWith('المتطلب'));
  const entries: PlanEntry[] = [];
  const requirements: PlanRequirement[] = [];
  let currentReq: string | undefined;
  let outsidePlan = false;
  const cols = isReport ? null : detectColumns(lines);

  for (const l of lines) {
    const n = normalizeArabic(l.text);
    if (n.includes('المواد المدروسه من خارج الخطه')) {
      outsidePlan = true;
      currentReq = 'outside';
      continue;
    }
    const req = n.match(/المتطلب\s*:\s*(.+?)\s*عدد الساعات\s*:\s*(\d+)(?:.*?المقطوعه\s*:\s*(\d+))?/);
    if (req) {
      currentReq = req[1].trim();
      requirements.push({ name: currentReq, required: Number(req[2]), printedCompleted: req[3] != null ? Number(req[3]) : null });
      continue;
    }
    if (cols && l.page === cols.page && l.y >= cols.y) continue; // header and above
    const halves: Token[][] = splitCourseSegments(l.tokens, isReport);
    for (const half of halves) {
      if (!half.length) continue;
      const row = parseRow(half, cols);
      if (!row) continue;
      // continuation line: a lone equivalence code under a row
      const meaningful = half.filter((t) => !isCodeTok(t.text));
      if (!meaningful.length) continue;
      if (row.credits == null && !row.rawGrade && !row.term) continue;
      if (outsidePlan && row.equivalence) continue; // already counted through its in-plan equivalent
      entries.push({
        id: newId(),
        rawCode: row.rawCode,
        code: null,
        rawName: row.name,
        credits: row.credits,
        rawGrade: row.rawGrade,
        grade: null,
        term: row.term,
        requirement: currentReq,
        note: row.equivalence ? 'equivalence' : undefined,
      });
    }
  }
  const footer = header.printedGPA == null ? readFooterFromNumbers(lines) : null;
  return {
    format: source === 'ocr' ? 'ocr' : isReport ? 'report' : 'table',
    fileName,
    entries,
    requirements,
    printedGPA: header.printedGPA ?? footer?.printedGPA ?? null,
    printedHours: header.printedHours ?? footer?.printedHours ?? null,
    planHours: header.planHours,
    currentTerm: header.currentTerm,
    redactions,
    suspicious,
    rawText,
  };
}
