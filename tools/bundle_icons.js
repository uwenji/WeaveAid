#!/usr/bin/env node
/* Write weave/icons/all.json: every icon file of weave/icons/ in one file, { "<name>": "<the svg text>" }.

       node weave/tools/bundle_icons.js

   The app draws an icon from its own file, icons/<name>.svg, so a file you replace shows on the next reload. If that
   one file cannot be loaded (a download that failed, a content blocker that refuses a file name), the app takes the
   drawing from all.json instead of showing an empty box (shell/icons.js). Run this after changing icon files by hand;
   tools/split_icon_sheet.js runs it by itself. */
const fs = require('fs');
const path = require('path');

function bundle(dir = path.resolve(__dirname, '..', 'icons')) {
  const out = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.svg')).sort()) out[f.slice(0, -4)] = fs.readFileSync(path.join(dir, f), 'utf8').trim();
  fs.writeFileSync(path.join(dir, 'all.json'), JSON.stringify(out, null, 0) + '\n');
  return Object.keys(out).length;
}
module.exports = { bundle };
if (require.main === module) console.log(`icons/all.json: ${bundle()} icons`);
