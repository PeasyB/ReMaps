'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const FIREFOX_FILES = ['manifest.json', 'content.js', 'icon.svg'];
const CHROME_ICONS = ['icons/icon-16.png', 'icons/icon-48.png', 'icons/icon-128.png'];

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function zipDirectory(sourceDir, zipPath) {
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  const entries = fs.readdirSync(sourceDir);
  execFileSync('zip', ['-X', '-r', '-q', zipPath].concat(entries), {
    cwd: sourceDir,
    stdio: 'inherit',
  });
}

function buildFirefox() {
  const stage = path.join(DIST, 'firefox');
  fs.mkdirSync(stage, { recursive: true });
  for (const file of FIREFOX_FILES) {
    copyFile(path.join(ROOT, file), path.join(stage, file));
  }
  zipDirectory(stage, path.join(DIST, 'remaps-firefox.zip'));
}

function buildChrome() {
  const stage = path.join(DIST, 'chrome');
  fs.mkdirSync(path.join(stage, 'icons'), { recursive: true });
  copyFile(path.join(ROOT, 'manifest.chrome.json'), path.join(stage, 'manifest.json'));
  copyFile(path.join(ROOT, 'content.js'), path.join(stage, 'content.js'));
  for (const file of CHROME_ICONS) {
    copyFile(path.join(ROOT, file), path.join(stage, file));
  }
  zipDirectory(stage, path.join(DIST, 'remaps-chrome.zip'));
}

function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  buildFirefox();
  buildChrome();
  console.log('Wrote dist/remaps-firefox.zip');
  console.log('Wrote dist/remaps-chrome.zip');
  console.log('Unpacked Chrome build: dist/chrome');
}

main();
