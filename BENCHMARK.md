# Skrincute benchmark

Measured on 14 December 2026 on one Windows 11 PC, Desktop viewport (1440 px), 1× resolution.
"On" means the animation breakdown is switched on, "off" means screenshot only.
Times depend on the PC and the network; use them as a guide.

## Sites

| Site | Weight | Page height | Sections | Breakdown on | Cards | Breakdown off |
|---|---|---|---|---|---|---|
| [Animate.css](https://animate.style/) | Light | 15,306 px | 2 | 21 s | 2 | 14 s |
| [Bootstrap docs, Tabs](https://getbootstrap.com/docs/5.3/components/navs-tabs/) | Light | 19,549 px | 30 | 47 s | 9 | 16 s |
| [Lama Lama](https://lamalama.com/) | Medium | 6,369 px | 1 | 2 min 4 s | 16 | 47 s |
| [Grids by Obys](https://grids.obys.agency/) | Heavy | 44,228 px | 1 | 4 min 39 s | 41 | 2 min |
| [Lando Norris](https://landonorris.com/) | Heavy (WebGL) | 13,577 px | 10 | 4 min 47 s | 31 | 49 s |
| [Apple AirPods Pro](https://www.apple.com/airpods-pro/) | Heavy (video) | 29,181 px | 16 | 10 min 17 s | 60 | 2 min 19 s |

Notes:

- Lama Lama scrolls inside a container, so only that container is captured.
- Lando Norris and Apple are heavy: animations below the point reached after 2.5 minutes are not recorded, and the plugin says so.
- Apple has MP4 video, so Skrincute switches to the installed Google Chrome, which plays it but takes about 1 s per screenshot. That is why Apple is the slowest.

## Every viewport and resolution

Each combination was checked end to end: capture, then building the result with a stand-in for the Figma API.
Checks: image width equals viewport × resolution, every image part is at most 4,096 px, the plugin finishes, and no text reads "undefined".

| Viewport | Resolution | Test page, on | Test page, off | Animate.css, on | Animate.css, off |
|---|---|---|---|---|---|
| Desktop 1440 | 1× | 80 s* | 25 s* | 19 s | 14 s |
| Desktop 1440 | 2× | 103 s* | 32 s* | 36 s | 34 s |
| Laptop 1280 | 1× | 82 s* | 17 s* | 21 s | 14 s |
| Laptop 1280 | 2× | 107 s* | 30 s* | 35 s | 30 s |
| Mobile 390 | 1× | 78 s* | 16 s* | 25 s | 10 s |
| Mobile 390 | 2× | 91 s* | 24 s* | 31 s | 17 s |

\* Measured before the fast browser was restored for pages without video. The same test page now takes 23 s (Desktop, 1×, on) and 7–10 s with the breakdown off.

All 24 combinations passed every check.

## What the breakdown switch changes

| | Breakdown on | Breakdown off |
|---|---|---|
| Full-page screenshot | Yes | Yes |
| Animations shown in their end state | Yes | Yes: the capture still waits for motion on screen to finish |
| Section names on the left | Yes | Yes |
| Numbered markers and animation cards | Yes | No |
| Time | Longer (records every animation) | About 2–5× faster |
