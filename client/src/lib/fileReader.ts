// Unified browser reader for Journey 2 (Study Plan Upload):
// - PDF with text layer -> pdf.js positioned glyph extractor
// - Scanned PDF (no text glyphs) -> renders page to <canvas> at 2x scale -> cleaned Tesseract OCR
// - Image (PNG, JPG, WebP) -> cleaned Tesseract OCR
import * as pdfjs from 'pdfjs-dist';
import { imageToLines, type OcrProgress } from './ocr';
import { pdfToLines } from './pdfText';
import { parsePlanLines } from './planParser';
import type { ParsedPlan } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';

export async function readStudyPlanFile(
  file: File,
  onProgress?: (p: OcrProgress) => void,
): Promise<ParsedPlan> {
  const name = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(name);

  if (!isPdf && !isImage) {
    throw new Error('UNSUPPORTED_FILE');
  }

  if (isPdf) {
    onProgress?.({ status: 'reading pdf', progress: 0.2 });
    const buf = await file.arrayBuffer();
    const { lines, pageWidth } = await pdfToLines(buf.slice(0), pdfjs as never);
    const totalChars = lines.reduce((s, l) => s + l.text.length, 0);

    if (totalChars >= 40) {
      onProgress?.({ status: 'done', progress: 1 });
      return parsePlanLines(lines, pageWidth, file.name, 'pdf');
    }

    // Scanned PDF fallback: render page 1..N to canvas and run OCR
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    const allLines = [];
    let maxW = 1000;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      const ctx = canvas.getContext('2d')!;
      await page.render({ canvasContext: ctx, viewport: vp } as never).promise;
      const ocr = await imageToLines(canvas, onProgress);
      maxW = Math.max(maxW, ocr.pageWidth);
      for (const l of ocr.lines) allLines.push({ ...l, page: p });
    }
    return parsePlanLines(allLines, maxW, file.name, 'ocr');
  }

  // Image file (PNG / JPG / WebP)
  const ocr = await imageToLines(file, onProgress);
  return parsePlanLines(ocr.lines, ocr.pageWidth, file.name, 'ocr');
}
