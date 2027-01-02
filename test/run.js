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

function openPage(html, url, options) {
  const dom = new JSDOM(html, {
    url,
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  if (options && options.language) {
    Object.defineProperty(dom.window.navigator, 'language', {
      configurable: true,
      get() {
        return options.language;
      },
    });
  }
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

async function testMobileNativeMapsStayUntouched() {
  const cases = [
    {
      file: 'mobile-google-no.html',
      url: 'https://www.google.no/search?q=Oslo&hl=nb',
      nativeLabel: 'Kart',
      previousLabel: 'Alle',
      nextLabel: 'Bilder',
    },
    {
      file: 'mobile-google-de.html',
      url: 'https://www.google.de/search?q=Berlin&hl=de',
      nativeLabel: 'Maps',
      previousLabel: 'News',
      nextLabel: 'Videos',
    },
  ];

  for (const testCase of cases) {
    const html = loadFixture(testCase.file);
    const baseline = new JSDOM(html);
    const before = [...baseline.window.document.querySelectorAll('.kBeHyf a')].find((anchor) => {
      return anchor.textContent.trim() === testCase.nativeLabel;
    });
    const beforeHref = before && before.getAttribute('href');
    const beforeHtml = before && before.outerHTML;
    const resultBefore = baseline.window.document.querySelector('#search a[href*="maps.google.com"]');
    const resultHref = resultBefore && resultBefore.getAttribute('href');

    let thrown = null;
    let window;
    try {
      ({ window } = openPage(html, testCase.url));
    } catch (error) {
      thrown = error;
    }
    assert(thrown === null, testCase.file + ': loading the mobile layout does not throw');
    if (!window) continue;

    const { document } = window;
    const row = document.querySelector('.kBeHyf');
    const native = row && [...row.querySelectorAll('a')].find((anchor) => {
      return anchor.textContent.trim() === testCase.nativeLabel;
    });
    const result = document.querySelector('#search a[href*="maps.google.com"]');

    assert(mapsTab(document) === null, testCase.file + ': still inserts no duplicate Maps tab');
    assert(native !== null && native !== undefined, testCase.file + ': keeps Google’s native Maps tab');
    assert(
      native && native.getAttribute('href') === beforeHref && native.outerHTML === beforeHtml,
      testCase.file + ': does not alter Google’s native Maps tab',
    );
    assert(
      native && native.previousElementSibling && native.previousElementSibling.textContent.trim() === testCase.previousLabel,
      testCase.file + ': leaves the native Maps tab after ' + testCase.previousLabel,
    );
    assert(
      native && native.nextElementSibling && native.nextElementSibling.textContent.trim() === testCase.nextLabel,
      testCase.file + ': leaves the native Maps tab before ' + testCase.nextLabel,
    );
    assert(
      document.querySelector('[href*="/help/terms_maps"]') === null,
      testCase.file + ': has no Maps Terms region',
    );
    assert(mapLinks(document).length === 0, testCase.file + ': adds no map overlay when no map is disabled');
    assert(
      result && result.getAttribute('href') === resultHref && result.closest('a') === result,
      testCase.file + ': leaves the native Maps search-result link unchanged',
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
  assert(manifest.name === 'ReMaps', 'Firefox manifest name is ReMaps');
  assert(
    /^\d+\.\d+(\.\d+)?$/.test(manifest.version),
    'Firefox manifest version looks like a dotted version number',
  );
  assert(
    gecko && gecko.id === 'maps-button@peasyb',
    'Firefox gecko id stays maps-button@peasyb so existing installs can update',
  );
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
  assert(/^## (?:🧩 )?Install$/m.test(readme), 'README has a user-facing Install section');
  assert(
    readme.includes('TODO-AMO-URL') || /\[Firefox Add-ons \(AMO\)\]\(https:\/\/addons\.mozilla\.org\//.test(readme),
    'README has an AMO install link or a TODO-AMO-URL placeholder',
  );
  assert(/Compatibility and languages/.test(readme), 'README has Compatibility and languages');
  assert(/Kart/.test(readme), 'README mentions the Norwegian Kart label');
  assert(
    readme.includes('The first language specified determines the label; if ReMaps doesn\'t translate it, the tab is labeled `Maps`.'),
    'README states that the first specified language determines the label',
  );
  assert(/Privacy and permissions/.test(readme), 'README has Privacy and permissions');
  assert(
    /doesn't require data collection/.test(readme) && /collects no data/.test(readme),
    'README says ReMaps collects no data',
  );
  assert(/Development/.test(readme), 'README tucks contributor steps under Development');
  assert(/about:debugging/.test(readme), 'README documents temporary loading via about:debugging');
  assert(/npm ci/.test(readme) && /npm test/.test(readme), 'README documents npm ci and npm test');
  assert(/listed/i.test(readme), 'README mentions listed AMO publishing');
  assert(/unlisted|On your own/i.test(readme), 'README still covers unlisted self-distribution');
  assert(/npm run build/.test(readme), 'README documents the build command');
  assert(/chrome:\/\/extensions/.test(readme), 'README documents loading unpacked in chrome://extensions');
  assert(
    /\[Chrome Web Store\]\(https:\/\/chromewebstore\.google\.com\/detail\/remaps\/fnjhpbhlfdacabdanmiolpocblgaeiab\)/.test(readme),
    'README has the live Chrome Web Store install link',
  );
  assert(!readme.includes('TODO-CWS-URL'), 'README no longer has a TODO-CWS-URL placeholder');
  assert(/Chrome on Android/.test(readme), 'README notes that Chrome on Android does not support extensions');
  assert(/License/.test(readme), 'README has a License section');
  assert(readme.includes('[LICENSE](LICENSE)'), 'README links to the MIT LICENSE file');
  assert(/Maps button missing/.test(readme), 'README explains the EU DMA Maps-tab change');
  assert(/Digital Markets Act/.test(readme) && /March 2024/.test(readme), 'README names the DMA and March 2024');
  assert(
    /https:\/\/blog\.google\/around-the-globe\/google-europe\/complying-with-the-digital-markets-act\//.test(readme),
    'README links Google’s DMA explanation',
  );
  assert(/ReMaps/.test(readme) && !/Install Maps button/.test(readme), 'README refers to the add-on as ReMaps');
  assert(/CHANGELOG\.md/.test(readme), 'README links the changelog');
  assert(/GitHub Issues/.test(readme), 'README points support at GitHub Issues');
}

function pngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(signature)) {
    throw new Error(filePath + ' is not a PNG');
  }
  if (buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error(filePath + ' is missing a PNG IHDR chunk');
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

const GOOGLE_BE_CASES = [
  {
    file: 'desktop-google-be-all.html',
    url: 'https://www.google.be/search?q=Brussels&hl=en',
    page: 'All',
  },
  {
    file: 'desktop-google-be-images.html',
    url: 'https://www.google.be/search?q=Brussels&hl=en&udm=2',
    page: 'Images',
  },
  {
    file: 'desktop-google-be-forums.html',
    url: 'https://www.google.be/search?q=Brussels&hl=en&udm=forums',
    page: 'Forums',
  },
  {
    file: 'desktop-google-be-news.html',
    url: 'https://www.google.be/search?q=Brussels&hl=en&tbm=nws',
    page: 'News',
  },
];

function directItemLabels(list) {
  return [...list.children]
    .filter((el) => el.nodeType === 1)
    .map((el) => el.textContent.replace(/\s+/g, ' ').trim());
}

function realTabRow(document) {
  for (const list of document.querySelectorAll('[role="list"]')) {
    const labels = directItemLabels(list);
    const hasAll = labels.some((label) => label === 'All' || label.startsWith('All '));
    const hasImages = labels.some((label) => label === 'Images' || label.startsWith('Images '));
    const hasNews = labels.some((label) => label === 'News' || label.startsWith('News '));
    if (hasAll && hasImages && hasNews) return list;
  }
  return null;
}

function moreMenuList(row) {
  return row ? row.querySelector('[role="list"]') : null;
}

function assertMapsTabInRealRow(document, prefix) {
  const tabs = document.querySelectorAll('#maps-button-tab');
  const tab = mapsTab(document);
  const row = realTabRow(document);
  const chips = document.querySelector('.IUOThf');
  const more = moreMenuList(row);

  assert(tabs.length === 1, prefix + ': inserts exactly one Maps tab');
  assert(row !== null, prefix + ': fixture has a real tab row with All, Images and News');
  assert(
    tab && row && tab.parentElement === row,
    prefix + ': inserts the Maps tab as a direct item of the real tab row',
  );
  assert(
    tab && !(chips && chips.contains(tab)),
    prefix + ': does not insert the Maps tab into .IUOThf chips',
  );
  assert(
    tab && !(more && more.contains(tab)),
    prefix + ': does not insert the Maps tab into the More menu list',
  );
}

async function testGoogleBeVerticalPlacement() {
  // The trimmed captures keep class names but drop Google's stylesheets.
  // Each fixture therefore sets inline style="display:none" on the More menu
  // container (.R0DW9c), matching the live collapsed menu.
  for (const testCase of GOOGLE_BE_CASES) {
    const html = loadFixture(testCase.file);
    assert(
      /class="R0DW9c"[^>]*style="display:none"/.test(html),
      testCase.file + ': hides the collapsed More menu with inline display:none for jsdom',
    );
    const { window } = openPage(html, testCase.url);
    assertMapsTabInRealRow(window.document, testCase.page + ' (' + testCase.file + ')');
  }
}

function stripToEarlyTabRow(html) {
  return html
    .replace(/(<div class="vH6rvf[^"]*"[^>]*>)[\s\S]*?(<\/div><\/div><\/div>)/, '$1$2')
    .replace(/<div class="rfiSsc YNk70c">[\s\S]*$/, '</div>\n</body>\n</html>\n');
}

async function testGoogleBeTimingKeepsTabInRow() {
  for (const testCase of GOOGLE_BE_CASES) {
    const settled = loadFixture(testCase.file);
    const early = stripToEarlyTabRow(settled);
    const { window } = openPage(early, testCase.url);
    const { document } = window;
    const row = realTabRow(document);
    assert(
      mapsTab(document) && row && mapsTab(document).parentElement === row,
      testCase.page + ': inserts into the real tab row while the More menu is empty',
    );

    const settledDom = new JSDOM(settled);
    const settledRow = realTabRow(settledDom.window.document);
    const settledMore = moreMenuList(settledRow);
    const liveMore = moreMenuList(row);
    if (liveMore && settledMore) liveMore.innerHTML = settledMore.innerHTML;

    const settledChipsNav = settledDom.window.document.querySelector('.rfiSsc');
    if (settledChipsNav) document.getElementById('cnt').appendChild(settledChipsNav);

    // The tab is already in the row, so waiting on that predicate would succeed
    // immediately. Give the MutationObserver a turn after the More menu and
    // chips populate, then assert the tab stayed in the real row.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assertMapsTabInRealRow(document, testCase.page + ' after More menu' + (settledChipsNav ? ' and chips' : '') + ' populate');
  }
}

function visibleRowLabels(row) {
  return [...row.children]
    .filter((el) => el.nodeType === 1)
    .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function itemLabel(item) {
  return item ? item.textContent.replace(/\s+/g, ' ').trim() : '';
}

async function testUnsupportedLanguageFallsBackToMaps() {
  const html = loadFixture('desktop-google-de.html').replace('lang="de"', 'lang="ar"');
  const { window } = openPage(
    html,
    'https://www.google.de/search?q=Berlin&hl=ar',
    { language: 'nb-NO' },
  );
  const tab = mapsTab(window.document);
  const anchor = tabAnchor(tab);
  assert(tab !== null, 'unsupported hl=ar still inserts a Maps tab');
  assert(
    anchor && anchor.textContent.trim() === 'Maps',
    'explicit unsupported hl=ar uses Maps instead of the page or browser language',
  );
  assert(
    anchor && anchor.getAttribute('aria-label') === 'Maps',
    'unsupported hl=ar sets the Maps aria-label',
  );
}

async function testUnsupportedPageLanguageFallsBackToMaps() {
  const html = loadFixture('desktop-google-de.html').replace('lang="de"', 'lang="ar"');
  const { window } = openPage(
    html,
    'https://www.google.de/search?q=Berlin',
    { language: 'nb-NO' },
  );
  const anchor = tabAnchor(mapsTab(window.document));
  assert(
    anchor && anchor.textContent.trim() === 'Maps',
    'unsupported page language uses Maps instead of the browser language',
  );
}

async function testSupportedLanguageStillWins() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
    { language: 'nb-NO' },
  );
  const anchor = tabAnchor(mapsTab(window.document));
  assert(
    anchor && anchor.textContent.trim() === 'Karten',
    'supported hl=de still uses Karten even when the browser is Norwegian',
  );
}

async function testAiModeFirstPlacesMapsAfterAll() {
  for (const testCase of GOOGLE_BE_CASES) {
    const { window } = openPage(loadFixture(testCase.file), testCase.url);
    const { document } = window;
    const row = realTabRow(document);
    const tab = mapsTab(document);
    const labels = row ? visibleRowLabels(row) : [];
    const allIndex = labels.findIndex((label) => label === 'All' || label.startsWith('All '));
    const mapsIndex = labels.findIndex((label) => label === 'Maps' || label.startsWith('Maps '));
    const imagesIndex = labels.findIndex((label) => label === 'Images' || label.startsWith('Images '));
    const aiIndex = labels.findIndex((label) => label === 'AI Mode' || label.startsWith('AI Mode '));

    assert(aiIndex === 0, testCase.page + ': fixture tab row starts with AI Mode');
    assert(
      tab && row && tab.parentElement === row,
      testCase.page + ': Maps tab stays in the AI Mode-first row',
    );
    assert(
      allIndex !== -1 && mapsIndex === allIndex + 1,
      testCase.page + ': inserts Maps immediately after All',
    );
    assert(
      imagesIndex === mapsIndex + 1,
      testCase.page + ': keeps Images immediately after Maps',
    );
    assert(
      tab && itemLabel(tab.previousElementSibling).startsWith('All'),
      testCase.page + ': previous sibling of Maps is All',
    );
  }
}

async function testAllLikePlacementWithoutEnglishText() {
  const html = loadFixture('desktop-google-de.html').replace(
    '<div role="listitem">\n        <a class="LatpMc nPDzT T3FoJb" href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a>\n      </div>',
    '<div role="listitem">\n        <a class="LatpMc nPDzT" href="/search?q=Berlin&amp;hl=de&amp;udm=50"><span>KI-Modus</span></a>\n      </div>\n      <div role="listitem">\n        <a class="LatpMc nPDzT T3FoJb" href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a>\n      </div>',
  );
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  const tab = mapsTab(window.document);
  const previous = tab && tab.previousElementSibling;
  assert(tab !== null, 'German AI-Mode-first row inserts a Maps tab');
  assert(
    previous && previous.textContent.trim() === 'Alle',
    'identifies Alle without English All text and inserts Maps after it',
  );
}

async function testPlacementFallsBackWhenAllMissing() {
  const html = `<!DOCTYPE html>
<html lang="en">
<body>
  <div id="hdtb" role="navigation">
    <div role="list">
      <div role="listitem">
        <a href="/search?q=Berlin&amp;udm=2" aria-current="page"><span>Images</span></a>
      </div>
      <div role="listitem">
        <a href="/search?q=Berlin&amp;tbm=nws"><span>News</span></a>
      </div>
      <div role="listitem">
        <a href="/search?q=Berlin&amp;udm=7"><span>Videos</span></a>
      </div>
    </div>
  </div>
</body>
</html>`;
  const { window } = openPage(html, 'https://www.google.com/search?q=Berlin&udm=2');
  const tab = mapsTab(window.document);
  const firstItem = window.document.querySelector('[role="listitem"]');
  assert(tab !== null, 'inserts a Maps tab when All cannot be identified');
  assert(
    tab && firstItem && firstItem.nextElementSibling === tab,
    'falls back to inserting after the first tab when All is missing',
  );
}

async function testWithoutAiModeKeepsAllMapsImages() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const list = window.document.querySelector('[role="list"]');
  const labels = list ? visibleRowLabels(list) : [];
  assert(
    labels[0] === 'Alle' && labels[1] === 'Karten' && labels[2] === 'Bilder',
    'without AI Mode the order stays Alle, Karten, Bilder',
  );
}

function moreMenuWithHiddenMaps(html) {
  return html.replace(
    '<span class="R1QWuf">Web</span>',
    '<span class="R1QWuf">Web</span></div></a></div></div></div></div></div><div class="bsmXxe" role="none"><div role="listitem"><a class="C6AK7c" href="https://maps.google.com/maps?q=Brussels"><div class="mXwfNd"><span class="R1QWuf">Maps</span>',
  );
}

async function testHiddenMoreMenuMapsDoesNotSuppressTab() {
  const html = moreMenuWithHiddenMaps(loadFixture('desktop-google-be-all.html'));
  assert(
    /maps\.google\.com\/maps\?q=Brussels/.test(html),
    'hidden More-menu fixture includes a native Maps link',
  );
  const { window } = openPage(html, 'https://www.google.be/search?q=Brussels&hl=en');
  const { document } = window;
  const tab = mapsTab(document);
  const row = realTabRow(document);
  const more = moreMenuList(row);
  assert(tab !== null, 'a Maps link inside the collapsed More menu does not suppress the visible tab');
  assert(
    tab && row && tab.parentElement === row,
    'visible Maps tab is still inserted in the real row when More contains Maps',
  );
  assert(
    more && more.querySelector('a[href*="maps.google.com"]'),
    'collapsed More menu still contains the native Maps link',
  );
}

async function testHiddenDirectMapsDoesNotSuppressTab() {
  const html = loadFixture('desktop-google-de.html').replace(
    '</div>\n  </div>\n  <div role="navigation" aria-label="Seitennavigation">',
    '<div role="listitem" style="display:none"><a href="https://maps.google.de/maps?q=Berlin"><span>Karten</span></a></div>\n    </div>\n  </div>\n  <div role="navigation" aria-label="Seitennavigation">',
  );
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  assert(
    mapsTab(window.document) !== null,
    'a hidden native Maps tab does not suppress the visible ReMaps tab',
  );
}

async function testVisibleDirectNativeMapsStillSkipsInsert() {
  const { window } = openPage(
    loadFixture('desktop-google-de-native-maps.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  assert(
    mapsTab(window.document) === null,
    'a visible direct native Maps tab still suppresses ReMaps',
  );
}

async function testInPageNavigationRefreshesLabelAndRemovesStaleTab() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  const tab = mapsTab(document);
  assert(tab !== null, 'in-page navigation setup inserted a tab');

  window.history.replaceState({}, '', 'https://www.google.de/search?q=Hamburg&hl=nb');
  try {
    await waitFor(document, () => {
      const current = tabAnchor(mapsTab(document));
      return current
        && current.getAttribute('href') === 'https://www.google.com/maps/search/?api=1&query=Hamburg'
        && current.textContent.trim() === 'Kart'
        && current.getAttribute('aria-label') === 'Kart';
    }, 1000);
    const anchor = tabAnchor(mapsTab(document));
    assert(
      anchor && anchor.getAttribute('href') === 'https://www.google.com/maps/search/?api=1&query=Hamburg',
      'in-page query change updates the Maps href',
    );
    assert(
      anchor && anchor.textContent.trim() === 'Kart',
      'in-page language change refreshes the visible Maps label',
    );
    assert(
      anchor && anchor.getAttribute('aria-label') === 'Kart',
      'in-page language change refreshes the Maps aria-label',
    );
  } catch {
    const anchor = tabAnchor(mapsTab(document));
    assert(false, 'in-page query change updates the Maps href');
    assert(
      anchor && anchor.textContent.trim() === 'Kart',
      'in-page language change refreshes the visible Maps label',
    );
    assert(
      anchor && anchor.getAttribute('aria-label') === 'Kart',
      'in-page language change refreshes the Maps aria-label',
    );
  }

  window.history.replaceState({}, '', 'https://www.google.de/search?hl=nb');
  try {
    await waitFor(document, () => mapsTab(document) === null, 1000);
    assert(true, 'removing the query removes the stale Maps tab');
  } catch {
    assert(false, 'removing the query removes the stale Maps tab');
  }
}

async function testDomChangesIgnoredOffSearchPath() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  assert(mapsTab(document) !== null, 'pathname guard setup inserted a tab');
  window.history.replaceState({}, '', 'https://www.google.de/maps?q=Berlin&hl=de');
  try {
    await waitFor(document, () => mapsTab(document) === null, 1000);
    assert(true, 'leaving /search removes the Maps tab');
  } catch {
    assert(false, 'leaving /search removes the Maps tab');
  }

  const tab = mapsTab(document);
  if (tab) tab.remove();
  document.body.appendChild(document.createComment('off-search-restore'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert(
    mapsTab(document) === null,
    'onDomChanged does not restore the Maps tab when location.pathname is not /search',
  );
}

function mapsHrefFor(query) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
}

function tabState(document) {
  const tab = mapsTab(document);
  const anchor = tabAnchor(tab);
  return {
    tab,
    anchor,
    href: anchor ? anchor.getAttribute('href') : null,
    label: anchor ? anchor.textContent.trim() : null,
    aria: anchor ? anchor.getAttribute('aria-label') : null,
    count: document.querySelectorAll('#maps-button-tab').length,
  };
}

async function testUrlOnlyNavigationAndHistory() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Paris&hl=fr',
  );
  const { document } = window;
  assert(tabState(document).label === 'Cartes', 'URL-only navigation setup uses the French Cartes label');

  window.history.pushState({}, '', 'https://www.google.de/search?q=Stavanger&hl=de');
  try {
    await waitFor(document, () => {
      const state = tabState(document);
      return state.href === mapsHrefFor('Stavanger') && state.label === 'Karten' && state.aria === 'Karten';
    }, 1500);
    const state = tabState(document);
    assert(state.href === mapsHrefFor('Stavanger'), 'pushState without a DOM change updates the Maps href');
    assert(state.label === 'Karten' && state.aria === 'Karten', 'pushState without a DOM change updates the Maps label');
  } catch {
    const state = tabState(document);
    assert(false, 'pushState without a DOM change updates the Maps href');
    assert(state.label === 'Karten' && state.aria === 'Karten', 'pushState without a DOM change updates the Maps label');
  }

  const clicked = tabState(document);
  if (clicked.anchor) {
    const stopNav = (event) => event.preventDefault();
    clicked.anchor.addEventListener('click', stopNav);
    clicked.anchor.addEventListener('auxclick', stopNav);
    clicked.anchor.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    clicked.anchor.dispatchEvent(new window.MouseEvent('auxclick', { bubbles: true, cancelable: true }));
    clicked.anchor.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  }
  assert(
    tabState(document).href === mapsHrefFor('Stavanger'),
    'clicking the Maps tab keeps the href for the current query',
  );

  window.history.back();
  try {
    await waitFor(document, () => {
      const state = tabState(document);
      return window.location.search.includes('q=Paris')
        && state.href === mapsHrefFor('Paris')
        && state.label === 'Cartes';
    }, 1500);
    assert(true, 'Back restores the previous Maps href and label');
  } catch {
    assert(false, 'Back restores the previous Maps href and label');
  }

  window.history.forward();
  try {
    await waitFor(document, () => {
      const state = tabState(document);
      return window.location.search.includes('q=Stavanger')
        && state.href === mapsHrefFor('Stavanger')
        && state.label === 'Karten';
    }, 1500);
    assert(true, 'Forward restores the later Maps href and label');
  } catch {
    assert(false, 'Forward restores the later Maps href and label');
  }
}

async function testQueryAndPathRestoreWithoutDomChange() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  assert(mapsTab(document) !== null, 'query restore setup inserted a tab');

  window.history.pushState({}, '', 'https://www.google.de/search?hl=de');
  try {
    await waitFor(document, () => mapsTab(document) === null, 1500);
    assert(true, 'removing q without a DOM change removes the Maps tab');
  } catch {
    assert(false, 'removing q without a DOM change removes the Maps tab');
  }

  window.history.pushState({}, '', 'https://www.google.de/search?q=Hamburg&hl=de');
  try {
    await waitFor(document, () => {
      const state = tabState(document);
      return state.tab && state.href === mapsHrefFor('Hamburg') && state.count === 1;
    }, 1500);
    assert(true, 'restoring q without a DOM change puts the Maps tab back');
  } catch {
    assert(false, 'restoring q without a DOM change puts the Maps tab back');
  }

  window.history.pushState({}, '', 'https://www.google.de/maps?q=Hamburg&hl=de');
  try {
    await waitFor(document, () => mapsTab(document) === null, 1500);
    assert(true, 'leaving /search without a DOM change removes the Maps tab');
  } catch {
    assert(false, 'leaving /search without a DOM change removes the Maps tab');
  }

  window.history.pushState({}, '', 'https://www.google.de/search?q=Hamburg&hl=de');
  try {
    await waitFor(document, () => mapsTab(document) !== null && tabState(document).count === 1, 1500);
    assert(true, 'returning to /search restores exactly one Maps tab');
  } catch {
    assert(false, 'returning to /search restores exactly one Maps tab');
  }
}

async function testWholeRowReplacementKeepsOneTab() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  const nav = document.getElementById('hdtb');
  assert(mapsTab(document) !== null, 'row replacement setup inserted a tab');
  nav.innerHTML = '<div role="list">'
    + '<div role="listitem"><a href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a></div>'
    + '<div role="listitem"><a href="/search?q=Berlin&amp;hl=de&amp;udm=2"><span>Bilder</span></a></div>'
    + '<div role="listitem"><a href="/search?q=Berlin&amp;hl=de&amp;tbm=nws"><span>News</span></a></div>'
    + '</div>';
  try {
    await waitFor(document, () => {
      const tab = mapsTab(document);
      return tab && tab.parentElement === nav.querySelector('[role="list"]')
        && document.querySelectorAll('#maps-button-tab').length === 1;
    }, 1500);
    assert(document.querySelectorAll('#maps-button-tab').length === 1, 'replacing the whole tab row leaves exactly one Maps tab');
    assert(
      mapsTab(document) && mapsTab(document).previousElementSibling
        && mapsTab(document).previousElementSibling.textContent.trim() === 'Alle',
      'replacing the whole tab row puts Maps back after Alle',
    );
  } catch {
    assert(document.querySelectorAll('#maps-button-tab').length === 1, 'replacing the whole tab row leaves exactly one Maps tab');
    assert(false, 'replacing the whole tab row puts Maps back after Alle');
  }
}

function verticalRowHtml(options) {
  const allLabel = options.allLabel;
  const imagesLabel = options.imagesLabel;
  const ai = options.aiMode
    ? '<div role="listitem"><a href="/search?q=' + options.query + '&amp;hl=' + options.hl + '&amp;aep=1"><span>' + options.aiLabel + '</span></a></div>'
    : '';
  const allCurrent = options.vertical === 'all';
  const allHref = allCurrent
    ? ''
    : ' href="/search?q=' + options.query + '&amp;hl=' + options.hl + '"';
  const imagesCurrent = options.vertical === 'images' ? ' aria-current="page"' : '';
  const allCurrentAttr = allCurrent ? ' aria-current="page"' : '';
  return '<!DOCTYPE html><html lang="' + options.hl + '"><body>'
    + '<div role="navigation"><div role="list">'
    + ai
    + '<div role="listitem"><a' + allHref + allCurrentAttr + '><span>' + allLabel + '</span></a></div>'
    + '<div role="listitem"><a href="/search?q=' + options.query + '&amp;hl=' + options.hl + '&amp;udm=2"' + imagesCurrent + '><span>' + imagesLabel + '</span></a></div>'
    + '<div role="listitem"><a href="/search?q=' + options.query + '&amp;hl=' + options.hl + '&amp;tbm=nws"><span>News</span></a></div>'
    + '</div></div></body></html>';
}

async function testLocalizedAllPlacement() {
  const cases = [
    { hl: 'nb', allLabel: 'Alle', imagesLabel: 'Bilder', mapsLabel: 'Kart', aiLabel: 'AI-modus', query: 'Oslo', host: 'www.google.no' },
    { hl: 'de', allLabel: 'Alle', imagesLabel: 'Bilder', mapsLabel: 'Karten', aiLabel: 'KI-Modus', query: 'Berlin', host: 'www.google.de' },
    { hl: 'fr', allLabel: 'Tous', imagesLabel: 'Images', mapsLabel: 'Cartes', aiLabel: 'Mode IA', query: 'Paris', host: 'www.google.fr' },
  ];
  for (const testCase of cases) {
    for (const vertical of ['all', 'images']) {
      const html = verticalRowHtml({ ...testCase, vertical, aiMode: true });
      const url = 'https://' + testCase.host + '/search?q=' + testCase.query + '&hl=' + testCase.hl
        + (vertical === 'images' ? '&udm=2' : '');
      const { window } = openPage(html, url);
      const tab = mapsTab(window.document);
      const previous = tab && tab.previousElementSibling;
      assert(tab !== null, testCase.hl + ' ' + vertical + ': inserts a Maps tab on an AI-Mode-first row');
      assert(
        previous && previous.textContent.trim() === testCase.allLabel,
        testCase.hl + ' ' + vertical + ': places Maps after ' + testCase.allLabel,
      );
      assert(
        tabAnchor(tab) && tabAnchor(tab).textContent.trim() === testCase.mapsLabel,
        testCase.hl + ' ' + vertical + ': uses the ' + testCase.mapsLabel + ' label',
      );
    }
  }
}

async function testMobileAiModeFirstPlacement() {
  const html = stripNativeMaps(loadFixture('mobile-google-de.html'), 'Maps').replace(
    '<span class="JItdwb">Alle</span>',
    '<a class="YyZoAe" href="https://www.google.de/search?q=Berlin&amp;hl=de&amp;aep=1">KI-Modus</a><span class="JItdwb">Alle</span>',
  );
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  const tab = mapsTab(window.document);
  const previous = tab && tab.previousElementSibling;
  assert(tab !== null, 'mobile AI-Mode-first row inserts a Maps tab');
  assert(
    previous && previous.textContent.trim() === 'Alle',
    'mobile AI-Mode-first row places Maps after Alle',
  );
}

async function testDirectNativeMapsLinkIsDetected() {
  const html = `<!DOCTYPE html>
<html lang="de">
<body>
  <div id="hdtb" role="navigation">
    <div role="list">
      <div role="listitem">
        <a href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a>
      </div>
      <a href="https://maps.google.de/maps?q=Berlin"><span>Karten</span></a>
      <div role="listitem">
        <a href="/search?q=Berlin&amp;hl=de&amp;udm=2"><span>Bilder</span></a>
      </div>
      <div role="listitem">
        <a href="/search?q=Berlin&amp;hl=de&amp;tbm=nws"><span>News</span></a>
      </div>
    </div>
  </div>
</body>
</html>`;
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  assert(
    mapsTab(window.document) === null,
    'a visible native Maps link placed directly in the list suppresses ReMaps',
  );
}

async function testHiddenMoreMapsAddedAfterInsert() {
  const { window } = openPage(
    loadFixture('desktop-google-be-all.html'),
    'https://www.google.be/search?q=Brussels&hl=en',
  );
  const { document } = window;
  const row = realTabRow(document);
  const more = moreMenuList(row);
  assert(mapsTab(document) !== null, 'More-menu Maps setup inserted a tab');
  if (more) {
    more.insertAdjacentHTML(
      'beforeend',
      '<div role="listitem"><a href="https://maps.google.com/maps?q=Brussels"><span>Maps</span></a></div>',
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert(
    mapsTab(document) !== null && document.querySelectorAll('#maps-button-tab').length === 1,
    'adding a hidden Maps link to More after insertion keeps the visible tab',
  );
}

async function testVisibleNativeMapsAppearingLater() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  const list = document.querySelector('[role="list"]');
  assert(mapsTab(document) !== null, 'late native Maps setup inserted a tab');
  list.insertAdjacentHTML(
    'beforeend',
    '<div role="listitem"><a href="https://maps.google.de/maps?q=Berlin"><span>Karten</span></a></div>',
  );
  try {
    await waitFor(document, () => mapsTab(document) === null, 1500);
    assert(true, 'a visible native Maps tab appearing later removes the ReMaps tab');
  } catch {
    assert(false, 'a visible native Maps tab appearing later removes the ReMaps tab');
  }
}

async function testRepositionsWhenRowIsReordered() {
  const html = loadFixture('desktop-google-de.html').replace(
    '<div role="listitem">\n        <a class="LatpMc nPDzT T3FoJb" href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a>\n      </div>',
    '<div role="listitem">\n        <a class="LatpMc nPDzT" href="/search?q=Berlin&amp;hl=de&amp;udm=50"><span>KI-Modus</span></a>\n      </div>\n      <div role="listitem">\n        <a class="LatpMc nPDzT T3FoJb" href="/search?q=Berlin&amp;hl=de" aria-current="page"><span>Alle</span></a>\n      </div>',
  );
  const { window } = openPage(html, 'https://www.google.de/search?q=Berlin&hl=de');
  const { document } = window;
  const list = document.querySelector('[role="list"]');
  const tab = mapsTab(document);
  assert(tab !== null, 'reorder setup inserted a tab');
  if (tab && list) list.insertBefore(tab, list.firstElementChild);
  try {
    await waitFor(document, () => {
      const current = mapsTab(document);
      return current && current.previousElementSibling
        && current.previousElementSibling.textContent.trim() === 'Alle';
    }, 1500);
    assert(true, 'reorders the Maps tab back to immediately after Alle');
  } catch {
    assert(false, 'reorders the Maps tab back to immediately after Alle');
  }
}

async function testChangelog102() {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert(/^## 1\.0\.2\b/m.test(changelog), 'CHANGELOG has a 1.0.2 entry');
  assert(/2026-12-30/.test(changelog), 'CHANGELOG dates the 1.0.2 entry');
  assert(/^## 1\.1\.0\b/m.test(changelog), 'CHANGELOG has a 1.1.0 entry');
  assert(/2027-01-01/.test(changelog), 'CHANGELOG dates the 1.1.0 entry');
}

const MAP_LINK_SELECTOR = 'a.maps-button-map-link';

function mapLinks(document) {
  return [...document.querySelectorAll(MAP_LINK_SELECTOR)];
}

function mapRegion(document) {
  return document.querySelector('[role="region"]');
}

function mapTerms(document) {
  return document.querySelector('a[href*="/help/terms_maps"]');
}

function nearbyMapControls(document) {
  const region = mapRegion(document);
  if (!region) return [];
  const wrapper = region.parentElement;
  const host = wrapper && wrapper.parentElement;
  const inside = [...region.querySelectorAll('[role="button"]')];
  if (!wrapper || !host) return inside;
  const beside = [...wrapper.querySelectorAll('[role="button"]')].filter((button) => !region.contains(button));
  const expand = [...host.children].filter((child) => {
    return child !== wrapper && child.getAttribute('role') === 'button';
  });
  return inside.concat(beside, expand);
}

function unrelatedPanelButton(document) {
  return document.querySelector('[aria-label="Del"]');
}

async function testDisabledKnowledgePanelMapsBecomeLinks() {
  const cases = [
    {
      file: 'desktop-map-oslo.html',
      url: 'https://www.google.no/search?q=Oslo&hl=nb',
      query: 'Oslo',
      label: 'Kart',
    },
    {
      file: 'desktop-map-brussels.html',
      url: 'https://www.google.be/search?q=Brussels&hl=en',
      query: 'Brussels',
      label: 'Maps',
    },
    {
      file: 'desktop-map-berlin.html',
      url: 'https://www.google.de/search?q=Berlin&hl=de',
      query: 'Berlin',
      label: 'Karten',
    },
  ];

  for (const testCase of cases) {
    const { window } = openPage(loadFixture(testCase.file), testCase.url);
    const { document } = window;
    const links = mapLinks(document);
    const link = links[0];
    const region = mapRegion(document);
    const terms = mapTerms(document);
    const controls = nearbyMapControls(document);

    assert(links.length === 1, testCase.file + ': inserts one Maps link for the disabled map');
    assert(region && link && link.parentElement === region, testCase.file + ': places the link inside the map region');
    assert(
      link && link.getAttribute('href') === mapsHrefFor(testCase.query),
      testCase.file + ': points the map link at Google Maps for the current query',
    );
    assert(
      link && link.getAttribute('aria-label') === testCase.label,
      testCase.file + ': labels the map link ' + testCase.label,
    );
    assert(link && link.textContent.trim() === '', testCase.file + ': keeps the map link visually empty');
    assert(
      link && link.style.pointerEvents === 'auto',
      testCase.file + ': lets the overlay receive clicks through the disabled map',
    );
    assert(terms && link && !link.contains(terms), testCase.file + ': does not wrap the Terms link');
    assert(
      Boolean(link) && controls.length >= 2 && controls.every((control) => !link.contains(control)),
      testCase.file + ': does not cover expand, collapse, or zoom controls',
    );
    assert(
      terms && window.getComputedStyle(terms).pointerEvents !== 'none',
      testCase.file + ': keeps the Terms link usable',
    );
    assert(
      controls.every((control) => window.getComputedStyle(control).pointerEvents !== 'none'),
      testCase.file + ': keeps expand and zoom controls usable',
    );
    assert(
      controls.every((control) => Number(control.style.zIndex) > Number(link.style.zIndex)),
      testCase.file + ': stacks expand and zoom above the map link',
    );
    if (testCase.file === 'desktop-map-oslo.html') {
      const share = unrelatedPanelButton(document);
      assert(share !== null, 'desktop-map-oslo.html: fixture includes an unrelated Share button');
      assert(
        share && share.style.pointerEvents === 'none' && share.style.zIndex === '',
        'desktop-map-oslo.html: leaves an unrelated panel button untouched',
      );
    }
  }
}

async function testMapLinkIsIdempotent() {
  const { window } = openPage(
    loadFixture('desktop-map-brussels.html'),
    'https://www.google.be/search?q=Brussels&hl=en',
  );
  const { document } = window;
  assert(mapLinks(document).length === 1, 'idempotent map setup inserted one link');
  document.body.appendChild(document.createComment('map-redraw'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert(mapLinks(document).length === 1, 'a later DOM change does not insert a second map link');
}

async function testEnabledMapIsLeftAlone() {
  const html = loadFixture('desktop-map-brussels.html').replace(
    'style="visibility:visible;pointer-events:none;position:absolute;inset:0"',
    'style="visibility:visible;position:absolute;inset:0"',
  );
  const { window } = openPage(html, 'https://www.google.be/search?q=Brussels&hl=en');
  assert(
    mapLinks(window.document).length === 0,
    'a knowledge-panel map that is not disabled is left untouched',
  );
}

async function testAlreadyLinkedMapIsLeftAlone() {
  const html = loadFixture('desktop-map-brussels.html').replace(
    '<img alt="" src="blob:https://www.google.be/brussels-tile">',
    '<a href="https://www.google.com/maps/search/?api=1&amp;query=Brussels"><img alt="" src="blob:https://www.google.be/brussels-tile"></a>',
  );
  const { window } = openPage(html, 'https://www.google.be/search?q=Brussels&hl=en');
  assert(
    window.document.querySelector('[role="region"] a[href*="/maps/"]'),
    'already-linked fixture keeps a native Maps link inside the region',
  );
  assert(
    mapLinks(window.document).length === 0,
    'a map that is already inside a Maps link is left untouched',
  );
}

async function testMapHrefUpdatesOnQueryChange() {
  const { window } = openPage(
    loadFixture('desktop-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  assert(
    mapLinks(document)[0] && mapLinks(document)[0].getAttribute('href') === mapsHrefFor('Oslo'),
    'query-change map setup uses the Oslo href',
  );
  window.history.replaceState({}, '', 'https://www.google.no/search?q=Bergen&hl=nb');
  try {
    await waitFor(document, () => {
      const link = mapLinks(document)[0];
      return link && link.getAttribute('href') === mapsHrefFor('Bergen');
    }, 1500);
    assert(true, 'changing the search query updates the map link href');
  } catch {
    assert(false, 'changing the search query updates the map link href');
  }
}

async function testMapLinkRemovedOffSearch() {
  const { window } = openPage(
    loadFixture('desktop-map-berlin.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  assert(mapLinks(document).length === 1, 'off-search map setup inserted a link');
  window.history.replaceState({}, '', 'https://www.google.de/maps?q=Berlin&hl=de');
  try {
    await waitFor(document, () => mapLinks(document).length === 0, 1500);
    assert(true, 'leaving /search removes the map link');
  } catch {
    assert(false, 'leaving /search removes the map link');
  }
}

async function testMapLinkRemovedWhenQueryGone() {
  const { window } = openPage(
    loadFixture('desktop-map-berlin.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  assert(mapLinks(document).length === 1, 'empty-query map setup inserted a link');
  window.history.replaceState({}, '', 'https://www.google.de/search?hl=de');
  try {
    await waitFor(document, () => mapLinks(document).length === 0, 1500);
    assert(true, 'removing the query removes the map link');
  } catch {
    assert(false, 'removing the query removes the map link');
  }
}

async function testPagesWithoutMapsGetNoMapLink() {
  const cases = [
    ['desktop-google-de.html', 'https://www.google.de/search?q=Berlin&hl=de'],
    ['desktop-google-be-all.html', 'https://www.google.be/search?q=Brussels&hl=en'],
    ['mobile-google-no.html', 'https://www.google.no/search?q=Oslo&hl=nb'],
    ['mobile-google-de.html', 'https://www.google.de/search?q=Berlin&hl=de'],
  ];
  for (const [file, url] of cases) {
    const { window } = openPage(loadFixture(file), url);
    assert(mapLinks(window.document).length === 0, file + ': adds no map link when the page has no knowledge-panel map');
  }
}

async function testNoMapWorkWithoutTermsLink() {
  const html = loadFixture('desktop-map-oslo.html').replace(
    '<a href="https://www.google.com/intl/no-NO/help/terms_maps/">Vilkår</a>',
    '',
  );
  const { window } = openPage(html, 'https://www.google.no/search?q=Oslo&hl=nb');
  assert(
    mapLinks(window.document).length === 0,
    'does no map-link work when the page has no Maps Terms link',
  );
}

async function testMapStylesStayPutOnRepeatSync() {
  const { window } = openPage(
    loadFixture('desktop-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  const terms = mapTerms(document);
  const expand = document.querySelector('[aria-label="Vis kartet"]');
  assert(terms && expand, 'style-idempotence setup found Terms and expand');
  const termsZ = terms && terms.style.zIndex;
  const expandZ = expand && expand.style.zIndex;
  document.body.appendChild(document.createComment('repeat-map-sync'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert(terms && terms.style.zIndex === termsZ, 'repeat map sync does not rewrite Terms styles');
  assert(expand && expand.style.zIndex === expandZ, 'repeat map sync does not rewrite expand styles');
}

async function testExpandInsideRegionStaysAboveTiles() {
  const { window } = openPage(
    loadFixture('desktop-map-expand-inside.html'),
    'https://www.google.com/search?q=Opstadveien+1&hl=no',
  );
  const { document } = window;
  const link = mapLinks(document)[0];
  const expand = document.querySelector('[aria-label="Vis hele kartet"]');
  const tiles = mapTerms(document) && mapTerms(document).parentElement;
  assert(link !== undefined, 'expand-inside fixture gets a Maps link');
  assert(expand !== null, 'expand-inside fixture keeps the expand control');
  assert(
    expand && link && Number(expand.style.zIndex) > Number(tiles && tiles.style.zIndex),
    'expand inside the region stacks above the raised Terms tile layer',
  );
  assert(
    expand && window.getComputedStyle(expand).pointerEvents !== 'none',
    'expand inside the region stays clickable',
  );
}

async function testLocalLuMapGetsLinkWhenAnchorHasNoHref() {
  const { window } = openPage(
    loadFixture('desktop-lu-map-pizza.html'),
    'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
  );
  const { document } = window;
  const thumbs = [...document.querySelectorAll('[id="lu_map"]')];
  const blank = thumbs[0] && thumbs[0].closest('a');
  const linked = thumbs[1] && thumbs[1].closest('a');
  assert(thumbs.length === 2, 'local-results fixture keeps both lu_map thumbnails');
  assert(
    blank && blank.getAttribute('href') === mapsHrefFor('pizza ålgård'),
    'an lu_map anchor with no href opens Google Maps for the search',
  );
  assert(
    linked && linked.getAttribute('href') === 'https://www.google.com/maps/search/?api=1&query=already-linked',
    'an lu_map that already links to Maps is left unchanged',
  );
  assert(
    document.querySelectorAll('a.' + 'maps-button-map-link').length === 1,
    'only the unlinked lu_map anchor is adopted',
  );

  document.body.appendChild(document.createComment('lu-map-resync'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  const thumbsAfter = [...document.querySelectorAll('[id="lu_map"]')];
  const blankAfter = thumbsAfter[0] && thumbsAfter[0].closest('a');
  assert(thumbsAfter.length === 2, 'a later sync keeps both lu_map thumbnails');
  assert(
    blankAfter && blankAfter.getAttribute('href') === mapsHrefFor('pizza ålgård'),
    'a later sync keeps the adopted local-results Maps link',
  );
  assert(
    blankAfter && blankAfter.querySelector('[id="lu_map"]'),
    'a later sync does not remove the adopted local-results thumbnail',
  );
}

async function testPlacePanelCollageMapTileOpensMaps() {
  const { window } = openPage(
    loadFixture('desktop-kongeparken-collage.html'),
    'https://www.google.com/search?q=kongeparken&hl=no',
  );
  const { document } = window;
  const collage = document.getElementById('collage');
  const mapAnchor = document.getElementById('collage-map');
  const photo = document.getElementById('collage-photo');
  const photoButton = photo && photo.closest('button');
  const outside = document.getElementById('collage-outside');
  const mapTile = document.getElementById('collage-map-tile');
  assert(Boolean(collage && mapAnchor && photo && outside && photoButton), 'collage fixture keeps the photo and map tiles');
  assert(
    mapAnchor && mapAnchor.getAttribute('href') === mapsHrefFor('kongeparken'),
    'the collage map tile opens Google Maps for the search',
  );
  assert(mapAnchor && mapAnchor.querySelector('[id="lu_map"]') === document.getElementById('lu_map'), 'the collage map tile keeps Google’s own anchor and thumbnail');
  assert(mapAnchor.style.cursor === '' && mapAnchor.style.pointerEvents === '', 'the collage map tile keeps its original styles');
  assert(photoButton && photoButton.tagName === 'BUTTON' && !photoButton.hasAttribute('href'), 'photo tiles stay photo-viewer buttons');
  assert(photo.isConnected && mapTile && mapTile.isConnected, 'the collage images stay in the page');
  assert(
    [...collage.querySelectorAll('a.maps-button-map-link')].every((link) => link === mapAnchor),
    'the collage gets no extra Maps overlay',
  );

  const photoMarkup = photoButton.outerHTML;
  document.body.appendChild(document.createComment('collage-resync'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert(document.getElementById('collage-map') === mapAnchor, 'a later sync keeps the same collage map anchor');
  assert(document.getElementById('collage-photo') && document.getElementById('collage-map-tile'), 'a later sync leaves the collage images in place');
  assert(document.getElementById('collage-photo').closest('button').outerHTML === photoMarkup, 'a later sync leaves the photo tile unchanged');
  assert(
    document.getElementById('collage-map').getAttribute('href') === mapsHrefFor('kongeparken'),
    'a later sync keeps the collage Maps href',
  );
  assert(
    document.getElementById('collage-outside').getAttribute('href') === 'https://www.google.com/local/place/fid/0x0:0x0/photosphere',
    'the collage street-view link stays unchanged',
  );
}

async function testOsloMobileCollapsedMapOpensMapsAndKeepsExpand() {
  const { window } = openPage(
    loadFixture('mobile-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  const preview = document.querySelector('[aria-label="Vis kartet"]');
  const region = document.querySelector('[role="region"]');
  const icon = document.getElementById('oslo-mobile-expand-icon');
  const hiddenLink = region && region.querySelector(':scope > a.maps-button-map-link');
  const previewLink = preview && preview.querySelector(':scope > a.maps-button-map-link');
  assert(Boolean(preview && region && icon), 'Oslo mobile fixture keeps the preview, hidden map, and expand icon');
  assert(hiddenLink === null, 'Oslo mobile does not put the Maps link on the hidden interactive map');
  assert(Boolean(previewLink), 'Oslo mobile puts the Maps link on the visible collapsed preview');
  assert(
    previewLink && previewLink.getAttribute('href') === mapsHrefFor('Oslo'),
    'Oslo mobile collapsed preview opens Google Maps for the search',
  );
  assert(
    icon && icon.style.pointerEvents !== 'auto' && window.getComputedStyle(icon).pointerEvents === 'none',
    'Oslo mobile leaves the decorative expand icon click-through',
  );

  if (previewLink) {
    previewLink.addEventListener('click', (event) => event.preventDefault());
    let previewClicks = 0;
    preview.addEventListener('click', () => {
      previewClicks += 1;
    });
    previewLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert(previewClicks === 0, 'a collapsed Oslo mobile map click does not reach Google’s expand preview');
  } else {
    assert(false, 'a collapsed Oslo mobile map click does not reach Google’s expand preview');
  }
}

async function testOsloMobileExpandedMapGetsNativeInteractionBack() {
  const { window } = openPage(
    loadFixture('mobile-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  const preview = document.querySelector('[aria-label="Vis kartet"]');
  const collapse = document.querySelector('[aria-label="Skjul kartet"]');
  const map = document.getElementById('oslo-mobile-map');
  assert(mapLinks(document).length === 1, 'Oslo mobile expanded-map setup starts with a Maps link');

  preview.style.display = 'none';
  collapse.style.display = 'block';
  map.style.visibility = 'visible';
  try {
    await waitFor(document, () => mapLinks(document).length === 0, 1500);
    assert(true, 'expanding the Oslo mobile map removes the Maps overlay');
  } catch {
    assert(false, 'expanding the Oslo mobile map removes the Maps overlay');
  }

  preview.style.display = 'block';
  collapse.style.display = 'none';
  map.style.visibility = 'hidden';
  try {
    await waitFor(document, () => mapLinks(document).length === 1, 1500);
    assert(true, 'collapsing the Oslo mobile map puts the Maps link back');
  } catch {
    assert(false, 'collapsing the Oslo mobile map puts the Maps link back');
  }
}

function osloMobileIconStaysVisible(document, window) {
  const preview = document.querySelector('[aria-label="Vis kartet"]');
  const icon = document.getElementById('oslo-mobile-expand-icon');
  const link = preview && preview.querySelector(':scope > a.maps-button-map-link');
  if (!preview || !icon || !link) return false;
  if (icon.style.display === 'none' || icon.hidden) return false;
  if (window.getComputedStyle(icon).visibility === 'hidden') return false;
  if (window.getComputedStyle(icon).display === 'none') return false;
  const previewZ = Number(preview.style.zIndex) || 0;
  const iconZ = Number(icon.style.zIndex) || 0;
  const linkZ = Number(link.style.zIndex) || 0;
  // A raised preview or overlay paints over the decorative expand icon.
  return iconZ > previewZ && iconZ > linkZ;
}

async function testOsloMobileExpandIconSurvivesRepeatedCycles() {
  const { window } = openPage(
    loadFixture('mobile-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  const preview = document.querySelector('[aria-label="Vis kartet"]');
  const collapse = document.querySelector('[aria-label="Skjul kartet"]');
  const map = document.getElementById('oslo-mobile-map');
  const icon = document.getElementById('oslo-mobile-expand-icon');
  assert(mapLinks(document).length === 1, 'Oslo mobile cycle setup starts with a Maps link on first load');
  assert(osloMobileIconStaysVisible(document, window), 'Oslo mobile expand icon stays visible on first load');
  assert(
    icon && icon.style.pointerEvents !== 'auto' && window.getComputedStyle(icon).pointerEvents === 'none',
    'Oslo mobile expand icon stays click-through on first load',
  );

  for (let cycle = 1; cycle <= 3; cycle += 1) {
    preview.style.display = 'none';
    collapse.style.display = 'block';
    map.style.visibility = 'visible';
    try {
      await waitFor(document, () => mapLinks(document).length === 0, 1500);
      assert(true, 'Oslo mobile expand cycle ' + cycle + ' removes the Maps overlay');
    } catch {
      assert(false, 'Oslo mobile expand cycle ' + cycle + ' removes the Maps overlay');
    }

    preview.style.display = 'block';
    collapse.style.display = 'none';
    map.style.visibility = 'hidden';
    try {
      await waitFor(document, () => mapLinks(document).length === 1, 1500);
      assert(true, 'Oslo mobile collapse cycle ' + cycle + ' puts the Maps link back');
    } catch {
      assert(false, 'Oslo mobile collapse cycle ' + cycle + ' puts the Maps link back');
    }
    assert(
      osloMobileIconStaysVisible(document, window),
      'Oslo mobile expand icon stays visible after collapse cycle ' + cycle,
    );
    assert(
      icon && window.getComputedStyle(icon).pointerEvents === 'none',
      'Oslo mobile expand icon stays click-through after collapse cycle ' + cycle,
    );
  }
}

async function testLiveLocalMapsOpenMapsAndKeepExpand() {
  const cases = [
    {
      file: 'desktop-local-map-pizza.html',
      url: 'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
      query: 'pizza ålgård',
    },
    {
      file: 'desktop-address-map-algard.html',
      url: 'https://www.google.com/search?q=Opstadveien+1+%C3%85lg%C3%A5rd&hl=no',
      query: 'Opstadveien 1 Ålgård',
    },
    {
      file: 'mobile-local-map-pizza-live.html',
      url: 'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
      query: 'pizza ålgård',
    },
  ];

  for (const testCase of cases) {
    const { window } = openPage(loadFixture(testCase.file), testCase.url);
    const { document } = window;
    const link = mapLinks(document)[0];
    const expand = document.querySelector('[aria-label="Vis hele kartet"]');
    const region = document.querySelector('[role="region"]');
    assert(Boolean(link), testCase.file + ': an unlinked expandable map gets a Maps link');
    assert(
      link && link.getAttribute('href') === mapsHrefFor(testCase.query),
      testCase.file + ': the map link opens Google Maps for the search',
    );
    assert(
      region && link && link.parentElement === region,
      testCase.file + ': the Maps link sits on the map region',
    );
    assert(
      expand && link && !link.contains(expand) && Number(expand.style.zIndex) > Number(link.style.zIndex),
      testCase.file + ': expand stays above the Maps link',
    );
    assert(
      expand && window.getComputedStyle(expand).pointerEvents !== 'none',
      testCase.file + ': expand stays clickable',
    );
    const tile = document.querySelector('[data-map-tile]');
    const terms = document.querySelector('a[href*="/help/terms_maps"]');
    if (tile) {
      assert(
        window.getComputedStyle(tile).pointerEvents === 'none',
        testCase.file + ': map tiles let clicks reach the Maps link',
      );
      assert(
        terms && window.getComputedStyle(terms).pointerEvents !== 'none',
        testCase.file + ': Terms stays clickable above the map tiles',
      );
    }
  }
}

async function testCollapsedMapGestureDoesNotReachRegion() {
  const { window } = openPage(
    loadFixture('desktop-local-map-pizza.html'),
    'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
  );
  const { document } = window;
  const link = mapLinks(document)[0];
  const terms = document.querySelector('a[href*="/help/terms_maps"]');
  const region = document.querySelector('[role="region"]');
  let regionClicks = 0;
  region.addEventListener('click', () => {
    regionClicks += 1;
  });
  link.addEventListener('click', (event) => event.preventDefault());
  terms.addEventListener('click', (event) => event.preventDefault());
  link.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  link.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  terms.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(regionClicks === 0, 'a collapsed map-body or Terms click does not reach Google’s expand handler');
}

async function testExpandedMapGetsNativeInteractionBack() {
  const { window } = openPage(
    loadFixture('desktop-local-map-pizza.html'),
    'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
  );
  const { document } = window;
  const expand = document.querySelector('[aria-label="Vis hele kartet"]');
  const collapse = document.querySelector('[aria-label="Skjul kartet"]');
  const tile = document.querySelector('[data-map-tile]');
  assert(mapLinks(document).length === 1, 'expanded-map setup starts with a Maps link');
  expand.style.display = 'none';
  collapse.style.display = 'block';
  try {
    await waitFor(document, () => mapLinks(document).length === 0, 1500);
    assert(true, 'expanding the map removes the Maps overlay');
  } catch {
    assert(false, 'expanding the map removes the Maps overlay');
  }
  assert(
    tile && window.getComputedStyle(tile).pointerEvents !== 'none',
    'expanding the map restores tile pointer events',
  );

  expand.style.display = 'block';
  collapse.style.display = 'none';
  try {
    await waitFor(document, () => mapLinks(document).length === 1, 1500);
    assert(true, 'collapsing the map puts the Maps link back');
  } catch {
    assert(false, 'collapsing the map puts the Maps link back');
  }
}

async function testMapStackingStaysInsideMap() {
  const cases = [
    ['desktop-map-oslo.html', 'https://www.google.no/search?q=Oslo&hl=nb'],
    ['desktop-local-map-pizza.html', 'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no'],
    ['desktop-address-map-algard.html', 'https://www.google.com/search?q=Opstadveien+1+%C3%85lg%C3%A5rd&hl=no'],
    ['mobile-local-map-pizza-live.html', 'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no'],
  ];
  for (const [file, url] of cases) {
    const { window } = openPage(loadFixture(file), url);
    const { document } = window;
    const raised = [...document.querySelectorAll('[style*="z-index"]')].filter((el) => {
      const z = Number(el.style.zIndex);
      return z >= 1000 && z <= 1003;
    });
    assert(raised.length > 0, file + ': map restore raises overlay or control stacking');
    assert(
      raised.every((el) => {
        let node = el.parentElement;
        while (node && node !== document.body && node !== document.documentElement) {
          if (node.style.isolation === 'isolate') return true;
          node = node.parentElement;
        }
        return false;
      }),
      file + ': every raised map z-index stays under an isolated map ancestor',
    );
  }
}

async function testLinkedExpandableMapIsLeftAlone() {
  const html = `<!DOCTYPE html><html lang="nb"><body>
    <div role="region" aria-label="Kart over Steder">
      <div role="button" tabindex="0" aria-expanded="false" aria-label="Vis hele kartet"></div>
      <a href="https://www.google.com/maps/search/?api=1&amp;query=already-linked">Kart</a>
      <a href="https://www.google.com/intl/no-NO/help/terms_maps/">Vilkår</a>
    </div>
  </body></html>`;
  const { window } = openPage(html, 'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no');
  assert(
    window.document.querySelector('[role="region"] a[href*="already-linked"]'),
    'linked expandable fixture keeps a native Maps link inside the region',
  );
  assert(
    mapLinks(window.document).length === 0,
    'an expandable map that already links to Maps is left untouched',
  );
}

async function testMobileLocalMapGetsLinkAndKeepsExpand() {
  const { window } = openPage(
    loadFixture('mobile-local-map-pizza.html'),
    'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
  );
  const { document } = window;
  const link = mapLinks(document).find((anchor) => anchor.getAttribute('data-maps-button-adopted') !== '1' && anchor.classList.contains('maps-button-map-link') && anchor.parentElement && anchor.parentElement.getAttribute('role') === 'region');
  const expand = document.querySelector('[aria-label="Vis hele kartet"]');
  const native = document.querySelector('a[href*="native-place"]');
  assert(Boolean(link), 'mobile local-results map gets a Maps link when the region is disabled');
  assert(
    link && link.getAttribute('href') === mapsHrefFor('pizza ålgård'),
    'mobile local-results map points at Google Maps for the search',
  );
  assert(
    expand && link && !link.contains(expand) && Number(expand.style.zIndex) > Number(link.style.zIndex),
    'mobile expand control stays above the map link',
  );
  assert(
    native && native.getAttribute('href') === 'https://www.google.com/maps/search/?api=1&query=native-place',
    'a native mobile place Maps link is left unchanged',
  );
}

async function testFooterTermsRegionGetsNoMapLink() {
  const html = `<!DOCTYPE html><html lang="nb"><body>
    <div role="region" aria-label="Bunntekst" style="pointer-events:none">
      <a href="https://www.google.com/intl/no-NO/help/terms_maps/">Vilkår</a>
      <a href="https://www.google.no/preferences">Innstillinger</a>
    </div>
  </body></html>`;
  const { window } = openPage(html, 'https://www.google.no/search?q=Oslo&hl=nb');
  assert(
    mapLinks(window.document).length === 0,
    'a footer region with a Maps Terms link and Settings gets no map overlay',
  );
}

async function testStaleMapOverlayIsRemovedWhenRegionStopsQualifying() {
  const { window } = openPage(
    loadFixture('desktop-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const { document } = window;
  const region = document.querySelector('[role="region"]');
  assert(mapLinks(document).length === 1, 'stale-overlay setup starts with a Maps link');
  region.setAttribute('role', 'group');
  try {
    await waitFor(document, () => mapLinks(document).length === 0, 1500);
    assert(true, 'changing the map role from region to group removes the stale overlay');
  } catch {
    assert(false, 'changing the map role from region to group removes the stale overlay');
  }
}

async function testFooterInjectedIntoRealPageGetsNoMapLink() {
  const { window } = openPage(
    loadFixture('desktop-google-be-all.html'),
    'https://www.google.be/search?q=Brussels&hl=en',
  );
  const { document } = window;
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div id="injected-footer" role="region" aria-label="Footer" style="pointer-events:none">'
      + '<a href="https://www.google.com/intl/en/help/terms_maps/">Terms</a>'
      + '<a href="https://www.google.be/preferences">Settings</a>'
      + '</div>',
  );
  await new Promise((resolve) => setTimeout(resolve, 80));
  const footer = document.getElementById('injected-footer');
  assert(
    footer && !footer.querySelector('a.maps-button-map-link'),
    'a disabled footer injected into the Belgian results page gets no map overlay',
  );
}

async function testCarouselRegionGetsNoMapLink() {
  const html = `<!DOCTYPE html><html lang="en"><body>
    <div role="region" aria-label="Carousel" style="pointer-events:none">
      <div style="transform:translateX(0px)">Slide</div>
      <a href="https://www.google.com/intl/en/help/terms_maps/">Terms</a>
      <a href="https://www.google.com/preferences">Settings</a>
    </div>
  </body></html>`;
  const { window } = openPage(html, 'https://www.google.com/search?q=Brussels&hl=en');
  assert(
    mapLinks(window.document).length === 0,
    'a carousel region with a transformed slide, Terms, and Settings gets no map overlay',
  );
}

async function testPollSwallowsThrowingQuerySelector() {
  const { window } = openPage(
    loadFixture('desktop-map-oslo.html'),
    'https://www.google.no/search?q=Oslo&hl=nb',
  );
  const original = window.Element.prototype.querySelector;
  let escaped = false;
  const onError = () => {
    escaped = true;
  };
  window.addEventListener('error', onError);
  window.Element.prototype.querySelector = function throwingQuerySelector() {
    throw new Error('querySelector failed');
  };
  await new Promise((resolve) => setTimeout(resolve, 450));
  window.Element.prototype.querySelector = original;
  window.removeEventListener('error', onError);
  assert(!escaped, 'a throwing querySelector during the poll does not escape');
}

async function testAdoptedLuMapIsNotRewrittenOnIdlePoll() {
  const { window } = openPage(
    loadFixture('desktop-lu-map-pizza.html'),
    'https://www.google.com/search?q=pizza+%C3%A5lg%C3%A5rd&hl=no',
  );
  const { document } = window;
  const anchor = document.querySelector('[id="lu_map"]').closest('a');
  assert(anchor && anchor.getAttribute('data-maps-button-adopted') === '1', 'idle-poll setup adopted the lu_map anchor');
  let writes = 0;
  const observer = new window.MutationObserver((records) => {
    writes += records.length;
  });
  observer.observe(anchor, { attributes: true, attributeFilter: ['class', 'data-maps-button-adopted', 'href', 'aria-label'] });
  await new Promise((resolve) => setTimeout(resolve, 500));
  observer.disconnect();
  assert(writes === 0, 'an idle poll does not rewrite the adopted lu_map anchor');
}

async function testLateMapInsertGetsALink() {
  const { window } = openPage(
    loadFixture('desktop-google-de.html'),
    'https://www.google.de/search?q=Berlin&hl=de',
  );
  const { document } = window;
  assert(mapLinks(document).length === 0, 'late map setup starts with no map link');
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div style="pointer-events:none"><div role="region" aria-label="Karte">'
      + '<a href="https://www.google.com/intl/de/help/terms_maps/">Nutzungsbedingungen</a>'
      + '</div></div>',
  );
  try {
    await waitFor(document, () => mapLinks(document).length === 1, 1500);
    assert(true, 'a disabled map inserted later still gets a Maps link');
  } catch {
    assert(false, 'a disabled map inserted later still gets a Maps link');
  }
}

async function testChromeManifest() {
  const firefox = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const chrome = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.chrome.json'), 'utf8'));
  const firefoxScripts = firefox.content_scripts && firefox.content_scripts[0];
  const chromeScripts = chrome.content_scripts && chrome.content_scripts[0];

  assert(firefox.name === 'ReMaps', 'Firefox manifest name is ReMaps');
  assert(chrome.name === 'ReMaps', 'Chrome manifest name is ReMaps');
  assert(firefox.name === chrome.name, 'Chrome and Firefox manifest names are identical');
  assert(
    /^\d+\.\d+(\.\d+)?$/.test(firefox.version),
    'Firefox manifest version looks like a dotted version number',
  );
  assert(
    /^\d+\.\d+(\.\d+)?$/.test(chrome.version),
    'Chrome manifest version looks like a dotted version number',
  );
  assert(chrome.version === firefox.version, 'Chrome manifest version matches the Firefox manifest');
  assert(firefox.version === '1.1.0', 'Firefox manifest version is 1.1.0');
  assert(chrome.version === '1.1.0', 'Chrome manifest version is 1.1.0');
  assert(
    firefox.homepage_url === 'https://github.com/PeasyB/ReMaps',
    'Firefox manifest homepage_url is the GitHub repository',
  );
  assert(
    chrome.homepage_url === 'https://github.com/PeasyB/ReMaps',
    'Chrome manifest homepage_url is the GitHub repository',
  );
  assert(
    !Object.prototype.hasOwnProperty.call(firefox, 'permissions'),
    'Firefox manifest still requests no extra permissions',
  );
  assert(
    !Object.prototype.hasOwnProperty.call(chrome, 'permissions'),
    'Chrome manifest still requests no extra permissions',
  );
  assert(
    JSON.stringify(chromeScripts && chromeScripts.matches) === JSON.stringify(firefoxScripts && firefoxScripts.matches),
    'Chrome manifest content_scripts matches equal the Firefox manifest',
  );
  assert(
    JSON.stringify(chromeScripts && chromeScripts.js) === JSON.stringify(firefoxScripts && firefoxScripts.js),
    'Chrome manifest content_scripts js equals the Firefox manifest',
  );
  assert(
    chromeScripts && firefoxScripts && chromeScripts.run_at === firefoxScripts.run_at,
    'Chrome manifest content_scripts run_at equals the Firefox manifest',
  );
  assert(
    !Object.prototype.hasOwnProperty.call(chrome, 'browser_specific_settings'),
    'Chrome manifest has no browser_specific_settings',
  );
  assert(
    typeof chrome.description === 'string' && chrome.description.length <= 132,
    'Chrome manifest description is 132 characters or fewer',
  );

  const expectedIcons = [
    { key: '16', file: 'icons/icon-16.png', size: 16 },
    { key: '48', file: 'icons/icon-48.png', size: 48 },
    { key: '128', file: 'icons/icon-128.png', size: 128 },
  ];
  for (const icon of expectedIcons) {
    const declared = chrome.icons && chrome.icons[icon.key];
    assert(declared === icon.file, 'Chrome manifest icons.' + icon.key + ' points at ' + icon.file);
    const iconPath = path.join(ROOT, icon.file);
    assert(fs.existsSync(iconPath), icon.file + ' exists');
    if (!fs.existsSync(iconPath)) continue;
    const size = pngSize(iconPath);
    assert(
      size.width === icon.size && size.height === icon.size,
      icon.file + ' is ' + icon.size + 'x' + icon.size,
    );
  }
}

async function main() {
  await testMobileNativeMapsPresent();
  await testMobileNativeMapsStayUntouched();
  await testMobileInsertWhenMapsMissing();
  await testMobileObserverRestoresTab();
  await testDesktopInsertAndSkipNative();
  await testMobileAriaLayout();
  await testManifestAndroidAndReadme();
  await testGoogleBeVerticalPlacement();
  await testGoogleBeTimingKeepsTabInRow();
  await testUnsupportedLanguageFallsBackToMaps();
  await testUnsupportedPageLanguageFallsBackToMaps();
  await testSupportedLanguageStillWins();
  await testAiModeFirstPlacesMapsAfterAll();
  await testAllLikePlacementWithoutEnglishText();
  await testPlacementFallsBackWhenAllMissing();
  await testWithoutAiModeKeepsAllMapsImages();
  await testHiddenMoreMenuMapsDoesNotSuppressTab();
  await testHiddenDirectMapsDoesNotSuppressTab();
  await testVisibleDirectNativeMapsStillSkipsInsert();
  await testInPageNavigationRefreshesLabelAndRemovesStaleTab();
  await testDomChangesIgnoredOffSearchPath();
  await testUrlOnlyNavigationAndHistory();
  await testQueryAndPathRestoreWithoutDomChange();
  await testWholeRowReplacementKeepsOneTab();
  await testLocalizedAllPlacement();
  await testMobileAiModeFirstPlacement();
  await testDirectNativeMapsLinkIsDetected();
  await testHiddenMoreMapsAddedAfterInsert();
  await testVisibleNativeMapsAppearingLater();
  await testRepositionsWhenRowIsReordered();
  await testChromeManifest();
  await testChangelog102();
  await testDisabledKnowledgePanelMapsBecomeLinks();
  await testMapLinkIsIdempotent();
  await testEnabledMapIsLeftAlone();
  await testAlreadyLinkedMapIsLeftAlone();
  await testMapHrefUpdatesOnQueryChange();
  await testMapLinkRemovedOffSearch();
  await testMapLinkRemovedWhenQueryGone();
  await testPagesWithoutMapsGetNoMapLink();
  await testNoMapWorkWithoutTermsLink();
  await testMapStylesStayPutOnRepeatSync();
  await testExpandInsideRegionStaysAboveTiles();
  await testLocalLuMapGetsLinkWhenAnchorHasNoHref();
  await testPlacePanelCollageMapTileOpensMaps();
  await testOsloMobileCollapsedMapOpensMapsAndKeepsExpand();
  await testOsloMobileExpandedMapGetsNativeInteractionBack();
  await testOsloMobileExpandIconSurvivesRepeatedCycles();
  await testMobileLocalMapGetsLinkAndKeepsExpand();
  await testLiveLocalMapsOpenMapsAndKeepExpand();
  await testCollapsedMapGestureDoesNotReachRegion();
  await testExpandedMapGetsNativeInteractionBack();
  await testMapStackingStaysInsideMap();
  await testLinkedExpandableMapIsLeftAlone();
  await testFooterTermsRegionGetsNoMapLink();
  await testFooterInjectedIntoRealPageGetsNoMapLink();
  await testCarouselRegionGetsNoMapLink();
  await testStaleMapOverlayIsRemovedWhenRegionStopsQualifying();
  await testPollSwallowsThrowingQuerySelector();
  await testAdoptedLuMapIsNotRewrittenOnIdlePoll();
  await testLateMapInsertGetsALink();

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
