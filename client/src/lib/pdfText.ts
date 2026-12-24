// Turns positioned PDF/OCR glyphs into lines of logical tokens.
// Arabic PDFs often store text glyph-by-glyph in visual order, sometimes mixed with multi-character
// items already in logical order. Reading every item right-to-left (by x, descending) and keeping
// each item's own characters untouched restores logical order in both cases. Runs of Latin/digit
// items are put back left-to-right.

export interface Glyph {
  str: string;
  x: number;
  y: number;
  w: number;
  page: number;
}

export interface Token {
  text: string;
  x0: number;
  x1: number;
}

export interface Line {
  page: number;
  y: number;
  tokens: Token[]; // in visual left→right order (x ascending)
  text: string; // logical reading order (right→left), tokens joined by spaces
}

const ARABIC_LETTER = /[\u0621-\u064A\u066E-\u06D3\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function glyphsToLines(glyphs: Glyph[], yTol = 3, gap = 2.2): Line[] {
  const sorted = glyphs.filter((g) => g.str !== '').sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const rows: { page: number; y: number; items: Glyph[] }[] = [];
  for (const g of sorted) {
    const row = rows.find((r) => r.page === g.page && Math.abs(r.y - g.y) <= yTol);
    if (row) row.items.push(g);
    else rows.push({ page: g.page, y: g.y, items: [g] });
  }
  const lines: Line[] = [];
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    const segs: Glyph[][] = [];
    let cur: Glyph[] = [];
    let curEnd = -Infinity;
    for (const it of r.items) {
      if (it.str.trim() === '') {
        if (cur.length) segs.push(cur);
        cur = [];
        curEnd = -Infinity;
        continue;
      }
      if (cur.length && it.x - curEnd > gap) {
        segs.push(cur);
        cur = [];
      }
      cur.push(it);
      curEnd = Math.max(curEnd, it.x + it.w);
    }
    if (cur.length) segs.push(cur);
    const tokens = segs.map(segToToken).filter((t) => t.text);
    const rtl = [...tokens].sort((a, b) => b.x1 - a.x1);
    lines.push({ page: r.page, y: r.y, tokens, text: rtl.map((t) => t.text).join(' ') });
  }
  return lines;
}

function segToToken(items: Glyph[]): Token {
  const desc = [...items].sort((a, b) => b.x - a.x);
  let out = '';
  let ltrRun: string[] = [];
  const flush = () => {
    if (ltrRun.length) out += ltrRun.reverse().join('');
    ltrRun = [];
  };
  for (const it of desc) {
    if (ARABIC_LETTER.test(it.str)) {
      flush();
      out += it.str;
    } else {
      ltrRun.push(it.str);
    }
  }
  flush();
  return {
    text: out.normalize('NFKC').replace(/\s+/g, ' ').trim(),
    x0: Math.min(...items.map((i) => i.x)),
    x1: Math.max(...items.map((i) => i.x + i.w)),
  };
}

/** Lines from pdf.js text content. */
export async function pdfToLines(
  data: ArrayBuffer | Uint8Array,
  pdfjs: { getDocument: (src: { data: Uint8Array }) => { promise: Promise<any> } },
): Promise<{ lines: Line[]; pageWidth: number }> {
  const doc = await pdfjs.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data) }).promise;
  const glyphs: Glyph[] = [];
  let pageWidth = 595;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    pageWidth = page.getViewport({ scale: 1 }).width;
    const tc = await page.getTextContent();
    for (const it of tc.items as any[]) {
      if (!('str' in it)) continue;
      glyphs.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, page: p });
    }
  }
  return { lines: glyphsToLines(glyphs), pageWidth };
}
