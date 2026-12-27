// The guide: a tutorial that runs over the real app, tips that come once, and the start card.
// (Ji, 25 Dec 2026: first-time use, progressive disclosure and contextual tips, interactive walkthroughs; discussed in
// slides on 25 and 26 Dec, WeaveAid/workspace-plan/snowman-tutorial-discussion.html.)
//
// This file knows nothing about snowmen. What the tasks, the tips and the cards say, how a task sees that it is done and
// how the app does it for the user stands in workspaces/tutorial.js; here is what draws them and leads through them:
//
//   line    one line at the top of the view (above the play bar on an upright tablet with a panel open): back, the number of the task,
//           on, what to do, leave. On a task that waits for a solver, "Skip the wait" stands in place of "on"
//   ring    a blue ring round the control to use. When its panel is closed, round the button of the rail that opens it
//   tip     a small card beside the thing it is about, with a line to it. Each comes once, also outside the tutorial
//   card    the start card (first visit, later from the More menu) and the last card
//
// Nothing here blocks the app: the layer takes no clicks but on its own buttons, every control works as always, and a task
// is done when the app shows that it is done, whichever way the user got there. While the tutorial runs, only the panel of
// the task is open; the panels and the groups come back as they were when it ends (nothing of it is kept in the browser).
//
// A task (workspaces/tutorial.js): { ws, to, group, sheet, text, touch, enter(how), rings(), done(), said, do(), skip, after(), limit }
//   ws      the workspace it is in          to     the workspace it leads to (then being there is not "elsewhere")
//   group   the group of the Setup panel that is open for it; none: all panels closed.  sheet: false = closed on a phone
//   text    one line, a string or () => string
//   enter   gets the app ready for it (async; how: 'next' or 'back'); returns 'skip' when there is nothing to do in it
//   rings   what to ring: [{ el } | { rect } , with group, round, dash]
//   done    true when the app shows that it is done.  said: what the line says then (a string or () => string)
//   do      the app does the task (the button "on").  skip: { can(), run(), title } instead of it, on a task that waits
//   after   once, when it is done
import { icon } from './icons.js';

const HOLD = 1000, HOLD_SAID = 2300;                                 // how long a finished task stands with its tick (ms); with something to read
const FORCE = 5000;                                                  // "on" goes on by itself after this, if the app could not do the task
const TOP_MIN = 460;                                                 // the line stands at the top when the view is this wide there
const G = 8, PAD = 5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

export function createGuide(api, make) {
  const { M, state, prefs, switchTo, esc, safe } = api;
  const wv = document.getElementById('wv'), stage = document.getElementById('wv-stage'), rail = document.getElementById('wv-rail'), wsBar = document.getElementById('wv-ws');
  const root = document.createElement('div'); root.id = 'wv-guide'; wv.insertBefore(root, document.getElementById('wv-pop'));
  const val = (x) => (typeof x === 'function' ? safe(x, '') : x) || '';
  const S = { on: false, i: -1, phase: 'off', armed: true, how: 'next', seq: 0, until: 0, force: 0, said: '', busy: false };
  let keep = null;                                                   // the panels and groups as they were: { <workspace>: { P, group } }
  const C = make({ ...api, guide: { get on() { return S.on; }, get task() { return S.on ? S.i : -1; }, get phase() { return S.phase; }, seen: () => prefs.get('guide:tips') || [] } });
  const T = C.tasks, N = T.length;

  // ---------------------------------------------------------------------------------------------- the line
  const line = document.createElement('div'); line.className = 'wg-line'; line.hidden = true; line.setAttribute('role', 'group'); line.setAttribute('aria-label', 'Tutorial');
  const chev = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  line.innerHTML = `<button type="button" class="wg-b" data-w="back" title="the task before" aria-label="the task before">${chev('M10 3 5 8l5 5')}</button><span class="wg-no"><span class="lg">Task </span><b></b><span class="lg"> of ${N}</span><span class="sm"> / ${N}</span></span>`
    + `<button type="button" class="wg-b" data-w="next" title="do this task for me and go on" aria-label="do this task for me and go on">${chev('M6 3l5 5-5 5')}</button><span class="wg-tx" aria-live="polite"></span>`
    + `<button type="button" class="wg-skip" data-w="skip" hidden>Skip the wait</button><button type="button" class="wg-x" data-w="leave" title="leave the tutorial; it starts again from the menu at the top right" aria-label="leave the tutorial"><span class="lg">Leave</span><span class="sm">${icon('close', 'sm')}</span></button>`;
  root.append(line);
  const q = (k) => line.querySelector(`[data-w="${k}"]`), no = line.querySelector('.wg-no b'), tx = line.querySelector('.wg-tx');
  let calm = 0;
  line.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-w]'); if (!b) return; b.blur();                         // (Space and Enter belong to the app: the History bar plays with Space)
    if (b.dataset.w === 'leave' && now() < calm) return; calm = now() + 700;                          // the line changes its length under a double click
    ({ back, next, skip, leave: () => leave(true) })[b.dataset.w]?.();
  });
  function paint() {
    line.hidden = !S.on; if (!S.on) return;
    const t = T[S.i], away = S.phase === 'run' && elsewhere(t), ok = S.phase === 'ok';
    const text = away ? `This task is in ${api.name(t.ws)}.` : ok ? S.said || val(t.text) : (api.coarse() && t.touch ? val(t.touch) : val(t.text));
    const html = (ok ? `<svg class="wg-ok" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : '') + esc(text);
    if (tx.dataset.h !== html) { tx.dataset.h = html; tx.innerHTML = html; }
    const nr = String(S.i + 1); if (no.textContent !== nr) no.textContent = nr;
    line.classList.toggle('ok', ok);
    q('back').disabled = S.i === 0; const waits = !!t.skip && !away && S.armed;
    q('next').hidden = waits; q('next').disabled = S.phase === 'enter';
    q('skip').hidden = !waits || ok; q('skip').disabled = S.phase !== 'run' || S.busy || !safe(() => t.skip.can(), true); q('skip').title = val(t.skip?.title);
  }

  // ---------------------------------------------------------------------------------------------- the tasks
  const elsewhere = (t) => state.ws !== t.ws && state.ws !== t.to;
  /** the tutorial takes a workspace's panels over: as they are now is what comes back at the end */
  function guard(m) {
    if (!m || !keep || keep[m.id]) return;
    keep[m.id] = { P: JSON.parse(JSON.stringify(m.panels.P)), group: state.group[m.id] };
    m.panels.save = () => {}; m.host.dataset.guide = '1';
  }
  function release() {
    if (!keep) return; const k = keep; keep = null;
    for (const [id, was] of Object.entries(k)) {
      const m = M[id]; if (!m) continue; delete m.panels.save; delete m.host.dataset.guide;
      for (const p of m.panels.ids) if (was.P[p]) m.panels.P[p] = was.P[p];
      m.panels.sheet = null; safe(() => m.setGroup(was.group)); m.panels.changed();
    }
    safe(() => C.end?.());
  }
  function panelsFor(t) {
    const m = M[t.ws]; if (!m || !m.ready) return; guard(m);
    const P = m.panels, want = !!t.group && !(t.sheet === false && P.phone());
    if (t.group && state.group[m.id] !== t.group) m.setGroup(t.group);
    for (const p of P.ids) if (!(want && p === 'setup') && P.visible(p)) P.close(p);
    if (want && (!P.visible('setup') || P.P.setup.collapsed)) P.open('setup');
  }
  async function enter(i, how) {
    const t = T[i], n = ++S.seq; Object.assign(S, { i, how, phase: 'enter', force: 0, said: '', busy: false }); ringList = []; paint();
    try {
      if (state.ws !== t.ws) await switchTo(t.ws);
      await api.until(() => M[t.ws] && M[t.ws].ready && !M[t.ws].busy, 40000); if (n !== S.seq) return;
      panelsFor(t);
      const r = await (t.enter ? t.enter(how) : null); if (n !== S.seq || !S.on) return;
      if (r === 'skip') return void (how === 'back' && i > 0 ? enter(i - 1, how) : step());
    } catch (e) { console.error('guide:', e); if (n !== S.seq || !S.on) return; }
    S.phase = 'run'; S.armed = how === 'next' || !safe(() => t.done(), false); paint();             // gone back to: what is done there counts only once it is undone
  }
  const step = () => (S.i + 1 < N ? enter(S.i + 1, 'next') : finish());
  function ok() {
    const t = T[S.i]; S.said = S.said || val(t.said); S.phase = 'ok'; ringList = []; safe(() => t.after?.());
    S.until = now() + (S.said ? HOLD_SAID : HOLD); paint();
  }
  function next() {
    const t = T[S.i]; if (!S.on || S.phase === 'enter') return;
    if (S.phase === 'run' && elsewhere(t)) return void switchTo(t.ws);                                // first back to where the task is
    if (S.phase === 'ok' || !S.armed || S.force) { if (S.phase !== 'ok') safe(() => t.after?.()); return void step(); }
    S.force = now() + (t.limit || FORCE); Promise.resolve(safe(() => t.do())).catch((e) => console.error('guide:', e));
  }
  function back() { if (S.on && S.i > 0) enter(S.i - 1, 'back'); }
  async function skip() {
    const t = T[S.i], n = S.seq; if (!S.on || S.phase !== 'run' || S.busy || !t.skip) return; S.busy = true; paint();
    let r = null; try { r = await t.skip.run(); } catch (e) { console.error('guide:', e); r = 'next'; }
    if (n !== S.seq || !S.on) return; S.busy = false;
    if (r === 'next') { safe(() => t.after?.()); step(); } else if (typeof r === 'string' && r) S.said = r;
  }
  async function start() {
    closeCard(); closeTip(); release(); prefs.set('guide:tips', []); keep = {}; S.on = true; S.i = 0; S.phase = 'enter'; paint(); wake();
    await C.begin?.(); if (S.on) enter(0, 'next');
  }
  function stop() { S.on = false; S.seq++; S.phase = 'off'; S.i = -1; ringList = []; paint(); }
  function leave(say = false) { if (!S.on) return; stop(); closeTip(); release(); prefs.set('guide:seen', 1); if (say) api.toast('The tutorial starts again from the ⋯ menu, top right.', 5000); }
  function finish() { stop(); prefs.set('guide:seen', 1); showCard('end'); }

  // ---------------------------------------------------------------------------------------------- where things are
  const box = (r, o) => ({ l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top });
  const shown = (e) => { if (!e || !e.isConnected || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' ? r : null; };
  const hits = (a, b, g = 0) => a.l < b.r + g && a.r > b.l - g && a.t < b.b + g && a.b > b.t - g;
  /** the free part of the view, and what floats on it, in the pixels of this layer */
  function field() {
    const o = root.getBoundingClientRect(), s = box(stage.getBoundingClientRect(), o), m = M[state.ws], up = m && m.ready ? m : null;
    const I = (up && up.panels.inset) || { l: 0, r: 0, b: 0 }, f = { l: s.l + I.l, r: s.r - I.r, t: s.t + (stage.dataset.status === 'strip' ? 24 : 0), b: s.b - I.b };
    const get = (e) => { const r = shown(e); return r ? box(r, o) : null; };
    const nav = up ? get(up.$('nav')) : null, vb = up ? get(up.vb) : null, bar = up ? get(up.pill || up.$('history')) : null;
    const banner = up ? [...up.root.querySelectorAll('.wv-banner:not([hidden])')].map(get).filter(Boolean) : [];
    // floating panels, too: the docked ones are in the inset already
    const panels = up ? up.panels.ids.filter((id) => up.panels.visible(id) && up.panels.P[id].mode === 'float').map((id) => get(up.panels.defs[id].el)).filter(Boolean) : [];
    return { o, s, f, nav, vb, bar, banner, panels, phone: state.form.startsWith('phone') };
  }
  const put = (e, x, y) => { const k = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; if (e.style.transform !== k) e.style.transform = k; };
  const setW = (e, w) => { const k = Math.round(w) + 'px'; if (e.style.maxWidth !== k) e.style.maxWidth = k; };

  /** the line: at the top, in the middle of the window, between the panels and the navigation cube; where that leaves too
   *  little (an upright tablet with a panel), above the play bar. On an upright phone it takes the whole width at the top, over
   *  the navigation cube, which is hidden while the tutorial runs (workspace.css): below, it would lie on the model */
  function placeLine(F) {
    const lo = F.f.l + G, hi = Math.min(F.f.r, F.nav ? F.nav.l : F.f.r) - G, top = hi - lo >= TOP_MIN;
    if (state.form === 'phone-p') { setW(line, F.s.r - F.s.l - 12); put(line, F.s.l + 6, F.f.t + 4); }
    else if (top) {
      setW(line, hi - lo); const w = line.offsetWidth, h = line.offsetHeight, x = clamp((F.s.l + F.s.r) / 2 - w / 2, lo, Math.max(lo, hi - w));
      let y = F.f.t + 10; for (const b of F.banner) if (hits({ l: x, r: x + w, t: y, b: y + h }, b, 4)) y = b.b + G;
      put(line, x, y);
    } else {
      const l = F.s.l + (F.phone ? 6 : 10), r = F.s.r - (F.phone ? 6 : 10), left = Math.max(l, F.s.l + (parseFloat(getComputedStyle(wv).getPropertyValue('--wv-rail-w')) || 58) + 16);
      setW(line, r - left); const w = line.offsetWidth, h = line.offsetHeight, foot = F.bar ? F.bar.t : F.f.b;
      put(line, clamp((left + r) / 2 - w / 2, left, Math.max(left, r - w)), Math.max(F.f.t + 4, foot - h - G));
    }
  }

  // ---------------------------------------------------------------------------------------------- the rings
  let ringList = [], ringed = []; const pool = [];                   // ringed: where they are drawn
  function readRings() {
    if (!S.on || S.phase !== 'run') { ringList = []; return; }
    const t = T[S.i];
    if (elsewhere(t)) { ringList = [{ el: wsBar.querySelector(`[data-ws="${t.ws}"]`) }]; return; }
    ringList = (safe(() => t.rings?.()) || []).filter(Boolean).map((r) => {
      if (r.rect || shown(r.el)) { if (r.el) intoView(r.el); return r; }
      const g = r.group || t.group, b = g ? rail.querySelector(`[data-g="${g}"]`) : null; if (b) intoView(b); return b ? { el: b } : null;   // its panel is closed: the button that opens it
    }).filter(Boolean);
  }
  const looked = new WeakSet();
  /** once for a control: it may lie outside the part of its panel (or of the rail) that shows */
  function intoView(e) { if (looked.has(e)) return; looked.add(e); const p = e.closest('.side-body, .body, #wv-rail'); if (!p) return; const a = e.getBoundingClientRect(), b = p.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom || a.left < b.left || a.right > b.right) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function placeRings(F) {
    ringed = [];
    ringList.forEach((r, k) => {
      let e = pool[k]; if (!e) { e = pool[k] = document.createElement('div'); e.className = 'wg-ring'; root.prepend(e); }
      const b = r.rect ? safe(r.rect) : (() => { const c = shown(r.el); return c ? box(c, F.o) : null; })();
      e.hidden = !b; if (!b) return; const p = r.pad ?? PAD;
      const l = Math.max(b.l - p, 1), t = Math.max(b.t - p, 1), w = Math.min(b.r + p, F.o.width - 1) - l, h = Math.min(b.b + p, F.o.height - 1) - t;
      put(e, l, t); ringed.push({ l, t, r: l + w, b: t + h, dash: r.dash }); const s = e.style, W = Math.round(w) + 'px', H = Math.round(h) + 'px'; if (s.width !== W) s.width = W; if (s.height !== H) s.height = H;
      e.classList.toggle('round', !!r.round); e.classList.toggle('dash', !!r.dash);
    });
    for (let k = ringList.length; k < pool.length; k++) pool[k].hidden = true;
  }

  // ---------------------------------------------------------------------------------------------- the tips
  let tip = null;                                                    // { def, el, at, svg, key }
  function showTip(def, at) {
    closeTip(); const el = document.createElement('div'); el.className = 'wg-tip'; el.setAttribute('role', 'note');
    el.innerHTML = `<div>${val(def.html)}</div><button type="button" class="wg-close" aria-label="close the tip" title="close">${icon('close', 'sm')}</button>`;
    el.querySelector('button').addEventListener('click', closeTip);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'wg-ln'); svg.innerHTML = '<path class="u"/><path/><circle r="3.4"/>';
    root.prepend(svg); root.append(el); tip = { def, el, at, svg, key: '' };
    prefs.set('guide:tips', [...new Set([...(prefs.get('guide:tips') || []), def.id])]); wake();
  }
  function closeTip() { if (!tip) return; tip.el.remove(); tip.svg.remove(); tip = null; }
  function readTips() {
    if (tip && (state.ws !== tip.def.ws || !safe(() => tip.def.stays(), false))) closeTip();
    if (tip && tip.wh && ringed.some((r) => !r.dash && hits(r, { l: tip.xy.x, t: tip.xy.y, r: tip.xy.x + tip.wh[0], b: tip.xy.y + tip.wh[1] }))) closeTip();   // it lies on the control to use
    if (tip || card || (S.on && S.phase === 'enter')) return;                                       // one at a time
    const m = M[state.ws]; if (!m || !m.ready || m.busy) return;
    const seen = prefs.get('guide:tips') || []; if (seen.length >= C.tips.length) return;
    for (const d of C.tips) { if (d.ws !== state.ws || seen.includes(d.id)) continue; const at = safe(() => d.when()); if (typeof at === 'function') { showTip(d, at); return; } }
  }
  /** beside its thing: the place that covers the model, the bars and the line least; it stays there while the view turns */
  function placeTip(F, L) {
    const p = safe(tip.at); if (!p) { tip.svg.style.visibility = 'hidden'; if (tip.xy) return; }
    const P = p ? { x: p.x - F.o.left, y: p.y - F.o.top } : { x: (F.f.l + F.f.r) / 2, y: (F.f.t + F.f.b) / 2 };
    const key = `${F.o.width}x${F.o.height}:${Math.round(F.f.l)}:${Math.round(F.f.r)}:${Math.round(F.f.b)}:${L ? Math.round(L.t) + ',' + Math.round(L.l) : ''}:${F.bar ? Math.round(F.bar.t) : ''}`;
    if (tip.key !== key) {
      tip.key = key; setW(tip.el, state.form === 'phone-p' ? F.s.r - F.s.l - 12 : F.phone ? 250 : 290);
      const w = tip.el.offsetWidth, h = tip.el.offsetHeight; let best = null;
      if (state.form === 'phone-p') {                                             // above the play bar; when its thing is there, under the line
        best = { x: (F.s.l + F.s.r - w) / 2, y: (F.bar ? F.bar.t : F.f.b) - h - G };
        if (p && P.y > best.y - 24 && P.y < best.y + h + 10) best.y = (L ? L.b : F.f.t) + G;
      }
      else {
        const body = safe(() => C.shape(state.ws)), B = body ? box(body, F.o) : null, no = [F.nav, F.vb, F.bar, L, ...F.banner, ...F.panels].filter(Boolean);
        const over = (r, b) => Math.max(0, Math.min(r.r, b.r) - Math.max(r.l, b.l)) * Math.max(0, Math.min(r.b, b.b) - Math.max(r.t, b.t));
        const xs = [P.x + 70, P.x - 70 - w, P.x - w / 2, ...(B ? [B.r + 24, B.l - 24 - w] : [])], ys = [P.y - h - 60, P.y - h / 2, P.y + 60, P.y - h - 120];
        for (const x0 of xs) for (const y0 of ys) {
          const x = clamp(x0, F.f.l + G, Math.max(F.f.l + G, F.f.r - w - G)), foot = F.bar && x < F.bar.r && x + w > F.bar.l ? Math.min(F.bar.t, F.f.b) : F.f.b, y = clamp(y0, F.f.t + G, Math.max(F.f.t + G, foot - h - G)), r = { l: x, t: y, r: x + w, b: y + h };
          let c = Math.hypot(x + w / 2 - P.x, y + h / 2 - P.y) * 0.4; for (const b of no) c += 9 * over(r, b) / 60; if (B) c += over(r, B) / 60;
          if (hits(r, { l: P.x, r: P.x, t: P.y, b: P.y }, 14)) c += 4000;
          if (!best || c < best.c) best = { c, x, y };
        }
      }
      tip.xy = best; put(tip.el, best.x, best.y); tip.wh = [w, h];
    }
    const { x, y } = tip.xy, [w, h] = tip.wh, sx = clamp(P.x, x + 14, x + w - 14), sy = clamp(P.y, y, y + h), inside = P.x > x - 6 && P.x < x + w + 6 && P.y > y - 6 && P.y < y + h + 6;
    const ex = P.x < x || P.x > x + w ? clamp(P.x, x, x + w) : sx, ey = P.x < x || P.x > x + w ? clamp(P.y, y + 12, y + h - 12) : sy;
    tip.svg.style.visibility = p && !inside && hits({ l: P.x, r: P.x, t: P.y, b: P.y }, F.s) ? '' : 'hidden';
    const d = `M${ex.toFixed(1)} ${ey.toFixed(1)}L${P.x.toFixed(1)} ${P.y.toFixed(1)}`, [u, a, c] = tip.svg.children; if (a.getAttribute('d') !== d) { a.setAttribute('d', d); u.setAttribute('d', d); c.setAttribute('cx', P.x.toFixed(1)); c.setAttribute('cy', P.y.toFixed(1)); }
  }

  // ---------------------------------------------------------------------------------------------- the cards
  let card = null;                                                   // { id, el }
  function showCard(id, more = {}) {
    closeCard(true); const c = C.cards[id](more), el = document.createElement('div'); el.className = 'wg-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', c.title);
    el.innerHTML = `<h2>${esc(c.title)}</h2>${c.text.map((t) => `<p>${esc(t)}</p>`).join('')}<div class="wg-bt">${c.buttons.map((b, i) => `<button type="button" class="wv-btn${i ? '' : ' primary'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`
      + (id === 'end' ? `<button type="button" class="wg-close" data-x aria-label="close" title="close">${icon('close', 'sm')}</button>` : '');
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-x]')) return closeCard();
      const b = e.target.closest('button[data-i]'); if (!b) return; const act = c.buttons[+b.dataset.i].run; if (act === 'start') return void start();
      if (act) safe(act); else where(); closeCard();                               // the act first: opening a file needs the click itself
    });
    root.append(el); card = { id, el, ws: state.ws, first: !more.menu }; wake();
  }
  /** the first visit without the tutorial: where it is */
  const where = () => { if (card && card.id === 'start' && card.first) api.toast('The tutorial is in the ⋯ menu, top right.', 5000); };
  function closeCard(quiet = false) { if (!card) return; card.el.remove(); card = null; if (!quiet) { release(); prefs.set('guide:seen', 1); } }
  function placeCard(F) {
    const e = card.el; setW(e, Math.min(320, F.s.r - F.s.l - 16)); const w = e.offsetWidth, h = e.offsetHeight; let x, y;
    if (state.form === 'phone-p') { x = (F.s.l + F.s.r - w) / 2; y = (F.bar ? F.bar.t : F.f.b) - h - 10; }
    else { x = Math.min(F.f.r - w - (F.phone ? 10 : 108), F.o.width * 0.925 - w); y = clamp(F.o.height * 0.605 - h / 2, F.f.t + G, Math.max(F.f.t + G, (F.bar && F.bar.r > x ? F.bar.t : F.f.b) - h - G)); if (F.phone) { x = F.s.r - w - 10; }
      const body = F.phone ? null : safe(() => C.shape(state.ws)), B = body && box(body, F.o), foot = (F.bar && F.bar.r > x ? F.bar.t : F.f.b) - h - 2 * G;   // a narrow window: lower, off the model
      if (B && hits({ l: x, r: x + w, t: y, b: y + h }, B) && foot > y) y = foot; }
    put(e, Math.max(F.s.l + G, x), Math.max(F.s.t + 4, y));
  }

  // ---------------------------------------------------------------------------------------------- the clock
  let raf = 0;
  function frame() {
    raf = 0; const live = S.on || tip || card; if (!live) return;
    const F = field();
    if (S.on) { placeLine(F); } placeRings(F);
    const lr = S.on ? shown(line) : null; if (tip) placeTip(F, lr ? box(lr, F.o) : null); if (card) placeCard(F);
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  function beat() {
    if (S.on && S.phase !== 'enter') {
      const t = T[S.i];
      if (S.phase === 'ok') { if (now() > S.until) step(); }
      else if (C.valid && !safe(() => C.valid(S.i), true)) { leave(true); }                          // something else was opened: the tutorial is over
      else {
        safe(() => t.beat?.());
        const done = safe(() => t.done(), false);
        if (!S.armed) { if (!done && !elsewhere(t)) S.armed = true; } else if (done) ok(); else if (S.force && now() > S.force) { safe(() => t.after?.()); step(); }
      }
      if (S.on) { readRings(); paint(); }
    } else if (!S.on) { if (pool.some((e) => !e.hidden)) { ringList = []; placeRings({ o: { width: 0, height: 0, left: 0, top: 0 } }); } }
    if (card && (state.ws !== card.ws || (card.id === 'start' && card.first && safe(() => C.touched(), false)))) closeCard();
    readTips(); if (S.on || tip || card) wake();
  }
  setInterval(beat, 125);
  addEventListener('keydown', (e) => { if (e.key !== 'Escape' || document.querySelector('#wv-pop .wv-menu, #wv-pop .wv-dlg')) return; if (card) { where(); closeCard(); } else if (tip) closeTip(); });

  return {
    start, leave, next, back, skip, state: S, tasks: T, content: C,
    /** the start card: the first visit, or from the More menu (then it says what it takes the place of) */
    open: () => { if (S.on) return; closeTip(); showCard('start', { menu: true }); },
    first: () => { if (!prefs.get('guide:seen')) showCard('start'); },
    /** somebody else goes to work in the page (agent/connect.js: Claude): the card does not stand in the way */
    aside: () => { if (card) closeCard(); },
    get card() { return card && card.id; }, get tip() { return tip && tip.def.id; },
  };
}
