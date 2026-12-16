# Chrome Web Store listing

Text to paste into the [developer dashboard](https://chrome.google.com/webstore/devconsole). Nothing here is published automatically.

## Store listing tab

**Name** (from the manifest): Skrincute

**Summary** (from the manifest): Full-page screenshot with an animation breakdown, ready to open in the Skrincute plugin for Figma.

**Category:** Developer Tools
**Language:** English

**Description:**

> Skrincute captures a whole web page and explains how it moves.
>
> Click the icon, choose a size and press Capture. Skrincute scrolls through the page, waits for every reveal to finish, and saves one file. Drop that file onto the Skrincute plugin in Figma to get a full-page screenshot and a breakdown of the animations as editable layers.
>
> WHAT YOU GET
> • A full-page screenshot without the gaps that scroll animations usually leave
> • A card for each animation: its name, start, middle and end frames, trigger, duration, delay and easing
> • Scroll effects such as pinned sections, sticky columns and horizontal scroll, shown step by step
> • Responsive option: desktop, tablet and mobile versions in one go
> • 1× or 2× resolution
>
> PRIVATE BY DESIGN
> Everything happens in your browser. Nothing is uploaded, there is no account, and there is no tracking.
>
> GOOD TO KNOW
> • You need the Skrincute plugin in Figma to open the file.
> • The page reloads before and after a capture, so save anything you typed first.
> • Chrome shows a "started debugging this browser" bar during a capture. That is how Skrincute sets the page size and takes the screenshots. It goes away when the capture ends.
> • Numbers for JavaScript animations are estimates and are marked ≈.
> • Hover effects are not recorded.
>
> Skrincute is an independent project and is not affiliated with or endorsed by Figma or Google.

**Graphics**

| Field | File |
|---|---|
| Store icon, 128×128 | `extension/icons/128.png` |
| Screenshots, 1280×800 | `store/screenshot-1-choose.png`, `store/screenshot-2-capturing.png`, `store/screenshot-3-done.png` |
| Small promo tile, 440×280 | `store/promo-440x280.png` |

A screenshot of the finished result in Figma would make the listing much clearer. Add one (1280×800) once you have tried it there.

## Privacy tab

**Single purpose:**

> Capture the web page in the current tab as a full-page screenshot with a breakdown of its animations, and save it as a file for the Skrincute plugin in Figma.

**Why each permission is needed:**

| Permission | Justification |
|---|---|
| `debugger` | Needed to set the page to the chosen width (desktop, tablet or mobile) and pixel density, scroll it with real wheel events so scroll animations play, read the timing of animations, and take screenshots at each step. No other Chrome API can do all of this. It is attached only to the tab the user chose, only after they press Capture, and is detached as soon as the capture ends or is stopped. |
| `sidePanel` | Shows the controls and the progress next to the page being captured. |
| `storage` | Remembers the user's last choices (size, resolution, and the two switches) on their own computer. |

**Remote code:** No, I am not using remote code. (The capture engine is included in the package.)

**Data usage:** Skrincute reads the content of the page the user chooses to capture, on their own computer, and does not send it anywhere. Read the dashboard's definition of collection before ticking the boxes; if it asks about data the extension handles rather than transmits, tick **Website content**.

The three certifications (no selling data, no unrelated use, no use for creditworthiness) are all true for this version.

**Privacy policy URL:** required. Put `store/PRIVACY.md` on a public web page and paste its address.

## Distribution tab

Start with **Unlisted** to test with a few people through a link, then switch to **Public**.

## Every new version

1. Raise `version` in `extension/manifest.json`.
2. Run `store\pack.bat`. It creates `store\skrincute-extension-<version>.zip`.
3. Upload that file under **Package → Upload new package**.
