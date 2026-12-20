#!/usr/bin/env python3
"""Verify the unpacked Tsup extension in an isolated Helium profile.

Loads dist/ via --load-extension, fulfills an https://x.com/ fixture page over
CDP Fetch so no live X account or network access is needed, and checks:
- CSS hit-testing lands on the photo <img> while overlay buttons stay on top
- document_start capture listener blocks main-world contextmenu preventDefault
- non-photo targets (ALT button, video, tweet text, Twemoji) keep page handlers
- left-clicking a tweet photo still reaches its enclosing link
"""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = Path(os.environ.get("TSUP_EXTENSION_DIR", ROOT / "dist"))
BROWSER = Path(
    os.environ.get(
        "TSUP_BROWSER_PATH", "/Applications/Helium.app/Contents/MacOS/Helium"
    )
)

# Valid 1x1 transparent PNG so <img> elements finish loading with naturalWidth > 0.
PNG_1X1_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8"
    "/w8AAwMCAO+X2ZcAAAAASUVORK5CYII="
)

FIXTURE_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tsup X Fixture</title>
  <style>
    body {
      margin: 0;
      padding: 24px;
      background: #000;
      color: #e7e9ea;
      font-family: system-ui, sans-serif;
    }

    .photo-link {
      display: block;
      width: 400px;
      position: relative;
    }

    [data-testid="tweetPhoto"] {
      position: relative;
      width: 400px;
      height: 240px;
      overflow: hidden;
    }

    .aspect-spacer {
      padding-bottom: 60%;
    }

    .rnw-image-box {
      position: absolute;
      inset: 0;
    }

    .bg-layer {
      position: absolute;
      inset: 0;
      z-index: -1;
      background-size: cover;
    }

    /* Matches React Native Web's .css-9pa8cd rule on X */
    .css-9pa8cd {
      bottom: 0;
      height: 100%;
      left: 0;
      opacity: 0;
      position: absolute;
      right: 0;
      top: 0;
      width: 100%;
      z-index: -1;
    }

    .alt-btn {
      position: absolute;
      left: 12px;
      bottom: 12px;
      padding: 4px 8px;
      background: rgba(0, 0, 0, 0.75);
      color: #fff;
      border: 0;
      border-radius: 4px;
    }

    [aria-modal="true"] {
      margin-top: 24px;
      width: 300px;
      height: 180px;
      position: relative;
    }

    [data-testid="swipe-to-dismiss"] {
      position: relative;
      width: 300px;
      height: 180px;
    }

    [data-testid="videoPlayer"] {
      margin-top: 24px;
      width: 240px;
      height: 120px;
      background: #16181c;
    }

    [data-testid="videoPlayer"] video {
      width: 100%;
      height: 100%;
    }

    [data-testid="tweetText"] {
      margin-top: 16px;
      padding: 8px;
      width: 300px;
      background: #16181c;
    }
  </style>
  <script>
    window.__xEvents = {
      windowCaptureBlocked: [],
      reactRootBlocked: [],
      photoLinkClicks: 0,
    };

    window.addEventListener(
      "contextmenu",
      (event) => {
        window.__xEvents.windowCaptureBlocked.push(
          event.target && event.target.id ? event.target.id : event.target.tagName
        );
        event.preventDefault();
      },
      { capture: true }
    );
  </script>
</head>
<body>
  <div id="react-root">
    <article data-testid="tweet">
      <a id="photo-link" class="photo-link" href="/user/status/1/photo/1">
        <div data-testid="tweetPhoto">
          <div class="aspect-spacer"></div>
          <div class="rnw-image-box">
            <div
              id="tweet-bg"
              class="bg-layer"
              style="background-image: url('https://pbs.twimg.com/media/sample.png');"
            ></div>
            <img
              id="tweet-img"
              alt="Image"
              draggable="true"
              src="https://pbs.twimg.com/media/sample.png"
              class="css-9pa8cd"
            />
          </div>
          <button id="alt-btn" class="alt-btn" type="button">ALT</button>
        </div>
      </a>

      <div aria-modal="true" role="dialog">
        <div data-testid="swipe-to-dismiss">
          <div
            class="bg-layer"
            style="background-image: url('https://pbs.twimg.com/media/lightbox.png');"
          ></div>
          <img
            id="lightbox-img"
            alt="Full image"
            src="https://pbs.twimg.com/media/lightbox.png"
            class="css-9pa8cd"
          />
        </div>
      </div>

      <div data-testid="videoPlayer">
        <video id="tweet-video"></video>
      </div>

      <div id="tweet-text" data-testid="tweetText">
        Plain tweet text
        <img id="emoji-img" alt="fire" src="https://abs-0.twimg.com/emoji/v2/svg/1f525.svg" width="16" height="16" />
      </div>
    </article>
  </div>

  <script>
    const reactRoot = document.getElementById("react-root");
    reactRoot.addEventListener("contextmenu", (event) => {
      window.__xEvents.reactRootBlocked.push(
        event.target && event.target.id ? event.target.id : event.target.tagName
      );
      event.preventDefault();
    });

    document.getElementById("photo-link").addEventListener("click", (event) => {
      event.preventDefault();
      window.__xEvents.photoLinkClicks += 1;
    });
  </script>
</body>
</html>
"""


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class CDPClient:
    def __init__(self, ws_url: str) -> None:
        self.socket = websocket.create_connection(
            ws_url, timeout=20, suppress_origin=True
        )
        self.counter = 0
        self.event_handlers: dict[str, list] = {}
        self.responses: dict[int, dict] = {}

    def on(self, method: str, handler) -> None:
        self.event_handlers.setdefault(method, []).append(handler)

    def _dispatch_event(self, payload: dict) -> None:
        method = payload.get("method")
        if not method:
            return
        for handler in self.event_handlers.get(method, []):
            handler(payload.get("params", {}))

    def send(self, method: str, params: dict | None = None) -> int:
        self.counter += 1
        call_id = self.counter
        self.socket.send(
            json.dumps({"id": call_id, "method": method, "params": params or {}})
        )
        return call_id

    def call(self, method: str, params: dict | None = None) -> dict:
        call_id = self.send(method, params)
        previous_timeout = self.socket.gettimeout()
        self.socket.settimeout(20)
        try:
            while True:
                if call_id in self.responses:
                    message = self.responses.pop(call_id)
                else:
                    raw = self.socket.recv()
                    message = json.loads(raw)
                    if "id" not in message:
                        self._dispatch_event(message)
                        continue
                    if message["id"] != call_id:
                        self.responses[message["id"]] = message
                        continue
                if "error" in message:
                    raise RuntimeError(
                        f"CDP error for {method}: {message['error']}"
                    )
                return message.get("result", {})
        finally:
            self.socket.settimeout(previous_timeout)

    def pump_until(self, predicate, timeout: float = 10.0) -> None:
        deadline = time.monotonic() + timeout
        self.socket.settimeout(0.25)
        try:
            while time.monotonic() < deadline:
                if predicate():
                    return
                try:
                    raw = self.socket.recv()
                except websocket.WebSocketTimeoutException:
                    continue
                message = json.loads(raw)
                if "id" not in message:
                    self._dispatch_event(message)
                else:
                    self.responses[message["id"]] = message
            raise TimeoutError("Timed out waiting for browser condition")
        finally:
            self.socket.settimeout(20)

    def evaluate(self, expression: str):
        result = self.call(
            "Runtime.evaluate",
            {
                "expression": expression,
                "returnByValue": True,
                "awaitPromise": True,
            },
        )
        if "exceptionDetails" in result:
            raise RuntimeError(f"Evaluation failed: {result['exceptionDetails']}")
        return result.get("result", {}).get("value")

    def close(self) -> None:
        self.socket.close()


def wait_for_debug_target(port: int, timeout: float = 15.0) -> str:
    deadline = time.monotonic() + timeout
    url = f"http://127.0.0.1:{port}/json/list"
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                targets = json.loads(response.read().decode("utf-8"))
            for target in targets:
                if target.get("type") == "page" and "webSocketDebuggerUrl" in target:
                    return str(target["webSocketDebuggerUrl"])
        except Exception:
            pass
        time.sleep(0.1)
    raise TimeoutError("Helium remote debugging endpoint did not start in time")


def run_fixture(extension_dir: Path | None) -> dict:
    profile_dir = Path(tempfile.mkdtemp(prefix="tsup-browser-check-"))
    port = find_free_port()
    args = [
        str(BROWSER),
        f"--user-data-dir={profile_dir}",
        f"--remote-debugging-port={port}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--headless=new",
    ]
    if extension_dir is not None:
        args.extend(
            [
                f"--load-extension={extension_dir}",
                f"--disable-extensions-except={extension_dir}",
            ]
        )
    else:
        args.append("--disable-extensions")
    args.append("about:blank")

    proc = subprocess.Popen(
        args,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    client: CDPClient | None = None
    try:
        ws_url = wait_for_debug_target(port)
        client = CDPClient(ws_url)
        page_loaded = False

        def on_request_paused(params: dict) -> None:
            request_id = params["requestId"]
            req_url = params["request"]["url"]
            if req_url.startswith("https://x.com/"):
                body = base64.b64encode(FIXTURE_HTML.encode("utf-8")).decode("ascii")
                client.send(
                    "Fetch.fulfillRequest",
                    {
                        "requestId": request_id,
                        "responseCode": 200,
                        "responseHeaders": [
                            {"name": "Content-Type", "value": "text/html; charset=utf-8"}
                        ],
                        "body": body,
                    },
                )
            elif req_url.startswith("https://pbs.twimg.com/") or req_url.startswith(
                "https://abs-0.twimg.com/"
            ):
                client.send(
                    "Fetch.fulfillRequest",
                    {
                        "requestId": request_id,
                        "responseCode": 200,
                        "responseHeaders": [
                            {"name": "Content-Type", "value": "image/png"}
                        ],
                        "body": PNG_1X1_B64,
                    },
                )
            else:
                client.send(
                    "Fetch.failRequest",
                    {"requestId": request_id, "errorReason": "Aborted"},
                )

        def on_load_event(_params: dict) -> None:
            nonlocal page_loaded
            page_loaded = True

        client.on("Fetch.requestPaused", on_request_paused)
        client.on("Page.loadEventFired", on_load_event)

        client.call("Page.enable")
        client.call(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1280,
                "height": 900,
                "deviceScaleFactor": 1,
                "mobile": False,
            },
        )
        client.call(
            "Fetch.enable",
            {
                "patterns": [
                    {"urlPattern": "https://x.com/*"},
                    {"urlPattern": "https://pbs.twimg.com/*"},
                    {"urlPattern": "https://abs-0.twimg.com/*"},
                ]
            },
        )
        client.call("Page.navigate", {"url": "https://x.com/tsup-test"})
        client.pump_until(lambda: page_loaded, timeout=15.0)

        return client.evaluate(
            """(() => {
              const centerOf = (selector) => {
                const rect = document.querySelector(selector).getBoundingClientRect();
                return [rect.left + rect.width / 2, rect.top + rect.height / 2];
              };

              const hitAt = (x, y) => {
                const el = document.elementFromPoint(x, y);
                return el ? { tag: el.tagName, id: el.id } : null;
              };

              const dispatchContextMenuAt = (x, y) => {
                const target = document.elementFromPoint(x, y);
                const event = new MouseEvent("contextmenu", {
                  bubbles: true,
                  cancelable: true,
                  composed: true,
                  button: 2,
                  clientX: x,
                  clientY: y,
                });
                target.dispatchEvent(event);
                return {
                  targetId: target.id,
                  targetTag: target.tagName,
                  defaultPrevented: event.defaultPrevented,
                };
              };

              const tweetPhotoRect = document
                .querySelector('[data-testid="tweetPhoto"]')
                .getBoundingClientRect();
              const photoCenter = [
                tweetPhotoRect.left + tweetPhotoRect.width / 2,
                tweetPhotoRect.top + tweetPhotoRect.height / 2,
              ];
              const altCenter = centerOf("#alt-btn");
              const lightboxCenter = centerOf('[data-testid="swipe-to-dismiss"]');
              const videoCenter = centerOf("#tweet-video");
              const textCenter = centerOf("#tweet-text");
              const emojiCenter = centerOf("#emoji-img");

              const tweetImgHit = hitAt(...photoCenter);
              const altHit = hitAt(...altCenter);
              const lightboxHit = hitAt(...lightboxCenter);

              const tweetImgContext = dispatchContextMenuAt(...photoCenter);
              const lightboxContext = dispatchContextMenuAt(...lightboxCenter);
              const altContext = dispatchContextMenuAt(...altCenter);
              const videoContext = dispatchContextMenuAt(...videoCenter);
              const textContext = dispatchContextMenuAt(...textCenter);
              const emojiContext = dispatchContextMenuAt(...emojiCenter);

              const clickTarget = document.elementFromPoint(...photoCenter);
              clickTarget.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
              );

              const tweetImg = document.getElementById("tweet-img");

              return {
                tweetImgLoaded: tweetImg.complete && tweetImg.naturalWidth > 0,
                tweetImgHit,
                altHit,
                lightboxHit,
                tweetImgContext,
                lightboxContext,
                altContext,
                videoContext,
                textContext,
                emojiContext,
                xEvents: window.__xEvents,
              };
            })()"""
        )
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile_dir, ignore_errors=True)


def main() -> int:
    if not DIST_DIR.is_dir() or not (DIST_DIR / "manifest.json").is_file():
        print(
            f"Missing built extension in {DIST_DIR}. Run `bun run build` first.",
            file=sys.stderr,
        )
        return 1

    if not BROWSER.is_file():
        print(f"Browser binary not found at {BROWSER}.", file=sys.stderr)
        return 1

    baseline = run_fixture(None)
    baseline_assertions = [
        (
            baseline["tweetImgHit"] != {"tag": "IMG", "id": "tweet-img"},
            f"baseline fixture unexpectedly hit <img> without extension: {baseline['tweetImgHit']}",
        ),
        (
            baseline["tweetImgContext"]["defaultPrevented"] is True,
            f"baseline fixture did not block tweet photo contextmenu: {baseline['tweetImgContext']}",
        ),
        (
            baseline["lightboxContext"]["defaultPrevented"] is True,
            f"baseline fixture did not block lightbox contextmenu: {baseline['lightboxContext']}",
        ),
    ]

    report = run_fixture(DIST_DIR)
    extension_assertions = [
        (report["tweetImgLoaded"] is True, "tweet <img> failed to load"),
        (
            report["tweetImgHit"] == {"tag": "IMG", "id": "tweet-img"},
            f"photo hit-test missed <img>: {report['tweetImgHit']}",
        ),
        (
            report["altHit"] == {"tag": "BUTTON", "id": "alt-btn"},
            f"ALT button was covered: {report['altHit']}",
        ),
        (
            report["lightboxHit"] == {"tag": "IMG", "id": "lightbox-img"},
            f"lightbox hit-test missed <img>: {report['lightboxHit']}",
        ),
        (
            report["tweetImgContext"]["defaultPrevented"] is False,
            f"tweet photo contextmenu was prevented: {report['tweetImgContext']}",
        ),
        (
            report["lightboxContext"]["defaultPrevented"] is False,
            f"lightbox photo contextmenu was prevented: {report['lightboxContext']}",
        ),
        (
            report["altContext"]["defaultPrevented"] is True,
            f"ALT button contextmenu should pass to page: {report['altContext']}",
        ),
        (
            report["videoContext"]["defaultPrevented"] is True,
            f"video contextmenu should pass to page: {report['videoContext']}",
        ),
        (
            report["textContext"]["defaultPrevented"] is True,
            f"tweet text contextmenu should pass to page: {report['textContext']}",
        ),
        (
            report["emojiContext"]["defaultPrevented"] is True,
            f"Twemoji contextmenu should pass to page: {report['emojiContext']}",
        ),
        (
            "tweet-img" not in report["xEvents"]["windowCaptureBlocked"],
            f"window capture handler ran for tweet-img: {report['xEvents']}",
        ),
        (
            "tweet-img" not in report["xEvents"]["reactRootBlocked"],
            f"reactRoot handler ran for tweet-img: {report['xEvents']}",
        ),
        (
            "lightbox-img" not in report["xEvents"]["windowCaptureBlocked"],
            f"window capture handler ran for lightbox-img: {report['xEvents']}",
        ),
        (
            "lightbox-img" not in report["xEvents"]["reactRootBlocked"],
            f"reactRoot handler ran for lightbox-img: {report['xEvents']}",
        ),
        (
            report["xEvents"]["photoLinkClicks"] == 1,
            f"left-click on photo did not bubble to link: {report['xEvents']}",
        ),
    ]

    failures = [
        message
        for ok, message in [*baseline_assertions, *extension_assertions]
        if not ok
    ]
    if failures:
        print("Browser check FAILED:", file=sys.stderr)
        for failure in failures:
            print(f"  - {failure}", file=sys.stderr)
        print(
            json.dumps({"baseline": baseline, "extension": report}, indent=2),
            file=sys.stderr,
        )
        return 1

    print(
        "Helium browser check passed: baseline reproduced X's block "
        f"(hit={baseline['tweetImgHit']['tag']}, prevented=True), "
        "and Tsup restored native photo context menus across all 15 assertions."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
