#!/usr/bin/env node
/* The panels of the running app as editable drawings: one SVG per workspace, for Illustrator, Affinity Designer,
   Inkscape or Figma (1 unit = 1 px of the app at 100 %).

       python3 weave/serve.py &                                   # the app has to be running
       node weave/tools/export_panels.js [out folder] [light|dark]     # default: weave/panels-export, light

   What is drawn: the top bar, the tool rail and the play bar, then every state of the Setup panel (one per rail
   group, every fold open, at its full height), Display, Monitor and Model option. Every box is a rectangle, every
   line of text is live text, every icon is its own shapes, in named groups (the group of a control carries the id it
   has in the app; the group of an icon is named icon-<index number>-<name>). What a scrolling box hides is left out. Charts and pictures (canvas, img) are placed as pictures.
   Not drawn: shadows, and the few marks the style sheets make without an element (::before / ::after).
   It needs Playwright. The fonts are IBM Plex Sans and IBM Plex Mono: without them the drawing program substitutes. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'panels-export'));
const THEME = process.argv[3] === 'dark' ? 'dark' : 'light';
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/';
const WSS = ['model', 'assemble', 'simulate'];
const NOS = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'icons', 'icons.json'), 'utf8')).filter(x => x.no).map(x => [x.name, x.no]));   // icon name → index number

/* runs in the page: element → SVG markup, in page coordinates moved by (-ox, -oy) */
function domToSvg(rootEl, ox, oy, prefix) {
  const NOS = window.__iconNos || {};
  const n = (v) => +(+v).toFixed(2);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (c) => {                                               // 'rgb(a)(…)' → [hex, alpha]
    const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null;
    const p = m[1].split(/[ ,/]+/).map(Number), a = p.length > 3 ? p[3] : 1; if (!(a > 0)) return null;
    return ['#' + p.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), a];
  };
  const paint = (name, c) => (c ? ` ${name}="${c[0]}"` + (c[1] < 1 ? ` ${name}-opacity="${n(c[1])}"` : '') : '');
  const used = new Set();
  const gid = (el) => { let id = el.id || ''; if (el.tagName === 'WV-ICON' && el.getAttribute('name')) { const k = el.getAttribute('name'); id = 'icon-' + (NOS[k] ? String(NOS[k]).padStart(2, '0') + '-' : '') + k; } if (!id) return ''; id = (prefix + '-' + id).replace(/[^\w.-]+/g, '-'); let k = id, i = 2; while (used.has(k)) k = id + '-' + i++; used.add(k); return ` id="${k}"`; };
  const meas = document.createElement('canvas').getContext('2d');
  const font = (cs) => ` font-family="${esc(cs.fontFamily.replace(/["']/g, ''))}" font-size="${n(parseFloat(cs.fontSize))}"` + (+cs.fontWeight !== 400 ? ` font-weight="${cs.fontWeight}"` : '') + (cs.fontStyle !== 'normal' ? ` font-style="${cs.fontStyle}"` : '') + (parseFloat(cs.letterSpacing) ? ` letter-spacing="${n(parseFloat(cs.letterSpacing))}"` : '');
  const baseline = (cs, top, h) => { meas.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const m = meas.measureText('Hg'), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent; return top + h * a / (a + d); };
  const textAt = (cs, s, x, top, h, anchor) => `<text x="${n(x - ox)}" y="${n(baseline(cs, top, h) - oy)}"${font(cs)}${paint('fill', col(cs.color))}${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;
  const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon';

  function svgEl(el, r) {
    const vb = el.viewBox && el.viewBox.baseVal && el.viewBox.baseVal.width ? el.viewBox.baseVal : { x: 0, y: 0, width: parseFloat(el.getAttribute('width')) || r.width, height: parseFloat(el.getAttribute('height')) || r.height };
    const s = Math.min(r.width / vb.width, r.height / vb.height), tx = r.left + (r.width - vb.width * s) / 2 - vb.x * s, ty = r.top + (r.height - vb.height * s) / 2 - vb.y * s;
    const clone = el.cloneNode(true), src = [el, ...el.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')];
    src.forEach((a, i) => {
      const b = dst[i]; for (const k of ['class', 'style', 'id', 'aria-hidden', 'focusable']) b.removeAttribute(k);
      if (!a.matches(SHAPES + ', text')) return;
      const cs = getComputedStyle(a), f = col(cs.fill), st = col(cs.stroke);
      for (const k of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity']) b.removeAttribute(k);
      b.setAttribute('fill', f ? f[0] : 'none'); if (f && f[1] < 1) b.setAttribute('fill-opacity', n(f[1]));
      if (st && parseFloat(cs.strokeWidth) > 0) {
        b.setAttribute('stroke', st[0]); b.setAttribute('stroke-width', n(parseFloat(cs.strokeWidth))); if (st[1] < 1) b.setAttribute('stroke-opacity', n(st[1]));
        if (cs.strokeLinecap !== 'butt') b.setAttribute('stroke-linecap', cs.strokeLinecap); if (cs.strokeLinejoin !== 'miter') b.setAttribute('stroke-linejoin', cs.strokeLinejoin);
        if (cs.strokeDasharray !== 'none') b.setAttribute('stroke-dasharray', cs.strokeDasharray.replace(/px/g, ''));
      }
      if (+cs.opacity < 1) b.setAttribute('opacity', cs.opacity);
      if (a.tagName === 'text') { b.setAttribute('font-family', cs.fontFamily.replace(/["']/g, '')); b.setAttribute('font-size', n(parseFloat(cs.fontSize))); }
    });
    const inner = [...clone.childNodes].map(c => new XMLSerializer().serializeToString(c)).join('').replace(/ xmlns="http:\/\/www.w3.org\/2000\/svg"/g, '');
    return `<g transform="translate(${n(tx - ox)} ${n(ty - oy)}) scale(${n(s)})">${inner}</g>`;
  }
  function picture(el, r) {
    try {
      let url;
      if (el.tagName === 'CANVAS') url = el.toDataURL('image/png');
      else { const c = document.createElement('canvas'), k = 2; c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k)); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); url = c.toDataURL('image/png'); }
      return `<image x="${n(r.left - ox)}" y="${n(r.top - oy)}" width="${n(r.width)}" height="${n(r.height)}" xlink:href="${url}"/>`;
    } catch (e) { return `<rect x="${n(r.left - ox)}" y="${n(r.top - oy)}" width="${n(r.width)}" height="${n(r.height)}" fill="none" stroke="#999" stroke-dasharray="3 3"/>`; }
  }
  function box(el, cs, r) {
    const out = [], bg = col(cs.backgroundColor), x = r.left - ox, y = r.top - oy, w = r.width, h = r.height;
    const bw = ['Top', 'Right', 'Bottom', 'Left'].map(k => (cs['border' + k + 'Style'] !== 'none' ? parseFloat(cs['border' + k + 'Width']) || 0 : 0)), bc = ['Top', 'Right', 'Bottom', 'Left'].map(k => col(cs['border' + k + 'Color']));
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, w / 2, h / 2), same = bw.every(v => v === bw[0]) && bc.every(c => c && bc[0] && c[0] === bc[0][0] && c[1] === bc[0][1]);
    const dash = cs.borderTopStyle === 'dashed' ? ` stroke-dasharray="${n(bw[0] * 3)} ${n(bw[0] * 2)}"` : '';
    if (same && bw[0] > 0 && bc[0]) out.push(`<rect x="${n(x + bw[0] / 2)}" y="${n(y + bw[0] / 2)}" width="${n(w - bw[0])}" height="${n(h - bw[0])}"${rad ? ` rx="${n(Math.max(0, rad - bw[0] / 2))}"` : ''}${bg ? paint('fill', bg) : ' fill="none"'}${paint('stroke', bc[0])} stroke-width="${n(bw[0])}"${dash}/>`);
    else {
      if (bg) out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${rad ? ` rx="${n(rad)}"` : ''}${paint('fill', bg)}/>`);
      const L = [[x, y + bw[0] / 2, x + w, y + bw[0] / 2], [x + w - bw[1] / 2, y, x + w - bw[1] / 2, y + h], [x, y + h - bw[2] / 2, x + w, y + h - bw[2] / 2], [x + bw[3] / 2, y, x + bw[3] / 2, y + h]];
      bw.forEach((v, i) => { if (v > 0 && bc[i]) out.push(`<line x1="${n(L[i][0])}" y1="${n(L[i][1])}" x2="${n(L[i][2])}" y2="${n(L[i][3])}"${paint('stroke', bc[i])} stroke-width="${n(v)}"/>`); });
    }
    return out;
  }
  function control(el, cs, r) {                                      // form controls: what the browser paints itself
    const out = [], x = r.left - ox, y = r.top - oy, w = r.width, h = r.height, accent = col(cs.accentColor) || col(getComputedStyle(el).getPropertyValue('--accent')) || ['#2973c7', 1];
    const dark = document.documentElement.dataset.theme === 'dark', track = dark ? '#4a4d52' : '#d5d6d3', paper = dark ? '#2e3035' : '#fff';
    const t = el.tagName === 'INPUT' ? (el.type || 'text') : el.tagName.toLowerCase();
    if (t === 'range') {
      const f = (el.value - (el.min || 0)) / (((el.max || 100) - (el.min || 0)) || 1), cy = y + h / 2, tx = x + 7 + (w - 14) * Math.max(0, Math.min(1, f));
      out.push(`<rect x="${n(x)}" y="${n(cy - 2)}" width="${n(w)}" height="4" rx="2" fill="${track}"/><rect x="${n(x)}" y="${n(cy - 2)}" width="${n(tx - x)}" height="4" rx="2" fill="${accent[0]}"/><circle cx="${n(tx)}" cy="${n(cy)}" r="7" fill="${accent[0]}"/>`);
    } else if (t === 'checkbox' || t === 'radio') {
      const s = Math.min(w, h), rx = t === 'radio' ? s / 2 : 2.5;
      out.push(el.checked ? `<rect x="${n(x)}" y="${n(y)}" width="${n(s)}" height="${n(s)}" rx="${n(rx)}" fill="${accent[0]}"/>` + (t === 'radio' ? `<circle cx="${n(x + s / 2)}" cy="${n(y + s / 2)}" r="${n(s / 5)}" fill="#fff"/>` : `<path d="M${n(x + s * 0.22)} ${n(y + s * 0.52)}l${n(s * 0.2)} ${n(s * 0.2)} ${n(s * 0.36)}-${n(s * 0.42)}" fill="none" stroke="#fff" stroke-width="${n(s * 0.14)}"/>`)
        : `<rect x="${n(x + 0.5)}" y="${n(y + 0.5)}" width="${n(s - 1)}" height="${n(s - 1)}" rx="${n(rx)}" fill="${paper}" stroke="#8a8d93"/>`);
    } else if (t === 'progress') {
      out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" fill="${track}"/><rect x="${n(x)}" y="${n(y)}" width="${n(w * (el.position > 0 ? el.position : 0))}" height="${n(h)}" rx="${n(h / 2)}" fill="${accent[0]}"/>`);
    } else if (t !== 'file' && t !== 'hidden') {
      out.push(...box(el, cs, r));
      const pl = parseFloat(cs.paddingLeft) + (parseFloat(cs.borderLeftWidth) || 0), pr = parseFloat(cs.paddingRight) + (parseFloat(cs.borderRightWidth) || 0);
      const s = t === 'select' ? (el.selectedOptions[0] ? el.selectedOptions[0].textContent.trim() : '') : (el.value || '');
      const fh = parseFloat(cs.fontSize) * 1.3, right = cs.textAlign === 'right' || cs.textAlign === 'end', centre = cs.textAlign === 'center';
      if (s) out.push(textAt(cs, s, right ? r.right - pr : centre ? r.left + w / 2 : r.left + pl, r.top + (h - fh) / 2, fh, right ? 'end' : centre ? 'middle' : ''));
      if (t === 'select') out.push(`<path d="M${n(x + w - 15)} ${n(y + h / 2 - 2)}l4 4 4-4" fill="none"${paint('stroke', col(cs.color))} stroke-width="1.4"/>`);
    }
    return out;
  }
  function texts(el, cs, clip) {                                           // the text of the element's own text nodes, line by line
    const out = [], up = cs.textTransform === 'uppercase', range = document.createRange();
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.nodeValue.trim()) continue;
      const lines = []; const re = /\S+/g; let m;
      while ((m = re.exec(node.nodeValue))) {
        range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
        const rc = range.getClientRects()[0]; if (!rc || !rc.width || !inside(rc, clip)) continue;
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.top - rc.top) < 3) { last.s += ' ' + m[0]; last.right = rc.right; } else lines.push({ s: m[0], left: rc.left, top: rc.top, h: rc.height, right: rc.right });
      }
      for (const l of lines) out.push(textAt(cs, up ? l.s.toUpperCase() : l.s, l.left, l.top, l.h, ''));
    }
    return out;
  }
  /* what a scrolling or clipping box hides is left out: a part counts when its middle is inside the box */
  const inside = (r, c) => !c || (r.left + r.width / 2 >= c.l - 0.5 && r.left + r.width / 2 <= c.r + 0.5 && r.top + r.height / 2 >= c.t - 0.5 && r.top + r.height / 2 <= c.b + 0.5);
  const cut = (r, c) => { if (!c) return r; const l = Math.max(r.left, c.l), t = Math.max(r.top, c.t), rr = Math.min(r.right, c.r), b = Math.min(r.bottom, c.b); return { left: l, top: t, right: rr, bottom: b, width: Math.max(0, rr - l), height: Math.max(0, b - t) }; };
  function walk(el, clip) {
    if (el.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|TEMPLATE|OPTION|DATALIST)$/.test(el.tagName)) return '';
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return '';
    const cs = getComputedStyle(el), r0 = el.getBoundingClientRect();
    if (cs.display === 'none') return '';
    const tag = el.tagName; let out = [];
    const leaf = tag === 'svg' || tag === 'SVG' || tag === 'CANVAS' || tag === 'IMG' || /^(INPUT|SELECT|TEXTAREA|PROGRESS)$/.test(tag);
    if (leaf) {
      if (!r0.width || !r0.height || !inside(r0, clip)) return '';
      if (tag === 'svg' || tag === 'SVG') out.push(svgEl(el, r0)); else if (tag === 'CANVAS' || tag === 'IMG') out.push(picture(el, r0)); else out = control(el, cs, r0);
    } else {
      const r = cut(r0, clip);
      if (clip && cs.display !== 'contents' && r0.width && r0.height && (!r.width || !r.height)) return '';      // wholly hidden
      if (r.width && r.height && cs.display !== 'contents') out.push(...box(el, cs, r));
      out.push(...texts(el, cs, clip));
      let inner = clip;
      if (cs.display !== 'contents' && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) { const c = { l: r0.left + el.clientLeft, t: r0.top + el.clientTop, r: r0.left + el.clientLeft + el.clientWidth, b: r0.top + el.clientTop + el.clientHeight }; inner = clip ? { l: Math.max(c.l, clip.l), t: Math.max(c.t, clip.t), r: Math.min(c.r, clip.r), b: Math.min(c.b, clip.b) } : c; }
      for (const c of el.children) { const s = walk(c, inner); if (s) out.push(s); }
    }
    if (!out.length) return '';
    const op = +cs.opacity < 1 ? ` opacity="${n(+cs.opacity)}"` : '', id = gid(el);
    return out.length === 1 && !id && !op ? out[0] : `<g${id}${op}>${out.join('')}</g>`;
  }
  const R = rootEl.getBoundingClientRect();
  return { svg: walk(rootEl, null), w: R.width, h: R.height, x: R.left, y: R.top };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const ws of WSS) {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: THEME })).newPage();
    page.on('pageerror', e => console.log('  page error:', String(e).slice(0, 200)));
    await page.goto(URL0, { waitUntil: 'load' });
    await page.evaluate((t) => { try { localStorage.clear(); localStorage.setItem('weave:shell:theme', JSON.stringify(t)); } catch (e) { /* none */ } }, THEME);
    await page.goto(URL0 + '#' + ws, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
    await page.waitForFunction((w) => window.weave?.M?.[w]?.ready, ws, { timeout: 90000 });
    await page.waitForTimeout(6000);
    await page.addScriptTag({ content: 'window.__iconNos = ' + JSON.stringify(NOS) + '; window.__domToSvg = ' + domToSvg.toString() });
    const parts = [];                                                // { name, svg, w, h }
    const grab = async (name, fn, arg) => { const p = await page.evaluate(fn, arg); if (p && p.svg) parts.push({ name, ...p }); };
    // the frame: top bar, tool rail, play bar
    await grab('Top bar', () => window.__domToSvg(document.getElementById('wv-top'), ...(() => { const r = document.getElementById('wv-top').getBoundingClientRect(); return [r.left, r.top]; })(), 'top'));
    await grab('Tool rail', () => { const e = document.querySelector('#wv-rail .wv-rg') || document.getElementById('wv-rail'), r = e.getBoundingClientRect(); return window.__domToSvg(e, r.left, r.top, 'rail'); });
    await grab('Play bar', (w) => { const m = window.weave.M[w], e = m.pill || m.root.querySelector('#history'); if (!e) return null; const r = e.getBoundingClientRect(); return window.__domToSvg(e, r.left, r.top, 'play'); }, ws);
    // every panel at its full height, every fold open
    await page.evaluate((w) => {
      const m = window.weave.M[w], st = document.createElement('style');
      st.textContent = '.wv-panel{ height: auto !important; max-height: none !important; bottom: auto !important; overflow: visible !important; box-shadow: none !important; } .wv-panel .side-body, .wv-panel > .body, .wv-panel #sections, .wv-panel [class*="body"]{ overflow: visible !important; max-height: none !important; height: auto !important; flex: none !important; }';
      m.root.append(st);
    }, ws);
    const groups = await page.evaluate((w) => window.weave.M[w].def.groups.map(g => [g.id, g.name]), ws);
    const one = (id) => page.evaluate(({ w, id }) => { const m = window.weave.M[w], e = m.panels.defs[id].el, r = e.getBoundingClientRect(); return window.__domToSvg(e, r.left, r.top, id + '-' + (m.group ? m.group.id : 'all')); }, { w: ws, id });
    for (const [gid, gname] of groups) {
      await page.click(`#wv-rail .wv-rb[data-g="${gid}"]`); await page.waitForTimeout(250);
      await page.evaluate((w) => { const m = window.weave.M[w]; if (!m.panels.visible('setup') || m.panels.P.setup.collapsed) m.panels.open('setup'); for (const d of m.panels.defs.setup.el.querySelectorAll('details')) if (!d.closest('.wv-off') && !d.classList.contains('wv-off')) d.open = true; }, ws);
      await page.waitForTimeout(450);
      const p = await one('setup'); if (p && p.svg) parts.push({ name: 'Setup · ' + gname, ...p });
    }
    for (const id of await page.evaluate((w) => Object.keys(window.weave.M[w].panels.defs).filter(k => k !== 'setup'), ws)) {
      const title = await page.evaluate(({ w, id }) => { const m = window.weave.M[w]; m.panels.open(id); for (const d of m.panels.defs[id].el.querySelectorAll('details')) d.open = true; return m.panels.defs[id].title; }, { w: ws, id });
      await page.waitForTimeout(600);
      const p = await one(id); if (p && p.svg) parts.push({ name: title, ...p });
      await page.evaluate(({ w, id }) => window.weave.M[w].panels.close(id), { w: ws, id });
    }
    // lay them out: the frame parts in a first row, the panels in rows below
    const G = 48, LABEL = 22, MAXW = 2400; let x = G, y = G, rowH = 0, W = 0; const body = [];
    const bgc = THEME === 'dark' ? '#1d1f22' : '#f6f6f5', ink = THEME === 'dark' ? '#e4e5e3' : '#212324';
    parts.forEach((p, i) => {
      if (x > G && (x + p.w > MAXW || i === 3)) { x = G; y += rowH + G + LABEL; rowH = 0; }
      const id = (ws + '-' + p.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      body.push(`<g id="${id}"><text x="${x}" y="${y + 12}" font-family="IBM Plex Sans, Helvetica Neue, Arial, sans-serif" font-size="13" font-weight="600" fill="${ink}">${p.name.replace(/&/g, '&amp;')}</text><g transform="translate(${x} ${y + LABEL})">${p.svg}</g></g>`);
      x += Math.ceil(p.w) + G; rowH = Math.max(rowH, Math.ceil(p.h)); W = Math.max(W, x);
    });
    const H = y + rowH + LABEL + G, file = path.join(OUT, `weave-panels-${ws}${THEME === 'dark' ? '-dark' : ''}.svg`);
    fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">\n<title>Weave, the panels of ${ws}</title>\n<rect id="background" width="${W}" height="${H}" fill="${bgc}"/>\n${body.join('\n')}\n</svg>\n`);
    console.log(`${ws}: ${parts.length} parts (${parts.map(p => p.name).join(', ')}) · ${W} × ${H} · ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    await page.context().close();
  }
  await browser.close();
})();
