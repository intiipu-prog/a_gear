import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildStandaloneBaseHtml,
  buildStandaloneModelingBaseHtml,
} from './standaloneHtmlBuilder.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

async function main() {
  const outArg = process.argv[2];
  const outPath = outArg
    ? path.resolve(PROJECT_ROOT, outArg)
    : path.join(PROJECT_ROOT, 'dist', 'A.GEAR.html');

  const outDir = path.dirname(outPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log('[build:html] Building standalone single-file A.GEAR HTML...');
  const html = await buildStandaloneBaseHtml(PROJECT_ROOT);
  fs.writeFileSync(outPath, html, 'utf-8');
  const kb = (Buffer.byteLength(html, 'utf-8') / 1024).toFixed(1);
  console.log(`[build:html] Wrote ${outPath} (${kb} KB)`);

  const modelingOutPath = path.join(outDir, 'A.GEAR_Modeling.html');
  console.log('[build:html] Building Modeling-only standalone HTML...');
  const modelingHtml = await buildStandaloneModelingBaseHtml(PROJECT_ROOT);
  fs.writeFileSync(modelingOutPath, modelingHtml, 'utf-8');
  const modelingKb = (Buffer.byteLength(modelingHtml, 'utf-8') / 1024).toFixed(1);
  console.log(`[build:html] Wrote ${modelingOutPath} (${modelingKb} KB)`);
}

main().catch((err) => {
  console.error('[build:html] Failed:', err);
  process.exit(1);
});
