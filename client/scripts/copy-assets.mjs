// Copies runtime assets (pdf.js worker, tesseract worker/core) into /public so the app works offline.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'vendor');
mkdirSync(out, { recursive: true });

function copy(src, dest) {
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
    console.log('[copy-assets]', src.replace(root, '.'), '->', dest.replace(root, '.'));
  } else {
    console.warn('[copy-assets] missing', src.replace(root, '.'));
  }
}

copy(join(nm, 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'), join(out, 'pdf.worker.min.mjs'));
copy(join(nm, 'tesseract.js', 'dist', 'worker.min.js'), join(out, 'tesseract', 'worker.min.js'));
const core = join(nm, 'tesseract.js-core');
if (existsSync(core)) {
  mkdirSync(join(out, 'tesseract', 'core'), { recursive: true });
  for (const f of readdirSync(core)) {
    if (f.startsWith('tesseract-core') && (f.endsWith('.js') || f.endsWith('.wasm'))) {
      copy(join(core, f), join(out, 'tesseract', 'core', f));
    }
  }
}
