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
let lastSeenHref = '';
let urlWatchTimer = null;

function primaryLanguage(tag) {
  if (!tag) return '';
  return String(tag).toLowerCase().split('-')[0];
}

function specifiedLanguage(tag) {
  if (tag == null) return '';
  return String(tag).trim();
}

function labelForLanguage(tag) {
  const language = specifiedLanguage(tag);
  if (!language) return null;
  return LABELS[primaryLanguage(language)] || 'Maps';
}

function mapsLabel() {
  const fromQuery = labelForLanguage(new URLSearchParams(location.search).get('hl'));
  if (fromQuery) return fromQuery;
  const fromPage = labelForLanguage(document.documentElement.lang);
  if (fromPage) return fromPage;
  const fromBrowser = labelForLanguage(navigator.language);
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

function isHiddenByStyle(el) {
  const view = el.ownerDocument && el.ownerDocument.defaultView;
  if (!view || typeof view.getComputedStyle !== 'function') return false;
  const style = view.getComputedStyle(el);
  if (!style) return false;
  if (style.display === 'none') return true;
  if (style.visibility === 'hidden' || style.visibility === 'collapse') return true;
  const opacity = Number.parseFloat(style.opacity);
  return !Number.isNaN(opacity) && opacity === 0;
}

function isShown(el) {
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    if (node.hidden) return false;
    if (isHiddenByStyle(node)) return false;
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

function nestedListBetween(root, node) {
  let el = node.parentElement;
  while (el && el !== root) {
    if (el.getAttribute('role') === 'list') return true;
    el = el.parentElement;
  }
  return false;
}

function isModeHref(href) {
  const url = parseHref(href);
  return Boolean(url && url.pathname === '/search' && (url.searchParams.has('udm') || url.searchParams.has('tbm')));
}

function isAiModeHref(href) {
  const url = parseHref(href);
  if (!url || url.pathname !== '/search') return false;
  if (url.searchParams.get('udm') === '50') return true;
  return url.searchParams.has('aep');
}

function isPlainAllHref(href) {
  return isSearchHref(href) && !isModeHref(href) && !isAiModeHref(href);
}

function pageIsAllResults() {
  const params = new URLSearchParams(location.search);
  return !params.has('udm') && !params.has('tbm');
}

function modeLinkCount(root) {
  let count = 0;
  for (const anchor of anchorsIn(root)) {
    if (nestedListBetween(root, anchor)) continue;
    if (anchor !== root && !isShown(anchor)) continue;
    if (isModeHref(anchor.getAttribute('href'))) count += 1;
  }
  return count;
}

function isNestedList(list) {
  const parent = list.parentElement;
  return Boolean(parent && parent.closest('[role="list"]'));
}

function isFilterOrTopicList(list) {
  for (let node = list; node && node.nodeType === 1; node = node.parentElement) {
    const label = node.getAttribute('aria-label');
    if (label && /filters and topics/i.test(label)) return true;
  }

  let searchLinks = 0;
  let refinementLinks = 0;
  for (const anchor of list.querySelectorAll('a[href]')) {
    if (isOwnNode(anchor)) continue;
    const url = parseHref(anchor.getAttribute('href'));
    if (!url || url.pathname !== '/search') continue;
    searchLinks += 1;
    if (url.searchParams.has('uds')) refinementLinks += 1;
  }
  return searchLinks >= 2 && refinementLinks === searchLinks;
}

function isAllLikeItem(item) {
  if (item.querySelector('[role="list"]')) return false;
  if (isCurrent(item)) return true;
  const anchor = searchAnchor(item) || (item.matches('a') ? item : null);
  if (!anchor) return modeLinkCount(item) === 0 && item.textContent.trim() !== '';
  const href = anchor.getAttribute('href');
  if (href == null || href === '') return true;
  return isSearchHref(href) && !isModeHref(href);
}

function looksLikeVerticalRow(list) {
  const items = itemElements(list);
  if (items.length < 2) return false;

  let modeLinks = 0;
  let hasAllLike = false;
  for (const item of items) {
    if (isAllLikeItem(item)) hasAllLike = true;
    modeLinks += modeLinkCount(item);
  }
  return hasAllLike && modeLinks >= 2;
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
  if (isFilterOrTopicList(list)) return false;

  const items = itemElements(list);
  if (items.length < 2) return false;

  let searchLinks = 0;
  let modeLinks = 0;
  let pageLinks = 0;
  let current = false;

  for (const item of items) {
    if (isCurrent(item)) current = true;
    // A real tab is one chip. A wrapper that holds several mode links is the row itself.
    // Ignore mode links that belong to a nested list, such as the More menu.
    if (modeLinkCount(item) > 1) return false;
    for (const anchor of anchorsIn(item)) {
      if (nestedListBetween(item, anchor)) continue;
      if (anchor !== item && !isShown(anchor)) continue;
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
  return [...document.querySelectorAll('nav, [role="navigation"]')];
}

function tabListIn(nav, classic) {
  for (const list of nav.querySelectorAll('[role="list"]')) {
    if (classic && classic.contains(list)) continue;
    if (isNestedList(list) || isFilterOrTopicList(list)) continue;
    if (isShown(list) && isTabList(list)) return list;
  }

  // Mobile Google Search often uses a plain <nav> chip row without ARIA list roles.
  for (const list of nav.querySelectorAll('div, ul, ol')) {
    if (classic && classic.contains(list)) continue;
    if (list.getAttribute('role') === 'list') continue;
    if (isFilterOrTopicList(list)) continue;
    if (isShown(list) && isTabList(list)) return list;
  }

  if (isTabList(nav)) return nav;
  return null;
}

function tabListFromCurrent() {
  for (const current of document.querySelectorAll('[aria-current="page"]')) {
    if (!isShown(current)) continue;
    const list = current.closest('[role="list"]');
    if (!list || isNestedList(list) || isFilterOrTopicList(list)) continue;
    if (isShown(list) && isTabList(list) && looksLikeVerticalRow(list)) return list;
  }
  return null;
}

function findTabList() {
  const currentList = tabListFromCurrent();
  if (currentList) return currentList;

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
    if (isFilterOrTopicList(nav)) continue;
    const list = tabListIn(nav, classic);
    if (list) return list;
  }

  return null;
}

function isStableTabPlacement(tab) {
  const parent = tab.parentElement;
  if (!parent || !isShown(parent) || isFilterOrTopicList(parent) || !isTabList(parent)) return false;
  if (parent.getAttribute('role') === 'list' && isNestedList(parent)) return false;
  return true;
}

function itemSearchHref(item) {
  const anchor = searchAnchor(item) || (item.matches('a[href]') ? item : null);
  return anchor ? anchor.getAttribute('href') : null;
}

function isAllTab(item) {
  if (!item || isOwnNode(item)) return false;
  if (item.querySelector('[role="list"]')) return false;
  const href = itemSearchHref(item);
  if (href) return isPlainAllHref(href);
  if (modeLinkCount(item) > 0) return false;
  if (isCurrent(item)) return true;
  return !item.querySelector('a[href]') && item.textContent.trim() !== '';
}

function allTab(list) {
  const items = itemElements(list);
  if (pageIsAllResults()) {
    for (const item of items) {
      if (!isCurrent(item) || item.querySelector('[role="list"]') || isOwnNode(item)) continue;
      const href = itemSearchHref(item);
      if (!href || isPlainAllHref(href)) return item;
    }
  }

  const plain = [];
  for (const item of items) {
    if (item.querySelector('[role="list"]') || isOwnNode(item)) continue;
    const href = itemSearchHref(item);
    if (href && isPlainAllHref(href)) plain.push(item);
  }
  if (plain.length === 1) return plain[0];
  const currentPlain = plain.find((item) => isCurrent(item));
  if (currentPlain) return currentPlain;

  for (const item of items) {
    if (isAllTab(item) && isCurrent(item)) return item;
  }
  for (const item of items) {
    if (isAllTab(item)) return item;
  }
  return null;
}

function isInNestedList(list, node) {
  let el = node.parentElement;
  while (el && el !== list) {
    if (el.getAttribute('role') === 'list') return true;
    el = el.parentElement;
  }
  return false;
}

function listHasOtherMaps(list) {
  for (const anchor of anchorsIn(list)) {
    if (isOwnNode(anchor)) continue;
    if (!isShown(anchor)) continue;
    if (isInNestedList(list, anchor)) continue;
    if (isMapsHref(anchor.getAttribute('href'))) return true;
  }
  return false;
}

function placeTab(list, tab) {
  const all = allTab(list);
  if (all) {
    if (all.nextElementSibling !== tab) all.after(tab);
    return;
  }
  const items = itemElements(list);
  if (items[0] && items[0].nextElementSibling !== tab) items[0].after(tab);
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
    if (anchor.textContent !== label) anchor.textContent = label;
    return;
  }
  for (const leaf of leaves) {
    if (leaf.textContent !== label) leaf.textContent = label;
  }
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

function syncLink(tab, query) {
  const anchor = primaryAnchor(tab);
  if (!anchor) return false;

  const label = mapsLabel();
  const href = mapsHref(query);
  if (anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
  if (anchor.hasAttribute('target')) anchor.removeAttribute('target');
  setVisibleLabel(anchor, label);
  if (anchor.getAttribute('aria-label') !== label) anchor.setAttribute('aria-label', label);
  for (const el of tab.querySelectorAll('[aria-label]')) {
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  }
  if (anchor.hasAttribute('title') && anchor.getAttribute('title') !== label) {
    anchor.setAttribute('title', label);
  }
  return true;
}

function refreshTabBeforeNavigation() {
  const tab = document.getElementById(TAB_ID);
  const query = currentQuery();
  if (!tab || !query || location.pathname !== '/search') return;
  syncLink(tab, query);
}

function applyLink(tab, query) {
  if (!syncLink(tab, query)) return false;

  tab.addEventListener('click', (event) => {
    refreshTabBeforeNavigation();
    event.stopPropagation();
  }, true);
  tab.addEventListener('auxclick', refreshTabBeforeNavigation, true);
  tab.addEventListener('contextmenu', refreshTabBeforeNavigation, true);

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
  list.appendChild(tab);
  placeTab(list, tab);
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
  scopedObserver.observe(nav, { childList: true, subtree: true, attributes: true });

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
    const own = document.getElementById(TAB_ID);
    if (location.pathname !== '/search') {
      if (own) own.remove();
      return;
    }

    if (own && isStableTabPlacement(own)) {
      const placed = own.parentElement;
      const nav = placed.closest('nav, [role="navigation"]') || placed;
      if (documentObserver || scopedNav !== nav) watchRow(nav);

      const query = currentQuery();
      if (!query) {
        own.remove();
        return;
      }
      if (listHasOtherMaps(placed)) {
        own.remove();
        return;
      }
      syncLink(own, query);
      placeTab(placed, own);
      return;
    }

    const list = findTabList();
    if (!list) {
      if (!documentObserver) watchDocument();
      return;
    }

    const nav = list.closest('nav, [role="navigation"]') || list;
    if (documentObserver || scopedNav !== nav) watchRow(nav);

    const query = currentQuery();
    if (!query) {
      if (own) own.remove();
      return;
    }

    if (listHasOtherMaps(list)) {
      if (own) own.remove();
      return;
    }

    if (own && list.contains(own)) {
      syncLink(own, query);
      placeTab(list, own);
      return;
    }

    if (own) own.remove();
    insertTab(list, query);
  } finally {
    updating = false;
  }
}

function currentHref() {
  return location.href;
}

function tabOutOfDate() {
  const own = document.getElementById(TAB_ID);
  if (location.pathname !== '/search') return Boolean(own);
  const query = currentQuery();
  if (!query) return Boolean(own);
  if (!own) return true;
  const anchor = primaryAnchor(own);
  if (!anchor) return true;
  return anchor.getAttribute('href') !== mapsHref(query) || anchor.getAttribute('aria-label') !== mapsLabel();
}

function onUrlChanged() {
  const href = currentHref();
  if (href === lastSeenHref && !tabOutOfDate()) return;
  onDomChanged();
  lastSeenHref = currentHref();
}

function onPopState() {
  onDomChanged();
  lastSeenHref = currentHref();
}

function watchUrl() {
  lastSeenHref = currentHref();
  window.addEventListener('popstate', onPopState);
  urlWatchTimer = setInterval(onUrlChanged, 200);
  if (urlWatchTimer && typeof urlWatchTimer.unref === 'function') urlWatchTimer.unref();
}

watchUrl();
onDomChanged();
