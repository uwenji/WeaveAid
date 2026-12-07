// The icons of the shell: one SVG file per icon in weave/icons/, loaded by name.
//
// An icon has up to THREE TONES, and the file says which part has which by its colour; the theme and the state of the
// button say which colour a tone gets on screen:
//
//     drawn black (or dark)      the ink       the text colour around the icon          (currentColor)
//     drawn grey  (or a colour)  the tone      a grey; lighter white on a selected button (--wv-tone)
//     drawn white (or light)     a cut         the colour behind the icon               (--wv-icbg)
//
// So a file is replaced without touching code, and light, dark and "selected" need no second file. Strokes stay
// strokes, nothing has to be flattened. A file saved straight from a drawing program works too: classes of a <style>
// block are read (.st0{fill:#606060}), bitmaps and text are dropped. See icons/index.html for the list of names.

const BASE = new URL('../icons/', import.meta.url).href;
const ready = new Map();                                             // name → markup of the <svg>, or null when the file is missing
const loading = new Map();                                           // name → Promise of the same

const NAMED = { black: [0, 0, 0], white: [255, 255, 255], gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192] };
/** which tone a drawn colour is: the paint the app uses for it */
function tone(c) {
  c = String(c || '').trim().toLowerCase();
  if (!c || c === 'none' || c === 'transparent') return 'none';
  if (c === 'currentcolor' || c.startsWith('var(') || c.startsWith('url(')) return c === 'currentcolor' ? 'currentColor' : c;
  let rgb = NAMED[c];
  if (!rgb && c[0] === '#') { const h = c.slice(1), f = h.length < 6 ? [...h.slice(0, 3)].map(x => x + x).join('') : h.slice(0, 6); rgb = [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16)); }
  if (!rgb) { const m = /rgba?\(([^)]+)\)/.exec(c); if (m) rgb = m[1].split(/[ ,/]+/).slice(0, 3).map(Number); }
  if (!rgb || rgb.some(Number.isNaN)) return 'currentColor';
  const max = Math.max(...rgb), min = Math.min(...rgb), lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  if (max - min < 40) return lum < 0.22 ? 'currentColor' : lum > 0.92 ? 'var(--wv-icbg)' : 'var(--wv-tone)';   // a grey: by how light it is
  return 'var(--wv-tone)';                                                                                      // any real colour is the second tone
}

const PAINT = ['fill', 'stroke'], CARRY = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'fill-rule', 'clip-rule', 'fill-opacity', 'stroke-opacity', 'display'];
function build(text) {
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (!svg || svg.nodeName !== 'svg') return null;
  const rules = [];                                                  // the classes of a drawing program's <style>, written onto the shapes
  for (const st of svg.querySelectorAll('style')) for (const m of st.textContent.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) rules.push([m[1].trim(), m[2]]);
  for (const [sel, body] of rules) {
    let els = []; try { els = [...svg.querySelectorAll(sel)]; } catch (e) { continue; }
    for (const d of body.split(';')) { const i = d.indexOf(':'); if (i < 0) continue; const k = d.slice(0, i).trim(), v = d.slice(i + 1).trim(); if (CARRY.includes(k)) for (const el of els) if (!el.hasAttribute(k)) el.setAttribute(k, v.replace(/px\b/g, '')); }
  }
  svg.querySelectorAll('title, desc, metadata, style, script, foreignObject, image, text, a').forEach(n => n.remove());
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || a.name === 'class' || a.name === 'id' && !svg.querySelector(`[*|href="#${a.value}"], [clip-path*="#${a.value}"], [mask*="#${a.value}"]`)) el.removeAttribute(a.name);
    const st = el.getAttribute('style');
    if (st) { for (const d of st.split(';')) { const i = d.indexOf(':'); if (i > 0 && CARRY.includes(d.slice(0, i).trim())) el.setAttribute(d.slice(0, i).trim(), d.slice(i + 1).trim()); } el.removeAttribute('style'); }
    for (const p of PAINT) if (el.hasAttribute(p)) el.setAttribute(p, tone(el.getAttribute(p)));
  }
  if (!svg.hasAttribute('fill')) svg.setAttribute('fill', 'currentColor');                     // what SVG paints black by default is the ink
  if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${parseFloat(svg.getAttribute('width')) || 24} ${parseFloat(svg.getAttribute('height')) || 24}`);
  svg.removeAttribute('width'); svg.removeAttribute('height'); svg.setAttribute('focusable', 'false');
  return new XMLSerializer().serializeToString(svg);
}
// An icon comes from its own file. A file that does not load (a download that failed, a content blocker that refuses a
// file name: Ji saw two empty boxes on 6 Dec although both files were there) is asked for once more, and then taken
// from icons/all.json, every icon in one file (tools/bundle_icons.js). Only what is in neither shows as an empty box.
const text = (url) => fetch(url).then(r => r.ok ? r.text() : Promise.reject(new Error(r.status)));
const later = (ms) => new Promise(done => setTimeout(done, ms));
let all = null;
const fromAll = (name) => (all || (all = fetch(BASE + 'all.json').then(r => r.ok ? r.json() : {}).catch(() => ({})))).then(o => (typeof o[name] === 'string' ? o[name] : Promise.reject(new Error('not in all.json'))));
function load(name) {
  if (!loading.has(name)) loading.set(name, text(BASE + name + '.svg').catch(() => later(300).then(() => text(BASE + name + '.svg'))).catch(() => fromAll(name)).then(build).catch(() => null).then(s => {
    if (!s) console.warn(`weave: icon "${name}" not found or not an SVG: icons/${name}.svg`);
    ready.set(name, s); return s;
  }));
  return loading.get(name);
}

class WvIcon extends HTMLElement {
  static get observedAttributes() { return ['name']; }
  connectedCallback() { this.setAttribute('aria-hidden', 'true'); this.draw(); }
  attributeChangedCallback() { if (this.isConnected) this.draw(); }
  draw() {
    const n = this.getAttribute('name') || '';
    if (this.shown === n) return; this.shown = n;
    if (ready.has(n)) this.put(ready.get(n)); else load(n).then(s => { if (this.shown === n) this.put(s); });
  }
  put(s) { this.classList.toggle('missing', !s); this.innerHTML = s || ''; }
}
if (!customElements.get('wv-icon')) customElements.define('wv-icon', WvIcon);

/** kept for the callers: nothing to set up per root any more (the rule for a missing file is in ui.css) */
export function iconRoot() {}

export const iconURL = (name) => BASE + name + '.svg';

/** the icon as markup: <wv-icon class="wv-ic" …>. `cls`: more classes (e.g. 'sm') */
export function icon(name, cls = '') {
  load(name);
  return `<wv-icon class="wv-ic${cls ? ' ' + cls : ''}" name="${name}" aria-hidden="true"></wv-icon>`;
}
/** change the icon an element shows */
export function setIcon(el, name) { if (el && el.getAttribute('name') !== name) el.setAttribute('name', name); }
