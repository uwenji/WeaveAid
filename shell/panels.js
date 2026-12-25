// Floating panels: an app's sidebars as panels that dock left or right, float, collapse, resize and close, as
// Solidcraft's Browser panel does (Ji, 27 Nov). Left: side by side after the tool rail. Right: one column under the
// navigation cube.
//
// A panel is the app's own <aside>: it keeps its id, its content and its style rules, and gets a head (grip, title,
// fold, menu) and two resize edges from here. On a phone a panel is a sheet instead: one at a time, from the bottom
// edge (upright) or the right edge (on its side).
//
// State per panel: { mode: 'left' | 'right' | 'float', w, h, x, y, collapsed, closed }, kept in the browser per
// workspace. layout() is the one place that turns the state into positions. Panels lie over the view, which keeps the
// whole window (Ji, 3 Dec): layout() only says how much of it they cover (--wv-vl / --wv-vr / --wv-vb on the host, and
// this.inset), so that what floats on the view (play bar, legend, hints) keeps clear of them. The model itself never
// moves or scales for a panel (Ji, 5 Dec).
import { icon } from './icons.js';

const G = 8;                                   // gap between panels and to the edges
const MIN_VIEW = 300;                          // the view keeps this width: panels fold before it gets narrower
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Panels {
  /** opts: { id, root, host, app, viewport, defs: { <panel>: { el, title, icon, mode, w, closed } }, form(), railZone(), menu(anchor, items), onChange() } */
  constructor(opts) {
    Object.assign(this, opts);
    this.ids = Object.keys(this.defs); this.P = {}; this.sheet = null; this.tall = false; this.low = 0; this.keep = null; this.fresh = true;   // low: a tool that needs little room says how high its sheet is on an upright phone (px)
    let saved = null; try { saved = JSON.parse(localStorage.getItem('weave:panels3:' + this.id) || 'null'); } catch (e) { /* none */ }
    for (const id of this.ids) {
      const d = this.defs[id];
      this.P[id] = { mode: d.mode || 'left', w: d.w || 320, h: null, x: d.mode === 'float' ? null : 120, y: 60, collapsed: d.collapsed === true, closed: d.closed === true, ...(saved && saved[id] ? saved[id] : {}) };
      if (saved && saved[id]) this.fresh = false;
      this.dress(id);
    }
    for (const side of ['l', 'r']) { const h = document.createElement('div'); h.className = 'wv-dockhint ' + side; this.app.append(h); this['hint' + side] = h; }
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('dblclick', (e) => { const hd = e.target.closest?.('.wv-ph'); if (!hd || e.target.closest('button') || this.phone()) return; const p = this.P[hd.parentElement.dataset.p]; p.collapsed = !p.collapsed; this.changed(); });
  }

  /** the head and the resize edges of a panel */
  dress(id) {
    const d = this.defs[id], el = d.el;
    el.classList.add('wv-panel'); el.dataset.p = id;
    const ph = document.createElement('div'); ph.className = 'wv-ph';
    ph.innerHTML = `<i class="wv-grab"></i><span class="wv-grip">${icon('grip', 'sm')}</span><h3><span class="wv-pt"></span><small class="wv-ps"></small></h3>` +
      `<button type="button" class="wv-ib wv-fold" data-pa="collapse" title="collapse / expand (or double-click the head)">${icon('chevron', 'sm')}</button>` +
      `<button type="button" class="wv-ib wv-pm" data-pa="menu" title="panel: side, floating, close">${icon('more', 'sm')}</button>` +
      `<button type="button" class="wv-ib wv-px" data-pa="close" title="close">${icon('close', 'sm')}</button>`;
    el.prepend(ph); d.head = ph;
    for (const k of ['x', 'y']) { const r = document.createElement('div'); r.className = 'wv-rs ' + k; el.append(r); }
    this.title(id, d.title, '');
  }
  title(id, t, sub = '') { const d = this.defs[id]; if (!d) return; d.head.querySelector('.wv-pt').textContent = t; d.head.querySelector('.wv-ps').textContent = sub; }

  phone() { return this.form().startsWith('phone'); }
  /** shown at all (a collapsed panel counts: its head is there) */
  visible(id) { if (!this.P[id]) return false; return this.phone() ? this.sheet === id : !this.P[id].closed; }
  open(id) {
    if (!this.P[id]) return;
    if (this.phone()) this.sheet = id; else { this.P[id].closed = false; this.P[id].collapsed = false; this.keep = id; }
    this.raise(id); this.changed();
  }
  close(id) { if (!this.P[id]) return; if (this.phone()) { if (this.sheet === id) { this.sheet = null; this.tall = false; } } else this.P[id].closed = true; this.changed(); }
  toggle(id) {
    if (!this.P[id]) return;
    if (this.phone()) return this.sheet === id ? this.close(id) : this.open(id);
    const p = this.P[id]; if (p.closed || p.collapsed) this.open(id); else this.close(id);
  }
  closeSheet() { if (this.sheet) { this.sheet = null; this.tall = false; this.changed(); } }
  reset() { try { localStorage.removeItem('weave:panels3:' + this.id); } catch (e) { /* none */ } for (const id of this.ids) { const d = this.defs[id]; this.P[id] = { mode: d.mode || 'left', w: d.w || 320, h: null, x: d.mode === 'float' ? null : 120, y: 60, collapsed: d.collapsed === true, closed: d.closed === true }; } this.fresh = true; this.layout(); this.onChange?.(); }
  raise(id) { for (const k of this.ids) this.defs[k].el.classList.toggle('top', k === id); }
  save() { if (this.phone()) return; try { localStorage.setItem('weave:panels3:' + this.id, JSON.stringify(this.P)); } catch (e) { /* private mode */ } }
  changed() { this.layout(); this.save(); this.onChange?.(); }
  /** the play bar got another size (its readout, a wrap): the panels that end above it follow */
  barCheck() { const b = this.bar ? this.bar() : null, k = b ? `${Math.round(b.l)}:${Math.round(b.r)}:${Math.round(b.t)}` : ''; if (k !== this.barKey) this.layout(); }

  layout() {
    const form = this.form(), hs = this.host.style, BW = this.app.clientWidth, BH = this.app.clientHeight, Z = this.railZone();
    if (!BW || !BH) return;
    const vp = this.viewport.classList;
    hs.setProperty('--wv-rail-zone', Z + 'px');                      // the play bar hangs on this alone (workspace.css): it never moves sideways for a panel (Ji, 5 Dec)
    vp.toggle('wv-slim', BW - Z < 640);                              // a narrow window: the play bar drops its readout and may wrap
    const bar = this.bar ? this.bar() : null;                        // { l, r, t } of the play bar in the box of the app, or null
    this.barKey = bar ? `${Math.round(bar.l)}:${Math.round(bar.r)}:${Math.round(bar.t)}` : '';
    const floor = (x0, x1) => (bar && x1 > bar.l - G && x0 < bar.r + G ? Math.max(120, bar.t - G) : BH - G);   // where a docked panel ends: above the bar if it would lie on it
    if (form.startsWith('phone')) {
      let vb = 0, vr = 0;
      for (const id of this.ids) {
        const el = this.defs[id].el, s = el.style;
        el.classList.add('sheet'); el.classList.remove('float', 'right', 'collapsed'); el.classList.toggle('closed', this.sheet !== id);
        s.left = s.right = s.top = s.bottom = s.width = s.height = s.maxHeight = '';
      }
      if (this.sheet) {
        if (form === 'phone-p') { const h = Math.min(Math.round(BH * 0.46), this.low || Infinity), ht = Math.round(BH * 0.84); hs.setProperty('--wv-sheet-h', (this.tall ? ht : h) + 'px'); vb = h; }
        else vr = Math.round(Math.min(340, BW * 0.56));
      }
      this.inset = { l: Z, r: vr, b: vb };
      hs.setProperty('--wv-vl', Z + 'px'); hs.setProperty('--wv-vr', vr + 'px'); hs.setProperty('--wv-vb', vb + 'px');
      hs.setProperty('--wv-sheet-b', (vr ? BH - floor(BW - vr, BW) - G : 0) + 'px');   // a phone on its side: the sheet at the right ends above the play bar
      vp.remove('wv-cr', 'wv-cl'); vp.toggle('wv-narrow', BW - Z - vr < 560); vp.toggle('wv-sheet', vb > 0);   // an upright phone with a sheet up: the legend steps aside, the model stays where it is
      return;
    }
    const P = this.P, ids = this.ids, open = (id) => !P[id].closed;
    if (this.fresh) { this.fresh = false; for (const id of ids) { const d = this.defs[id]; if (d.closed === 'narrow') P[id].closed = BW < 1180; if (d.collapsed === 'narrow') P[id].collapsed = BW < 1180; } }
    const docked = (id) => open(id) && !P[id].collapsed && P[id].mode !== 'float';
    const wOf = (id) => Math.max(200, Math.min(!P[id].own && this.defs[id].gw ? this.defs[id].gw : P[id].w, BW - Z - 140));   // gw: the width the group in front asks for, until the panel is resized by hand
    const rightIds = () => ids.filter(id => open(id) && P[id].mode === 'right');
    const colW = () => rightIds().filter(id => !P[id].collapsed).reduce((a, id) => Math.max(a, wOf(id)), 0);
    const need = () => ids.filter(id => docked(id) && P[id].mode === 'left').reduce((a, id) => a + wOf(id) + G, 0) + (colW() ? colW() + G : 0);
    // the free part of the view keeps MIN_VIEW: fold panels until it does: Setup first, the one just opened last
    for (const id of [...ids.filter(k => k !== this.keep), this.keep]) { if (BW - Z - need() >= MIN_VIEW) break; if (id && docked(id) && ids.filter(docked).length > 1) P[id].collapsed = true; }
    let L = 0, cL = 0;
    // left: side by side after the tool rail, collapsed heads after the open ones. floating: where they were put
    for (const pass of [0, 1]) for (const id of ids) {
      const p = P[id], el = this.defs[id].el, s = el.style, isFloat = p.mode === 'float';
      el.classList.remove('sheet'); el.classList.toggle('closed', !open(id)); if (!open(id) || p.mode === 'right') continue;
      if (pass !== (p.collapsed && !isFloat ? 1 : 0)) continue;
      const w = wOf(id), cw = Math.min(w, 230);
      el.classList.toggle('collapsed', p.collapsed); el.classList.toggle('float', isFloat); el.classList.remove('right');
      s.width = (p.collapsed && !isFloat ? cw : w) + 'px';
      if (isFloat) {
        if (p.x == null) { p.x = Math.round((BW - w) / 2); p.y = 56; }                                // a panel that starts floating (Model option): in the middle, near the top
        const x = clamp(p.x, 0, BW - 80), y = clamp(p.y, 0, BH - 44), own = !p.h && this.defs[id].auto;     // auto: as tall as its content
        s.left = x + 'px'; s.top = y + 'px'; s.right = 'auto'; s.bottom = 'auto'; s.height = p.collapsed || own ? 'auto' : Math.min(p.h || Math.min(560, BH - 2 * G), BH - y - 4) + 'px'; s.maxHeight = (BH - y - 4) + 'px';
      } else {
        s.maxHeight = ''; s.top = G + 'px'; s.left = (Z + L + (p.collapsed ? cL : 0)) + 'px'; s.right = 'auto';
        const x0 = Z + L + (p.collapsed ? cL : 0), room = floor(x0, x0 + (p.collapsed ? cw : w)) - G;
        s.bottom = 'auto'; s.maxHeight = room + 'px';                                                     // as tall as what it holds (Ji's drawings, 5 Dec), up to the whole height, or to the play bar
        s.height = p.h && !p.collapsed ? Math.min(p.h, room) + 'px' : 'auto';
        if (!p.collapsed) L += w + G; else cL += cw + G;
      }
    }
    // right: one column under the navigation cube (Ji, 3 Dec): Display first, as a head that unfolds; what follows takes the rest
    const R = rightIds(), RT = Math.max(G, Math.round(this.rightTop ? this.rightTop() : G)), HEAD = 42;
    const exp = R.filter(id => !P[id].collapsed), W = colW();
    let y = RT, left = exp.length; const RB = floor(BW - G - (W || 230), BW - G);
    R.forEach((id, i) => {
      const p = P[id], el = this.defs[id].el, s = el.style, w = W || Math.min(wOf(id), 230);
      el.classList.toggle('collapsed', p.collapsed); el.classList.remove('float'); el.classList.add('right');
      s.maxHeight = ''; s.left = 'auto'; s.right = G + 'px'; s.top = y + 'px'; s.bottom = 'auto'; s.width = (p.collapsed ? Math.min(w, Math.max(230, W)) : w) + 'px';
      if (p.collapsed) { s.height = 'auto'; y += HEAD + G; return; }
      left--;
      const after = R.slice(i + 1), tail = after.filter(k => P[k].collapsed).length * (HEAD + G) + after.filter(k => !P[k].collapsed).length * (120 + G);
      const room = Math.max(96, RB - y - tail);
      if (!left && !p.h) { s.height = 'auto'; s.maxHeight = room + 'px'; return; }                               // the last open one: as tall as what it holds, up to the rest of the column
      const h = left ? clamp(p.h || Math.round(room * 0.45), 96, room) : Math.min(p.h, room);
      s.height = h + 'px'; y += h + G;
    });
    const vr = W ? W + G : 0;
    this.inset = { l: Z + L, r: vr, b: 0 };
    hs.setProperty('--wv-vl', (Z + L) + 'px'); hs.setProperty('--wv-vr', vr + 'px'); hs.setProperty('--wv-vb', '0px'); hs.setProperty('--wv-sheet-b', '0px');
    const viewW = BW - Z - L - vr;
    vp.remove('wv-cr', 'wv-sheet'); vp.toggle('wv-cl', cL > 0 && viewW < cL + 200); vp.toggle('wv-narrow', viewW < 560);
  }

  onClick(e) {
    const b = e.target.closest?.('[data-pa]'); if (!b) {
      // a tap on a sheet's head (upright phone): tall ⟷ half
      const hd = e.target.closest?.('.wv-ph'); if (hd && this.form() === 'phone-p' && !this.dragged) { this.tall = !this.tall; this.layout(); }
      return;
    }
    const id = b.closest('.wv-panel').dataset.p, p = this.P[id], a = b.dataset.pa;
    if (a === 'close') return this.close(id);
    if (a === 'collapse') { p.collapsed = !p.collapsed; if (!p.collapsed) this.keep = id; return this.changed(); }
    if (a === 'menu') this.menu(b, [
      { icon: 'chevron', label: p.collapsed ? 'Expand panel' : 'Collapse panel', run: () => { p.collapsed = !p.collapsed; if (!p.collapsed) this.keep = id; this.changed(); } },
      { icon: 'height', label: 'Reset height', run: () => { p.h = null; this.changed(); } },
      '-',
      { icon: 'dock-left', label: 'Left', cur: p.mode === 'left', run: () => { p.mode = 'left'; p.h = null; this.keep = id; this.changed(); } },
      { icon: 'dock-right', label: 'Right', cur: p.mode === 'right', run: () => { p.mode = 'right'; p.h = null; this.keep = id; this.changed(); } },
      { icon: 'float', label: 'Floating', cur: p.mode === 'float', run: () => { if (p.mode !== 'float') { const r = this.defs[id].el.getBoundingClientRect(), o = this.app.getBoundingClientRect(); p.x = r.left - o.left + 24; p.y = r.top - o.top + 24; p.h = Math.min(r.height, 560); p.mode = 'float'; } this.raise(id); this.changed(); } },
      '-',
      { icon: 'close', label: 'Close panel', run: () => this.close(id) },
    ]);
  }

  /** drag the head: float; drop at the left or right edge: dock there. Drag an edge: resize */
  onDown(e) {
    const rs = e.target.closest?.('.wv-rs'), hd = e.target.closest?.('.wv-ph'); if (!rs && !hd) { const pn = e.target.closest?.('.wv-panel'); if (pn) this.raise(pn.dataset.p); return; }
    const el = e.target.closest('.wv-panel'), id = el.dataset.p, p = this.P[id];
    this.raise(id); this.dragged = false;
    if (e.target.closest('button') || this.phone()) return;
    const o = this.app.getBoundingClientRect(), r = el.getBoundingClientRect(), Z = this.railZone();
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY; let moved = false;
    const edgeL = (ev) => ev.clientX - o.left < Z + 36, edgeR = (ev) => o.right - ev.clientX < 36;
    const mv = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (rs) { rs.classList.add('on'); if (rs.classList.contains('x')) { p.w = clamp(r.width + (p.mode === 'right' ? -dx : dx), 200, 640); p.own = true; } else p.h = Math.max(120, r.height + dy); this.layout(); return; }
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { moved = true; p.mode = 'float'; if (!p.h) p.h = Math.min(r.height, 560); el.classList.add('drag'); }
      p.x = r.left - o.left + dx; p.y = r.top - o.top + dy; this.layout();
      this.hintl.classList.toggle('show', edgeL(ev)); this.hintr.classList.toggle('show', edgeR(ev));
    };
    const up = (ev) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      el.classList.remove('drag'); if (rs) rs.classList.remove('on');
      if (moved) { this.dragged = true; if (edgeL(ev)) { p.mode = 'left'; p.h = null; } else if (edgeR(ev)) { p.mode = 'right'; p.h = null; } this.keep = id; }
      this.hintl.classList.remove('show'); this.hintr.classList.remove('show');
      if (moved || rs) this.changed();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
}
