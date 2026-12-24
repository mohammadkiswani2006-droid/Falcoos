// OCR pipeline for image study plans (PNG/JPG/WebP) and scanned PDFs without a text layer.
// 1. Pre-processes pixels on an offscreen canvas (removes noisy paper background + table grid lines).
// 2. Runs Tesseract ara+eng (PSM.SINGLE_BLOCK) for Arabic + layout, and an eng pass to refine Latin grade/code cells.
import { createWorker, PSM } from 'tesseract.js';
import { cleanTablePixels } from './imageClean';
import type { Line, Token } from './pdfText';

export interface OcrProgress {
  status: string;
  progress: number;
}

const stripBidi = (s: string) => s.replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '').trim();

async function toCleanedCanvas(source: Blob | HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; width: number }> {
  if (source instanceof HTMLCanvasElement) {
    const c = document.createElement('canvas');
    c.width = source.width;
    c.height = source.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(source, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    cleanTablePixels(img.data, c.width, c.height);
    ctx.putImageData(img, 0, 0);
    return { canvas: c, width: c.width };
  }
  const bmp = await createImageBitmap(source);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  cleanTablePixels(img.data, c.width, c.height);
  ctx.putImageData(img, 0, 0);
  return { canvas: c, width: c.width };
}

interface OcrWord {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  conf: number;
}

export async function imageToLines(
  source: Blob | HTMLCanvasElement,
  onProgress?: (p: OcrProgress) => void,
): Promise<{ lines: Line[]; pageWidth: number; rawOcrText: string }> {
  const { canvas, width } = await toCleanedCanvas(source);

  const mkOpts = (phase: number, span: number) => ({
    workerPath: '/vendor/tesseract/worker.min.js',
    corePath: '/vendor/tesseract/core',
    langPath: '/vendor/tesseract/lang',
    logger: (m: { status?: string; progress?: number }) => {
      if (onProgress && m.status) {
        onProgress({ status: m.status, progress: Math.min(1, phase + (m.progress ?? 0) * span) });
      }
    },
  });

  // Pass 1: Arabic + English layout
  const wAra = await createWorker(['ara', 'eng'], 1, mkOpts(0, 0.65));
  await wAra.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  const rAra = await wAra.recognize(canvas);
  await wAra.terminate();

  // Pass 2: English-only pass for crisp Latin grades (A-, B+, C-, D+, F, W) & digits
  const wEng = await createWorker(['eng'], 1, mkOpts(0.65, 0.35));
  await wEng.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  const rEng = await wEng.recognize(canvas);
  await wEng.terminate();

  const engWords: OcrWord[] = [];
  const engData = rEng.data as unknown as {
    lines?: { words?: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[];
  };
  for (const l of engData.lines ?? []) {
    for (const w of l.words ?? []) {
      const t = stripBidi(w.text ?? '');
      if (t) engWords.push({ text: t, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, conf: w.confidence });
    }
  }

  const araData = rAra.data as unknown as {
    text: string;
    lines?: {
      bbox: { x0: number; y0: number; x1: number; y1: number };
      words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[];
    }[];
  };

  const outLines: Line[] = [];
  for (const l of araData.lines ?? []) {
    const tokens: Token[] = [];
    for (const wd of l.words ?? []) {
      let txt = stripBidi(wd.text ?? '');
      if (!txt) continue;
      // Check if an English token overlaps the same cell and looks like a cleaner Latin grade/term/code
      const cx = (wd.bbox.x0 + wd.bbox.x1) / 2;
      const cy = (wd.bbox.y0 + wd.bbox.y1) / 2;
      const engHit = engWords.find(
        (e) => Math.abs((e.y0 + e.y1) / 2 - cy) < 18 && Math.abs((e.x0 + e.x1) / 2 - cx) < 28,
      );
      if (
        engHit &&
        !/[\u0600-\u06FF]{2,}/.test(txt) &&
        /^([ABCDF][+-]?|[+-][ABCDF]|[WI]|20\d{2}-[123S]|\d{6,12}|\d)$/i.test(engHit.text) &&
        engHit.conf >= 45
      ) {
        txt = engHit.text;
      } else if (wd.confidence < 38 && txt.length <= 3 && !/^\d+$/.test(txt) && !/[\u0600-\u06FF]{2,}/.test(txt)) {
        txt = `?${txt}`; // Low-confidence symbol -> force question, never guess
      }
      tokens.push({ text: txt, x0: wd.bbox.x0, x1: wd.bbox.x1 });
    }
    if (!tokens.length) continue;
    tokens.sort((a, b) => a.x0 - b.x0);
    const rtl = [...tokens].sort((a, b) => b.x1 - a.x1);
    outLines.push({ page: 1, y: -l.bbox.y0, tokens, text: rtl.map((t) => t.text).join(' ') });
  }

  return { lines: outLines, pageWidth: width, rawOcrText: araData.text ?? '' };
}
