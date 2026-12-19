import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const mockDir = path.join(webRoot, 'mock-data');
const publicDataDir = path.join(webRoot, 'public', 'data');
const manifestPath = path.join(publicDataDir, 'manifest.json');

const args = new Set(process.argv.slice(2));
const isForce = args.has('--force');
const isClear = args.has('--clear');

function copyRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

if (isClear) {
  if (fs.existsSync(publicDataDir)) {
    fs.rmSync(publicDataDir, { recursive: true, force: true });
    console.log('[ensure-data] Cleared web/public/data/.');
  } else {
    console.log('[ensure-data] web/public/data/ already absent.');
  }
  process.exit(0);
}

if (!fs.existsSync(mockDir)) {
  console.error('[ensure-data] Error: web/mock-data/ not found.');
  process.exit(1);
}

if (isForce) {
  fs.rmSync(publicDataDir, { recursive: true, force: true });
  copyRecursive(mockDir, publicDataDir);
  console.log('[ensure-data] Copied fresh mock-data -> public/data/ (--force).');
  process.exit(0);
}

if (fs.existsSync(manifestPath)) {
  console.log('[ensure-data] Existing public/data/manifest.json detected — preserving current data.');
  process.exit(0);
}

copyRecursive(mockDir, publicDataDir);
console.log('[ensure-data] Initialized public/data/ from mock-data/.');
