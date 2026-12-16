# Skrincute

A Figma plugin that captures a whole web page and lays out a breakdown of its animations next to the screenshot, as editable layers.

## Use it on your own computer

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `run-server.bat`. The first run downloads Chromium, so it takes a while. Keep the window open.
3. In the Figma **desktop** app: Figma menu → Plugins → Development → **Import plugin from manifest…** → choose `plugin/manifest.json`.
4. Run Skrincute, paste a page URL and click **Capture page**.

## Or use the Chrome extension (prototype, no server)

1. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.
2. Open a website and click the Skrincute icon. A side panel opens: click **Capture this page** and stay on that tab until it is done.
3. In Figma, run the Skrincute plugin and drop the downloaded `.skrincute` file onto its panel.

It captures the page as you see it, including pages you are signed in to, so check a file before you share it.

The extension uses the same capture engine as the server. After changing anything in `server/`, run `node extension/build.js`. Test it with `node server/test/extension.js`.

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
