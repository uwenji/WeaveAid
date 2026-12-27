// Model · Edit · Move pair: the card in the Edit panel and what it shows on the view.
// Drawn for Ji on 24 Dec (WeaveAid/workspace-plan/move-pair-panel-draft.html), approved the same day. One tool, both ways:
//   suggested   moves that make neither the twist nor the winding worse, one at a time: Skip, Accept
//   by hand     a click on a singular site rings the sites it can step with; a click on one of those shows the row
// One site alone (Ji, 25 Dec: "please add it"): suggested after the pairs, and by hand with a click on a dot beside the
// site. It leaves a new 5 and a new 7 at the end of its row, so the card has a line for the singular sites.
// The search is in model-move.js, off the page's thread. Nothing changes before Accept, and Accept is one step of Undo.
import * as THREE from 'three';
import { valenceHex } from '../model/js/colormap.js';
import { lost } from '../shared/gpu.js';
import { nearestSite } from '../model/js/latedit.js';
import { icon } from '../shell/icons.js';
import { engine, pack, packCarrier, shown, takeOver } from './model-move.js';

const HOW = '<p>Singular sites step one edge on: a row of edges flips. A pair goes together. One alone leaves a new 5 and 7 at the end of its row.</p><p><b>twist</b> only 1 in 20 lath segments twists more.<br><b>winding</b> knots where a lath crosses itself.</p><p>In a suggestion neither gets worse.</p>';
const touch = () => matchMedia('(pointer: coarse)').matches;

export function movePair(m) {
  const S = () => m.WS.app.S, view = () => m.WS.app.view, on = () => !!m.WS.app && S().tool === 'pair';
  const st = { id: 0, sig: '', why: '', now: null, list: [], done: false, i: 0, a: -1, partners: null, steps: [], b: -1, rows: null, j: 0 }, bases = new WeakMap();
  let send = null, carrier = null, drawn = '', quiet = false, was = false;

  // ---------------------------------------------------------------- the card
  const card = document.createElement('div'); card.className = 'wv-mp wv-d';
  card.innerHTML = `<div class="hd"><span class="nm"></span><button type="button" class="info" data-tip="tip-pair" aria-label="how a pair moves">i</button><template id="tip-pair">${HOW}</template><span class="n mono"></span><button type="button" class="x" data-b="x" title="back to the suggestions" aria-label="back to the suggestions">${icon('close', 'sm')}</button></div>`
    + ['twist', 'winding', 'singular'].map(k => `<div class="nr" data-k="${k}"><span>${k}</span><span class="a mono"></span><span class="r"></span><span class="z mono"></span><span class="c mono"></span></div>`).join('')
    + `<div class="bt"><button type="button" class="btn u" data-b="undo" title="take back the last edit" aria-label="Undo">${icon('undo', 'sm')}</button><button type="button" class="btn" data-b="next"></button><button type="button" class="btn go" data-b="ok">Accept</button></div>`;
  const q = (s) => card.querySelector(s);
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b && !b.disabled) act(b.dataset.b); });

  /** the move in hand: the row picked, or the suggestion in front */
  const move = () => (!on() ? null : st.b >= 0 ? (st.rows && st.rows[st.j]) || null : st.a >= 0 ? null : st.list[st.i] || null);
  const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function fill() {
    const mv = move(), hand = st.a >= 0, F = S().frozen, now = st.now && { ...shown(st.now), singular: st.now.sing }, then = mv && { ...shown(mv), singular: st.now.sing + mv.sing }, alone = mv && mv.one, v = F ? F.valence : [], rows = st.rows ? st.rows.length : 0, n = st.list.length;
    put(q('.nm'), !hand ? (alone ? `suggested · ${v[mv.from[0]]} alone` : 'suggested') : st.b >= 0 ? `by hand · ${v[st.a]} ${st.steps.includes(st.b) ? 'alone' : 'and ' + v[st.b]}` : `by hand · ${v[st.a]}`);
    q('.info').hidden = hand; q('.x').hidden = !hand;
    put(q('.n'), hand ? (rows > 1 ? `${st.j + 1} / ${rows}` : st.rows && !rows ? 'none' : '') : n ? `${st.i + 1} / ${n}${st.done ? '' : ' …'}` : st.done ? 'none' : '…');
    for (const [k, f, bare] of [['twist', x => x.toFixed(1) + '°', x => x.toFixed(1)], ['winding', x => x + ' %', x => String(x)], ['singular', x => String(x), x => String(x)]]) {
      const el = q(`[data-k="${k}"]`), one = !hand && !mv, d = then ? then[k] - now[k] : 0, c = el.lastElementChild;
      put(el.children[1], one || !now ? '' : f(now[k])); put(el.children[2], one ? '' : '→'); put(el.children[3], one ? (now ? f(now[k]) : '—') : then ? f(then[k]) : '—');
      put(c, !then ? '' : Math.abs(d) < 0.05 ? '=' : `${d < 0 ? '▼' : '▲'} ${bare(Math.abs(d))}`); c.className = 'c mono' + (!then || Math.abs(d) < 0.05 ? '' : d < 0 ? ' ok' : ' warn');
    }
    const next = q('[data-b="next"]'); put(next, hand ? 'Other row' : 'Skip'); next.disabled = hand ? rows < 2 : n < 2; next.title = hand ? st.steps.includes(st.b) ? 'another row for the same step: the new 5 and 7 lie elsewhere' : 'another row between the same two sites' : 'the next suggestion';
    q('[data-b="ok"]').disabled = !mv; q('[data-b="undo"]').disabled = !S().undo.length;
  }
  function hint() {
    if (!on() || quiet) return; const t = touch(), click = t ? 'tap' : 'click', end = t ? '' : ' · Esc ends';
    if (st.why) { m.WS.app.setStatus(st.why === 'thin' ? 'move pair: the lattice runs into itself at a thin part · set a smaller edge a' : 'move pair: not on a one-sided surface'); return; }
    m.WS.app.setStatus(st.a < 0 ? `move pair: ${st.list.length || !st.done ? 'accept, or ' : ''}${click} a 5 or a 7${end}`
      : st.b >= 0 ? `move pair: ${st.rows && !st.rows.length ? 'no row holds there · ' : 'accept, or '}${click} another ring or dot${end}` : !st.partners ? `move pair: ${click} a ring${end}` : !st.partners.length && !st.steps.length ? `move pair: this site cannot step · ${click} another one${end}`
        : `move pair: ${click} ${[st.partners.length ? 'a ringed 5 or 7' : '', st.steps.length ? 'a dot to move this one alone' : ''].filter(Boolean).join(', or ')}${end}`);
  }
  const show = () => { fill(); draw(); hint(); };

  // ---------------------------------------------------------------- what the buttons, the clicks and Esc do
  const leave = () => { st.a = -1; st.b = -1; st.partners = null; st.steps = []; st.rows = null; st.j = 0; };
  function act(b) {
    quiet = false;
    if (b === 'x') leave();
    else if (b === 'next') { if (st.a >= 0) st.j = (st.j + 1) % st.rows.length; else { st.i = (st.i + 1) % st.list.length; } }
    else if (b === 'undo') { quiet = true; m.WS.app.api.undoEdit(); return; }
    else if (b === 'ok') {
      const mv = move(), F = S().frozen; if (!mv || !F || st.sig !== sign()) return;
      const x = shown(st.now), y = shown(mv), v = F.valence, s = mv.from.map(i => v[i]).filter(k => k !== 6), w = mv.one ? `a ${s[0]} alone` : s.length > 1 ? s.join(' and ') : `one ${s[0]}`; quiet = true;
      m.WS.app.api.edit((c, G) => { takeOver(G, mv.take); return { ok: true, msg: `moved ${w} · twist ${x.twist.toFixed(1)} → ${y.twist.toFixed(1)}° · winding ${x.winding} → ${y.winding} %${mv.one && mv.sing ? ` · +${mv.sing} singular` : ''}` }; });
      return;
    }
    show();
  }
  /** where the pointer went up, for the click that follows it. A dot is looked for on the screen, not where the click meets
   *  the lattice: with the surface hidden that is often a lath on the far side, seen through a hole. */
  let tap = null, heard = null;
  function listen() {
    const c = view().canvas; if (c === heard) return; heard = c;
    c.addEventListener('pointerup', (e) => { tap = [e.clientX, e.clientY, e.pointerType === 'touch' ? 22 : 12]; setTimeout(() => { tap = null; }); }, true);
  }
  /** the dot or the singular site nearest to the pointer, of those that face the viewer; -1 when none is near enough */
  function onScreen(F, [px, py, near], sing) {
    const v = view(), r = v.canvas.getBoundingClientRect(), eye = v.camera.position, q = new THREE.Vector3();
    const at = (i) => { q.set(...v.site(F, i, 0)).project(v.camera); return [(q.x + 1) / 2 * r.width + r.left, (1 - q.y) / 2 * r.height + r.top]; };
    const faces = (i) => { const p = v.site(F, i, 0), n = v.siteNormal(F, i), s = v.sideSign; return ((eye.x - p[0]) * n[0] + (eye.y - p[1]) * n[1] + (eye.z - p[2]) * n[2]) * s > 0; };
    const o = at(st.a), gap = Math.min(...st.steps.map(i => { const p = at(i); return Math.hypot(p[0] - o[0], p[1] - o[1]); }));
    let best = -1, bd = Math.max(near, gap / 2);
    for (let i = 0; i < F.valence.length; i++) { if (!(st.steps.includes(i) || sing(i)) || !faces(i)) continue; const p = at(i), d = Math.hypot(p[0] - px, p[1] - py); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const hooks = {
    /** a click on the lattice: a ringed site makes the pair, a dot takes the site in hand there alone, any other singular
     *  site starts again */
    pick(site, x, y, z) {
      const F = S().frozen, sing = (i) => F.interior[i] === 1 && F.valence[i] !== 6, i = site >= 0 && sing(site) ? site : nearestSite(F, x, y, z, sing, 1.5 * S().a);
      quiet = false; if (st.why) { hint(); return false; }
      const n = !st.steps.length ? -1 : tap ? onScreen(F, tap, sing) : nearestSite(F, x, y, z, (j) => F.interior[j] === 1, 0.6 * S().a);   // the site under the pointer, singular or not
      if (st.a >= 0 && st.steps.includes(n)) { st.b = n; st.rows = null; st.j = 0; send?.({ id: st.id, rows: [st.a, n] }); show(); return true; }
      if (i < 0) { m.WS.app.setStatus('move pair: no 5 or 7 there'); return false; }
      if (st.a >= 0 && st.partners && st.partners.includes(i)) { st.b = i; st.rows = null; st.j = 0; send?.({ id: st.id, rows: [st.a, i] }); }
      else { leave(); st.a = i; send?.({ id: st.id, hand: i }); }
      show(); return true;
    },
    /** Esc: first back from by hand to the suggestions, then out of the tool */
    back() { if (st.a < 0) return false; quiet = false; leave(); show(); return true; },
    sync,
  };

  // ---------------------------------------------------------------- the search
  const sign = () => { const F = S().frozen, o = S().smooth; return F ? [ids(F.tris), ids(F.P0), o.sweeps, o.mu, o.holdRim, o.holdSing].join('|') : ''; };
  const seen = new WeakMap(); let count = 0; const ids = (x) => { if (!seen.has(x)) seen.set(x, ++count); return seen.get(x); };
  function open() {
    if (send) return;
    const page = () => { const e = engine((r) => got(r)); send = (d) => e(d); };
    try {
      const w = new Worker(new URL('./model-move-worker.js', import.meta.url), { type: 'module' }); send = (d) => w.postMessage(d); w.onmessage = (e) => got(e.data);
      w.onerror = (e) => { console.warn('move pair: no worker, the search runs in the page', e.message || ''); w.terminate(); page(); carrier = null; st.sig = ''; sync(); };
    } catch (e) { page(); }
  }
  function got(r) {
    if (r.error) { st.done = true; m.WS.app.setStatus('move pair error: ' + r.error); fill(); return; }
    if (r.id !== st.id || !on()) return;
    if (r.now !== undefined) {
      st.now = r.now; st.done = r.done; if (r.why !== undefined) st.why = r.why; const F = S().frozen, k = keyOf(); if (r.now && F && !(bases.get(F) || {})[k]) bases.set(F, { ...bases.get(F), [k]: r.now });
      merge(r.list);
    } else if (r.hand !== undefined) { if (r.hand !== st.a) return; st.partners = r.to; st.steps = r.steps; }
    else if (r.rows) { if (r.rows[0] !== st.a || r.rows[1] !== st.b) return; st.rows = r.list; }
    show();
  }
  /** the list as it grows: the suggestion in front stays in front and keeps its number, the others follow in the order they
   *  came. Only one that beats it in both numbers takes its place. */
  function merge(list) {
    const old = st.list[st.i], order = st.list.map(x => x.key), at = (x) => { const i = order.indexOf(x.key); return i < 0 ? order.length : i; };
    st.list = list.map((x, i) => [x, i]).sort((p, q) => at(p[0]) - at(q[0]) || p[1] - q[1]).map(x => x[0]);
    let i = old ? st.list.findIndex(x => x.key === old.key) : 0; if (i < 0) i = st.list.findIndex(x => x.twist <= old.twist && x.winding <= old.winding); st.i = Math.max(0, i);
  }
  /** the evenness suggestions are held against is that of the lattice when the tool first saw it with this smoothing, not that
   *  of the last move: a few in a row do not wear it away */
  const keyOf = () => { const o = S().smooth; return [o.sweeps, o.mu, o.holdRim, o.holdSing].join('|'); };
  function start() {
    const s = S(), F = s.frozen, o = s.smooth; open();
    if (carrier !== s.carrier) { carrier = s.carrier; send({ carrier: packCarrier(carrier) }); }
    leave(); Object.assign(st, { id: st.id + 1, sig: sign(), why: '', list: [], done: false, i: 0 });
    send({ start: st.id, D: pack(F), o: { sweeps: o.sweeps, mu: o.mu, holdRim: o.holdRim, holdSing: o.holdSing }, base: (bases.get(F) || {})[keyOf()] || null });
  }
  /** called whenever the frozen lattice or the tool may have changed (app.js · syncFrozenUI) and by the shell's clock */
  function sync() {
    if (!m.WS.app) return; const s = S(); if (s.pair !== hooks) s.pair = hooks;
    if (s.tool === 'pair' && m.group && m.group.id !== 'edit') { m.WS.app.api.setTool(null); return; }   // another tool group came to the front
    const is = on() && !!s.frozen; m.appEl.classList.toggle('wv-pair', is); if (is) listen();
    if (m.panels && is !== was) { m.panels.low = is ? 313 : 0; if (m.panels.phone()) m.panels.layout(); }   // the card is short: an upright phone shows more of the lattice above it
    if (is) { if (st.sig !== sign()) { start(); fill(); } if (!was) { quiet = false; queueMicrotask(hint); } fill(); draw(); }
    else if (was) { st.sig = ''; st.now = null; leave(); send?.({ stop: true }); draw(); }
    was = is;
  }

  // ---------------------------------------------------------------- on the view
  /** the row tinted in the accent with an ink outline, faint where the lattice hides it; the two sites ringed, an arrow to
   *  where each one goes; by hand the sites it can step with ringed in the accent, the others stepped back */
  function draw() {
    const v = view(), s = S(), F = s.frozen, is = on() && !!F, mv = move(), sg = v.layers.singular, k = !is ? '' : [st.sig, mv ? mv.key : '', st.a, st.b, (st.partners || []).join('.'), st.steps.join('.'), v.dark, lost.times, v.sideSign, sg ? sg.uuid : ''].join('|');
    if (k === drawn) return; drawn = k;
    v.visible.pair = true; v._setLayer('pair', null);
    const mine = new Set(is ? [...(mv ? mv.from : []), ...(st.a >= 0 ? [st.a] : []), ...(st.b >= 0 ? [st.b] : []), ...(st.partners || [])] : []);
    if (sg) for (const c of sg.children) c.material.opacity = is && (mv || st.a >= 0) && !mine.has(c.userData.peak) ? 0.4 : 1;
    if (!is || (!mv && st.a < 0)) return;
    const a = s.a, h = s.carrier.h, g = new THREE.Group(), lift = Math.max(0.17 * a, 1.3 * h), at = (i, up) => v.site(F, i, up), nrm = (i) => v.siteNormal(F, i).map(x => x * v.sideSign), size = Math.max(1.9 * h, 0.3 * a);
    const both = (geo, colour, near, far, order) => { for (const [o, test] of [[far, false], [near, true]]) { const x = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: o, depthTest: test, depthWrite: false, side: THREE.DoubleSide })); x.renderOrder = order; g.add(x); } };
    const geo = (list) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(list), 3)); return b; };
    /** a flat strip between two points on the surface, u and w its ends along the way (0 … 1), hw half its width */
    const strip = (p, r, n, u, w, hw, hw1 = hw) => { const t = r.map((x, d) => x - p[d]), z = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], l = Math.hypot(...z) || 1, c = (f, e) => p.map((x, d) => x + t[d] * f + z[d] / l * e), A = c(u, -hw), B = c(u, hw), C = c(w, -hw1), D = c(w, hw1); return [...A, ...B, ...C, ...B, ...D, ...C]; };
    if (mv) {
      const T = F.tris, tri = [], edge = new Map(); for (const t of mv.tris) for (let j = 0; j < 3; j++) { const i = T[3 * t + j], n = T[3 * t + (j + 1) % 3], e = i < n ? i + '.' + n : n + '.' + i; tri.push(...at(i, lift)); edge.set(e, edge.has(e) ? null : [i, n]); }
      both(geo(tri), v.colAccent, 0.5, 0.16, 4);
      const rim = []; for (const e of edge.values()) if (e) rim.push(...strip(at(e[0], lift * 1.1), at(e[1], lift * 1.1), nrm(e[0]), -0.03, 1.03, 0.03 * a)); both(geo(rim), v.colFg, 1, 0.4, 4);
      const wide = [], line = [];                                    // an arrow only for a step of one edge: a pair that goes over to the far end of the row has the row itself
      if (!mv.far) mv.from.forEach((i, e) => { if (F.valence[i] === 6) return; const p = at(i, lift * 1.2), r = at(mv.to[e], lift * 1.2), n = nrm(i); wide.push(...strip(p, r, n, 0.1, 0.62, 0.055 * a), ...strip(p, r, n, 0.5, 0.9, 0.17 * a, 0.01 * a)); line.push(...strip(p, r, n, 0.1, 0.62, 0.025 * a), ...strip(p, r, n, 0.55, 0.8, 0.105 * a, 0)); });
      if (line.length) { both(geo(wide), v.colCanvas, 0.95, 0.15, 5); both(geo(line), v.colFg, 1, 0.3, 6); }
      for (const i of mv.to) if (F.valence[i] === 6) mark(i, 'ghost', 0.8);
      for (const [i, val] of mv.born) mark(i, 'born', 0.95, val);
    }
    for (const i of st.partners || []) if (!mv || !mv.from.includes(i)) mark(i, 'partner', 1);
    for (const i of st.steps) if (!mv || !mv.to.includes(i) && !mv.born.some(x => x[0] === i)) mark(i, 'step', 0.56);
    for (const i of mv ? mv.from : [st.a]) if (F.valence[i] !== 6) mark(i, 'from', 1.12);
    v._setLayer('pair', g);
    function mark(i, kind, k, val = F.valence[i]) {
      for (const [o, test] of [[kind === 'ghost' ? 0.5 : 0.6, false], [1, true]]) {
        const x = new THREE.Sprite(new THREE.SpriteMaterial({ map: ring(v, kind, val), transparent: true, opacity: o, depthTest: test, depthWrite: false })), d = size * k * 64 / 46;
        x.position.set(...at(i, Math.max(1.9 * h, lift * 1.25))); x.scale.set(d, d, 1); x.renderOrder = kind === 'ghost' || kind === 'step' ? 7 : 8; g.add(x);
      }
    }
  }
  const rings = new Map();
  /** a singular site with its ring (ink: it moves; accent: it can), the empty ring where it goes, the dot where it can go
   *  alone, or a 5 or a 7 that is not there yet, its ring broken */
  function ring(v, kind, val) {
    const empty = kind === 'ghost' || kind === 'step', key = `${kind}|${empty ? '' : val}|${v.dark}|${lost.times}`; let tex = rings.get(key); if (tex) return tex;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), css = (c) => '#' + c.getHexString(), o = (r) => { x.beginPath(); x.arc(64, 64, r, 0, 2 * Math.PI); };
    o(62); x.fillStyle = css(v.colCanvas); x.fill(); x.lineWidth = empty ? 13 : 9; if (kind === 'born') x.setLineDash([24, 2 * Math.PI * 56 / 9 - 24]); o(empty ? 48 : 56); x.strokeStyle = css(kind === 'partner' ? v.colAccent : v.colFg); x.stroke(); x.setLineDash([]);
    if (kind === 'step') { o(42); x.fillStyle = css(v.colAccent); x.fill(); }
    if (!empty) { o(46); x.fillStyle = valenceHex(val); x.fill(); x.fillStyle = '#1b1d1f'; x.font = '600 56px "IBM Plex Sans", "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(val), 64, 67); }
    tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; rings.set(key, tex); return tex;
  }

  return { card, sync, on, toggle: async () => { const app = m.WS.app; if (!S().frozen) await app.freezeNow(); if (S().frozen) app.api.setTool('pair'); sync(); } };
}
