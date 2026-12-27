<p align="center">
  <img src="icon.svg" alt="ReMaps icon" width="96" height="96">
</p>

# 🗺️ ReMaps

**The Maps tab, back on Google Search.** One click, the same query, the same tab.

![Google Search results for Brussels with the restored Maps tab highlighted](screenshot.png)

ReMaps tucks a Maps tab back into the familiar row with All, Images, News, and the rest. Search for a café, a station, or a whole city — tap Maps and Google Maps opens for that query.

This add-on is not affiliated with or endorsed by Google. It collects no data, and it leaves search results as they are.

## 🇪🇺 Why is the Maps button missing?

In **March 2024**, Google changed Search for people across the **European Economic Area**. To comply with the **EU Digital Markets Act (DMA)** — rules that limit how designated “gatekeepers” can prefer their own services — Google removed the top-bar Maps tab and disabled click-through on embedded maps.

The little map preview might still appear. The one-click jump to Maps did not.

**ReMaps** brings that familiar shortcut back, locally in your browser. It does not rewrite search results, and it does not send your queries or browsing anywhere.

## 🦊 Install

Install ReMaps from [Firefox Add-ons (AMO)](TODO-AMO-URL). It runs on desktop Firefox 142 or later and Firefox for Android 142 or later.

`TODO-AMO-URL` is a placeholder. Replace it with the live add-on page after the listing is published on addons.mozilla.org.

## 🌍 Compatibility and languages

- Desktop Firefox 142 or later, and Firefox for Android 142 or later.
- Google Search on `google.com` and these 31 European domains: `google.de`, `google.fr`, `google.es`, `google.it`, `google.nl`, `google.se`, `google.no`, `google.dk`, `google.fi`, `google.pl`, `google.pt`, `google.be`, `google.at`, `google.ch`, `google.ie`, `google.cz`, `google.sk`, `google.hu`, `google.ro`, `google.gr`, `google.bg`, `google.hr`, `google.com.cy`, `google.ee`, `google.is`, `google.lv`, `google.li`, `google.lt`, `google.lu`, `google.com.mt`, and `google.si`.
- The tab label follows the search language, then the Google Search page language, then the browser language. ReMaps uses Google’s localized Maps name across 30+ European languages, including `Kart` for Norwegian, `Karten` for German, and `Cartes` for French. Other languages fall back to `Maps`.
- If Google already shows a Maps tab, ReMaps stays out of the way.

## 🔒 Privacy and permissions

- ReMaps requests no extra browser permissions.
- It runs only on Google `/search` pages for the supported domains.
- It collects no data. The manifest sets `data_collection_permissions` to `none`.

## 🛠️ Development

### Load temporarily in Firefox

1. Open `about:debugging`.
2. Click **This Firefox**.
3. Click **Load Temporary Add-on**.
4. Choose `manifest.json` in this folder.

A temporary add-on is removed when Firefox quits. Load it again after the next start. On Android, install a signed build from AMO.

### Run the tests

```bash
node test/run.js
```

### Package for AMO

Zip `manifest.json`, `content.js`, and `icon.svg` so `manifest.json` stays at the archive root:

```bash
zip remaps.zip manifest.json content.js icon.svg
```

Submit the zip on the [Add-on Developer Hub](https://addons.mozilla.org/developers/) as a listed add-on on addons.mozilla.org, or as an unlisted add-on for self-distribution.

## 📄 License

MIT. See [LICENSE](LICENSE).
