'use strict';

// ReMaps restores the Maps tab and the clickable Search maps that the DMA removed.
// No Google class names, no network calls, no extra permissions, and no visible extras.

const TAB_ID = 'maps-button-tab';
const MAP_LINK_CLASS = 'maps-button-map-link';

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
  // The first language Google actually specified wins. An unknown hl= value
  // must not fall through to the page or browser language, or a German UI
  // could label a requested Arabic search as Karten.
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
  // All is not always named "All". On the All results page the current chip
  // with a plain /search URL is All, even when Google puts AI Mode first.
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
    // A Maps link tucked into More is not a visible tab, so it must not hide ours.
    if (isInNestedList(list, anchor)) continue;
    if (isMapsHref(anchor.getAttribute('href'))) return true;
  }
  return false;
}

function placeTab(list, tab) {
  // Google ranks tabs per query, but that ranking is not visible in the DOM.
  // A fixed spot right after All stays predictable across searches.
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
  // The tab row is not in the page yet, so watch the whole document until it appears.
  if (documentObserver) return;
  disconnectScopedObserver();
  documentObserver = new MutationObserver(onDomChanged);
  documentObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function watchRow(nav) {
  // Stop the wide tab search, but keep watching the document for maps.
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

const restoredStyles = new Map();
const styledRegions = new WeakSet();
const guardedGestures = new WeakSet();
let mapObserver = null;
let mapSyncQueued = false;
let mapUpdating = false;

function mapLinks() {
  return [...document.querySelectorAll('a.' + MAP_LINK_CLASS)];
}

function isMapLink(el) {
  return Boolean(el && el.classList && el.classList.contains(MAP_LINK_CLASS));
}

function termsLink() {
  return document.querySelector('a[href*="/help/terms_maps"]');
}

function mapProbe() {
  // terms_maps marks knowledge-panel and mobile local maps. lu_map is the
  // long-standing id of the static local/place thumbnail, not a class name.
  return termsLink() || document.querySelector('[id="lu_map"]');
}

function rememberStyle(el, property) {
  let saved = restoredStyles.get(el);
  if (!saved) {
    saved = {};
    restoredStyles.set(el, saved);
  }
  if (!(property in saved)) saved[property] = el.style[property];
}

function setStyle(el, property, value) {
  rememberStyle(el, property);
  el.style[property] = value;
}

function restoreStyles() {
  for (const [el, saved] of restoredStyles) {
    if (!el.isConnected) continue;
    for (const property of Object.keys(saved)) {
      el.style[property] = saved[property];
    }
  }
  restoredStyles.clear();
}

function regionHasMapEvidence(region) {
  // A Terms link alone is not a map. Footers can carry that link beside Settings.
  if (!region || !region.querySelector) return false;
  if (region.querySelector('img, canvas, [data-map-tile]')) return true;
  if (mapHasExpandControl(region) || collapsedPreviewButton(region)) return true;
  // Trimmed fixtures and a late disabled insert can be a Terms-only region.
  // A disabled footer that also links elsewhere is still not a map.
  if (!mapIsDisabled(region)) return false;
  for (const anchor of region.querySelectorAll('a[href]')) {
    if (isMapLink(anchor)) continue;
    const href = anchor.getAttribute('href') || '';
    if (href.indexOf('/help/terms_maps') !== -1) continue;
    return false;
  }
  return true;
}

function knowledgePanelMaps() {
  // jsname and the visible "Map" label both change; the Maps Terms URL does not.
  const regions = [];
  const seen = new Set();
  for (const terms of document.querySelectorAll('a[href*="/help/terms_maps"]')) {
    const region = terms.closest('[role="region"]');
    if (!region || seen.has(region) || !regionHasMapEvidence(region)) continue;
    seen.add(region);
    regions.push(region);
  }
  return regions;
}

function staticMapThumbs() {
  // Duplicate ids appear on local-results pages, so collect every lu_map node.
  return [...document.querySelectorAll('[id="lu_map"]')];
}

function containerHasOtherMedia(root, thumb) {
  if (!root || !root.querySelectorAll) return false;
  if (root.querySelector('button')) return true;
  for (const img of root.querySelectorAll('img')) {
    if (img !== thumb && !thumb.contains(img)) return true;
  }
  return false;
}

function mapThumbIsStandalone(thumb) {
  // Place-panel collages mix a map tile with photos. Those tiles sit in
  // buttons, or beside other images, and must stay untouched.
  if (thumb.closest('button')) return false;
  const anchor = thumb.closest('a');
  const root = anchor || thumb;
  if (containerHasOtherMedia(root, thumb)) return false;
  // A collage map tile sits beside photo buttons or other pictures. A
  // local-results thumbnail does not share that neighbour list.
  const parent = root.parentElement;
  if (!parent) return true;
  for (const sibling of parent.children) {
    if (sibling === root) continue;
    if (sibling.matches && sibling.matches('button, img')) return false;
    if (sibling.querySelector && sibling.querySelector('button, img')) return false;
  }
  // On the saved place panel the map anchor is alone in its parent. The photo
  // tiles sit a few levels up, in the same collage. Leave that map tile alone.
  let ancestor = parent;
  for (let depth = 0; depth < 5 && ancestor; depth += 1) {
    if (ancestor.querySelector && ancestor.querySelector('button')) return false;
    for (const img of ancestor.querySelectorAll('img')) {
      if (img !== thumb && !thumb.contains(img) && !img.closest('[id="lu_map"]')) return false;
    }
    ancestor = ancestor.parentElement;
  }
  return true;
}

function adoptableMapAnchor(thumb) {
  if (!mapThumbIsStandalone(thumb)) return null;
  const anchor = thumb.closest('a');
  if (!anchor) return null;
  // After the first sync the anchor already has our Maps href. Keep treating
  // it as ours so a later pass does not drop it and delete Google's node.
  if (anchor.getAttribute('data-maps-button-adopted') === '1') return anchor;
  const href = anchor.getAttribute('href');
  if (href == null || href === '') return anchor;
  return null;
}

function mapIsDisabled(region) {
  const view = region.ownerDocument && region.ownerDocument.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    if (view.getComputedStyle(region).pointerEvents === 'none') return true;
  }
  let node = region;
  for (let depth = 0; depth < 4 && node; depth += 1) {
    if (node.style && node.style.pointerEvents === 'none') return true;
    node = node.parentElement;
  }
  return false;
}

function stopMapGesture(event) {
  // Local and address maps expand from a click that reaches the region.
  // The Maps link and Terms sit inside that region, so the gesture must stop
  // here or Google expands the map and then follows the link.
  event.stopPropagation();
}

function guardFromMapGesture(el) {
  if (!el || guardedGestures.has(el)) return;
  guardedGestures.add(el);
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick']) {
    el.addEventListener(type, stopMapGesture);
  }
}

function mapIsExpanded(region) {
  // Mobile knowledge-panel maps hide the interactive region until expand.
  // A hidden region is still collapsed, even if an overlay was placed earlier.
  const preview = collapsedPreviewButton(region);
  if (preview) {
    if (!isShown(region)) return false;
    if (!isShown(preview)) return true;
  }
  // The collapse control is the stable expanded signal: it is shown only while
  // Google's map is open, and it carries aria-expanded without a class name.
  const wrapper = region.parentElement || region;
  const scopes = [region, wrapper];
  for (const scope of scopes) {
    if (!scope || !scope.querySelectorAll) continue;
    for (const button of scope.querySelectorAll('[role="button"][aria-expanded="true"]')) {
      if (isShown(button)) return true;
    }
  }
  return false;
}

function isPageRoot(node) {
  return !node || node === document.body || node === document.documentElement;
}

function mapHasExpandControl(region) {
  // Live EU local and address maps are not always pointer-events:none.
  // Google leaves the map clickable and turns the click into expand.
  // aria-expanded marks that expand control without using a class name.
  // Search the region and the nearest map container only. A footer that is a
  // direct child of body must not treat the whole page as map evidence.
  const scopes = [region];
  const parent = region.parentElement;
  if (!isPageRoot(parent)) {
    scopes.push(parent);
    const grandparent = parent.parentElement;
    if (!isPageRoot(grandparent)) scopes.push(grandparent);
  }
  for (const scope of scopes) {
    if (scope && scope.querySelector && scope.querySelector('[role="button"][aria-expanded]')) {
      return true;
    }
  }
  return false;
}

function mapAlreadyLinked(region) {
  let node = region;
  for (let depth = 0; depth < 5 && node; depth += 1) {
    if (
      node.matches
      && node.matches('a[href]')
      && !isMapLink(node)
      && isMapsHref(node.getAttribute('href'))
    ) return true;
    node = node.parentElement;
  }
  // Non-EU pages sometimes wrap the tiles, not the whole region, in a Maps link.
  for (const anchor of region.querySelectorAll('a[href]')) {
    if (isMapLink(anchor)) continue;
    if (isMapsHref(anchor.getAttribute('href'))) return true;
  }
  return false;
}

function collapsedPreviewButton(region) {
  // Mobile knowledge-panel maps hide the interactive region and show a preview
  // button instead. On first load that preview has no aria-expanded yet; it is
  // the nearby button that holds the map image. After the first expand, Google
  // may add aria-expanded, and the same button is still the preview.
  let ancestor = region.parentElement;
  for (let depth = 0; depth < 2 && ancestor && !isPageRoot(ancestor); depth += 1) {
    for (const button of ancestor.querySelectorAll('[role="button"]')) {
      if (button === region || region.contains(button) || button.contains(region)) continue;
      if (button.getAttribute('aria-expanded') != null) return button;
      if (button.querySelector('img')) return button;
    }
    ancestor = ancestor.parentElement;
  }
  return null;
}

function decorativeExpandIcon(region) {
  // The visible expand chevron on that mobile layout is aria-hidden and has no
  // action of its own. Clicks are meant to fall through to the preview button.
  const preview = collapsedPreviewButton(region);
  const host = preview && preview.parentElement;
  if (!host) return null;
  for (const button of host.querySelectorAll('[role="button"][aria-hidden="true"]')) {
    if (!button.getAttribute('aria-label') && !button.getAttribute('jsaction')) return button;
  }
  return null;
}

function mapOverlayHost(region) {
  const preview = collapsedPreviewButton(region);
  if (preview && !isShown(region) && isShown(preview)) return preview;
  return region;
}

function mapOverlayLink(region) {
  const preview = collapsedPreviewButton(region);
  return region.querySelector(':scope > a.' + MAP_LINK_CLASS)
    || (preview && preview.querySelector(':scope > a.' + MAP_LINK_CLASS))
    || null;
}

function boxesOverlap(a, b) {
  if (!a || !b || typeof a.getBoundingClientRect !== 'function') return true;
  const first = a.getBoundingClientRect();
  const second = b.getBoundingClientRect();
  // A hidden control has an empty box now, but it still needs to work when shown.
  if (first.width === 0 || first.height === 0 || second.width === 0 || second.height === 0) return true;
  return !(
    first.right <= second.left
    || first.left >= second.right
    || first.bottom <= second.top
    || first.top >= second.bottom
  );
}

function branchIsMapSurface(branch, region) {
  // Desktop local and address maps put Terms inside the tile layer. That layer
  // is a transformed box covering the map, not a small attribution corner.
  if (!branch || branch === region) return false;
  if (branch.querySelector && branch.querySelector('[style*="transform"]')) return true;
  if (typeof branch.getBoundingClientRect !== 'function' || typeof region.getBoundingClientRect !== 'function') {
    return false;
  }
  const outer = region.getBoundingClientRect();
  const inner = branch.getBoundingClientRect();
  if (outer.width < 1 || outer.height < 1 || inner.width < 1 || inner.height < 1) return false;
  return inner.width >= outer.width * 0.8 && inner.height >= outer.height * 0.8;
}

function passMapClicksThrough(branch, terms) {
  // The raised tile layer would otherwise sit above the overlay and keep
  // Google's expand-on-click. Let map-body clicks fall through to the link,
  // and keep the Terms link itself clickable.
  setStyle(branch, 'pointerEvents', 'none');
  for (const el of branch.querySelectorAll('*')) {
    if (el === terms || terms.contains(el)) setStyle(el, 'pointerEvents', 'auto');
    else setStyle(el, 'pointerEvents', 'none');
  }
}

function isolateMapStack(region) {
  // z-index on the overlay and controls must stay inside the map. Without a
  // local stacking context those values paint above the search-suggestions popup.
  let root = region.parentElement || region;
  const host = root.parentElement;
  if (host) {
    for (const child of host.children) {
      if (child !== root && child.getAttribute('role') === 'button') {
        root = host;
        break;
      }
    }
  }
  setStyle(root, 'isolation', 'isolate');
}

function freeMapControls(region, link) {
  // Terms sits inside the region, under the overlay. Newer Google maps also
  // put expand inside the region. Raising the tile layer for Terms would hide
  // that button, so the controls themselves are stacked above both.
  isolateMapStack(region);
  const terms = region.querySelector && region.querySelector('a[href*="/help/terms_maps"]');
  if (terms) {
    setStyle(terms, 'pointerEvents', 'auto');
    if (mapHasExpandControl(region)) guardFromMapGesture(terms);
    let branch = terms;
    while (branch && branch.parentElement !== region) branch = branch.parentElement;
    if (branch && branch !== region) {
      const view = branch.ownerDocument && branch.ownerDocument.defaultView;
      if (view && view.getComputedStyle(branch).position === 'static') {
        setStyle(branch, 'position', 'relative');
      }
      setStyle(branch, 'zIndex', '1002');
      if (branchIsMapSurface(branch, region)) passMapClicksThrough(branch, terms);
    }
  }

  const wrapper = region.parentElement || region;
  const buttons = [];
  for (const button of wrapper.querySelectorAll('[role="button"]')) buttons.push(button);
  if (region.querySelectorAll) {
    for (const button of region.querySelectorAll('[role="button"]')) {
      if (!buttons.includes(button)) buttons.push(button);
    }
  }
  for (const button of buttons) freeControl(button, link);

  const host = wrapper.parentElement;
  if (!host) return;
  for (const child of host.children) {
    if (child !== wrapper && child.getAttribute('role') === 'button') {
      freeControl(child, link);
    }
  }
}

function isDecorativeMapIcon(button) {
  return Boolean(
    button
    && button.getAttribute('aria-hidden') === 'true'
    && !button.getAttribute('aria-label')
    && !button.getAttribute('jsaction'),
  );
}

function freeControl(button, link) {
  const view = button.ownerDocument && button.ownerDocument.defaultView;
  // Decorative expand icons are pointer-events:none so the click reaches the
  // overlay. Keep them click-through, and stack them above the preview so the
  // raised preview cannot paint over the chevron after collapse.
  if (isDecorativeMapIcon(button)) {
    if (view && view.getComputedStyle(button).position === 'static') {
      setStyle(button, 'position', 'relative');
    }
    setStyle(button, 'zIndex', '1004');
    return;
  }
  // The collapsed preview is the overlay host. Raising it covers the expand icon.
  if (link && link.parentElement === button) return;
  setStyle(button, 'pointerEvents', 'auto');
  if (view && view.getComputedStyle(button).position === 'static') {
    setStyle(button, 'position', 'relative');
  }
  // 1003 stays above the overlay (1000) and the Terms tile layer (1002).
  setStyle(button, 'zIndex', '1003');
}

function adoptBlankAnchor(anchor, query) {
  // A nested overlay link inside Google's href-less anchor would be invalid HTML.
  if (!anchor.classList.contains(MAP_LINK_CLASS)) anchor.classList.add(MAP_LINK_CLASS);
  const href = mapsHref(query);
  const label = mapsLabel();
  if (anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
  if (anchor.getAttribute('aria-label') !== label) anchor.setAttribute('aria-label', label);
  setStyle(anchor, 'pointerEvents', 'auto');
  setStyle(anchor, 'cursor', 'pointer');
  return anchor;
}

function collageMapAnchor(thumb) {
  // Place-panel collages mix a map tile with photo buttons. The map tile is
  // Google's href-less anchor around #lu_map. Give that anchor a Maps href
  // and leave the photo tiles alone.
  if (mapThumbIsStandalone(thumb) || thumb.closest('button')) return null;
  const anchor = thumb.closest('a');
  if (!anchor || anchor.closest('button')) return null;
  if (anchor.getAttribute('data-maps-button-adopted') === '1') return anchor;
  const href = anchor.getAttribute('href');
  if (href == null || href === '') return anchor;
  return null;
}

function adoptCollageAnchor(anchor, query) {
  // Only the href changes. Google's node stays in place, with its own styles.
  if (!anchor.classList.contains(MAP_LINK_CLASS)) anchor.classList.add(MAP_LINK_CLASS);
  if (anchor.getAttribute('data-maps-button-adopted') !== '1') {
    anchor.setAttribute('data-maps-button-adopted', '1');
  }
  const href = mapsHref(query);
  const label = mapsLabel();
  if (anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
  if (anchor.getAttribute('aria-label') !== label) anchor.setAttribute('aria-label', label);
  return anchor;
}

function keepPreviewExpandIcon(link, region) {
  if (!link || link.getAttribute('data-maps-button-expand-icon') === '1') return;
  link.setAttribute('data-maps-button-expand-icon', '1');
  link.addEventListener('click', (event) => {
    const preview = collapsedPreviewButton(region);
    const icon = decorativeExpandIcon(region);
    if (!preview || !icon || link.parentElement !== preview) return;
    const box = icon.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    if (
      event.clientX < box.left
      || event.clientX > box.right
      || event.clientY < box.top
      || event.clientY > box.bottom
    ) return;
    // The overlay covers the preview, including the decorative expand icon.
    // A tap on that icon should expand the map, matching the uncovered preview.
    event.preventDefault();
    event.stopPropagation();
    preview.click();
  });
}

function ensureMapLink(region, query) {
  const host = mapOverlayHost(region);
  let link = host.querySelector(':scope > a.' + MAP_LINK_CLASS);
  const created = !link;
  if (created) {
    const view = host.ownerDocument && host.ownerDocument.defaultView;
    if (view && view.getComputedStyle(host).position === 'static') {
      setStyle(host, 'position', 'relative');
    }
    link = document.createElement('a');
    link.className = MAP_LINK_CLASS;
    host.appendChild(link);
  }

  const href = mapsHref(query);
  const label = mapsLabel();
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  if (link.getAttribute('aria-label') !== label) link.setAttribute('aria-label', label);
  if (created || !styledRegions.has(host)) {
    link.style.position = 'absolute';
    link.style.inset = '0';
    link.style.zIndex = '1000';
    link.style.pointerEvents = 'auto';
    link.style.cursor = 'pointer';
    if (link.textContent !== '') link.textContent = '';
    if (mapHasExpandControl(region) || collapsedPreviewButton(region)) guardFromMapGesture(link);
    if (host !== region) keepPreviewExpandIcon(link, region);
    freeMapControls(region, link);
    styledRegions.add(host);
  }
  return link;
}

function releaseAdoptedAnchor(anchor) {
  anchor.classList.remove(MAP_LINK_CLASS);
  anchor.removeAttribute('href');
  anchor.removeAttribute('aria-label');
  anchor.removeAttribute('data-maps-button-adopted');
}

function dropMapLink(link) {
  // Adopted nodes belong to Google. Removing them deletes the map tile or collage.
  if (link.getAttribute('data-maps-button-adopted') === '1') releaseAdoptedAnchor(link);
  else link.remove();
}

function removeMapLinks() {
  for (const link of mapLinks()) dropMapLink(link);
  restoreStyles();
}

function restyleLinkedMaps() {
  restoreStyles();
  for (const link of mapLinks()) {
    if (link.getAttribute('data-maps-button-adopted') === '1') continue;
    const host = link.parentElement;
    if (!host) continue;
    const region = host.getAttribute('role') === 'region'
      ? host
      : (host.parentElement && host.parentElement.querySelector('[role="region"]'));
    if (!region) continue;
    styledRegions.delete(host);
    freeMapControls(region, link);
    styledRegions.add(host);
  }
}

function overlayStillQualifies(link) {
  if (!link || !link.isConnected) return false;
  if (link.getAttribute('data-maps-button-adopted') === '1') {
    return Boolean(link.querySelector('[id="lu_map"]'));
  }
  const host = link.parentElement;
  if (!host) return false;
  const region = host.getAttribute('role') === 'region'
    ? host
    : (host.parentElement && host.parentElement.querySelector('[role="region"]'));
  if (!region || !region.querySelector('a[href*="/help/terms_maps"]')) return false;
  return regionHasMapEvidence(region);
}

function syncMaps() {
  try {
    syncMapsNow();
  } catch (error) {
    // Keep a bad map tree from throwing into the observer or the poll.
  }
}

function syncMapsNow() {
  const query = currentQuery();
  if (location.pathname !== '/search' || !query) {
    if (mapLinks().length > 0) removeMapLinks();
    return;
  }

  // Most Google mutations are unrelated to maps. Bail out before walking regions.
  if (!mapProbe() && mapLinks().length === 0) return;

  const wanted = new Set();
  for (const region of knowledgePanelMaps()) {
    if (mapAlreadyLinked(region)) continue;
    if (!mapIsDisabled(region) && !mapHasExpandControl(region) && !collapsedPreviewButton(region)) continue;
    // An expanded map has to stay Google's own interactive map. Drop the
    // overlay and put pointer events back until the map is collapsed again.
    if ((mapHasExpandControl(region) || collapsedPreviewButton(region)) && mapIsExpanded(region)) continue;
    wanted.add(ensureMapLink(region, query));
  }
  for (const thumb of staticMapThumbs()) {
    const collage = collageMapAnchor(thumb);
    if (collage) {
      wanted.add(adoptCollageAnchor(collage, query));
      continue;
    }
    if (mapAlreadyLinked(thumb) || !mapThumbIsStandalone(thumb)) continue;
    const blank = adoptableMapAnchor(thumb);
    if (!blank && !mapIsDisabled(thumb)) continue;
    if (blank) {
      if (blank.getAttribute('data-maps-button-adopted') !== '1') {
        blank.setAttribute('data-maps-button-adopted', '1');
      }
      wanted.add(adoptBlankAnchor(blank, query));
    } else {
      wanted.add(ensureMapLink(thumb, query));
    }
  }

  let removed = false;
  for (const link of mapLinks()) {
    if (!wanted.has(link)) {
      dropMapLink(link);
      removed = true;
    }
  }
  if (removed) restyleLinkedMaps();
}

function mapsOutOfDate() {
  try {
    return mapsNeedSync();
  } catch (error) {
    // A poll check that throws must not escape, and must not force a sync.
    return false;
  }
}

function mapsNeedSync() {
  // The 200 ms poll must stay cheap: compare query, href, and label only.
  const links = mapLinks();
  const query = currentQuery();
  if (location.pathname !== '/search' || !query) return links.length > 0;
  const href = mapsHref(query);
  const label = mapsLabel();
  if (links.some((link) => {
    return link.getAttribute('href') !== href || link.getAttribute('aria-label') !== label;
  })) return true;
  // Role and other attribute changes do not wake the childList observer.
  // Re-check each existing overlay so a host that stopped being a map is dropped.
  if (links.some((link) => !overlayStillQualifies(link))) return true;
  // Expand and collapse often change attributes rather than child nodes.
  // The 200 ms poll notices that and puts the overlay back or takes it away.
  for (const region of knowledgePanelMaps()) {
    if ((!mapHasExpandControl(region) && !collapsedPreviewButton(region)) || mapAlreadyLinked(region)) continue;
    const link = mapOverlayLink(region);
    const expanded = mapIsExpanded(region);
    if (expanded && link) return true;
    if (!expanded && !link) return true;
  }
  return false;
}

function runMapSync() {
  if (mapUpdating) return;
  mapUpdating = true;
  try {
    syncMaps();
  } catch (error) {
    // An unexpected DOM shape must not throw out of the observer or the poll.
  } finally {
    mapUpdating = false;
  }
}

function scheduleMapSync() {
  if (mapSyncQueued) return;
  mapSyncQueued = true;
  const run = () => {
    mapSyncQueued = false;
    runMapSync();
  };
  if (typeof queueMicrotask === 'function') queueMicrotask(run);
  else Promise.resolve().then(run);
}

function watchMaps() {
  if (mapObserver) return;
  mapObserver = new MutationObserver(scheduleMapSync);
  mapObserver.observe(document.documentElement, { childList: true, subtree: true });
}

let updating = false;

function onDomChanged() {
  if (updating) return;
  updating = true;
  try {
    runMapSync();
    syncTabFromDom();
  } catch (error) {
    // A throwing DOM read must not escape the observer or the poll.
  } finally {
    updating = false;
  }
}

function syncTabFromDom() {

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

function pageOutOfDate() {
  try {
    return tabOutOfDate() || mapsOutOfDate();
  } catch (error) {
    return false;
  }
}

function onUrlChanged() {
  try {
    const href = currentHref();
    if (href === lastSeenHref && !pageOutOfDate()) return;
    onDomChanged();
    lastSeenHref = currentHref();
  } catch (error) {
    // The poll must stay quiet if the page shape is unexpected.
  }
}

function onPopState() {
  onDomChanged();
  lastSeenHref = currentHref();
}

function watchUrl() {
  lastSeenHref = currentHref();
  window.addEventListener('popstate', onPopState);
  // Google Search updates the query with history.pushState, which does not
  // fire popstate. A short poll catches those in-page navigations.
  urlWatchTimer = setInterval(onUrlChanged, 200);
  if (urlWatchTimer && typeof urlWatchTimer.unref === 'function') urlWatchTimer.unref();
}

watchUrl();
watchMaps();
onDomChanged();
