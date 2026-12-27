<p align="center">
  <img src="icon.svg" alt="Maps button icon" width="96" height="96">
</p>

# ReMaps – Maps button for Google

Puts the Maps tab back in the row on Google Search results, with All, Images, News, and the rest. Google removed that tab for searches in the European Economic Area. The tab opens Google Maps for the same query, in the same tab.

![Google Search results for Brussels with the restored Maps tab highlighted](screenshot.png)

This extension is not made by Google. It does not collect data, and it does not change search results.

## Install

Install Maps button from [Firefox Add-ons (AMO)](TODO-AMO-URL). It installs on desktop Firefox 142 or later and Firefox for Android 142 or later.

`TODO-AMO-URL` is a placeholder. Replace it with the live add-on page after the listing is published on addons.mozilla.org.

## Compatibility and languages

- Firefox 142 or later, on desktop and Firefox for Android.
- Google Search on `google.com` and these 31 European domains: `google.de`, `google.fr`, `google.es`, `google.it`, `google.nl`, `google.se`, `google.no`, `google.dk`, `google.fi`, `google.pl`, `google.pt`, `google.be`, `google.at`, `google.ch`, `google.ie`, `google.cz`, `google.sk`, `google.hu`, `google.ro`, `google.gr`, `google.bg`, `google.hr`, `google.com.cy`, `google.ee`, `google.is`, `google.lv`, `google.li`, `google.lt`, `google.lu`, `google.com.mt`, and `google.si`.
- The tab label follows the search language, then the Google Search page language, then the browser language. It uses Google’s localized Maps name across 30+ European languages, including `Kart` for Norwegian. Other languages use Maps.
- If Google already shows a Maps tab, the extension stays out of the way.

## Privacy and permissions

- The add-on requests no extra browser permissions.
- It runs only on Google `/search` pages for the supported domains.
- It collects no data. The manifest sets `data_collection_permissions` to `none`.

## Development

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
zip maps-button.zip manifest.json content.js icon.svg
```

Submit the zip on the [Add-on Developer Hub](https://addons.mozilla.org/developers/) as a listed add-on on addons.mozilla.org, or as an unlisted add-on for self-distribution.

## License

MIT. See [LICENSE](LICENSE).
