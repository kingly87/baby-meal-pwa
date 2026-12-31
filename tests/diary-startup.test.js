import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('diary family.js avoids regex lookbehind for Safari compatibility', () => {
  const src = readFileSync(new URL('../src/features/diary/family.js', import.meta.url), 'utf8');
  assert.equal(/\(\?<[!=]/.test(src), false, 'family.js must not use lookbehind assertions');
  assert.match(src, /const TIME_RE = \/\(\?:\^\|\\D\)\(\[01\]\?\\d\|2\[0-3\]\)\\s\*\[:：\]\\s\*\(\[0-5\]\\d\)\(\?!\\d\)\/g;/);
});

test('service-worker.js uses r84 and reload cache mode on install', () => {
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  assert.match(sw, /CACHE_NAME='baby-growth-v1-20260720-r84'/);
  assert.match(sw, /new Request\(url,\{cache:['"]reload['"]\}\)/);
});

test('index.html uses dynamic module import with safe retry fallback', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(html.includes('src="./src/app.js"'), false, 'static app.js module tag should be replaced');
  assert.match(html, /import\(['"]\.\/src\/app\.js['"]\)\.catch\(/);
  assert.match(html, /页面启动失败/);
  assert.match(html, /重试加载/);
  assert.match(html, /getRegistration\(\)/);
  assert.match(html, /reg\.update\(\)/);
  assert.match(html, /SKIP_WAITING/);
  assert.match(html, /controllerchange/);
  assert.equal(/caches\.delete|indexedDB|localStorage|sessionStorage/.test(html), false, 'fallback must not clear user data');
  assert.equal(/\.stack|\.message/.test(html), false, 'fallback must not expose exception details');
});
