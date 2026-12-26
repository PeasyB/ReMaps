# Maps button

Puts the Maps tab back in the row on Google Search results, with All, Images, News, and the rest. Google removed that tab for desktop searches in the European Economic Area. The tab opens Google Maps for the same query, in the same tab.

This extension is not made by Google. It does not collect data, and it does not change search results.

## Load it temporarily in Firefox

1. Open `about:debugging`.
2. Click **This Firefox**.
3. Click **Load Temporary Add-on**.
4. Choose `manifest.json` in this folder.

A temporary add-on disappears when Firefox quits. Load it again the next time you start Firefox.

## Install it permanently in Firefox

Firefox Release only keeps extensions that Mozilla has signed. Temporary loading is for testing.

1. Zip the extension files so `manifest.json` is at the top of the archive, not inside a folder.
2. Sign in at the [Add-on Developer Hub](https://addons.mozilla.org/developers/).
3. Submit a new add-on and choose **On your own**. That is unlisted self-distribution: Mozilla signs the add-on for you to install yourself, and it is not listed on the public add-ons site.
4. Upload the zip. After Mozilla signs it, download the `.xpi`.
5. Open the `.xpi` in Firefox and confirm the install.

The signed add-on stays installed after Firefox restarts.

## Try it

Open a Google search, for example:

https://www.google.de/search?q=Berlin

The Maps tab should show after the first tab. If Google already shows a Maps tab, the extension leaves that row alone.
