'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const CONTENT = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const FIXTURES = path.join(__dirname, 'fixtures');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    failed += 1;
    console.error('FAIL:', message);
    return;
  }
  passed += 1;
  console.log('ok:', message);
}

function loadFixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

function openPage(html, url) {
  const dom = new JSDOM(html, {
    url,
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  dom.window.eval(CONTENT);
  return dom;
}

function mapsTab(document) {
  return document.getElementById('maps-button-tab');
}

function tabAnchor(tab) {
  if (!tab) return null;
  return tab.matches('a') ? tab : tab.querySelector('a');
}

function chipLabels(row) {
  return [...row.children]
    .filter((el) => el.nodeType === 1)
    .map((el) => el.textContent.trim())
    .filter(Boolean);
}

function stripNativeMaps(html, label) {
  return html.replace(
    new RegExp('<a\\b[^>]*>\\s*' + label + '\\s*</a>', 'i'),
    '',
  );
}

function waitFor(document, predicate, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('timeout'));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

async function testMobileNativeMapsPresent() {
  const cases = [
    {
      file: 'mobile-google-no.html',
      url: 'https://www.google.no/search?q=Oslo&hl=nb',
      nativeLabel: 'Kart',
    },
    {
      file: 'mobile-google-de.html',
      url: 'https://www.google.de/search?q=Berlin&hl=de',
      nativeLabel: 'Maps',
    },
  ];

  for (const testCase of cases) {
    const html = loadFixture(testCase.file);
    const { window } = openPage(html, testCase.url);
    const { document } = window;
    const row = document.querySelector('.kBeHyf');
    const labels = chipLabels(row);
    assert(
      mapsTab(document) === null,
      testCase.file + ': native Maps chip present, no duplicate inserted',
    );
    assert(
      labels.filter((label) => label === testCase.nativeLabel).length === 1,
      testCase.file + ': native Maps chip remains unique',
    );
  }
}

async function testMobileInsertWhenMapsMissing() {
  const cases = [
    {
      file: 'mobile-google-no.html',
      url: 'https://www.google.no/search?q=Oslo&hl=nb',
      nativeLabel: 'Kart',
      expectedLabel: 'Kart',
      query: 'Oslo',
    },
    {
      file: 'mobile-google-de.html',
      url: 'https://www.google.de/search?q=Berlin&hl=de',
      nativeLabel: 'Maps',
      expectedLabel: 'Karten',
      query: 'Berlin',
    },
  ];

  for (const testCase of cases) {
    const html = stripNativeMaps(loadFixture(testCase.file), testCase.nativeLabel);
    const { window } = openPage(html, testCase.url);
    const { document } = window;
    const row = document.querySelector('.kBeHyf');
    const tab = mapsTab(document);
    const anchor = tabAnchor(tab);
    const firstChip = row && row.children[0];

    assert(tab !== null, testCase.file + ': inserts #maps-button-tab when Maps is absent');
    assert(anchor !== null, testCase.file + ': inserted tab has a link');
    assert(
      tab && firstChip && firstChip.nextElementSibling === tab,
      testCase.file + ': inserts the tab right after the first chip',
    );
    assert(
      anchor && anchor.textContent.trim() === testCase.expectedLabel,
      testCase.file + ': uses localized label ' + testCase.expectedLabel,
    );
    assert(
      anchor &&
        anchor.getAttribute('href') ===
          'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(testCase.query),
      testCase.file + ': points at Google Maps for the current query',
    );
    assert(
      tab && tab.tagName === 'A',
      testCase.file + ': clones an unselected mobile chip anchor',
    );
    assert(
      tab && !tab.classList.contains('JItdwb'),
      testCase.file + ': does not keep selected-chip styling',
    );
    assert(
      tab && tab.getAttribute('aria-current') === null,
      testCase.file + ': is not marked as the current page',
    );
    assert(
      document.querySelectorAll('#maps-button-tab').length === 1,
      testCase.file + ': inserts only one Maps tab',
    );
  }
}

async function testMobileObserverRestoresTab() {
  const html = stripNativeMaps(loadFixture('mobile-google-de.html'), 'Maps');
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  const { document } = window;
  const tab = mapsTab(document);
  assert(tab !== null, 'mobile observer setup inserted a tab');
  if (tab) tab.remove();
  try {
    await waitFor(document, () => mapsTab(document) !== null, 1000);
    assert(true, 'MutationObserver restores the mobile Maps tab after a redraw');
  } catch {
    assert(false, 'MutationObserver restores the mobile Maps tab after a redraw');
  }
}

async function testDesktopInsertAndSkipNative() {
  {
    const { window } = openPage(
      loadFixture('desktop-google-de.html'),
      'https://www.google.de/search?q=Berlin&hl=de',
    );
    const { document } = window;
    const tab = mapsTab(document);
    const firstItem = document.querySelector('[role="listitem"]');
    assert(tab !== null, 'desktop ARIA layout inserts a Maps tab');
    assert(
      tab && firstItem && firstItem.nextElementSibling === tab,
      'desktop ARIA layout inserts after the first tab',
    );
    assert(
      tabAnchor(tab) && tabAnchor(tab).textContent.trim() === 'Karten',
      'desktop ARIA layout uses the German Maps label',
    );
    assert(
      tab && tab.getAttribute('aria-current') === null,
      'desktop inserted tab is not marked current',
    );
  }

  {
    const { window } = openPage(
      loadFixture('desktop-google-de-native-maps.html'),
      'https://www.google.de/search?q=Berlin&hl=de',
    );
    assert(
      mapsTab(window.document) === null,
      'desktop layout with a native Maps tab does not insert a duplicate',
    );
  }

  {
    const { window } = openPage(
      loadFixture('desktop-classic-hdtb.html'),
      'https://www.google.com/search?q=Berlin',
    );
    const tab = mapsTab(window.document);
    const firstItem = window.document.querySelector('.hdtb-mitem');
    assert(tab !== null, 'classic desktop layout inserts a Maps tab');
    assert(
      tab && firstItem && firstItem.nextElementSibling === tab,
      'classic desktop layout inserts after the first tab',
    );
    assert(
      tab && !tab.classList.contains('hdtb-msel'),
      'classic desktop clone drops the selected-tab class',
    );
  }
}

async function testMobileAriaLayout() {
  const { window } = openPage(
    loadFixture('mobile-aria-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const tab = mapsTab(window.document);
  const firstItem = window.document.querySelector('[role="listitem"]');
  assert(tab !== null, 'mobile ARIA layout inserts a Maps tab');
  assert(
    tab && firstItem && firstItem.nextElementSibling === tab,
    'mobile ARIA layout inserts after the first tab',
  );
}

async function testManifestAndroidAndReadme() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const gecko = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
  const android = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko_android;
  assert(Boolean(android), 'manifest declares gecko_android for Firefox for Android');
  assert(
    gecko && gecko.data_collection_permissions && gecko.data_collection_permissions.required[0] === 'none',
    'manifest keeps data_collection_permissions required none',
  );
  assert(
    gecko && gecko.strict_min_version === '142.0',
    'desktop strict_min_version stays 142.0',
  );
  assert(
    !android || !android.strict_min_version || android.strict_min_version === '142.0',
    'Android min version is 142.0 or inherited from gecko',
  );

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert(/Android/i.test(readme), 'README mentions Firefox for Android');
  assert(/^## 🦊 Install$/m.test(readme), 'README has a user-facing Install section');
  assert(
    readme.includes('TODO-AMO-URL') || /\[Firefox Add-ons \(AMO\)\]\(https:\/\/addons\.mozilla\.org\//.test(readme),
    'README has an AMO install link or a TODO-AMO-URL placeholder',
  );
  assert(/^## 🌍 Compatibility and languages$/m.test(readme), 'README has Compatibility and languages');
  assert(/Kart/.test(readme), 'README mentions the Norwegian Kart label');
  assert(/^## 🔒 Privacy and permissions$/m.test(readme), 'README has Privacy and permissions');
  assert(
    /data_collection_permissions/.test(readme) && /none/.test(readme),
    'README states data_collection_permissions none',
  );
  assert(/^## 🛠️ Development$/m.test(readme), 'README tucks contributor steps under Development');
  assert(/about:debugging/.test(readme), 'README documents temporary loading via about:debugging');
  assert(/node test\/run\.js/.test(readme), 'README documents the local test command');
  assert(/listed/i.test(readme), 'README mentions listed AMO publishing');
  assert(/unlisted|On your own/i.test(readme), 'README still covers unlisted self-distribution');
  assert(
    readme.includes('zip remaps.zip manifest.json content.js icon.svg'),
    'README keeps the archive-root zip command',
  );
  assert(/^## 📄 License$/m.test(readme), 'README has a License section');
  assert(readme.includes('[LICENSE](LICENSE)'), 'README links to the MIT LICENSE file');
  assert(/^## 🇪🇺 Why is the Maps button missing\?$/m.test(readme), 'README explains the EU DMA Maps-tab change');
  assert(/Digital Markets Act/.test(readme) && /March 2024/.test(readme), 'README names the DMA and March 2024');
  assert(/ReMaps/.test(readme) && !/Install Maps button/.test(readme), 'README refers to the add-on as ReMaps');
}

async function main() {
  await testMobileNativeMapsPresent();
  await testMobileInsertWhenMapsMissing();
  await testMobileObserverRestoresTab();
  await testDesktopInsertAndSkipNative();
  await testMobileAriaLayout();
  await testManifestAndroidAndReadme();

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
