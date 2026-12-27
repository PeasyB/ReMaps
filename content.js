'use strict';

// Document-wide observation runs only while the tab row is missing.
// Once the row is in the page, observation is limited to that navigation
// and its ancestors (childList only above the row) so a redraw can put
// the tab back without watching every Google result update.

const TAB_ID = 'maps-button-tab';

const LABELS = {
  en: 'Maps',
  sv: 'Kartor',
  de: 'Karten',
  fr: 'Cartes',
  es: 'Mapas',
  pt: 'Mapas',
  it: 'Mappe',
  nl: 'Kaarten',
  fi: 'Kartat',
  pl: 'Mapy',
  cs: 'Mapy',
  sk: 'Mapy',
  no: 'Kart',
  nb: 'Kart',
  nn: 'Kart',
  da: 'Kort',
  is: 'Kort',
  hu: 'Térképek',
  ro: 'Hărți',
  el: 'Χάρτες',
  bg: 'Карти',
  hr: 'Karte',
  et: 'Kaardid',
  lv: 'Kartes',
  lt: 'Žemėlapiai',
  sl: 'Zemljevidi',
  ca: 'Mapes',
  eu: 'Mapak',
  gl: 'Mapas',
  ga: 'Léarscáileanna',
  mt: 'Mapep',
  lb: 'Kaarten',
  tr: 'Haritalar',
};

const BEHAVIOR_ATTRIBUTES = new Set([
  'id',
  'ping',
  'target',
  'jsaction',
  'jscontroller',
  'jsname',
  'jsmodel',
  'jsshadow',
  'jslog',
  'jsdata',
  'data-ved',
  'data-hveid',
]);

let documentObserver = null;
let scopedObserver = null;
let scopedNav = null;

function primaryLanguage(tag) {
  if (!tag) return '';
  return String(tag).toLowerCase().split('-')[0];
}

function mapsLabel() {
  const hl = new URLSearchParams(location.search).get('hl');
  const fromQuery = LABELS[primaryLanguage(hl)];
  if (fromQuery) return fromQuery;
  const fromPage = LABELS[primaryLanguage(document.documentElement.lang)];
  if (fromPage) return fromPage;
  const fromBrowser = LABELS[primaryLanguage(navigator.language)];
  if (fromBrowser) return fromBrowser;
  return 'Maps';
}

function currentQuery() {
  const query = new URLSearchParams(location.search).get('q');
  if (query == null || query.trim() === '') return null;
  return query;
}

function mapsHref(query) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
}

function parseHref(href) {
  if (!href) return null;
  try {
    return new URL(href, location.href);
  } catch {
    return null;
  }
}

function isSearchHref(href) {
  const url = parseHref(href);
  return url !== null && url.pathname === '/search';
}

function isGoogleHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'google.com' || host.endsWith('.google.com') || /(^|\.)google\.[a-z.]+$/.test(host);
}

function resolvedUrl(href) {
  let url = parseHref(href);
  for (let depth = 0; url && depth < 3; depth += 1) {
    const path = url.pathname.toLowerCase();
    if (path !== '/url' && path !== '/url/') break;
    const next = url.searchParams.get('q') || url.searchParams.get('url');
    if (!next) break;
    url = parseHref(next);
  }
  return url;
}

function isMapsHref(href) {
  const url = resolvedUrl(href);
  if (!url) return false;
  const host = url.hostname.toLowerCase();
  if (host.startsWith('maps.google.')) return true;
  if (!isGoogleHost(host)) return false;
  const path = url.pathname.toLowerCase();
  return path === '/maps' || path.startsWith('/maps/');
}

function isShown(el) {
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    if (node.hidden) return false;
  }
  return true;
}

function isCurrent(item) {
  if (item.getAttribute('aria-current') === 'page') return true;
  return item.querySelector('[aria-current="page"]') !== null;
}

function isOwnNode(el) {
  return el.id === TAB_ID || el.closest('#' + TAB_ID) !== null;
}

function anchorsIn(root) {
  const anchors = [];
  if (root.matches('a[href]')) anchors.push(root);
  for (const anchor of root.querySelectorAll('a[href]')) anchors.push(anchor);
  return anchors;
}

function modeLinkCount(root) {
  let count = 0;
  for (const anchor of anchorsIn(root)) {
    const url = parseHref(anchor.getAttribute('href'));
    if (!url || url.pathname !== '/search') continue;
    if (url.searchParams.has('udm') || url.searchParams.has('tbm')) count += 1;
  }
  return count;
}

function itemElements(list) {
  const direct = [...list.children].filter((el) => el.nodeType === 1 && !isOwnNode(el));
  const directItems = direct.filter((el) => el.getAttribute('role') === 'listitem');
  if (directItems.length >= 2) return directItems;

  const classic = direct.filter((el) => el.classList.contains('hdtb-mitem'));
  if (classic.length >= 1) return classic;

  const nested = [...list.querySelectorAll('[role="listitem"]')].filter((el) => !isOwnNode(el));
  if (nested.length >= 2) {
    const groups = new Map();
    for (const item of nested) {
      const parent = item.parentElement;
      const group = groups.get(parent);
      if (group) group.push(item);
      else groups.set(parent, [item]);
    }
    let best = [];
    for (const group of groups.values()) {
      if (group.length > best.length) best = group;
    }
    return best;
  }

  return direct.filter((el) => el.matches('a, span') || el.querySelector('a'));
}

function isTabList(list) {
  const items = itemElements(list);
  if (items.length < 2) return false;

  let searchLinks = 0;
  let modeLinks = 0;
  let pageLinks = 0;
  let current = false;

  for (const item of items) {
    if (isCurrent(item)) current = true;
    // A real tab is one chip. A wrapper that holds several mode links is the row itself.
    if (modeLinkCount(item) > 1) return false;
    for (const anchor of anchorsIn(item)) {
      const url = parseHref(anchor.getAttribute('href'));
      if (!url || url.pathname !== '/search') continue;
      searchLinks += 1;
      if (url.searchParams.has('start')) pageLinks += 1;
      if (url.searchParams.has('udm') || url.searchParams.has('tbm')) modeLinks += 1;
    }
  }

  if (pageLinks > 0 && modeLinks === 0) return false;
  if (list.id === 'hdtb-msb') return true;
  if (modeLinks > 0) return true;
  return current && searchLinks > 0;
}

function navigationRoots() {
  const roots = [];
  const seen = new Set();
  for (const nav of document.querySelectorAll('nav, [role="navigation"]')) {
    if (seen.has(nav)) continue;
    seen.add(nav);
    roots.push(nav);
  }
  return roots;
}

function tabListIn(nav, classic) {
  for (const list of nav.querySelectorAll('[role="list"]')) {
    if (classic && classic.contains(list)) continue;
    if (isShown(list) && isTabList(list)) return list;
  }

  // Mobile Google Search often uses a plain <nav> chip row without ARIA list roles.
  for (const list of nav.querySelectorAll('div, ul, ol')) {
    if (classic && classic.contains(list)) continue;
    if (list.getAttribute('role') === 'list') continue;
    if (isShown(list) && isTabList(list)) return list;
  }

  if (isTabList(nav)) return nav;
  return null;
}

function findTabList() {
  const classic = document.getElementById('hdtb-msb');
  if (classic && isShown(classic)) {
    const inner = [...classic.querySelectorAll('[role="list"]')].find((list) => {
      return isShown(list) && isTabList(list);
    });
    if (inner) return inner;
    if (isTabList(classic)) return classic;
  }

  for (const nav of navigationRoots()) {
    if (!isShown(nav)) continue;
    const list = tabListIn(nav, classic);
    if (list) return list;
  }

  return null;
}

function listHasOtherMaps(list) {
  for (const anchor of list.querySelectorAll('a[href]')) {
    if (isOwnNode(anchor)) continue;
    if (isMapsHref(anchor.getAttribute('href'))) return true;
  }
  return false;
}

function stripBehavior(root) {
  const nodes = [root, ...root.querySelectorAll('*')];
  for (const el of nodes) {
    for (const attr of [...el.attributes]) {
      if (BEHAVIOR_ATTRIBUTES.has(attr.name) || attr.name.startsWith('js')) {
        el.removeAttribute(attr.name);
      }
    }
    el.removeAttribute('aria-current');
    el.removeAttribute('aria-selected');
    el.removeAttribute('selected');
    el.classList.remove('hdtb-msel');
  }
}

function setVisibleLabel(anchor, label) {
  const leaves = [...anchor.querySelectorAll('span, div')].filter((el) => {
    return el.childElementCount === 0 && el.textContent.trim() !== '';
  });
  if (leaves.length === 0) {
    anchor.textContent = label;
    return;
  }
  for (const leaf of leaves) leaf.textContent = label;
}

function searchAnchor(item) {
  return anchorsIn(item).find((anchor) => {
    return isSearchHref(anchor.getAttribute('href'));
  });
}

function primaryAnchor(root) {
  const anchors = root.matches('a') ? [root] : [...root.querySelectorAll('a')];
  return anchors.find((anchor) => isSearchHref(anchor.getAttribute('href'))) || anchors[0] || null;
}

function applyLink(tab, query) {
  const anchor = primaryAnchor(tab);
  if (!anchor) return false;

  const label = mapsLabel();
  anchor.setAttribute('href', mapsHref(query));
  anchor.removeAttribute('target');
  setVisibleLabel(anchor, label);
  anchor.setAttribute('aria-label', label);
  for (const el of tab.querySelectorAll('[aria-label]')) {
    el.setAttribute('aria-label', label);
  }
  if (anchor.hasAttribute('title')) anchor.setAttribute('title', label);

  tab.addEventListener('click', (event) => {
    event.stopPropagation();
  }, true);

  return true;
}

function insertTab(list, query) {
  const items = itemElements(list);
  const template = items.find((item) => !isCurrent(item) && searchAnchor(item))
    || items.find((item) => searchAnchor(item));
  if (!template || items.length === 0) return false;

  const tab = template.cloneNode(true);
  stripBehavior(tab);
  tab.id = TAB_ID;
  if (!applyLink(tab, query)) return false;
  items[0].after(tab);
  return true;
}

function disconnectDocumentObserver() {
  if (!documentObserver) return;
  documentObserver.disconnect();
  documentObserver = null;
}

function disconnectScopedObserver() {
  if (scopedObserver) scopedObserver.disconnect();
  scopedObserver = null;
  scopedNav = null;
}

function watchDocument() {
  if (documentObserver) return;
  disconnectScopedObserver();
  documentObserver = new MutationObserver(onDomChanged);
  documentObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function watchRow(nav) {
  disconnectDocumentObserver();
  disconnectScopedObserver();
  scopedNav = nav;
  scopedObserver = new MutationObserver(onDomChanged);
  scopedObserver.observe(nav, { childList: true, subtree: true });

  let parent = nav.parentElement;
  while (parent && parent !== document.documentElement) {
    scopedObserver.observe(parent, { childList: true });
    if (parent === document.body) break;
    parent = parent.parentElement;
  }
}

let updating = false;

function onDomChanged() {
  if (updating) return;
  updating = true;
  try {
    const list = findTabList();
    if (!list) {
      if (!documentObserver) watchDocument();
      return;
    }

    const nav = list.closest('nav, [role="navigation"]') || list;
    if (documentObserver || scopedNav !== nav) watchRow(nav);

    const query = currentQuery();
    if (!query) return;

    if (listHasOtherMaps(list)) {
      const own = document.getElementById(TAB_ID);
      if (own) own.remove();
      return;
    }

    const own = document.getElementById(TAB_ID);
    if (own && list.contains(own)) {
      const anchor = primaryAnchor(own);
      const href = mapsHref(query);
      if (anchor && anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
      return;
    }

    if (own) own.remove();
    insertTab(list, query);
  } finally {
    updating = false;
  }
}

onDomChanged();
