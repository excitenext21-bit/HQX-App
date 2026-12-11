/**
 * Builds the clean Capacitor web bundle in ./www for Android & iOS native wrappers.
 * Excludes server-only files and large MP4 videos (streamed via HTTPS from liveServerBaseUrl).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

const CORE_FILES = [
  'index.html',
  'privacy.html',
  'app.css',
  'app.js',
  'data.js',
  'mobile-config.js'
];

const ASSET_FILES = [
  path.join('assets', 'author.jpg'),
  path.join('assets', 'logo.jpg'),
  path.join('assets', 'manny.jpg')
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(srcDir, dstDir, stats) {
  if (!fs.existsSync(srcDir)) return;
  ensureDir(dstDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath, stats);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      stats.files += 1;
      stats.bytes += fs.statSync(dstPath).size;
    }
  }
}

function main() {
  if (fs.existsSync(WWW)) {
    fs.rmSync(WWW, { recursive: true, force: true });
  }
  ensureDir(WWW);

  const stats = { files: 0, bytes: 0 };

  for (const rel of [...CORE_FILES, ...ASSET_FILES]) {
    const src = path.join(ROOT, rel);
    const dst = path.join(WWW, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required web asset: ${rel}`);
    }
    ensureDir(path.dirname(dst));
    fs.copyFileSync(src, dst);
    stats.files += 1;
    stats.bytes += fs.statSync(dst).size;
  }

  copyDirRecursive(path.join(ROOT, 'images'), path.join(WWW, 'images'), stats);

  const sizeMb = (stats.bytes / (1024 * 1024)).toFixed(2);
  console.log(`Built Capacitor www/ bundle: ${stats.files} files (${sizeMb} MB).`);
}

main();
