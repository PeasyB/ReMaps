<p align="center">
  <img src="icon.svg" alt="Maps button icon" width="96" height="96">
</p>

# Maps button

Puts the Maps tab back in the row on Google Search results, with All, Images, News, and the rest. Google removed that tab for searches in the European Economic Area. The tab opens Google Maps for the same query, in the same tab.

![Google Search results for Brussels with the restored Maps tab highlighted](screenshot.png)

This extension is not made by Google. It does not collect data, and it does not change search results.

## Requirements

- Firefox 142 or later, including Firefox for Android. The add-on uses Manifest V3.
- Google Search on `google.com` and these European domains: `google.de`, `google.fr`, `google.es`, `google.it`, `google.nl`, `google.se`, `google.no`, `google.dk`, `google.fi`, `google.pl`, `google.pt`, `google.be`, `google.at`, `google.ch`, `google.ie`, `google.cz`, `google.sk`, `google.hu`, `google.ro`, `google.gr`, `google.bg`, `google.hr`, `google.com.cy`, `google.ee`, `google.is`, `google.lv`, `google.li`, `google.lt`, `google.lu`, `google.com.mt`, and `google.si`.
- The tab label follows the search language (`hl`), then the Google Search page language, then the browser language, and uses Google’s localized Maps tab name, including Kart for Norwegian (`no`, `nb`, and `nn`). Other languages use Maps.

## Load it temporarily in Firefox

1. Open `about:debugging`.
2. Click **This Firefox**.
3. Click **Load Temporary Add-on**.
4. Choose `manifest.json` in this folder.

A temporary add-on disappears when Firefox quits. Load it again the next time you start Firefox. On Android, install a signed build from AMO instead of temporary loading.

## Install it permanently in Firefox

Firefox Release only keeps extensions that Mozilla has signed. Temporary loading is for testing.

Zip `manifest.json`, `content.js`, and `icon.svg` from this folder so `manifest.json` stays at the archive root:

```bash
zip maps-button.zip manifest.json content.js icon.svg
```

1. Sign in at the [Add-on Developer Hub](https://addons.mozilla.org/developers/).
2. Submit a new add-on.
3. Choose **On this site** to publish a listed add-on on addons.mozilla.org, or **On your own** for unlisted self-distribution.
4. Upload the zip. After Mozilla signs it, listed builds appear on AMO and unlisted builds can be downloaded as a `.xpi`.
5. Install from AMO, or open the unlisted `.xpi` in Firefox and confirm the install.

The signed add-on stays installed after Firefox restarts, on desktop and Android.

## Try it

Open a Google search, for example:

https://www.google.de/search?q=Berlin

The Maps tab should show after the first tab. If Google already shows a Maps tab, the extension leaves that row alone.

## Privacy and permissions

The add-on requests no extra browser permissions. It runs only on Google `/search` pages for the domains above. The manifest sets `data_collection_permissions` to `none`.

## License

MIT. See [LICENSE](LICENSE).
