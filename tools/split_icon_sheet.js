#!/usr/bin/env node
/* Cut the drawn icon sheet (weave/icons/source/weave-icons.svg, saved from Illustrator or another drawing program) into
   the files the app loads: weave/icons/<name>.svg, one per 24 × 24 cell.

       node weave/tools/split_icon_sheet.js                 # every cell of the sheet
       node weave/tools/split_icon_sheet.js edge-a profile  # only these
       node weave/tools/split_icon_sheet.js --keep profile  # every cell but these (icons that were redrawn by hand in icons/)
       node weave/tools/split_icon_sheet.js --numbered      # from the numbered sheet (source/weave-icons-numbered.svg), its light block

   The numbered sheet is the one Ji edits since 5 December 2026: every cell has its index number above it and its name
   under it. With --numbered the number decides: a cell whose number is known keeps that number and takes the name on
   the sheet (so an icon can be renamed there), a new number is a new icon. Only the light block (the left half) is
   read; the app makes the dark and the selected look from the tones.

   It needs Playwright (a browser reads the sheet, so strokes, classes and transforms come out as the program drew them).

   How a cell is found: the solid blue 24 × 24 frame of the sheet; its name is the label under it. Whatever is drawn with
   its middle inside the frame belongs to the icon, in the order of the sheet. Nothing is flattened: a stroke stays a
   stroke. Colours are kept as drawn; the app reads them as tones (shell/icons.js): black is the ink, a grey is the
   second tone (a grey in the app, as drawn: no blue in an icon since 5 Dec), white is a cut (the colour behind the icon).
   Every icon has an index number ("no" in icons.json), given in the reading order of the sheet the first time the
   icon is seen; an icon keeps its number for good, a new one gets the next free number.
   Not carried over: text, and bitmaps. A cell with a placed picture (an <image>) is reported, and the file that is in
   icons/ for it is kept, so that a redrawn icon is not lost to an older sheet. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ICONS = path.resolve(__dirname, '..', 'icons');
const NUMBERED = process.argv.includes('--numbered');
const SHEET = path.join(ICONS, 'source', NUMBERED ? 'weave-icons-numbered.svg' : 'weave-icons.svg');
const ALIAS = { size: 'model-option' };                               // label on the sheet → file name (Ji, 3 Dec: the word is "model option")
const LABELS = { 'model-option': 'Model option', discretise: 'Discretise', 'post-edit': 'Post edit' };
// the numbered sheet: names that are not the file names. By number where the sheet has one name twice (34 and 74 are both
// "freeze": 34 is the tool that opens the editing of a frozen lattice, 74 the lock), or a word of its own (43, 72)
const BY_NO = { 34: 'post-edit', 43: 'joints', 72: 'lone' };

(async () => {
  const args = process.argv.slice(2).filter(a => a !== '--numbered'), keepAt = args.indexOf('--keep');
  const keep = new Set(keepAt >= 0 ? args.slice(keepAt + 1) : []), only = new Set(keepAt >= 0 ? args.slice(0, keepAt) : args);
  const svg = fs.readFileSync(SHEET, 'utf8').replace(/<metadata>[\s\S]*?<\/metadata>/, '');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent('<!doctype html><body style="margin:0">' + svg.replace(/<\?xml[^>]*\?>/, ''));
  const out = await page.evaluate((numbered) => {
    const root = document.querySelector('svg'), vb = root.viewBox.baseVal, half = numbered ? vb.width / 2 : Infinity;
    root.setAttribute('width', vb.width); root.setAttribute('height', vb.height); root.style.display = 'block';   // 1 unit = 1 px: screen boxes are sheet units
    const hex = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return c; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).map(Number); if (a === 0) return 'none'; return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); };
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
    const leaves = [...root.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, image')].filter(el => !el.closest('#dark') && el.getBoundingClientRect().left < half);   // a sheet with a second block for the dark theme: the light one is read
    const frames = [], seen = new Set();
    for (const el of leaves) {
      const cs = getComputedStyle(el), b = box(el);
      if (el.tagName === 'rect' && hex(cs.stroke) === '#2f94d3' && Math.abs(b.w - 24) < 1 && Math.abs(b.h - 24) < 1 && cs.strokeDasharray === 'none') {
        const k = Math.round(b.x) + ':' + Math.round(b.y); if (!seen.has(k)) { seen.add(k); frames.push({ x: Math.round(b.x * 100) / 100, y: Math.round(b.y * 100) / 100, parts: [], skipped: [] }); }
      }
    }
    const texts = [...root.querySelectorAll('text')].filter(t => !t.closest('#dark') && t.getBoundingClientRect().left < half).map(t => ({ s: t.textContent.trim(), b: box(t) }));
    const dx = numbered ? 14 : 8;
    for (const f of frames) { const t = texts.filter(t => Math.abs(t.b.cx - (f.x + 12)) < dx && t.b.cy > f.y + 24 && t.b.cy < f.y + 36).sort((a, b) => a.b.cy - b.b.cy)[0]; f.name = t ? t.s : ''; const n = numbered ? texts.filter(t => /^\d+$/.test(t.s) && t.b.cy < f.y && t.b.cy > f.y - 10 && Math.abs(t.b.cx - f.x) < 14)[0] : null; f.no = n ? +n.s : 0; }
    const stray = [];
    for (const el of leaves) {
      const cs = getComputedStyle(el), fill = hex(cs.fill), stroke = hex(cs.stroke), b = box(el);
      if (stroke === '#2f94d3' || stroke === '#cccccc' || el.id === 'paper') continue;                         // guides, rules, the paper
      if (el.tagName !== 'image' && fill === 'none' && (stroke === 'none' || parseFloat(cs.strokeWidth) === 0)) continue;   // unpainted: the cell boxes
      if (b.w > 60 || b.h > 60) continue;
      if (numbered && el.tagName === 'rect' && Math.abs(b.w - 24) < 1.5 && Math.abs(b.h - 24) < 1.5 && fill !== 'none' && stroke === 'none' && frames.some(f => Math.abs(f.x - b.x) < 1 && Math.abs(f.y - b.y) < 1)) continue;   // a cell's own ground
      const f = frames.find(f => b.cx > f.x - 2 && b.cx < f.x + 26 && b.cy > f.y - 2 && b.cy < f.y + 26);
      if (!f) { stray.push(el.tagName + ' at ' + Math.round(b.cx) + ',' + Math.round(b.cy)); continue; }
      if (el.tagName === 'image') { f.skipped.push('a bitmap'); continue; }
      const c = el.cloneNode(false); for (const a of [...c.attributes]) if (/^(class|id|style|data-.*)$/.test(a.name)) c.removeAttribute(a.name);
      c.setAttribute('fill', fill);
      if (fill !== 'none' && cs.fillRule === 'evenodd') c.setAttribute('fill-rule', 'evenodd');
      if (stroke !== 'none' && parseFloat(cs.strokeWidth) > 0) {
        c.setAttribute('stroke', stroke); c.setAttribute('stroke-width', String(+parseFloat(cs.strokeWidth).toFixed(3)));
        if (cs.strokeLinecap !== 'butt') c.setAttribute('stroke-linecap', cs.strokeLinecap);
        if (cs.strokeLinejoin !== 'miter') c.setAttribute('stroke-linejoin', cs.strokeLinejoin);
        if (cs.strokeDasharray !== 'none') c.setAttribute('stroke-dasharray', cs.strokeDasharray.replace(/px/g, ''));
      }
      if (+cs.opacity < 1) c.setAttribute('opacity', cs.opacity);
      const m = el.getCTM(), id = Math.abs(m.a - 1) < 1e-6 && Math.abs(m.d - 1) < 1e-6 && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6 && Math.abs(m.e) < 1e-6 && Math.abs(m.f) < 1e-6;
      if (id) c.removeAttribute('transform'); else c.setAttribute('transform', `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(v => +v.toFixed(4)).join(' ')})`);
      f.parts.push(new XMLSerializer().serializeToString(c).replace(/ xmlns="[^"]*"/, ''));
    }
    return { frames, stray };
  }, NUMBERED);
  await browser.close();

  const list = JSON.parse(fs.readFileSync(path.join(ICONS, 'icons.json'), 'utf8')), known = new Map(list.map(x => [x.name, x]));
  let wrote = 0; const notes = [];
  out.frames.sort((a, b) => (Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x));          // reading order: the order of the index numbers
  let nextNo = list.reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
  for (const f of out.frames) {
    let name = (NUMBERED && BY_NO[f.no]) || ALIAS[f.name] || f.name;
    if (NUMBERED) { name = name.toLowerCase().replace(/\s+/g, '-'); const e = f.no ? list.find(x => x.no === f.no) : null; if (e && e.name !== name) { notes.push(`${f.no}: ${e.name} is now ${name}`); known.delete(e.name); e.name = name; e.label = LABELS[name] || name[0].toUpperCase() + name.slice(1).replace(/-/g, ' '); known.set(name, e); } }
    if (!name) { notes.push(`a cell at ${f.x},${f.y} has no label`); continue; }
    if ((only.size && !only.has(name)) || keep.has(name)) continue;
    if (!f.parts.length) { notes.push(`${name}: the cell is empty, file left as it is`); continue; }
    if (f.skipped.length && fs.existsSync(path.join(ICONS, name + '.svg')) && !only.has(name)) { notes.push(`${name}: the cell holds ${f.skipped.join(', ')}, which an icon cannot carry: the file in icons/ was kept as it is (name the icon to cut it anyway)`); continue; }
    if (f.skipped.length) notes.push(`${name}: ${f.skipped.join(', ')} was left out`);
    if (!known.has(name)) { const e = { name, label: LABELS[name] || name[0].toUpperCase() + name.slice(1).replace(/-/g, ' '), used: 'new on the sheet' }; list.push(e); known.set(name, e); }
    if (!known.get(name).no) known.get(name).no = NUMBERED && f.no && !list.some(x => x.no === f.no) ? f.no : nextNo++;                             // the index number: given once, never changed
    const g = f.x || f.y ? `<g transform="translate(${-f.x} ${-f.y})">${f.parts.join('')}</g>` : f.parts.join('');
    fs.writeFileSync(path.join(ICONS, name + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><title>${known.get(name).label}</title>${g}</svg>\n`);
    wrote++;
  }
  fs.writeFileSync(path.join(ICONS, 'icons.json'), JSON.stringify(list, null, 1) + '\n');
  console.log(`icons: ${out.frames.length} cells on the sheet, wrote ${wrote} files`);
  console.log(`  icons/all.json: ${require('./bundle_icons.js').bundle(ICONS)} icons (what the app falls back on when one file does not load)`);
  for (const n of notes) console.log('  ' + n);
  if (out.stray.length) console.log('  drawn outside every cell (left out): ' + out.stray.join('; '));
})();
