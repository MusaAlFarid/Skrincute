// Draws the Skrincute icon (our own drawing): a web page that winks like a camera shutter, leaving a motion trail.
// Run: node store/icon.js  → extension/icons/*.png and store/icon.svg
const fs = require('fs');
const path = require('path');
const { chromium } = require('../server/node_modules/playwright');

const BLUE = '#0a6dc2';
const YELLOW = '#ffd84d';
const full = `
  <rect width="128" height="128" rx="30" fill="${YELLOW}"/>
  <rect x="16" y="66" width="46" height="46" rx="11" fill="${BLUE}" opacity=".25"/>
  <rect x="26" y="46" width="54" height="60" rx="13" fill="${BLUE}" opacity=".5"/>
  <rect x="38" y="16" width="72" height="84" rx="17" fill="${BLUE}"/>
  <circle cx="60" cy="50" r="7.5" fill="#fff"/>
  <path d="M79 52q9 -9 18 0" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M63 72q11 12 24 1" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>`;
// Toolbar sizes: one trail and a bigger face, so it stays readable.
const small = `
  <rect width="128" height="128" rx="28" fill="${YELLOW}"/>
  <rect x="12" y="46" width="62" height="70" rx="14" fill="${BLUE}" opacity=".42"/>
  <rect x="30" y="12" width="86" height="92" rx="18" fill="${BLUE}"/>
  <circle cx="55" cy="48" r="10.5" fill="#fff"/>
  <path d="M78 50h24" stroke="#fff" stroke-width="11" stroke-linecap="round"/>
  <path d="M56 76q17 13 34 0" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    // The store wants the 128 px icon with 16 px of empty space around it.
    const box = size === 128 ? '-21.33 -21.33 170.67 170.67' : '0 0 128 128';
    await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${size}" height="${size}" viewBox="${box}">${size <= 32 ? small : full}</svg>`);
    await page.screenshot({ path: path.join(__dirname, `../extension/icons/${size}.png`), omitBackground: true });
  }
  await browser.close();
  fs.writeFileSync(path.join(__dirname, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${full}\n</svg>\n`);
})();
