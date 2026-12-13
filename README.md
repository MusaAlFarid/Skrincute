# Skrincute

A Figma plugin that captures a whole web page and lays out a breakdown of its animations next to the screenshot, as editable layers.

## Use it on your own computer

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `run-server.bat`. The first run downloads Chromium, so it takes a while. Keep the window open.
3. In the Figma **desktop** app: Figma menu → Plugins → Development → **Import plugin from manifest…** → choose `plugin/manifest.json`.
4. Run Skrincute, paste a page URL and click **Capture page**.

## What you get

- Section names to the left of the screenshot (from each section's heading or class name).
- The screenshot, with numbered markers.
- An animation breakdown grouped by section. Each card has a name (Fade up, Blur in, Pop in, Flip in, Mask reveal, Text reveal by letter/word, Typewriter, Parallax, Marquee, Float, Shake, Spin, Shimmer, Line draw, Accordion, Scroll stack card, Horizontal scroll, Tab switch and more), frames, trigger, duration, delay, easing and the properties that change.
- Tabs, sliders and scroll effects are laid out horizontally, one image per state.
- CSS animations are read exactly. JavaScript animations are marked ≈ because their numbers are estimates.

Animation and section names are guessed automatically, so check them and edit the text where needed.

## Limits

- Pages behind a login can't be captured (the server opens pages as a new visitor).
- Some sites block automated browsers.
- Hover animations aren't recorded. Clicks are only recorded for common tabs and sliders (ARIA tabs, Webflow, Swiper). Canvas, WebGL and video appear as images only.
- Maximum page height is 20,000 px, and at most 40 kinds of animation.
- Internal network addresses (localhost, 192.168.x.x and so on) are blocked on purpose.

## Later: online

`server/Dockerfile` is ready for a container host. Set the `API_KEY` variable, then enter the same address and key in the plugin. Put it behind HTTPS.
