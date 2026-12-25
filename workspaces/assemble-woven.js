// Woven (Ji, 25 Dec 2026): a cell the weaver wove earlier than the plan has it. A click on the cell offers "Woven"; the
// cell then stands in the History bar right after the step on screen, and all later cells follow in the order they had
// (Ji's choice of 25 Dec: "later steps keep order"). A click on it again offers "Undo woven".
//
// What is woven stays as it is: the steps so far, the laths as they are cut, their names, the way they were threaded. A
// plan made anew from a new order would cut the laths anew, also the ones in the weaver's hands; so the order is a plan to
// go on from (assemble/js/planner.js · planWeave, opts.kept), handed to the planner by the hook S.woven in app.js · replan.
//
//   R = { cells, len, base, edits, done, set, sig }      one record per lattice, kept in the browser (sp.woven)
//   base   the plan without the edits: its tour, its laths as cut, their names, where it starts (keepPlan)
//   edits  [{ cell, after, knots, laths }]: the cell goes right after the cell `after`; with knots, `after` was only half woven
//          then (these knots, these laths): it stands twice in the order, the rest of it after the cell
//   done   how the laths of the steps already woven were threaded: "cell:lath" → which way (1, -1) · "cell:lath:end" → the
//          end that was joined first (1 the tail, 0 the head, 2 neither) lies beneath (1) or above (0)
//   set    the settings the order was made with, to go back to them; sig: the same as the planner gets them
//
// Other settings (lath length, overlap, start …) make another plan, with other laths. The order is not dropped then: it
// stands aside, and a notice on the view asks whether to keep it, with its settings, or to go on with the new plan.
// Not for Ring to ring, nor for the patterns with strips of their own (star weave, hemp leaf): those plans are not a tour of cells.
import { discStore } from '../shared/disc-store.js';

const KEY = 'sp.woven', KEEP = 20;                                    // the orders of the last 20 lattices are kept
const STYLE = '#history .hs.placed.placed.placed{ background-image: linear-gradient(var(--fg), var(--fg)); background-repeat: no-repeat; background-position: 50% calc(100% - 1px); background-size: calc(100% - 8px) 3px; }'
  + ' #history .hs.placed.placed.placed:not(.closes){ background-size: calc(100% - 4px) 3px; } .wv-banner.wv-order{ border-left-color: var(--accent); }';
const sameSet = (a, b) => a.length === b.length && a.every((e) => b.includes(e));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ------------------------------------------------------------------------------------------------ the order (no page needed)
/** a plan as the planner can go on from it (opts.kept, without the edits) */
export function keepPlan(w, plan) {
  return {
    rule: plan.ruleUsed || 'half', start: plan.start, starts: plan.starts.slice(), fromLoop: !!plan.fromLoop, strips: plan.strips, forced: plan.forced | 0, twice: plan.twice | 0,
    ...(plan.starts.length > 1 || plan.fromLoop ? { ring: Array.from(plan.ring) } : {}), ...(plan.starts.length > 1 ? { owner: Array.from(plan.owner) } : {}),
    tour: Array.from(plan.tour), label: Array.from(plan.label),
    cuts: w.strands.map((s, si) => ({ offset: plan.offset[si], reversed: plan.reversed[si], short: si ? 0 : plan.shortJoints | 0,
      pieces: plan.pieces[si].list.map((pc) => [pc.q0 + pc.ovTail, pc.q1 - pc.ovHead, pc.ovTail, pc.ovHead, +!!pc.underTail, +!!pc.underHead, pc.nth]) })),
  };
}
/** the tour with the edits in it: [{ cell, knots, laths: what is done of a cell left half woven, else null, by: the edit that put it there }] */
export function orderOf(tour, edits) {
  const T = tour.map((cell) => ({ cell, knots: null, laths: null, by: null }));
  for (const E of edits) {
    const i = T.findIndex((x) => x.cell === E.cell && !x.knots); if (i < 0) continue;
    const own = T.splice(i, 1)[0];
    let j = T.findIndex((x) => x.cell === E.after && (E.knots ? !!x.knots && sameSet(x.knots, E.knots) && sameSet(x.laths, E.laths) : !x.knots));
    if (j < 0 && E.knots) { j = T.findIndex((x) => x.cell === E.after && (!x.knots || (E.knots.every((e) => x.knots.includes(e)) && E.laths.every((l) => x.laths.includes(l))))); if (j >= 0) T.splice(j, 0, { cell: E.after, knots: E.knots, laths: E.laths, by: T[j].by }); }
    if (j < 0) T.splice(i, 0, own); else T.splice(j + 1, 0, { cell: E.cell, knots: null, laths: null, by: E });
  }
  return T;
}
/** opts.kept for the planner */
export function keptOf(R) {
  const T = orderOf(R.base.tour, R.edits);
  const dirs = new Map(), laid = new Map();
  for (const [key, v] of Object.entries(R.done)) { const [c, id, end] = key.split(':'); if (end === undefined) dirs.set(key, v); else laid.set(+id, { end: +end, under: v }); }
  return { ...R.base, tour: T.map((x) => (x.knots ? [x.cell, x.knots, x.laths] : x.cell)), placed: new Set(T.map((x, i) => (x.by ? i : -1)).filter((i) => i >= 0)), dirs, laid };
}
const made = (plan, e, k) => plan.knotStep[e] >= 0 && plan.knotStep[e] < k + 1;
/** open: a knot round the cell is not made yet at step k */
export const isOpen = (plan, c, k) => plan.fan[c].some((e) => !made(plan, e, k));
/** can the weaver have woven it now? It is open and lies beside a cell that is woven */
export const canWeave = (plan, c, k) => k >= 0 && k < plan.steps.length - 1 && plan.steps[k].cell !== c && isOpen(plan, c, k) && plan.nbr[c].some((u) => plan.stepOf[u] >= 0 && plan.stepOf[u] <= k);
/** how the laths were threaded up to step k (flip: the steps turned by hand, their way is noted as the plan had it) */
function threaded(plan, k, flip) {
  const done = {};
  for (let i = 0; i <= k; i++) {
    const st = plan.steps[i]; if (!st.flipKey) continue;
    done[st.flipKey] = flip && flip.has(st.flipKey) ? -st.dir : st.dir;
    if (!st.cont && (st.piece.ovTail || st.piece.ovHead)) { const end = st.piece.joinFirst ?? 2; done[`${st.flipKey}:${end}`] = end < 2 && st.piece[end ? 'underTail' : 'underHead'] ? 1 : 0; }
  }
  return done;
}
/** the edit that put cell c where it stands at step k of the plan of R (a cell parted later has a second one for its rest);
 *  null when c is woven where the plan had it. later: the edits that put it after step k */
export function editOf(R, plan, c, k) {
  const at = k >= 0 ? plan.steps[k].at ?? Infinity : -1, T = orderOf(R.base.tour, R.edits), first = new Map(); T.forEach((x, i) => { if (x.by && !first.has(x.by)) first.set(x.by, i); });
  const own = R.edits.filter((E) => E.cell === c && first.has(E));
  return { now: own.filter((E) => first.get(E) <= at).pop() || null, later: own.filter((E) => first.get(E) > at) };
}
/** record R without the edit E: what was put after its cell goes to where the cell was put */
export function without(R, E) {
  const c = E.cell, i = R.edits.indexOf(E); if (i < 0) return R;
  const done = { ...E.was }; for (const key in R.done) if (!key.startsWith(c + ':') && !key.startsWith(c + '.')) done[key] = R.done[key];
  // (an edit from before means the cell where it stood then)
  return { ...R, done, edits: R.edits.filter((x) => x !== E).map((x, j) => (j >= i && x.after === c ? { ...x, after: E.after, knots: E.knots, laths: E.laths } : x)) };
}
/** record R with cell c put right after step k of the plan it made */
export function withCell(R, plan, c, k, flip) {
  const st = plan.steps[k], half = k < st.last;                       // in the middle of a cell: it is parted there
  const T = half ? null : orderOf(R.base.tour, R.edits)[st.at];       // (at the end of the first part of a cell parted before: after that part)
  const knots = half ? plan.fan[st.cell].filter((e) => plan.knotCell[e] === st.cellIdx && made(plan, e, k)) : T.knots;
  const laths = half ? plan.steps.slice(st.first, k + 1).filter((x) => x.piece && !x.cont).map((x) => x.piece.id) : T.laths;
  let Q = R; for (let E; (E = editOf(Q, plan, c, k).later.pop());) Q = without(Q, E);
  const done = threaded(plan, k, flip), was = {};
  for (const key in R.done) if (!(key in done)) was[key] = R.done[key];   // (noted for steps after this one, when the weaver has gone back: they are to come again)
  return { ...Q, done, edits: [...Q.edits, { cell: c, after: st.cell, knots, laths, was }] };
}

// ------------------------------------------------------------------------------------------------ in Assemble
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const cellsIn = (R) => new Set(R.edits.map((E) => E.cell)).size;
/** which lattice an order belongs to: its triangles, and how large it is (the length of all its edges) */
const facesKey = (F) => { let h = 2166136261; for (let i = 0; i < F.length; i++) h = Math.imul(h ^ F[i], 16777619); return (h >>> 0).toString(36); };
const sizeOf = (w) => { let L = 0; for (const [a, b] of w.edges) L += Math.hypot(w.V[3 * a] - w.V[3 * b], w.V[3 * a + 1] - w.V[3 * b + 1], w.V[3 * a + 2] - w.V[3 * b + 2]); return L; };

export function wovenOrder(m) {
  const app = () => m.WS.app, S = () => m.WS.app.S;
  let R = null, lattice = null, banner = null, shown = '';
  // state: 'none' (the plan as made) · 'kept' (the order is in it) · 'ask' (other settings: the order stands aside)
  // fits: the settings the order goes with, as the planner gets them (sigOf), found in this session; not: the ones it does not
  // fresh: the lattice has just come in, its settings follow (start, tuning and joints are not kept by the app itself)
  let state = 'none', fits = new Set(), not = new Set(), fresh = false, forced = false, at = 0, starts = false, wrote = '', seen = [];

  // ---- one record per lattice, in the browser
  const read = () => { try { const d = JSON.parse(m.WS.storage.getItem(KEY) || '[]'); return Array.isArray(d) ? d : []; } catch { return []; } };
  const idOf = (w) => `${S().name}${S().pattern === 'hex' ? '' : ' · ' + S().pattern}#${w.nV}:${facesKey(w.F)}`;
  function save() {
    const id = lattice && lattice.id; if (!id) return;
    const list = read().filter((x) => x.id !== id); if (R) list.unshift({ id, R });
    const text = JSON.stringify(list.slice(0, KEEP)); if (text === wrote) return; wrote = text;
    try { m.WS.storage.setItem(KEY, text); } catch { /* private mode, or full: the order lives as long as the page */ }
  }

  // ---- the settings the order goes with
  const sigOf = (b, tuned) => JSON.stringify([+(+b.Lmax).toPrecision(9), b.k, b.K, S().method, b.picks || null, tuned || null, b.pieces || null, b.picks ? null : S().weights]);
  const ruleNow = () => { const d = discStore.own.assemble || (discStore.record && discStore.record.settings); return d ? d.rule : 'order'; };
  function settings() {
    const s = S(), b = app().planBase(), J = b.pieces ? m.disc.joints() : null, own = discStore.own.assemble || (discStore.record && discStore.record.settings) || null;
    return { Lmax: b.Lmax, k: b.k, K: b.K, method: s.method, lengthCm: s.lengthCm, scale: s.scale, rule: s.rule, picks: s.picks.slice(), tuned: s.tuned[s.method] || null, cut: ruleNow(), disc: own,
      joints: J && (J.how === 'annealed' || J.how === 'scene') ? J : null };                 // (joints nobody's rule makes again)
  }
  const samePlan = (w, plan) => { if (plan.kind === 'sequence') return false; const P = keepPlan(w, plan), B = R.base, t = (x) => JSON.stringify([x.tour, x.label, x.cuts, x.starts]); return t(P) === t(B); };

  /** app.js · replan asks with what it would plan from; the answer has the order in it when it goes with these settings */
  function give(base, tuned) {
    const s = S(), w = s.w;
    if (!lattice || lattice.w !== w) {                                // another lattice: its own order, if there is one
      lattice = { w, id: idOf(w) }; const x = read().find((q) => q.id === lattice.id);
      R = x && Math.abs(sizeOf(w) - x.R.len) <= 0.01 * x.R.len ? x.R : null; fits = new Set(); not = new Set(); fresh = !!R; forced = false; at = 0;
    }
    state = R ? 'ask' : 'none'; if (!R) return base;
    const sig = sigOf(base, tuned), tour = s.method === 'spiral';
    let ok = forced || fits.has(sig);
    if (!ok && fresh && tour && near(base.Lmax, R.set.Lmax) && base.k === R.set.k && base.K === R.set.K && ruleNow() === R.set.cut) {
      ok = true; fits.add(sig);                                        // start and tuning as they were: the app itself forgets them
      if (R.set.rule === 'pick' && s.rule !== 'pick') { s.rule = 'pick'; s.picks = R.set.picks.slice(); const el = m.$('sel-start'); if (el) el.value = 'pick'; starts = base.K > 1; }
      if (R.set.tuned) s.tuned[s.method] = R.set.tuned;
      fits.add(sigOf({ ...app().planBase(), pieces: base.pieces }, s.tuned[s.method] || null));
    }
    if (!ok && tour && !not.has(sig)) {                                // other settings, the same plan? (a start picked where it was, a lath 1 cm longer)
      let p = null; try { p = app().runPlan(w, s.method, base, tuned || {}, s.weights, true).plan; } catch (e) { console.error(e); }
      if (p && samePlan(w, p)) { ok = true; fits.add(sig); } else not.add(sig);
    }
    if (!ok) return base;
    fresh = false; state = 'kept'; return { ...base, kept: keptOf(R) };
  }

  // ---- what the weaver does
  const go = (k) => { const h = app().history; if (h) h.go(Math.max(0, Math.min(k, S().plan.steps.length - 1))); };
  function use(next, k) { R = next.edits.length ? next : null; state = R ? 'kept' : 'none'; save(); app().replan(Math.max(0, k), null); update(); }
  function weave(c) {
    const s = S(), plan = s.plan, k = s.step, w = s.w;
    const old = R || { cells: w.nV, len: sizeOf(w), base: keepPlan(w, plan), edits: [], done: {}, set: settings() };
    const next = withCell(old, plan, c, k, s.flip), cells = (r) => orderOf(r.base.tour, r.edits).map((x) => `${x.cell}${x.knots ? '+' : ''}`).join();
    if (!R) fits = new Set([sigOf(app().planBase(), s.tuned[s.method] || null)]);
    // (the plan has this cell next anyway: nothing to note, the bar moves on)
    if (cells(next) !== cells(old)) use(next, k);
    go(S().plan.steps[k + 1].last);
  }
  function undo(c, E) {
    const s = S(), plan = s.plan, st = plan.steps[s.step], word = (x) => `${x.cell}|${x.piece ? x.piece.id : ''}|${x.kind}|${x.cont ? 1 : 0}`;
    const here = st && st.cell === c ? st.first - 1 : -2, was = st ? word(st) : '';
    use(without(R, E), s.step);
    const p = S().plan, same = p.steps.findIndex((x) => word(x) === was); go(here > -2 ? here : same >= 0 ? same : s.step);
  }
  /** what the bar at the pointer offers for cell c: { icon, label, title, run }, or null */
  function act(c) {
    const s = S(), plan = s.plan, k = s.step; if (!plan || plan.kind === 'sequence' || plan.guests || state === 'ask' || !plan.fan) return null;
    const E = R ? editOf(R, plan, c, k) : { now: null, later: [] }, can = canWeave(plan, c, k);
    if (can) return { icon: 'woven', label: 'Woven', title: 'this cell is woven now: the History bar takes it here, the later cells keep their order', run: () => weave(c) };
    const undone = E.now || E.later[E.later.length - 1];
    return undone ? { icon: 'undo', label: 'Undo woven', title: 'back to its place in the plan', run: () => undo(c, undone) } : null;
  }

  // ---- other settings: the order stands aside until the weaver has answered
  /** the settings of the order that are others now, in words */
  function others() {
    const s = S(), b = app().planBase(), o = R.set, out = [], same = (x, y) => JSON.stringify(x || null) === JSON.stringify(y || null);
    if (o.method !== s.method) out.push('the cell tour');
    if (!near(o.lengthCm, s.lengthCm)) out.push(`lath ${+(+o.lengthCm).toFixed(1)} cm`);
    if (!near(o.scale, s.scale)) out.push(`scale ${+(+o.scale).toPrecision(4)}`);
    if (o.k !== b.k) out.push(`overlap ${plural(o.k, 'knot')}`);
    if (o.K !== b.K) out.push(plural(o.K, 'weaver'));
    if (o.rule !== s.rule || (o.rule === 'pick' && !same(o.picks, s.picks))) out.push('another start');
    if (o.cut !== ruleNow()) out.push('another cut rule');
    if (!out.length) out.push('other settings');
    return out.join(', ');
  }
  function answer(keep) {
    if (!R) return;
    if (!keep) { R = null; state = 'none'; save(); update(); return; }  // (the plan on screen is the new one already)
    const s = S(), A = app(), o = R.set, set = (id, v) => { const el = m.$(id); if (el) el.value = v; };
    forced = true;
    try {
      s.method = o.method; set('sel-method', o.method); s.weavers = o.K; set('nb-weavers', o.K); s.rule = o.rule; s.picks = o.picks.slice(); set('sel-start', o.rule);
      if (o.tuned) s.tuned[o.method] = o.tuned; else delete s.tuned[o.method];
      s.lengthCm = o.lengthCm; set('nb-len', o.lengthCm); s.overlap = o.k; set('nb-overlap', o.k);
      if (!near(s.scale, o.scale)) A.setScale(o.scale); else A.saveSettings();
      if (o.disc && m.discPanel) m.discPanel.set(o.disc, o.joints);
      A.replan(at, null); fits.add(sigOf(A.planBase(), s.tuned[s.method] || null));
    } finally { forced = false; }
    update();
  }

  const hide = () => { if (shown) { shown = ''; banner.hidden = true; banner.innerHTML = ''; } };
  function update() {
    const A = app(), s = A && A.S; if (!banner || !s || !s.plan) return;
    if (starts) { starts = false; A.view.setStarts(s.picks.slice(0, s.weavers)); }
    if (state === 'kept') {
      at = s.step;
      const own = discStore.own.assemble; if (seen[0] === s.plan && seen[1] === own) return hide();
      seen = [s.plan, own]; const now = settings(); if (JSON.stringify(now) !== JSON.stringify(R.set)) { R = { ...R, set: now }; save(); }     // (settings it goes with as well: these are the ones to go back to)
    }
    if (state !== 'ask') return hide();
    const other = (el) => el && el !== banner && !el.hidden, ask = ![...m.viewport.querySelectorAll('.wv-banner')].some(other);
    if (!ask) return hide();
    const text = `These settings make a new plan. Your woven order (${plural(cellsIn(R), 'cell')}) was made with ${others()}.`;
    if (text === shown) return; shown = text;
    banner.innerHTML = '<span class="t"></span><span class="b"><button type="button" class="wv-btn primary" data-wo="keep" title="back to those settings, with the order as you wove it">Keep my order</button><button type="button" class="wv-btn" data-wo="new" title="the order is dropped">New plan</button></span>';
    banner.querySelector('.t').textContent = text; banner.hidden = false;
  }

  return {
    act, update, answer, get record() { return R; }, get state() { return state; },
    /** the line under the chip, the notice on the view */
    mount() {
      const css = document.createElement('style'); css.textContent = STYLE; m.root.append(css);
      banner = document.createElement('div'); banner.className = 'wv-banner wv-order'; banner.hidden = true; m.viewport.append(banner);
      banner.addEventListener('click', (e) => { const b = e.target.closest('[data-wo]'); if (b) answer(b.dataset.wo === 'keep'); });
    },
    /** the app has started */
    start() {
      const s = S(); s.woven = give;
      m.$('btn-defaults')?.addEventListener('click', () => { try { m.WS.storage.removeItem(KEY); } catch { /* private mode */ } }, true);
      if (s.plan && read().some((x) => x.id === idOf(s.w))) app().replan(s.step, null);      // (the app's first lattice was planned before it could ask)
    },
  };
}
