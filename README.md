<p>
  <img src="extension/icons/icon128.png" alt="Tsup logo" width="64" height="64" />
</p>

# Tsup

Tsup (`цупнути`, to playfully swipe something) is a Chromium extension that brings back the browser's native right-click menu on X and Twitter photos. Right-click a photo on `x.com` or `twitter.com` and you get **Copy image**, **Save image as...**, and **Open image in new tab** instead of X's custom menu.

## What it fixes

Twitter (X) breaks native photo right-clicks in two places:

1. A React `contextmenu` listener intercepts right-clicks on photos and replaces Chrome's menu with X's popup ("Copy photo link", "Post photo").
2. React Native Web renders photo `<img>` tags behind other layers (`z-index: -1`), so even when the native menu opens, hit-testing can land on a `<div>` instead of the `<img>` and omit **Copy image**.

Tsup injects one content script and one stylesheet at `document_start` on `x.com` and `twitter.com`:

- A capture-phase `contextmenu` listener on `window` stops X's handler from seeing right-clicks on tweet photos, media cards, DM photos, and lightbox images, without calling `preventDefault()`.
- A small stylesheet keeps the photo `<img>` hit-testable above the `background-image` paint layer while leaving overlay controls (ALT badges, Grok buttons, links, and video players) untouched.

Tsup requests zero browser permissions and runs no background service worker, popup, or network requests.

## Install

### From a release ZIP

1. Download `tsup-<version>.zip` from [Releases](https://github.com/Zheckan/tsup/releases) and unzip it into a folder you want to keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Reload any open `x.com` or `twitter.com` tab.

### Build from source

Requires [Bun](https://bun.sh/).

```sh
bun install
bun run build
```

Then load the generated `dist/` folder via **Load unpacked** at `chrome://extensions`.

## Development

```sh
bun install
bun run fix           # lint fixes, format, then verify
bun run verify        # lint, format check, typecheck, unit tests, build
bun run package       # reproducible release ZIP and .sha256 in release/
bun run test:browser  # end-to-end check in an isolated Helium profile
```

`bun run test:browser` loads `dist/` in a temporary [Helium](https://helium.computer/) profile using Chrome DevTools Protocol (requires Python's `websocket-client`) and verifies `document_start` script injection, isolated-world event blocking, CSS hit-testing, and overlay button preservation on an intercepted `https://x.com` fixture page.

See [AGENTS.md](AGENTS.md) for the code layout and engineering conventions.

## License

[Apache-2.0](LICENSE)
