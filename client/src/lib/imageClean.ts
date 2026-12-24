// Pure pixel preprocessor for scanned study-plan images (works on ImageData in browser Canvas).
// 1. Converts to grayscale and stretches contrast (removes noisy grey paper background).
// 2. Detects and erases long horizontal and vertical table grid lines so Tesseract PSM 6 reads every row cleanly.

export function cleanTablePixels(rgba: Uint8ClampedArray, w: number, h: number): void {
  const n = w * h;
  const bin = new Uint8Array(n); // 1 = ink, 0 = paper

  // Compute histogram to find paper background level
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const g = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
    hist[g]++;
  }
  // 70th percentile brightness is paper; threshold significantly darker than paper
  let acc = 0;
  let paper = 230;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= n * 0.6) {
      paper = v;
      break;
    }
  }
  const thresh = Math.max(90, Math.min(195, paper - 42));
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const g = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
    bin[i] = g < thresh ? 1 : 0;
  }

  // Erase horizontal runs >= w * 0.22 (table horizontal borders)
  const minH = Math.max(60, Math.floor(w * 0.22));
  const toErase = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    let run = 0;
    const row = y * w;
    for (let x = 0; x <= w; x++) {
      // tolerate 1px gap in slightly tilted horizontal lines by checking y-1..y+1
      const ink =
        x < w &&
        (bin[row + x] ||
          (y > 0 && bin[row - w + x]) ||
          (y + 1 < h && bin[row + w + x]));
      if (ink) run++;
      else {
        if (run >= minH) {
          for (let k = x - run; k < x; k++) {
            toErase[row + k] = 1;
            if (y > 0) toErase[row - w + k] = 1;
            if (y + 1 < h) toErase[row + w + k] = 1;
          }
        }
        run = 0;
      }
    }
  }

  // Erase vertical runs >= h * 0.12 (table column borders)
  const minV = Math.max(50, Math.floor(h * 0.12));
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y <= h; y++) {
      const idx = y * w + x;
      const ink =
        y < h &&
        (bin[idx] ||
          (x > 0 && bin[idx - 1]) ||
          (x + 1 < w && bin[idx + 1]));
      if (ink) run++;
      else {
        if (run >= minV) {
          for (let k = y - run; k < y; k++) {
            const r = k * w + x;
            toErase[r] = 1;
            if (x > 0) toErase[r - 1] = 1;
            if (x + 1 < w) toErase[r + 1] = 1;
          }
        }
        run = 0;
      }
    }
  }

  // Write crisp black-on-white back to rgba
  for (let i = 0; i < n; i++) {
    const v = bin[i] && !toErase[i] ? 0 : 255;
    const o = i * 4;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
}
