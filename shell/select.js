// Weave, the shell: selecting in the 3D view, the same way in the three workspaces.
//
//   click              takes what is under the pointer (the app does that itself); Shift or Cmd / Ctrl adds or takes off
//   drag               a selection window: what is inside is taken (Shift adds, Cmd / Ctrl takes off)
//   after either       a small bar at the pointer offers what the tool group in front can do with the selection
//
// So nothing has to be armed first ("Select laths…", "Box select…", "Pick start…"): select, then act.
//
// The drag is free for the window because the view is turned another way, as in Rhino and Shapr3D:
//   mouse      right button drag turns · middle button drag (or Shift + right) pans · wheel zooms · Alt + drag turns
//   trackpad   two fingers slide turns · pinch zooms · Shift + two fingers pans
//   touch      one finger turns · two fingers pan and zoom · hold, then drag: the selection window
// "classic" (More › Mouse and touch) puts the turning back on the drag; the window is then hold, then drag (or Shift + drag).
//
// A workspace says what a window and a click mean in its definition (workspaces/<name>.js · select):
//   before(m)                 before a press reaches the app (Simulate: what a click takes follows the group in front)
//   own(m)                    true while the app has a drag of its own (a mode of the app that was armed by hand)
//   box(m, rect, how)         the window: rect { x0, y0, x1, y1 } in client pixels, how = 'replace' | 'add' | 'remove'
//   actions(m, hit, how)      [{ icon, label, title, run }] for the bar; hit is what view.pick found under a click (null after a window)
import { icon } from './icons.js';

const ROTATE = 0, DOLLY = 1, PAN = 2;                                 // THREE.MOUSE
const HOLD_MS = 380, HOLD_SLOP = 7, DRAG_SLOP = 4;
export const NAV = [
  { id: 'auto', name: 'Automatic', sub: 'tells a trackpad from a mouse wheel by itself' },
  { id: 'mouse', name: 'Mouse', sub: 'the wheel always zooms' },
  { id: 'trackpad', name: 'Trackpad', sub: 'two fingers always turn the view' },
  { id: 'classic', name: 'Classic', sub: 'a drag turns the view, as before; hold, then drag for the window' },
];
let api = { prefs: { get: (k, d) => d, set() {} }, esc: (s) => s };
export function initSelect(a) { api = a; }
export const navMode = () => { const v = api.prefs.get('nav', 'auto'); return NAV.some(n => n.id === v) ? v : 'auto'; };

/** a wheel event of a trackpad (two fingers sliding), as far as a page can tell: a mouse wheel comes in notches */
let padUntil = 0;
function fromPad(e) {
  const mode = navMode(); if (mode === 'trackpad') return true; if (mode !== 'auto') return false;
  if (e.deltaMode !== 0) return false;                                // lines or pages: a wheel
  let pad;
  if (e.wheelDeltaY !== undefined) {                                  // Chrome, Safari, Edge: a notch is ±120; a trackpad reports −3 × the pixels
    const notch = e.deltaX === 0 && Math.abs(e.wheelDeltaY) >= 120 && Math.abs(e.wheelDeltaY) % 120 === 0;
    pad = !notch && e.wheelDeltaY === -3 * e.deltaY && (e.wheelDeltaX === undefined || e.wheelDeltaX === -3 * e.deltaX);
  } else pad = e.deltaX !== 0 || !Number.isInteger(e.deltaY);         // Firefox: pixels with a fraction, or sideways
  const now = performance.now();
  if (pad) padUntil = now + 400; else if (now < padUntil && Math.abs(e.deltaY) < 100) pad = true;   // one odd event inside a slide stays a slide
  return pad;
}

export function attach(m) {
  const gl = m.$('gl'); if (!gl) return;
  const sel = m.def.select || {};
  const view = () => { try { return m.WS.app?.view || null; } catch (e) { return null; } };
  const mq = document.createElement('div'); mq.className = 'wv-marquee'; mq.hidden = true;
  const ring = document.createElement('div'); ring.className = 'wv-hold'; ring.hidden = true;
  const bar = document.createElement('div'); bar.className = 'wv-act'; bar.hidden = true;
  m.viewport.append(mq, ring, bar);
  m.select = { hide: hideBar, show: showBar };
  let d = null, down = null, acts = [];                                          // d: the press that may become a window
  const touches = new Set();
  const how = (e) => (e.metaKey || e.ctrlKey ? 'remove' : e.shiftKey ? 'add' : 'replace');
  const vp = () => m.viewport.getBoundingClientRect();

  function hideBar() { if (!bar.hidden) { bar.hidden = true; bar.innerHTML = ''; acts = []; } }
  /** the bar of actions near (x, y); it stays inside the free part of the view */
  function showBar(list, x, y) {
    acts = (list || []).filter(Boolean); if (!acts.length) { hideBar(); return; }
    bar.innerHTML = acts.map((a, i) => `<button type="button" data-a="${i}" title="${api.esc(a.title || a.label)}">${a.icon ? icon(a.icon, 'sm') : ''}<span>${api.esc(a.label)}</span></button>`).join('');
    bar.hidden = false;
    const r = vp(), I = m.panels?.inset || { l: 0, r: 0, b: 0 }, w = bar.offsetWidth, h = bar.offsetHeight;
    const lo = I.l + 8, hi = Math.max(lo, r.width - I.r - w - 8);
    let bx = Math.max(lo, Math.min(hi, x - r.left + 14)), by = y - r.top + 16;
    if (by + h > r.height - I.b - 8) by = y - r.top - h - 14;
    for (const e of [m.pill || m.$('history'), document.querySelector('#wv-guide .wg-line:not([hidden])')]) {   // clear of the play bar, and of the line of the tutorial
      const q = e?.getBoundingClientRect(); if (!q || !q.width || bx > q.right - r.left + 6 || bx + w < q.left - r.left - 6 || by + h < q.top - r.top - 6 || by > q.bottom - r.top) continue;
      const up = Math.min(by, y - r.top - h - 14, q.top - r.top - h - 8); by = up >= 8 ? up : q.bottom - r.top + 8;
    }
    bar.style.left = Math.round(bx) + 'px'; bar.style.top = Math.round(Math.max(8, by)) + 'px';
  }
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const a = acts[+b.dataset.a]; hideBar();
    try { a.run?.(m); } catch (err) { console.error(err); }
    api.changed?.(m);
  });
  const offer = (hit, x, y, h) => { let list = []; try { list = sel.actions?.(m, hit, h) || []; } catch (err) { console.error(err); } showBar(list, x, y); };

  function drawBox(e) {
    const r = vp(), x0 = Math.min(d.x, e.clientX), y0 = Math.min(d.y, e.clientY);
    mq.style.left = (x0 - r.left) + 'px'; mq.style.top = (y0 - r.top) + 'px'; mq.style.width = Math.abs(e.clientX - d.x) + 'px'; mq.style.height = Math.abs(e.clientY - d.y) + 'px';
  }
  /** a held press becomes the window: the camera stops following this pointer */
  function arm() {
    if (!d || d.state !== 'hold') return; const c = view()?.controls;
    d.state = 'armed'; if (c) { c.enabled = false; d.locked = c; }
    const r = vp(); ring.style.left = (d.x - r.left) + 'px'; ring.style.top = (d.y - r.top) + 'px'; ring.hidden = false;
    try { navigator.vibrate?.(8); } catch (e) { /* not there */ }
  }
  function end(e, apply) {
    const p = d; d = null; if (!p) return;
    clearTimeout(p.timer); ring.hidden = true; mq.hidden = true; gl.classList.remove('wv-boxing');
    if (p.locked) p.locked.enabled = true;
    if (p.state !== 'box' || !apply) return 'click';
    const w = Math.abs(e.clientX - p.x), h = Math.abs(e.clientY - p.y); if (Math.max(w, h) < 6) return 'click';
    const rect = { x0: Math.min(p.x, e.clientX), y0: Math.min(p.y, e.clientY), x1: Math.max(p.x, e.clientX), y1: Math.max(p.y, e.clientY) };
    try { sel.box?.(m, rect, p.how); } catch (err) { console.error(err); }
    api.changed?.(m);
    offer(null, e.clientX, e.clientY, p.how);
    return 'box';
  }

  gl.addEventListener('pointerdown', (e) => {
    hideBar(); down = touches.size ? null : [e.clientX, e.clientY];
    const v = view(), c = v?.controls; if (!c) return;
    try { sel.before?.(m); } catch (err) { console.error(err); }
    const classic = navMode() === 'classic', own = !!sel.own?.(m);
    if (e.pointerType === 'touch') {
      touches.add(e.pointerId);
      if (d) { end(e, false); return; }                               // a second finger: the camera's gesture, not a window
      if (touches.size === 1 && !own) { d = { id: e.pointerId, x: e.clientX, y: e.clientY, how: 'replace', state: 'hold', t: e.timeStamp }; d.timer = setTimeout(arm, HOLD_MS); }
      return;
    }
    if (own) { c.mouseButtons.LEFT = -1; return; }                    // the app draws its own window
    if (classic) {                                                    // the drag turns; Shift + drag or hold, then drag is the window
      c.mouseButtons.MIDDLE = DOLLY; c.mouseButtons.RIGHT = PAN;
      if (e.button === 0 && e.shiftKey) { c.mouseButtons.LEFT = -1; d = { id: e.pointerId, x: e.clientX, y: e.clientY, how: 'add', state: 'wait' }; }
      else { c.mouseButtons.LEFT = ROTATE; if (e.button === 0) { d = { id: e.pointerId, x: e.clientX, y: e.clientY, how: how(e), state: 'hold' }; d.timer = setTimeout(arm, HOLD_MS); } }
      return;
    }
    c.mouseButtons.MIDDLE = PAN; c.mouseButtons.RIGHT = ROTATE;
    if (e.button === 0 && e.altKey) { c.mouseButtons.LEFT = ROTATE; return; }   // one button only: Alt + drag turns
    c.mouseButtons.LEFT = -1;
    if (e.button === 0) { d = { id: e.pointerId, x: e.clientX, y: e.clientY, how: how(e), state: 'wait' }; try { gl.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } }
  }, true);
  gl.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (d.state === 'hold') { if (far > HOLD_SLOP) { clearTimeout(d.timer); d = null; } return; }      // moved before the hold was over: the camera has it
    if ((d.state === 'wait' || d.state === 'armed') && far > DRAG_SLOP) { d.state = 'box'; ring.hidden = true; mq.hidden = false; gl.classList.add('wv-boxing'); }
    if (d.state === 'box') { drawBox(e); e.stopPropagation(); }
  }, true);
  let clicked = null;
  gl.addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId); clicked = null;
    const was = d && e.pointerId === d.id ? end(e, true) : 'click';
    if (was === 'box' || e.button > 0 || !down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
    if (moved <= 5) clicked = e.pointerId;                            // else a drag of the camera, not a click
  }, true);
  gl.addEventListener('pointerup', (e) => {                           // registered after the app's own listener: the app has taken the click
    if (clicked !== e.pointerId) return; clicked = null;
    const v = view(); if (!v || typeof v.pick !== 'function') return;
    let hit = null; try { hit = v.pick(e.clientX, e.clientY); } catch (err) { /* not ready */ }
    offer(hit, e.clientX, e.clientY, how(e));
  });
  gl.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); if (d && e.pointerId === d.id) end(e, false); }, true);
  gl.addEventListener('contextmenu', (e) => e.preventDefault());

  // two fingers on a trackpad turn the view (Shift: pan); a pinch (the browser sends it as Ctrl + wheel) and a mouse wheel zoom
  gl.addEventListener('wheel', (e) => {
    const v = view(), c = v?.controls; if (!c || c.enabled === false) return;
    if (e.ctrlKey || e.metaKey || !fromPad(e)) return;
    e.preventDefault(); e.stopImmediatePropagation(); hideBar();
    const h = gl.clientHeight || 600;
    if (e.shiftKey) c._pan(-e.deltaX, -e.deltaY);
    else { const k = 2 * Math.PI * c.rotateSpeed / h; c._rotateLeft(-k * e.deltaX); c._rotateUp(-k * e.deltaY); }
    if ('autoFit' in v) v.autoFit = false; if ('anim' in v) v.anim = null;
    c.update(); if ('needsRender' in v) v.needsRender = true;
  }, { capture: true, passive: false });
  // Safari on a Mac sends a pinch as gesture events, not as a wheel
  let g0 = 1;
  gl.addEventListener('gesturestart', (e) => { if (touches.size) return; e.preventDefault(); g0 = 1; });
  gl.addEventListener('gesturechange', (e) => {
    if (touches.size) return; e.preventDefault();
    const v = view(), c = v?.controls; if (!c || !(e.scale > 0)) return;
    c._dollyIn(g0 / e.scale); g0 = e.scale; c.update(); if ('needsRender' in v) v.needsRender = true; if ('autoFit' in v) v.autoFit = false;
  });
  gl.addEventListener('gestureend', (e) => { if (!touches.size) e.preventDefault(); });
}

/** the rows of "Mouse and touch": what each device does, for the way of navigating that is set */
export function gestures(mode = navMode()) {
  const classic = mode === 'classic';
  const select = [
    ['Select', 'click or tap', 'what is under the pointer; a click beside the model clears'],
    ['Add or take off', 'Shift + click, or Cmd / Ctrl + click', ''],
    ['Selection window', classic ? 'hold, then drag · or Shift + drag' : 'drag · on a touch screen: hold, then drag', 'Shift adds, Cmd / Ctrl takes off'],
    ['Then', 'the small bar at the pointer', 'what the open tool group can do with the selection'],
  ];
  const turn = classic ? [
    ['Turn', 'drag · one finger', ''], ['Pan', 'right button drag · Shift + drag · two fingers', ''], ['Zoom', 'wheel · two fingers slide · pinch', ''],
  ] : [
    ['Turn', mode === 'mouse' ? 'right button drag · Alt + drag' : mode === 'trackpad' ? 'two fingers slide · Alt + drag' : 'two fingers slide (trackpad) · right button drag (mouse) · Alt + drag', 'touch screen: one finger'],
    ['Pan', mode === 'mouse' ? 'middle button drag · Shift + right button drag' : 'Shift + two fingers slide · middle button drag', 'touch screen: two fingers'],
    ['Zoom', mode === 'mouse' ? 'wheel' : mode === 'trackpad' ? 'pinch' : 'pinch (trackpad) · wheel (mouse)', 'touch screen: pinch'],
  ];
  return { select, turn };
}
