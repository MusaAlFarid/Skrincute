// Makes the ZIP for the Chrome Web Store: only the files Chrome needs, with the manifest at the top level.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const extension = path.join(root, 'extension');
execFileSync(process.execPath, [path.join(extension, 'build.js')]);
const { version } = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'));
const zip = path.join(__dirname, `skrincute-extension-${version}.zip`);
fs.rmSync(zip, { force: true });
const files = fs.readdirSync(extension).filter((name) => name !== 'build.js');
// Windows' own tar writes ZIP files.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'bsdtar';
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', extension, ...files], { stdio: 'inherit' });
console.log(`Created ${path.relative(root, zip)} (${Math.round(fs.statSync(zip).size / 1024)} KB)`);
