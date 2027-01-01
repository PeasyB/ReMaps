# Changelog

## 1.1.0 — 2027-01-01

- Makes the knowledge-panel map on Google Search open Google Maps for the current query, matching the pre-DMA click-through.
- Keeps expand, zoom, and Terms usable, including newer maps that place expand inside the map region.
- Makes disabled or unlinked local-results maps, including `lu_map` thumbnails and the mobile local map, open Google Maps for the search.
- Restores local-results and address maps that stay clickable and expand in place, while leaving Google’s expand control usable.
- Opens Maps from a collapsed local or address map without also expanding it, and opens Terms without expanding the map.
- Steps aside while that map is expanded so it can be panned and zoomed, then puts the Maps link back when the map is collapsed.
- Keeps restored map stacking inside the map so search suggestions stay above the map.
- Leaves maps that already link to Google Maps unchanged.
- Makes the mobile knowledge-panel map open Google Maps from the first collapsed render, keeps the expand icon visible after collapse, and steps aside while that map is expanded.
- Makes the place-panel collage map tile open Google Maps for the search, without changing the photo tiles or the collage layout.

## 1.0.2 — 2026-12-31

- Puts the Maps tab back in its usual place, right after All, even when Google shows AI Mode first.
- Uses the Maps label for a search language ReMaps does not translate, instead of switching to the page or browser language.
- Keeps the restored Maps tab when a Maps link is only tucked away in the More menu.
- Updates the tab name when the search language changes, and removes the tab when the search query is gone.
- Refreshes the Maps tab when the search address changes, including Back and Forward.
- Adds the project homepage for the Firefox and Chrome listings.

## 1.0.1 — 2026-12-30

- Renamed the Firefox add-on from Maps button to ReMaps. The gecko id stays `maps-button@peasyb` so existing installs can update.
- Fixed Maps tab placement on Images, Forums, and News.
- Added Chrome and Chromium packaging.

## 1.0 — 2026-12-27

- Initial release.
