// Weave, the shell: one page, three workspaces, one lattice.
//
//   top bar     workspace switch · the shared lattice · the status line of the workspace in front · theme · more
//   tool rail   the groups of the workspace in front (Shapr3D's left bar); a group opens the Setup panel on its tools
//   stage       the three workspaces, each the app as it is in a shadow root of its own; one is in front
//
// A workspace is mounted the first time it is opened (mount): its page (workspace.html) goes into a shadow root with
// its own style sheet, the shell dresses its sidebars as floating panels (panels.js), adds the tool buttons, the run
// pill and the lattice banner, and only then imports the app's modules, which find their elements as before.
// What each workspace contributes is declared in workspaces/<name>.js: groups, tools, panels, run controls and the
// lattice adapter (current / export / load).
//
// The lattice (shared/store.js): Model publishes its lattice when you leave it; Assemble and Simulate publish the one
// you open there. A workspace entering for the first time takes the shared lattice; one that already shows another
// gets a banner (Update / Keep this one). Nothing is replaced silently.
import { workspace, weave as G } from './ws.js';
import { icon, setIcon, iconRoot } from './icons.js';
import { examples, KINDS } from '../shared/examples.js';
import { Panels } from './panels.js';
import { attach as attachSelect, initSelect, NAV, navMode, gestures } from './select.js';
import { store } from '../shared/store.js';
import { discStore } from '../shared/disc-store.js';
import { landing } from '../shared/landing.js';
import { keepPictures } from '../shared/gpu.js';
import { createGuide } from './guide.js';
import { snowman } from '../workspaces/tutorial.js';
import model from '../workspaces/model.js';
import assemble from '../workspaces/assemble.js';
import simulate from '../workspaces/simulate.js';

const DEFS = { model, assemble, simulate }, ORDER = ['model', 'assemble', 'simulate'];
const $ = (id) => document.getElementById(id);
const el = { wv: $('wv'), top: $('wv-top'), ws: $('wv-ws'), lat: $('wv-lat'), slot: $('wv-slot'), rail: $('wv-rail'), stage: $('wv-stage'), pop: $('wv-pop'), load: $('wv-load'), loadText: $('wv-load-text'), file: $('wv-file') };
const M = {};                                                        // the mounted workspaces, by name
const state = { ws: null, form: 'laptop', theme: 'light', group: {} };
const mem = {};                                                      // what the browser does not keep (private mode, full) holds for this visit
const prefs = {
  get(k, d = null) { if (k in mem) return mem[k]; try { const v = localStorage.getItem('weave:shell:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('weave:shell:' + k, JSON.stringify(v)); delete mem[k]; } catch (e) { mem[k] = v; } },
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safe = (fn, d = null) => { try { return fn(); } catch (e) { return d; } };
const fmt = (n) => Number(n).toLocaleString('en-US').replace(/,/g, ' ');
const WSNAME = (id) => (DEFS[id] ? DEFS[id].name : 'a file');

// ------------------------------------------------------------------ the screen: which of the five layouts
/** laptop · tablet-l · tablet-p · phone-l · phone-p (the breakpoints of the accepted layout draft) */
function formNow() { const w = innerWidth, h = innerHeight; if (w < 600) return 'phone-p'; if (h < 500) return 'phone-l'; if (h > w && w <= 1024) return 'tablet-p'; if (w < 1280) return 'tablet-l'; return 'laptop'; }
const railZone = () => { const cs = getComputedStyle(el.wv), g = parseFloat(cs.getPropertyValue('--wv-gap')) || 8, w = parseFloat(cs.getPropertyValue('--wv-rail-w')) || 58; return state.form === 'phone-p' ? 0 : g + w + g; };
function applyForm() {
  const f = formNow(), changed = f !== state.form; state.form = f; el.wv.dataset.form = f;
  for (const m of Object.values(M)) { m.host.dataset.form = f; if (changed) m.panels.sheet = null; m.panels.layout(); }
  measureSlot(); if (changed) syncRail();
}
/** where the status line of the workspace goes: the free stretch of the top bar */
function measureSlot() {
  const r = el.slot.getBoundingClientRect(), s = el.stage.style;
  s.setProperty('--wv-slot-l', Math.round(r.left) + 'px'); s.setProperty('--wv-slot-w', Math.max(0, Math.round(r.width)) + 'px'); s.setProperty('--wv-slot-t', Math.round(r.top) + 'px');
  s.setProperty('--wv-top-h', Math.round(r.height) + 'px');
  // too little room up there (a phone, an upright tablet, a long lattice name): the line lies on the top edge of the view
  const status = state.form.startsWith('phone') || r.width < 300 ? 'strip' : 'bar'; el.stage.dataset.status = status;
  for (const m of Object.values(M)) m.host.dataset.status = status;
}

/** the apps repaint their views, labels and charts: after a change of the theme, and when the browser gave lost canvases back (shared/gpu.js) */
function repaint() {
  for (const fn of [...G.darkListeners]) safe(() => fn({ matches: G.dark, media: '(prefers-color-scheme: dark)' }));
  for (const m of Object.values(M)) { const v = m.WS.app?.view; if (v) v.needsRender = true; }
}

// ------------------------------------------------------------------ theme: one switch for the three workspaces
function setTheme(t, keep = false) {
  state.theme = t === 'dark' ? 'dark' : 'light'; G.dark = state.theme === 'dark';
  document.documentElement.dataset.theme = state.theme; $('wv-theme')?.setAttribute('aria-checked', String(G.dark));
  for (const m of Object.values(M)) m.host.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', G.dark ? '#26282c' : '#fbfbfa');
  repaint();
  if (keep) prefs.set('theme', state.theme);
}

// ------------------------------------------------------------------ menus (page level, over everything)
let menuOff = null;
function closeMenu() { if (menuOff) { menuOff(); menuOff = null; } }
/** a menu under `anchor`. items: { icon, label, sub, cur, off, run } | '-' | { head } | { html } */
function openMenu(anchor, items, { width } = {}) {
  const same = menuOff && menuOff.anchor === anchor; closeMenu(); if (same) return;
  const scrim = document.createElement('div'); scrim.className = 'wv-scrim';
  const menu = document.createElement('div'); menu.className = 'wv-menu'; if (width) menu.style.width = width + 'px';
  menu.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.head ? `<div class="wv-mh">${esc(it.head)}</div>` : it.html != null ? it.html
    : it.info ? `<div class="wv-mi">${it.dot != null ? `<span class="wv-dot ${it.dot}"></span>` : ''}<span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></div>`
    : `<button type="button" data-i="${i}" class="${it.cur ? 'cur' : ''}"${it.off ? ' disabled' : ''}>${it.icon ? icon(it.icon, 'sm') : it.dot ? `<span class="wv-dot ${it.dot}"></span>` : ''}<span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`).join('');
  el.pop.append(scrim, menu);
  const a = anchor.getBoundingClientRect(), o = el.pop.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = Math.max(6, Math.min(a.left - o.left, o.width - mw - 6)) + 'px';
  menu.style.top = (a.bottom - o.top + 4 + mh > o.height - 6 ? Math.max(6, a.top - o.top - mh - 4) : a.bottom - o.top + 4) + 'px';
  menu.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return; const it = items[+b.dataset.i]; closeMenu(); it.run?.(); });
  scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); closeMenu(); });
  menuOff = () => { scrim.remove(); menu.remove(); }; menuOff.anchor = anchor;
  return menu;
}
let guide = null;                                                    // the tutorial, the tips (guide.js); made at the start
let toastT = 0;
function toast(text, ms = 4200) {
  let t = $('wv-toast'); if (!t) { t = document.createElement('div'); t.id = 'wv-toast'; el.pop.append(t); }
  t.textContent = text; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ top bar
function buildTop() {
  el.ws.innerHTML = ORDER.map(id => `<button type="button" role="tab" data-ws="${id}" title="${esc(DEFS[id].name)}: ${esc(DEFS[id].blurb)}">${icon(DEFS[id].icon, 'sm')}<span class="t">${esc(DEFS[id].name)}</span></button>`).join('');
  // the theme switch of the three apps (Ji, 3 Dec: a new user has to see the light and the dark sign): sun, switch, moon
  $('wv-theme').innerHTML = '<svg class="s" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.1" fill="currentColor"/><g stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 1.2v1.9M8 12.9v1.9M1.2 8h1.9M12.9 8h1.9M3.2 3.2l1.3 1.3M11.5 11.5l1.3 1.3M3.2 12.8l1.3-1.3M11.5 4.5l1.3-1.3"/></g></svg>' +
    '<span class="track"><span class="knob"></span></span><svg class="s" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 10.1A5.6 5.6 0 0 1 5.9 2.8a5.7 5.7 0 1 0 7.3 7.3z" fill="currentColor"/></svg>';
  $('wv-more').innerHTML = icon('more', 'sm');
  el.ws.addEventListener('click', (e) => { const b = e.target.closest('[data-ws]'); if (b) switchTo(b.dataset.ws); });
  $('wv-theme').addEventListener('click', () => setTheme(G.dark ? 'light' : 'dark', true));
  $('wv-more').addEventListener('click', (e) => moreMenu(e.currentTarget));
  el.lat.addEventListener('click', () => latticeMenu());
  el.file.addEventListener('change', async () => { const f = el.file.files[0]; el.file.value = ''; if (f) openLatticeFile(f); });
}
function syncTop() {
  for (const b of el.ws.children) { b.classList.toggle('on', b.dataset.ws === state.ws); b.setAttribute('aria-selected', String(b.dataset.ws === state.ws)); }
  document.title = `Weave · ${WSNAME(state.ws)}`;
}
function moreMenu(anchor) {
  const m = M[state.ws], docs = (m ? m.def.docs : []) || [];
  openMenu(anchor, [
    { icon: 'theme', label: G.dark ? 'Light theme' : 'Dark theme', run: () => setTheme(G.dark ? 'light' : 'dark', true) },
    ...(m ? Object.entries(m.panels.defs).filter(([, p]) => p.rail !== false).map(([pid, p]) => ({ icon: p.icon, label: p.title + ' panel', cur: m.panels.visible(pid), run: () => (m.panels.visible(pid) ? m.panels.close(pid) : m.panels.open(pid)) })) : []),
    { icon: 'setup', label: 'Reset the panels', sub: 'of this workspace, to where they started', off: !m, run: () => { m.panels.reset(); syncRail(); } },
    { icon: 'pick-knots', label: 'Mouse and touch', sub: 'how to select, turn, pan and zoom', run: () => openNav() },
    { icon: 'starts', label: 'Tutorial', sub: 'weave a snowman, in 12 tasks', off: guide.state.on, run: () => guide.open() },
    ...window.weave.more.map((f) => f()),                            // agent/connect.js: Connect to Claude
    '-',
    ...docs.map(d => ({ icon: 'info', label: d.label, sub: d.sub, run: () => window.open(d.href, '_blank', 'noopener') })),
    ...(docs.length ? ['-'] : []),
    { icon: 'info', label: 'About this version', sub: 'what is in it, how it is put together', run: () => window.open('readme.html', '_blank', 'noopener') },
    { icon: 'lattice', label: 'Icon sheet', sub: 'every icon file, as the app draws it', run: () => window.open('icons/index.html', '_blank', 'noopener') },
  ], { width: 270 });
}

// ------------------------------------------------------------------ the tool rail
function buildRail() {
  const m = M[state.ws]; if (!m) { el.rail.innerHTML = ''; return; }
  const def = m.def;
  let h = '<div class="wv-rg">' + def.groups.map(g => `<button type="button" class="wv-rb" data-g="${g.id}" title="${esc(g.title || g.name)}">${icon(g.icon)}<span>${esc(g.name)}</span></button>`).join('') +
    `<button type="button" class="wv-rb" data-g="*" title="every section of ${esc(def.name)}, as one list">${icon('setup')}<span>All</span></button></div>`;
  el.rail.innerHTML = h; syncRail();
}
function syncRail() {
  const m = M[state.ws]; if (!m) return;
  for (const b of el.rail.querySelectorAll('.wv-rb')) b.classList.toggle('on', m.panels.visible('setup') && !m.panels.P.setup.collapsed && state.group[m.id] === b.dataset.g);
  for (const b of m.vb ? m.vb.children : []) b.classList.toggle('on', m.panels.visible(b.dataset.p) && !(m.panels.P[b.dataset.p].collapsed && !m.panels.phone()));
}
el.rail.addEventListener('click', (e) => {
  const b = e.target.closest('.wv-rb'), m = M[state.ws]; if (!b || !m) return;
  const g = b.dataset.g, shown = m.panels.visible('setup') && !m.panels.P.setup.collapsed;
  if (shown && state.group[m.id] === g) { m.panels.close('setup'); return; }
  setGroup(m, g); m.panels.open('setup');
});

/** the Setup panel on one group: its tools on top, its sections of the app below; '*' = every section */
function setGroup(m, gid) {
  const def = m.def, g = def.groups.find(x => x.id === gid) || null; state.group[m.id] = g ? g.id : '*'; prefs.set('group:' + m.id, state.group[m.id]);
  const mine = new Set(g ? g.sections : []);
  for (const id of m.sectionIds) { const s = m.$(id); if (!s) continue; s.classList.toggle('wv-off', !!g && !mine.has(id)); if (g && mine.has(id) && s.tagName === 'DETAILS') s.open = true; }
  for (const p of m.root.querySelectorAll('[data-wv-part]')) { const want = g && g.parts && g.parts[p.closest('details.sec')?.id]; p.classList.toggle('wv-off', !!want && !want.includes(p.dataset.wvPart)); }
  m.group = g; m.select?.hide(); closePop(m);
  m.tools.tools = g ? g.tools || [] : []; m.tools.innerHTML = toolsHTML(m.tools.tools);
  // a group drawn by Ji (5 Dec): 'side' = its tools in a column at the left, 'bare' = no section heads, 'w' = its width.
  // "All" is the app's own list of sections: what a drawn group leaves out (.wv-x) shows there, what it adds (.wv-d) does not
  const pe = m.panels.defs.setup.el, c = pe.classList;
  c.toggle('wv-all', !g); c.toggle('wv-des', !!g); c.toggle('wv-side', !!(g && g.side)); c.toggle('wv-bare', !!(g && g.bare)); pe.dataset.g = g ? g.id : '*';
  m.panels.defs.setup.gw = (g && g.w) || null;
  safe(() => g && g.enter && g.enter(m));
  m.panels.title('setup', g ? g.name : def.panels.setup.title, g ? '' : 'all sections');
  const body = m.panels.defs.setup.el.querySelector('.side-body, .body'); if (body) body.scrollTop = 0;
  syncTools(m); syncRail(); m.panels.layout();
}
const toolsHTML = (tools) => tools.map((t, i) => `<button type="button" class="wv-tool" data-t="${i}" title="${esc(t.title || t.label)}">${icon(t.icon)}<span>${esc(t.label)}</span></button>`).join('');
function runTool(m, t, btn) {
  const src = t.click ? m.$(t.click) : t.sel ? m.root.querySelector(t.sel) : null;
  if (t.panel) m.panels.open(t.panel);
  if (t.fn) safe(() => t.fn(m, btn)); else if (src) src.click();
  else if (t.focus) { const c = m.$(t.focus); if (c) { const d = c.closest('details'); if (d) d.open = true; c.scrollIntoView({ block: 'center' }); safe(() => c.focus({ preventScroll: true })); c.classList.remove('wv-flash'); void c.offsetWidth; c.classList.add('wv-flash'); } }
  if (t.arm && m.panels.phone()) m.panels.closeSheet();            // a tool that works on the view: the sheet gets out of the way
  setTimeout(() => syncTools(m), 0);
}
function syncTools(m) {
  for (const set of [m.tools, ...m.toolsets]) for (const b of set.children) {
    const t = set.tools[+b.dataset.t]; if (!t) continue; const src = t.click ? m.$(t.click) : t.sel ? m.root.querySelector(t.sel) : null;
    b.classList.toggle('on', t.on ? !!safe(() => t.on(m)) : !!src && (src.classList.contains('on') || src.getAttribute('aria-pressed') === 'true'));
    b.disabled = t.off ? !!safe(() => t.off(m)) : !!src && src.disabled === true;
    if (t.hide) b.classList.toggle('wv-off', !!safe(() => t.hide(m)));
  }
  for (const fn of m.syncs) safe(() => fn(m));
}
/** a small question at a control (Ji, 5 Dec: "show as popup"): items { label, run }, the first one is the blue one */
function closePop(m) { if (m.pop) { m.pop.remove(); m.pop = null; } }
function openPop(m, anchor, items) {
  closePop(m);
  const p = document.createElement('div'); p.className = 'wv-act wv-pop';
  p.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}">${it.icon ? icon(it.icon, 'sm') : ''}<span>${esc(it.label)}</span></button>`).join('');
  m.appEl.append(p); m.pop = p;
  const a = anchor.getBoundingClientRect(), o = m.appEl.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  let x = a.right - o.left + 6, y = a.top - o.top + (a.height - h) / 2; if (x + w > o.width - 6) { x = Math.max(6, Math.min(a.left - o.left, o.width - w - 6)); y = a.bottom - o.top + 6; }
  p.style.left = Math.round(x) + 'px'; p.style.top = Math.round(Math.max(6, Math.min(y, o.height - h - 6))) + 'px';
  p.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closePop(m); safe(() => it.run && it.run()); setTimeout(() => syncTools(m), 0); });
}
/** the panel buttons sit under the navigation cube, wherever the app and the screen put it; returns where they end */
function vbTop(m) {
  const nav = m.$('nav'), o = m.appEl.getBoundingClientRect(); let y = 0;
  if (nav && nav.offsetParent) y = Math.round(nav.getBoundingClientRect().bottom - o.top);
  if (!m.vb || !m.vb.children.length) return y;
  const top = (y + 4) + 'px'; if (m.vb.style.top !== top) m.vb.style.top = top;
  return m.vb.offsetParent ? Math.round(m.vb.getBoundingClientRect().bottom - o.top) : y;
}
function buildPill(m) {
  const run = m.def.run; if (!run) return;
  if (run.host) {                                                    // the app has its own bar (Assemble's History): it is the play bar, the numbers go into it
    const host = m.root.querySelector(run.host); m.rd = document.createElement('span'); m.rd.className = 'wv-rd wv-hrd'; host?.append(m.rd); return;
  }
  m.pill = document.createElement('div'); m.pill.className = 'wv-pill';
  m.pill.innerHTML = run.buttons.map((b, i) => `<button type="button" class="wv-pb${b.main ? ' go' : ''}" data-rb="${i}" title="${esc(b.title)}">${icon(typeof b.icon === 'function' ? 'run' : b.icon, b.main ? '' : 'sm')}</button>`).join('') + '<span class="wv-pc"></span><span class="wv-rd"></span>';
  const pc = m.pill.querySelector('.wv-pc');                         // run.controls: rows of the app that live in the play bar (the app still finds them by id)
  for (const id of run.controls || []) { const c = m.$(id); if (c) pc.append(c); }
  m.viewport.append(m.pill);
}
function syncPill(m) {
  const run = m.def.run; if (!run) return;
  if (m.rd) { const t = safe(() => run.text(m), ''); if (m.rd.textContent !== t) m.rd.textContent = t; return; }
  if (!m.pill) return;
  run.buttons.forEach((b, i) => { const btn = m.pill.children[i], src = b.click ? m.$(b.click) : null; if (typeof b.icon === 'function') setIcon(btn.firstElementChild, safe(() => b.icon(m), 'run')); btn.disabled = (!!src && src.disabled === true) || (!!b.off && safe(() => b.off(m), false)); if (b.show) btn.hidden = !safe(() => b.show(m), false); });   // show, off: a button only some states have (Simulate's Replay)
  const t = safe(() => run.text(m), ''); const rd = m.pill.lastElementChild; if (rd.textContent !== t) rd.textContent = t;
  // the readout is shown whole or not at all: a bar that ends in "resid…" reads as a bar that is cut off (Ji, 5 Dec)
  const room = m.viewport.clientWidth - (parseFloat(m.host.style.getPropertyValue('--wv-rail-zone')) || 0) - 16, cl = m.pill.classList;
  if (!cl.contains('wv-nord')) { if (rd.clientWidth && rd.scrollWidth > rd.clientWidth + 1) { m.rdNeed = m.pill.offsetWidth - rd.clientWidth + rd.scrollWidth; m.rdLen = t.length; cl.add('wv-nord'); } }
  else if (room >= m.rdNeed + (t.length - m.rdLen) * 7 + 12) cl.remove('wv-nord');
}

// ------------------------------------------------------------------ a workspace: mount once, then bring to front
async function mount(id) {
  const def = DEFS[id], WS = workspace(id);
  const host = document.createElement('div'); host.className = 'wv-host'; host.dataset.ws = id; host.dataset.theme = state.theme; host.dataset.form = state.form; host.dataset.status = el.stage.dataset.status || 'bar';
  el.stage.append(host);
  const root = host.attachShadow({ mode: 'open' });
  const res = await fetch(WS.url('workspace.html')); if (!res.ok) throw new Error(`${id}/workspace.html: HTTP ${res.status}`);
  const css = [WS.url('style.css'), new URL('./ui.css', import.meta.url).href, new URL('./workspace.css', import.meta.url).href, new URL('./disc-panel.css', import.meta.url).href];
  root.innerHTML = css.map(h => `<link rel="stylesheet" href="${h}">`).join('') + `<div class="wv-body">${await res.text()}</div>`;
  await Promise.all([...root.querySelectorAll('link[rel="stylesheet"]')].map(l => l.sheet ? null : new Promise(done => { l.onload = l.onerror = done; })));
  const m = { id, def, WS, host, root, $: (i) => root.getElementById(i), appEl: root.getElementById('app'), viewport: root.getElementById('viewport'), toolsets: [], syncs: [], ready: false, busy: false, latKey: undefined, cur: null, dirty: false, share: false, seen: 0 };
  WS.host = host; WS.root = root; WS.body = root.querySelector('.wv-body');
  iconRoot(root);
  for (const d of root.querySelectorAll('details[name]')) d.removeAttribute('name');               // the apps open one section at a time; a group may show two
  // the apps fold and dock their sidebars with classes on #app; the shell's panels do that now, so the classes stay off
  const strip = () => { const c = m.appEl.classList; for (const k of [...c]) if (/^(setup|display|monitor|options)-(closed|left|right)$/.test(k)) c.remove(k); };
  new MutationObserver(strip).observe(m.appEl, { attributes: true, attributeFilter: ['class'] }); strip();
  /** a grid of tools inside a section of the app (Edit's "click on model"): made and kept in step like the tools on top */
  m.toolset = (tools, cls = '') => { const e = document.createElement('div'); e.className = 'wv-tools wv-d ' + cls; e.tools = tools; m.toolsets.push(e); return e; };
  m.popup = (anchor, items) => openPop(m, anchor, items);
  for (const h of root.querySelectorAll('details.sec > summary h2')) h.textContent = h.textContent.replace(/^\d+\s+/, '');   // "2 Density" → "Density": the rail gives the order
  // the landing preset (examples/landing.json, shared/landing.js): read before the app starts, so that it starts on the
  // preset's file; the discretisation of the preset is shared once, before the first panel shows it
  m.landing = await landing();
  if (!landed) { landed = true; const d = m.landing && m.landing.discretisation; if (d && !bootSub) safe(() => discStore.set(d, null)); }
  try { await def.prepare?.(m); } catch (e) { console.error(e); }
  const pdefs = {}; for (const [pid, p] of Object.entries(def.panels)) { const pel = m.$(p.el); if (pel) pdefs[pid] = { ...p, el: pel }; }
  m.panels = new Panels({ id, root, host, app: m.appEl, viewport: m.viewport, defs: pdefs, form: () => state.form, railZone, onChange: () => { syncRail(); },
    rightTop: () => vbTop(m) + 8,
    bar: () => {                                                     // the play bar (and Assemble's History bar): where it is in the box of the app, or null
      const A = m.appEl.getBoundingClientRect(); let o = null;
      for (const e of [m.pill, m.$('history')]) { if (!e || !e.offsetWidth) continue; const r = e.getBoundingClientRect(); o = o ? { l: Math.min(o.l, r.left - A.left), r: Math.max(o.r, r.right - A.left), t: Math.min(o.t, r.top - A.top) } : { l: r.left - A.left, r: r.right - A.left, t: r.top - A.top }; }
      return o; },
    menu: (anchor, items) => openMenu(anchor, items) });
  m.sectionIds = [...new Set(def.groups.flatMap(g => g.sections || []))];
  m.tools = document.createElement('div'); m.tools.className = 'wv-tools wv-top'; m.tools.tools = []; pdefs.setup.head.after(m.tools);
  for (const set of m.toolsets) set.innerHTML = toolsHTML(set.tools);
  // Display, Monitor: a button each under the navigation cube (Ji, 5 Dec), the panel opens below them
  m.vb = document.createElement('div'); m.vb.className = 'wv-vb';
  m.vb.innerHTML = Object.entries(def.panels).filter(([pid, p]) => pid !== 'setup' && p.rail !== false && pdefs[pid]).map(([pid, p]) => `<button type="button" class="wv-rb" data-p="${pid}" title="${esc(p.title)} panel: show / hide">${icon(p.icon)}<span>${esc(p.title)}</span></button>`).join('');
  m.viewport.append(m.vb);
  buildPill(m);
  m.banner = document.createElement('div'); m.banner.className = 'wv-banner'; m.banner.hidden = true; m.viewport.append(m.banner);
  // the app's message in the top bar: shown when it changes, then it fades (it comes back under the pointer)
  const msg = m.$('st-msg'); if (msg) new MutationObserver(() => { msg.classList.remove('wv-fade'); void msg.offsetWidth; msg.classList.add('wv-fade'); }).observe(msg, { childList: true, characterData: true, subtree: true });
  const work = (e) => { if (e.isTrusted && (e.type === 'change' || e.target.closest?.('.wv-act, .wv-panel')) && !e.target.closest?.('.wv-banner')) m.worked = true; };
  root.addEventListener('change', work, true); root.addEventListener('click', work, true);
  root.addEventListener('click', (e) => {
    const vbb = e.target.closest?.('.wv-vb > button'); if (vbb) { m.panels.toggle(vbb.dataset.p); return; }
    const t = e.target.closest?.('.wv-tool'); if (t && t.parentElement.tools) return runTool(m, t.parentElement.tools[+t.dataset.t], t);
    if (m.pop && !e.target.closest?.('.wv-pop')) closePop(m);
    const rb = e.target.closest?.('.wv-pb'); if (rb) { const b = def.run.buttons[+rb.dataset.rb]; if (b.fn) safe(() => b.fn(m)); else m.$(b.click)?.click(); setTimeout(() => syncPill(m), 0); return; }
    const bb = e.target.closest?.('[data-ba]'); if (bb) bannerAct(m, bb.dataset.ba);
  });
  M[id] = m; m.setGroup = (gid) => { setGroup(m, gid); syncRail(); };
  setGroup(m, prefs.get('group:' + id) || def.groups[0].id);
  m.panels.layout();
  keepPictures(root, repaint);
  WS.active = state.ws === id;
  await import(WS.url('js/app.js'));                                                                  // the app starts: it finds its page in the shadow root
  m.ready = true;
  attachSelect(m);                                                                                    // click, window and the bar of actions on the view (select.js)
  WS.runsBehind = () => !!def.running?.(m);
  safe(() => def.ready?.(m));
  return m;
}

let landed = false, bootSub = '';                                   // the preset's discretisation is shared once; bootSub: the page was opened on a file of a workspace's own
const mounting = {};
async function switchTo(id) {
  if (!DEFS[id]) id = 'model';
  const prev = M[state.ws];
  if (prev && prev.id !== id) { leave(prev); prev.select?.hide(); }
  closeMenu();
  state.ws = id; prefs.set('ws', id); syncTop(); writeHash();
  for (const m of Object.values(M)) { m.host.classList.toggle('on', m.id === id); m.WS.active = m.id === id; }
  if (!M[id]) {
    el.rail.innerHTML = ''; el.loadText.textContent = `Opening ${DEFS[id].name}…`; el.load.classList.add('show');
    try { await (mounting[id] ??= mount(id)); }
    catch (e) { console.error(e); el.loadText.textContent = `${DEFS[id].name} could not be opened: ${e.message}`; delete mounting[id]; return; }
    if (state.ws === id) el.load.classList.remove('show');
  } else el.load.classList.remove('show');
  if (state.ws !== id) return;                                                                        // switched again meanwhile
  const m = M[id]; m.host.classList.add('on'); m.WS.active = true;
  buildRail(); measureSlot(); m.panels.layout(); renderLattice(); tick();
}
/** leaving a workspace: Model hands its lattice on */
function leave(m) {
  if (m.id !== 'model' || !m.ready) return;
  const cur = safe(() => m.def.lattice.current(m)); if (cur && cur.key !== m.latKey) { m.latKey = cur.key; m.dirty = true; }
  m.pending = null; m.asked = false;
  if (!modelMayPublish(m)) return;
  const g = safe(() => m.def.lattice.growing?.(m)); if (g) { m.pending = g; return; }                 // half grown: handed on when it is complete (Ji, 26 Dec: seen on iPad and iPhone)
  if (!cur) return;
  if (m.dirty) publish(m, 'grown'); m.watch = !safe(() => m.def.lattice.over(m), true);
}
/** Model was left while its lattice was still growing. It grows on behind; until it is complete the workspace in front keeps
 *  what it shows, with a notice that says so. Then it takes it; if something was done with the lattice it shows, it asks
 *  first, as with every change. Keep this lattice: Model's comes when Model is opened and left again */
function follow(m) {
  const md = M.model; if (!md || m === md) return false;
  if (!md.pending) {                                                 // it was complete when Model was left, but a site came after all: offered as a change
    if (md.watch && safe(() => md.def.lattice.over(md), true)) { md.watch = false; const c = safe(() => md.def.lattice.current(md)); if (c && store.lattice?.source === 'model' && c.sites !== store.lattice.sites) publish(md, 'grown'); }
    return false;
  }
  if (!modelMayPublish(md)) { md.pending = null; renderLattice(); return false; }                     // another lattice was opened meanwhile
  const g = safe(() => md.def.lattice.growing(md));
  if (g) { if (g.sites !== md.pending.sites) { md.pending = g; renderBanner(m); } return false; }
  return handOn(m, md.asked);
}
function handOn(m, asked = false) {
  const md = M.model, was = store.lattice?.version; md.pending = null; md.asked = false; md.dirty = true; publish(md, 'grown'); md.watch = !safe(() => md.def.lattice.over(md), true);
  if (store.lattice?.version !== was && (asked || !worked(m))) take(m); else renderLattice(); return true;
}
/** something was done with the lattice that workspace m shows: a setting, a step of the assembly, a run */
const worked = (m) => !!m.worked || !!safe(() => m.def.lattice.begun(m));
const modelMayPublish = (m) => !store.lattice || store.lattice.source === 'model' || store.lattice.sourceKind === 'example' || m.share;

// ------------------------------------------------------------------ the address: weave/#<workspace>:<its own hash>
function writeHash() { const ws = workspace(state.ws), h = '#' + state.ws + (ws.sub ? ':' + ws.sub : ''); if (location.hash !== h) history.replaceState(null, '', h); }
function readHash() { const m = /^#?(model|assemble|simulate)(?::(.*))?$/.exec(location.hash); return m ? { ws: m[1], sub: m[2] || '' } : null; }
G.onHash = (ws) => { if (ws.name === state.ws) writeHash(); };
addEventListener('hashchange', () => {
  const h = readHash(); if (!h) return;
  const ws = workspace(h.ws), subChanged = ws.sub !== h.sub; ws.sub = h.sub;
  if (h.ws !== state.ws) switchTo(h.ws); else if (subChanged) for (const fn of ws.hashListeners) safe(() => fn(new HashChangeEvent('hashchange')));
});

// ------------------------------------------------------------------ the shared lattice
function publish(m, kind) {
  const out = safe(() => m.def.lattice.export(m)); if (!out || !out.bytes || !out.bytes.length) return;
  store.set({ ...out, sourceKind: kind }, m.id);
  m.latKey = safe(() => m.def.lattice.current(m))?.key; m.dirty = false;
  if (m.id !== 'model' && M.model) M.model.share = false;
  renderLattice();
}
/** workspace m opens the shared lattice */
async function take(m, opts = null) {
  const lat = store.lattice, ad = m.def.lattice; if (!lat || !ad.load || m.busy) return;
  m.ask = null;
  if (!opts && ad.check) { const q = safe(() => ad.check(m, lat)); if (q) { m.ask = { version: lat.version, ...q }; renderLattice(); return; } }   // it does not fit as it is: the banner asks
  m.busy = true;
  try { const note = await ad.load(m, lat, opts || {}); m.worked = false; m.latKey = safe(() => ad.current(m))?.key; store.mark(m.id); if (typeof note === 'string' && note) toast(note, 9000); }
  catch (e) { console.error(e); toast(`${m.def.name} could not open the lattice ${lat.name}: ${e.message}`, 7000); m.seen = lat.version; }
  m.busy = false; renderLattice();
}
// The panels lie over the view and the view keeps the whole window, with the model where the app put it: opening, folding,
// docking or dragging a panel never moves or scales the model (Ji, 5 Dec: the earlier shift into the free part read as a
// view that is split and zooms). Only what floats on the view (play bar, legend, hints) keeps clear of the panels, in CSS.
/** four times a second, for the workspace in front: tool states, the run pill, and whether its lattice changed */
function tick() {
  const m = M[state.ws]; if (!m || !m.ready || m.busy || !m.WS.app) return;
  syncTools(m); syncPill(m); vbTop(m); m.panels.barCheck();
  const ad = m.def.lattice, cur = safe(() => ad.current(m)); if (!cur) return;
  if (m.latKey !== undefined && follow(m)) return;                   // (first its own first lattice: its app may still be opening it)
  const first = m.latKey === undefined, changed = cur.key !== m.latKey, was = m.cur; m.cur = cur;
  if (first) {                                                       // the first lattice this workspace shows: the app's own example
    m.latKey = cur.key;
    if (m.id === 'model') m.dirty = true;
    else if (store.lattice && store.lattice.source !== m.id) { take(m); return; }
    else if (!store.lattice) { publish(m, 'example'); return; }
  } else if (changed) {
    if (m.id === 'model') { m.latKey = cur.key; m.dirty = true; }    // handed on when Model is left
    else { publish(m, 'file'); return; }                             // a lattice opened here: it is the shared one now
  }
  if (first || changed || !was || was.sites !== cur.sites) renderLattice();
}
async function openLatticeFile(f) {
  let bytes; try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { toast(`could not read ${f.name}`); return; }
  try { store.set({ name: f.name.replace(/\.\w+$/, ''), fileName: f.name, bytes, sourceKind: 'file' }, null); } catch (e) { toast(`${f.name} is not a lattice this app can read (OBJ or STL): ${e.message}`, 7000); return; }
  if (!store.lattice.triangles) { toast(`${f.name} has no triangles: a lattice is a triangle mesh (OBJ or STL)`, 7000); }
  if (M.model) M.model.share = false;
  const target = state.ws === 'model' ? 'assemble' : state.ws;
  if (target !== state.ws) { toast('Opened in Assemble. Model grows its own lattice on a surface and cannot edit an opened one yet.', 6500); await switchTo(target); }
  const m = M[target]; if (m && m.ready && m.latKey !== undefined) take(m); else renderLattice();
}
function downloadLattice() {
  const lat = store.lattice; if (!lat) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lat.bytes], { type: 'application/octet-stream' })); a.download = lat.fileName; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const cm = (v) => (v >= 100 ? (v / 100).toFixed(2) + ' m' : (+v.toPrecision(3)) + ' cm');
function renderLattice() {
  const m = M[state.ws], lat = store.lattice;
  // the chip: in Model the lattice being made there (until another one is the shared one), elsewhere the shared lattice
  const own = m && m.id === 'model' && m.cur && (modelMayPublish(m)) ? m.cur : null;
  const name = own ? own.name : lat ? lat.name : 'no lattice', sites = own ? own.sites : lat ? lat.sites : 0;
  const dot = !m ? 'none' : own ? (lat && lat.source === 'model' && !m.dirty ? '' : 'none') : !lat ? 'none' : store.stale(m.id) || (m.id === 'model') ? 'stale' : '';
  el.lat.innerHTML = `${icon('open', 'sm')}<span class="n">${esc(name)}</span>${sites ? `<span class="d">${fmt(sites)} sites</span>` : ''}<span class="wv-dot ${dot}"></span>${icon('chevron', 'xs wv-caret')}`;
  for (const b of el.ws.children) { const id = b.dataset.ws, st = store.stale(id) && id !== state.ws; let d = b.querySelector('.wv-dot'); if (st && !d) { d = document.createElement('span'); d.className = 'wv-dot stale'; d.title = 'shows an earlier lattice'; b.append(d); } else if (!st && d) d.remove(); }
  for (const x of Object.values(M)) renderBanner(x);
  measureSlot();
}
function renderBanner(m) {
  const lat = store.lattice, b = m.banner; let h = '';
  const md = M.model, g = md && md !== m && m.ready && m.latKey !== undefined ? md.pending : null;
  if (g) h = `<span class="t"><b>${esc(g.name)}</b> is still growing in Model${g.sites > 1 ? `: ${fmt(g.sites)} sites so far` : ''}. ${worked(m) ? 'You are asked when it is complete.' : 'It comes here when it is complete.'}</span><span class="b">${g.sites > 3 ? '<button type="button" class="wv-btn" data-ba="now">Take it as it is</button>' : ''}<button type="button" class="wv-btn" data-ba="own">Keep this lattice</button></span>`;
  else if (lat && m.seen !== lat.version && m.ready) {
    const what = `<b>${esc(lat.name)}</b>, ${fmt(lat.sites)} sites`;
    if (m.ask && m.ask.version === lat.version) h = `<span class="t">The lattice ${what} ${esc(m.ask.text)}</span><span class="b"><button type="button" class="wv-btn primary" data-ba="fit">${esc(m.ask.fit)}</button><button type="button" class="wv-btn" data-ba="asis" title="it may take long, or stall the page">Open as it is</button><button type="button" class="wv-btn" data-ba="keep">Not now</button></span>`;
    else if (m.id === 'model') { if (lat.source !== 'model' && !modelMayPublish(m)) h = `<span class="t">The shared lattice is ${what}, opened ${lat.source ? 'in ' + WSNAME(lat.source) : 'from a file'}. Model cannot edit an opened lattice yet: what you grow here stays in Model until you share it.</span><span class="b"><button type="button" class="wv-btn primary" data-ba="share">Share Model's lattice</button><button type="button" class="wv-btn" data-ba="keep">Not now</button></span>`; }
    else if (store.stale(m.id)) h = `<span class="t">The lattice changed${lat.source ? ' in ' + WSNAME(lat.source) : ''}: ${what}. ${m.def.name} still shows the earlier one.</span><span class="b"><button type="button" class="wv-btn primary" data-ba="update">Update</button><button type="button" class="wv-btn" data-ba="keep">Keep this one</button></span>`;
  }
  if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; b.hidden = !h; }
}
function bannerAct(m, act) {
  if (act === 'update') take(m);
  else if (act === 'now') { const md = M.model; md.def.lattice.stop(md); md.asked = true; follow(m); }          // (once the batch that runs has ended: then it is the lattice Model shows)
  else if (act === 'own') { M.model.pending = null; M.model.watch = false; M.model.dirty = true; renderBanner(m); }
  else if (act === 'fit') take(m, { fit: true });
  else if (act === 'asis') take(m, { fit: false });
  else if (act === 'keep') { m.seen = store.lattice ? store.lattice.version : 0; renderLattice(); }
  else if (act === 'share') { m.share = true; m.dirty = true; publish(m, 'grown'); if (store.lattice?.source !== 'model') { m.share = false; toast('Model has no lattice yet: let it grow first.'); } }
}
/** the File menu, on the lattice chip (Ji, 3 Dec): open, examples, export, model option; below it, what the shared lattice is */
function latticeMenu() {
  const lat = store.lattice, m = M[state.ws], F = (m && m.def.file) || {}, items = [{ head: 'File' }];
  for (const o of F.open || [{ label: 'Open a lattice…', sub: 'OBJ or STL, a triangle mesh', shared: true }]) items.push({ icon: 'open', label: o.label, sub: o.sub, run: () => (o.shared ? el.file.click() : m.$(o.click)?.click()) });
  items.push({ icon: 'examples', label: 'Examples…', sub: 'surfaces, lattices and scenes, as pictures', run: () => openExamples() });
  items.push({ icon: 'export', label: 'Export…', sub: m ? `what ${m.def.name} can write` : '', off: !m, run: () => exportMenu() });
  if (m && m.panels.P.option) items.push({ icon: 'model-option', label: 'Model option…', sub: F.option || '', cur: m.panels.visible('option'), run: () => m.panels.toggle('option') });
  items.push('-');
  if (lat) {
    const sc = lat.scale > 0 ? lat.scale : null, kv = [['sites', fmt(lat.sites)], ['triangles', fmt(lat.triangles)]];
    if (lat.a > 0) kv.push(['lattice edge a', sc ? cm(lat.a * sc) : (+lat.a.toPrecision(4)) + ' units']);
    kv.push(['scale', sc ? (+sc.toPrecision(5)) + ' cm / unit' : 'not set in the file']);
    if (sc) kv.push(['size', lat.size.map(v => cm(v * sc).replace(/ (cm|m)$/, '')).join(' × ') + (lat.size.some(v => v * sc >= 100) ? '' : ' cm')]);
    kv.push(['from', lat.source ? `${WSNAME(lat.source)} · ${lat.sourceKind === 'grown' ? 'grown there' : lat.sourceKind === 'example' ? 'its example' : 'opened there'}` : 'a file']);
    items.push({ head: 'The shared lattice' }, { html: `<div class="wv-mt"><b>${esc(lat.name)}</b></div><div class="wv-kv">${kv.map(([k, v]) => `<span>${esc(k)}</span><span>${esc(v)}</span>`).join('')}</div>` }, '-');
    for (const id of ORDER) {
      const x = M[id], held = store.held[id] === lat.version, isModel = id === 'model';
      const sub = !x ? 'not opened yet: it will take this lattice' : isModel ? (lat.source === 'model' ? (x.dirty ? 'has changed since: handed on when you leave Model' : 'made it') : 'has its own lattice, not shared') : held ? 'shows it' : 'shows an earlier lattice: choose to update';
      const can = !!x && !isModel && !held;                           // a workspace that shows an earlier lattice: the row updates it
      items.push({ dot: !x ? 'none' : (isModel ? lat.source === 'model' && !x.dirty : held) ? '' : 'stale', label: DEFS[id].name + (can ? ': update' : ''), sub: isModel && !x ? 'not opened yet' : sub, info: !can, run: () => { if (state.ws !== id) switchTo(id).then(() => take(M[id])); else take(x); } });
    }
    items.push('-');
  } else if (m && m.id === 'model' && m.cur) items.push({ head: "Model's lattice" }, { html: `<div class="wv-mt"><b>${esc(m.cur.name)}</b>, ${fmt(m.cur.sites)} sites${m.cur.frozen ? ', frozen' : ''}. Assemble and Simulate take it when you open them.</div>` }, '-');
  else items.push({ head: 'The shared lattice' }, { html: '<div class="wv-mt">None yet. Model makes one; Assemble and Simulate can open one.</div>' }, '-');
  if (m && m.id === 'model' && m.cur && lat && lat.source !== 'model') items.push({ icon: 'lattice', label: "Share Model's lattice", sub: `${m.cur.name}, ${fmt(m.cur.sites)} sites: Assemble and Simulate are offered it`, run: () => bannerAct(m, 'share') });
  if (items[items.length - 1] === '-') items.pop();
  openMenu(el.lat, items, { width: 310 });
}
/** Export: everything the workspace in front can write, and the lattice itself */
function exportMenu() {
  const m = M[state.ws], lat = store.lattice; if (!m) return;
  const mine = m.id === 'model' && m.cur && modelMayPublish(m);                                      // Model's lattice as it is now
  const items = [{ head: `Export from ${m.def.name}` }];
  items.push({ icon: 'lattice', label: 'Lattice', sub: mine ? 'OBJ, as it is now' : lat ? lat.fileName : 'none yet', off: !lat && !mine, run: () => { if (mine) { m.dirty = true; publish(m, 'grown'); } downloadLattice(); } });
  for (const x of (m.def.file && m.def.file.exports) || []) items.push({ icon: 'export', label: x.label, sub: x.sub, off: !!safe(() => x.off?.(m)), run: () => (x.fn ? safe(() => x.fn(m)) : m.$(x.click)?.click()) });
  openMenu(el.lat, items, { width: 310 });
}

// ------------------------------------------------------------------ the Examples window: every example as a picture
async function openExamples(kind) {
  closeMenu();
  const ex = await examples();
  kind = kind || prefs.get('examples') || (KINDS.find(k => k.ws === state.ws) || KINDS[0]).id;
  if (!ex[kind] || !ex[kind].length) kind = (KINDS.find(k => ex[k.id].length) || KINDS[0]).id;
  const scrim = document.createElement('div'); scrim.className = 'wv-scrim dim';
  const dlg = document.createElement('div'); dlg.className = 'wv-dlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', 'Examples');
  dlg.innerHTML = `<header><h2>Examples</h2><div class="wv-seg" role="tablist">${KINDS.map(k => `<button type="button" role="tab" data-k="${k.id}">${icon(k.icon, 'sm')}<span class="t">${k.name}</span><span class="c">${ex[k.id].length}</span></button>`).join('')}</div><button type="button" class="wv-ib" data-x title="close">${icon('close', 'sm')}</button></header><p class="wv-dsub"></p><div class="wv-cards"></div>`;
  const sub = (k, x) => (k === 'surfaces' ? `${fmt(x.n)} vertices${x.chi != null ? ' · χ ' + x.chi : ''}` : k === 'lattices' ? (x.note || (x.scale ? `${x.scale} cm a unit` : '')) : x.file.split('/').pop());
  const show = (k) => {
    kind = k; prefs.set('examples', k);
    for (const b of dlg.querySelectorAll('[data-k]')) { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-selected', String(b.dataset.k === k)); }
    const K = KINDS.find(x => x.id === k); dlg.querySelector('.wv-dsub').textContent = ex[k].length ? K.blurb : `No ${K.name.toLowerCase()} in weave/examples/${k}/.`;
    const cards = dlg.querySelector('.wv-cards'); cards.scrollTop = 0;
    // the picture on the ground of the theme (Ji, 10 Dec): in the dark theme the dark one, else the light one; a missing
    // dark picture falls back to the light one, a missing picture to the icon of the kind
    const pic = (x) => (G.dark ? `src="${esc(x.previewDark)}" data-alt="${esc(x.preview)}"` : `src="${esc(x.preview)}"`);
    cards.innerHTML = ex[k].map((x, i) => `<button type="button" class="wv-card" data-i="${i}" title="${esc(x.name)}"><span class="im"><img loading="lazy" alt="" ${pic(x)}>${icon(K.icon, 'lg')}</span><b>${esc(x.name)}</b><small>${esc(sub(k, x))}</small></button>`).join('');
    for (const im of cards.querySelectorAll('img')) im.addEventListener('error', () => { const alt = im.dataset.alt; if (alt) { delete im.dataset.alt; im.src = alt; } else im.remove(); });
  };
  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-k]'); if (t) return show(t.dataset.k);
    if (e.target.closest('[data-x]')) return closeMenu();
    const c = e.target.closest('.wv-card'); if (c) { const x = ex[kind][+c.dataset.i]; closeMenu(); pickExample(kind, x); }
  });
  scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); closeMenu(); });
  el.pop.append(scrim, dlg); show(kind);
  menuOff = () => { scrim.remove(); dlg.remove(); }; menuOff.anchor = dlg;
}
/** More › Mouse and touch: what a click, a drag and two fingers do, and the choice between the ways of turning the view */
function openNav() {
  closeMenu();
  const scrim = document.createElement('div'); scrim.className = 'wv-scrim dim';
  const dlg = document.createElement('div'); dlg.className = 'wv-dlg wv-nav'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', 'Mouse and touch');
  const rows = (list) => list.map(([a, b, c]) => `<tr><th>${esc(a)}</th><td>${esc(b)}${c ? `<small>${esc(c)}</small>` : ''}</td></tr>`).join('');
  const show = () => {
    const mode = navMode(), g = gestures(mode);
    dlg.innerHTML = `<header><h2>Mouse and touch</h2><button type="button" class="wv-ib" data-x title="close">${icon('close', 'sm')}</button></header>
      <div class="wv-navb"><h3>Selecting</h3><table>${rows(g.select)}</table><h3>The view</h3><table>${rows(g.turn)}</table>
      <h3>This device</h3><div class="wv-navm" role="radiogroup">${NAV.map(n => `<button type="button" role="radio" aria-checked="${n.id === mode}" class="${n.id === mode ? 'on' : ''}" data-n="${n.id}"><b>${n.name}</b><small>${esc(n.sub)}</small></button>`).join('')}</div></div>`;
  };
  dlg.addEventListener('click', (e) => { const n = e.target.closest('[data-n]'); if (n) { prefs.set('nav', n.dataset.n); show(); return; } if (e.target.closest('[data-x]')) closeMenu(); });
  scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); closeMenu(); });
  el.pop.append(scrim, dlg); show();
  menuOff = () => { scrim.remove(); dlg.remove(); }; menuOff.anchor = dlg;
}
const until = (test, ms = 30000) => new Promise((done) => { const t0 = performance.now(), go = () => { const yes = !!safe(test); if (yes || performance.now() - t0 > ms) done(yes); else setTimeout(go, 150); }; go(); });
/** a workspace just opened shows its own start, then takes the shared lattice: an example picked for it waits for that */
const settled = (m) => until(() => m.latKey !== undefined && !m.busy).then(() => new Promise(r => setTimeout(r, 300))).then(() => until(() => !m.busy));
/** an example was picked: it opens in the workspace it belongs to */
async function pickExample(kind, x) {
  if (kind === 'surfaces') {
    if (!M.model) workspace('model').sub = x.name;                  // Model not opened yet: it starts on this surface
    const was = !!M.model; await switchTo('model');
    if (was && M.model?.ready) M.model.WS.app.loadCarrierByName(x.name);
  } else if (kind === 'scenes') {
    await switchTo('simulate'); const m = M.simulate; if (!m || !m.ready) return;
    await settled(m);
    m.WS.app.loadExample(x.url);
  } else {
    if (state.ws !== 'simulate' && x.id) {                          // one of Assemble's cases: it brings its scale and strip length
      await switchTo('assemble'); const m = M.assemble; if (!m || !m.ready) return;
      await settled(m);
      const sel = m.$('sel-case');
      if (sel && [...sel.options].some(o => o.value === x.id)) { sel.value = x.id; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
    }
    try { const r = await fetch(x.url); if (!r.ok) throw new Error(r.status); openLatticeFile(new File([await r.arrayBuffer()], x.file.split('/').pop())); } catch (e) { toast(`could not read the example ${x.name}`); }
  }
}

// ------------------------------------------------------------------ start
function boot() {
  const stored = prefs.get('theme'), sys = matchMedia('(prefers-color-scheme: dark)');
  setTheme(stored || (sys.matches ? 'dark' : 'light'));
  sys.addEventListener?.('change', (e) => { if (!prefs.get('theme')) setTheme(e.matches ? 'dark' : 'light'); });   // follows the system until the switch is used
  iconRoot(document);
  buildTop(); state.form = formNow(); el.wv.dataset.form = state.form; measureSlot();
  addEventListener('resize', applyForm); addEventListener('orientationchange', () => setTimeout(applyForm, 60));
  new ResizeObserver(measureSlot).observe(el.slot);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); M[state.ws]?.select?.hide(); if (M[state.ws]) closePop(M[state.ws]); } });
  initSelect({ prefs, esc, changed: (m) => setTimeout(() => { syncTools(m); syncPill(m); }, 0) });
  store.onChange(() => renderLattice());
  const h = readHash(); if (h) { workspace(h.ws).sub = h.sub; bootSub = h.sub; }
  renderLattice();
  switchTo(h ? h.ws : 'model');
  setInterval(tick, 250);
  // the guide (guide.js, workspaces/tutorial.js): the start card on the first visit, when the page opens on the landing preset;
  // an address that names a file of a workspace, or another workspace, is a visit with an aim; inside a conversation of Claude (mcp/online/view.mjs) Claude leads
  guide = createGuide({ M, DEFS, state, prefs, store, switchTo, take, esc, toast, safe, until, navMode, name: WSNAME, coarse: () => matchMedia('(pointer: coarse)').matches }, snowman);
  if (!location.search && !window.weaveLink) landing().then((L) => { if (!h || (h.ws === 'model' && (!h.sub || h.sub === L?.model?.surface))) until(() => M.model?.ready, 20000).then(() => { if (state.ws === 'model') guide.first(); }); });
  Object.assign(window.weave, { M, state, store, switchTo, DEFS, tick, take, publish, toast, openMenu, closeMenu, guide });   // for the console, and for agent/ (Connect to Claude)
}
window.weave = { more: [] };
boot();
