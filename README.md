<p align="center">
  <img src="icon.svg" alt="ReMaps icon" width="96" height="96">
</p>

# 🗺️ ReMaps

**The Maps tab, back on Google Search.** One click, the same query, the same tab.

[![Firefox Add-ons](https://img.shields.io/amo/v/remaps)](https://addons.mozilla.org/firefox/addon/remaps/) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/fnjhpbhlfdacabdanmiolpocblgaeiab)](https://chromewebstore.google.com/detail/remaps/fnjhpbhlfdacabdanmiolpocblgaeiab) [![CI](https://github.com/PeasyB/ReMaps/actions/workflows/ci.yml/badge.svg)](https://github.com/PeasyB/ReMaps/actions/workflows/ci.yml)

![Google Search results for Brussels with the restored Maps tab highlighted](screenshot.png)

ReMaps tucks a Maps tab back into the familiar row with All, Images, News, and the rest. Search for a café, a station, or a whole city — tap Maps, or the knowledge-panel map, and Google Maps opens for that query.

ReMaps is free and open source (MIT), with no tracking or data collection and no extra permissions.

This extension is not affiliated with or endorsed by Google. ReMaps was formerly called Maps button; see the [changelog](CHANGELOG.md).

## 🇪🇺 Why is the Maps button missing?

In **March 2024**, Google changed Search for people across the **European Economic Area**. To comply with the **EU Digital Markets Act (DMA)** — rules that limit how designated “gatekeepers” can prefer their own services — Google removed the top-bar Maps tab and disabled click-through on embedded maps. Google describes those Search changes in [Complying with the Digital Markets Act](https://blog.google/around-the-globe/google-europe/complying-with-the-digital-markets-act/).

A little map preview might still appear on the results page. That preview no longer opens Google Maps, and the one-click Maps tab is gone from the row.

**ReMaps** brings the Maps tab back and makes the knowledge-panel map open Google Maps again, locally in your browser.

## 🧩 Install

### Firefox

Install ReMaps from [Firefox Add-ons (AMO)](https://addons.mozilla.org/firefox/addon/remaps/). The same link works on Firefox for Android 142 or later.

### Chrome and Chromium browsers

Install ReMaps from the [Chrome Web Store](https://chromewebstore.google.com/detail/remaps/fnjhpbhlfdacabdanmiolpocblgaeiab).

## 🌍 Compatibility and languages

- Desktop Firefox 142 or later, and Firefox for Android 142 or later.
- Desktop Chrome, Edge, Brave, Vivaldi, and other Chromium browsers.
- The tab label follows the search language, then the Google Search page language, then the browser language. ReMaps uses Google’s localized Maps name across 30+ European languages, including `Kart` for Norwegian, `Karten` for German, and `Cartes` for French. The first language specified determines the label; if ReMaps doesn't translate it, the tab is labeled `Maps`.
- If Google already shows a Maps tab, ReMaps stays out of the way.

<details>
<summary>Supported Google domains</summary>

ReMaps runs on Google Search at `google.com` and these 31 European domains: `google.de`, `google.fr`, `google.es`, `google.it`, `google.nl`, `google.se`, `google.no`, `google.dk`, `google.fi`, `google.pl`, `google.pt`, `google.be`, `google.at`, `google.ch`, `google.ie`, `google.cz`, `google.sk`, `google.hu`, `google.ro`, `google.gr`, `google.bg`, `google.hr`, `google.com.cy`, `google.ee`, `google.is`, `google.lv`, `google.li`, `google.lt`, `google.lu`, `google.com.mt`, and `google.si`.

</details>

## 🔒 Privacy and permissions

When you install ReMaps, the browser may show a long **Access your data for www.google.…** list. That happens because ReMaps runs on Google Search result pages on the supported domains.

On those pages, ReMaps only reads the search query so it can build the Maps link. It collects no data. Firefox shows this as “doesn't require data collection”.

## ⚠️ Limitations

- ReMaps restores the Maps tab and click-through on Search maps, including the knowledge-panel map, local-results maps, and the place-panel collage map tile. Photo tiles in that collage stay unchanged.
- There is nothing to configure.
- Safari and iOS are not supported.
- Chrome on Android does not support extensions.

## 🛟 Troubleshooting & support

- Reload Google tabs that were already open before you installed or updated ReMaps.
- Check that ReMaps is allowed to run on Google. In Firefox, open `about:addons`, open the ReMaps page, and look under Permissions. In Chrome, open `chrome://extensions`, click Details for ReMaps, and check Site access.
- ReMaps does not add a tab if Google already shows Maps.
- A Google layout change can temporarily break the tab.
- Report problems on [GitHub Issues](https://github.com/PeasyB/ReMaps/issues).
- Security issues should be reported privately; see [SECURITY.md](SECURITY.md).
- See [CHANGELOG.md](CHANGELOG.md) for release notes.

## 🛠️ Development

Node.js 22.22.2 or later and the `zip` command are required. Node.js 24.15.0 or later, and Node.js 26 or later, also work.

```bash
npm ci
npm test
npm run build
```

### Load temporarily in Firefox

1. Open `about:debugging`.
2. Click **This Firefox**.
3. Click **Load Temporary Add-on**.
4. Choose `manifest.json` in this folder.

A temporary add-on is removed when Firefox quits. Load it again after the next start. On Android, install a signed build from AMO.

### Load unpacked in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Choose the `dist/chrome` folder.

The same unpacked folder works in Edge, Brave, Vivaldi, and other desktop Chromium browsers.

### Package for AMO and the Chrome Web Store

```bash
npm run build
```

The script writes two zips in `dist/`, each with `manifest.json` at the archive root:

- `dist/remaps-firefox.zip` contains `manifest.json`, `content.js`, and `icon.svg`, matching the current AMO package.
- `dist/remaps-chrome.zip` contains `manifest.json` (from `manifest.chrome.json`), `content.js`, and the PNG icons.

Submit the Firefox zip on the [Add-on Developer Hub](https://addons.mozilla.org/developers/) as a listed add-on on addons.mozilla.org, or as an unlisted add-on for self-distribution. Submit the Chrome zip on the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## 📄 License

MIT. See [LICENSE](LICENSE).
