# Skrincute

A Figma plugin that captures a whole web page and lays out a breakdown of its animations next to the screenshot, as editable layers.

[Panduan dalam bahasa Indonesia](PANDUAN.md)

## Install

1. On this GitHub page, click **Code → Download ZIP** and unzip it into a folder you will keep. Chrome and Figma load Skrincute straight from that folder.
2. **Chrome:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.
3. **Figma** (desktop app): Figma menu → Plugins → Development → **Import plugin from manifest…** → choose `plugin/manifest.json`.

## Use

1. Open a website in Chrome and click the Skrincute icon. A side panel opens.
2. Choose the size and resolution, click **Capture this page** and stay on that tab until it is done. A `.skrincute` file is saved to your Downloads folder.
3. In Figma, run Skrincute and drop the file onto its panel, or click **Open a capture file**. You can ignore the Server status.

![The Skrincute panel next to a web page](store/screenshot-1-choose.png)

The page reloads before and after a capture, so save anything you typed first. It is captured as you see it, including pages you are signed in to, so check a file before you share it.

## Without the extension: use the local server

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `run-server.bat`. The first run downloads Chromium, so it takes a while. Keep the window open.
3. In Figma, run Skrincute, paste a page URL and click **Capture page**.

## Sizes

By default the page is captured at desktop width (1440). Turn on **Responsive** to get three versions side by side: desktop 1440, tablet 768 and mobile 390. The animation breakdown is made for the desktop version only.

## What you get

- Section names to the left of the screenshot (from each section's heading or class name).
- The screenshot, with numbered markers.
- An animation breakdown grouped by section. Each card has a name (Fade up, Blur in, Pop in, Flip in, Mask reveal, Text reveal by letter/word, Typewriter, Parallax, Marquee, Float, Shake, Spin, Shimmer, Line draw, Accordion, Scroll stack card, Horizontal scroll, Sticky, Tab switch and more), frames, trigger, duration, delay, easing and the properties that change.
- Tabs, sliders and scroll effects are laid out horizontally, one image per state.
- CSS animations are read exactly. JavaScript animations are marked ≈ because their numbers are estimates.

Animation and section names are guessed automatically, so check them and edit the text where needed.

## Limits

- Pages behind a login can't be captured through the server (it opens pages as a new visitor). The extension can.
- Some sites block automated browsers.
- Hover animations aren't recorded. Clicks are only recorded for common tabs and sliders (ARIA tabs, Webflow, Swiper). Canvas, WebGL and video appear as images only.
- Maximum page height is 50,000 px, and at most 60 animation cards.
- Internal network addresses (localhost, 192.168.x.x and so on) are blocked on purpose.

## Later: online

`server/Dockerfile` is ready for a container host. Set the `API_KEY` variable, then enter the same address and key in the plugin. Put it behind HTTPS.

## Development

The extension uses the same capture engine as the server. After changing anything in `server/`, run `node extension/build.js`. Test it with `node server/test/extension.js`.
