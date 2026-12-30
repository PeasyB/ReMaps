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
  assert(/node scripts\/build\.js/.test(readme), 'README documents the build command');
  assert(/chrome:\/\/extensions/.test(readme), 'README documents loading unpacked in chrome://extensions');
  assert(
    readme.includes('TODO-CWS-URL') || /\[Chrome Web Store\]\(https:\/\/chromewebstore\.google\.com\//.test(readme),
    'README has a Chrome Web Store install link or a TODO-CWS-URL placeholder',
  );
  assert(/Chrome on Android does not support extensions/.test(readme), 'README notes that Chrome on Android does not support extensions');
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

    try {
      await waitFor(document, () => {
        const tab = mapsTab(document);
        return tab && row && tab.parentElement === row && document.querySelectorAll('#maps-button-tab').length === 1;
      }, 1000);
      assertMapsTabInRealRow(document, testCase.page + ' after More menu' + (settledChipsNav ? ' and chips' : '') + ' populate');
    } catch {
      assertMapsTabInRealRow(document, testCase.page + ' after More menu' + (settledChipsNav ? ' and chips' : '') + ' populate');
    }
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
  document.body.appendChild(document.createComment('query-change'));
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
  document.body.appendChild(document.createComment('query-removed'));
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
  document.body.appendChild(document.createComment('off-search'));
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

async function testChangelog102() {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert(/^## 1\.0\.2\b/m.test(changelog), 'CHANGELOG has a 1.0.2 entry');
  assert(/2026-12-30/.test(changelog), 'CHANGELOG dates the 1.0.2 entry');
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
  assert(firefox.version === '1.0.2', 'Firefox manifest version is 1.0.2');
  assert(chrome.version === '1.0.2', 'Chrome manifest version is 1.0.2');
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
  await testChromeManifest();
  await testChangelog102();

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
