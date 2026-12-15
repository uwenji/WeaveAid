// What the Discretisation panel (shell/disc-panel.js) needs from a workspace: one adapter for Assemble, one for Simulate.
// An adapter reads the app and drives the app's own controls and functions; the apps stay as they are.
//
// Both workspaces show the same joints (Ji, 6 Dec 2026: "both assembly and simulation take the assembly joint and vice
// versa"). The pieces of every strand are held in one form (shared/discretisation.js, "joints, shared"): a workspace
// packs the ones it shows for the shared record, the other one unpacks them onto its own strands. Assemble weaves the
// joints it is given (assemble/js/planner.js · planWeave, opts.pieces), Simulate puts them into its scene.
//
//   id, name                       the workspace
//   ready()                        a lattice with its strands is there
//   unit()                         { name, cm }: the length unit the workspace shows and its size in centimetres
//   latticeKey()                   changes when the workspace shows another lattice (or scene, or size)
//   edge(), spacing()              lattice edge a and the mean distance from knot to knot, in centimetres
//   maxKnots                       the largest overlap by knots the workspace takes
//   rules                          the cut rules: 'order' (by the weaving order), 'even', 'full', 'one'
//   ruleOff(rule)                  '' or why the workspace cannot follow that rule as it is set up now
//   read()                         what the app holds now: { cut (cm), knots | length (cm), rule (when it follows another one) }
//   knotsFor(s) / lengthFor(s)     the overlap of settings s as this app takes it
//   overlapNote(s)                 a few words when the app takes the overlap in another form than it was typed
//   hasOwn()                       it shows joints that an update would replace (then the panel asks instead of taking)
//   busy()                         it is moving the joints right now (the annealing runs): the panel waits before it shares them
//   apply(s, J, why)               make the app follow settings s; J: the joints to take (packed, from the record) or null:
//                                  set them by the rule of s. why: 'edit' | 'update' | 'first' | 'new' | 'lattice'.
//                                  → { mode, joints }: the joints the app shows now, packed, and how it went:
//                                  'taken' J as given · 'computed' set by the rule here (no J, or J is of another lattice)
//                                  · 'changed' J could not be shown as given, these are the app's · 'kept' the app cannot
//                                  follow s, it shows its own · 'pending' not yet, call again (the planner is loading)
//   joints()                       the joints the app shows now, packed
//   jointsKey()                    changes when the joints the app shows may have changed
//   shows(J), fits(J)              the app shows exactly the joints J · J is of the lattice the app shows, at its size
//   state()                        { key, strands: [{ id, label, length, ring, pieces: [{ id, label, s0, s1, length }] }],
//                                    pieces, joints, how, bad, notes: [{ warn, text }], woven }, lengths in centimetres along
//                                    the lattice (from knot to knot: the same measure in every workspace); key changes when
//                                    any of it does; woven: the longest piece as the workspace builds it, when that differs
//   suggest(s, put, done)          the table of cut lengths: put(row) per row { cut, mark, stats }, then done(); returns a
//                                  function that stops it. stats: { pieces, shortest, longest, laths, offcutPct, sawCuts }
//   advanced                       { note, run, weights, layer, fields, annealing }: what the "advanced" part shows
//   pick(id)                       show a piece on the model
//   moments(layer)                 Simulate: the joints with the result values at them (shell/disc-panel.js · mountJointMoments)
//
// The apps' hand-over lines (tools/import_apps.py · WS.app) carry what is used here:
//   assemble: planBase, runPlan            the plan at other settings (Suggest length, the weaving order for Simulate)
//   simulate: disc, display, updateSummaries   to show joints set here (without them joints come from Run only)
// and Assemble's planBase passes S.given.pieces to the planner (one named patch, PATCHES · assemble).

import { candidates, statsOf, canonStrands, jointsByRule, packJoints, unpackJoints, samePieces, spansOf, knotRuns, ownPieces } from '../shared/discretisation.js';

const ids = new WeakMap(); let nId = 0;
const ident = (o) => { if (!o || typeof o !== 'object') return 0; if (!ids.has(o)) ids.set(o, ++nId); return ids.get(o); };
const fire = (el, type = 'change') => { if (el) el.dispatchEvent(new Event(type, { bubbles: true })); };
const txt = (v) => String(+(+v).toPrecision(8));
/** a number into one of the app's own fields, as if typed: the app's handler does the rest */
const typeIn = (el, v) => { if (!el) return false; const t = txt(v); if (el.value === t) return false; el.value = t; fire(el); return true; };
const near = (a, b, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const safe = (fn, d = null) => { try { return fn(); } catch (e) { console.error(e); return d; } };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** the adapters of the workspaces that are open: Simulate asks Assemble for its weaving order */
const REG = {};
/** the largest overlap by knots, in the panel of both workspaces and in Assemble's planner (Ji, 15 Dec: 10, the panel
 *  stopped at 4 in Assemble and at 8 in Simulate, the planner at 6). The planner's own limit is the same number:
 *  tools/import_apps.py · PATCHES['assemble'] */
const MAX_KNOTS = 10;
/** an overlap as Assemble's planner takes it: whole knots, at most MAX_KNOTS */
const knotsOf = (s, spacing) => { const o = s.overlap; return o.mode === 'length' ? Math.max(0, Math.min(MAX_KNOTS, Math.round(o.length / Math.max(spacing, 1e-9)))) : Math.min(MAX_KNOTS, o.knots); };
const lengthsOf = (C, per) => spansOf(C, per).flatMap((x) => x.pieces.map((p) => p.length));
/** the same lattice at the same size, by a first look (strands, knots, knot distance)? */
const alike = (a, b) => a.strands.length === b.strands.length && a.pts.length === b.pts.length && Math.abs(a.spacing - b.spacing) <= 0.005 * Math.max(a.spacing, b.spacing);
/** The pieces of a plan of Assemble's planner by the strands' own knots. A piece that is woven through the knots q0 … q1
 *  of the weaver's walk reaches half a knot distance beyond them (planner.js · cutBefore, cutAfter), the ends of an open
 *  strand excepted. */
function perOfPlan(C, plan) {
  return C.strands.map((st, si) => {
    const P = plan.pieces[si]; if (!P || !P.list || !P.list.length) return null;
    const rev = !st.ring && plan.reversed && plan.reversed[si] ? 1 : 0, o = st.ring ? (plan.offset ? plan.offset[si] | 0 : 0) : rev ? st.K - 1 : 0;
    return ownPieces(st, P.list.map((pc) => [pc.q0 - 0.5, pc.q1 + 0.5]), o, rev ? -1 : 1);
  });
}
/** the table of Suggest length: the pieces at every cut length → put(row), then done() */
function suggestRows(C, s, perAt, put, done) {
  let stop = false;
  (async () => {
    for (const [cut, mark] of candidates(s.lath)) {
      await new Promise((r) => setTimeout(r)); if (stop) return;
      let stats = null;
      try { let per = perAt({ ...s, cut }); while (per === 'pending') { await new Promise((r) => setTimeout(r, 120)); if (stop) return; per = perAt({ ...s, cut }); } if (per) stats = statsOf(lengthsOf(C, per), s.lath); } catch (e) { console.error(e); }
      put({ cut, mark, stats });
    }
    done();
  })();
  return () => { stop = true; };
}
const byRule = (C) => (t) => { const r = jointsByRule(C, t); return r.bad ? null : r.per; };

// ------------------------------------------------------------------------------------------------ Assemble
/** Assemble: the length limit of the plan is the cut length, the joint overlap is in whole knots. By the weaving order
 *  the joints fall where the plan needs a new piece (assemble/js/planner.js · cutByTimes); joints from a rule or from
 *  Simulate are given to the planner, which weaves them in its order as far as that can be done (cutGiven). */
export function assembleAdapter(m) {
  const app = () => m.WS.app, S = () => m.WS.app.S, $ = m.$;
  const c = () => +S().scale || 1;                                                            // centimetres per model unit
  let canon = null, cache = null, shown = null, memo = null;
  /** the lattice's strands, named so that Simulate finds them: a knot by where it lies in the lattice file (the weave
   *  itself may be turned, File · Model option). A pattern woven on a lattice of its own is nobody else's. */
  function C() {
    const st = S(), w = st.w, key = `${ident(w)}:${ident(st.raw)}:${c()}`; if (canon && canon.key === key) return canon.C;
    const V = st.raw && st.raw.V, file = !w.refined && V && V.length === 3 * w.nV;
    const Cn = canonStrands(w.strands.map((sd, si) => {
      const X = new Float64Array(3 * sd.knots.length);
      sd.knots.forEach((e, i) => { for (let k = 0; k < 3; k++) X[3 * i + k] = file ? 0.5 * (V[3 * w.edges[e][0] + k] + V[3 * w.edges[e][1] + k]) : w.edgeMid[3 * e + k]; });
      return { id: si, ring: !!sd.closed, E: sd.knots, X };
    }), c());
    canon = { key, C: Cn }; return Cn;
  }
  const tour = () => S().method === 'spiral';                                                 // (ring to ring cuts as it goes: algorithms.js · runPlan)
  /** what the app shows now; a plan made past the panel (another start, another method, Tune) keeps the given joints
   *  where the planner still follows them, else it is a plan by the weaving order */
  function current() {
    const st = S(), plan = st.plan, Cn = C();
    if (shown && shown.plan === plan && shown.C === Cn) return shown;
    const g = shown && shown.given && shown.C === Cn && plan.strips === 'given' && st.given && st.given.w === st.w && st.given.pieces === shown.runs ? shown : null;
    if (!g && st.given && st.given.w === st.w) st.given = null;                               // (the plan no longer follows them: the next one is by the weaving order too)
    shown = g ? { ...g, plan, per: g.exact ? g.per : perOfPlan(Cn, plan), twice: plan.twice | 0 } : { C: Cn, plan, per: perOfPlan(Cn, plan), how: 'order', given: false, exact: false, runs: null, bad: false, twice: 0, off: '' };
    cache = null; return shown;
  }
  /** the plan by the weaving order at settings s, without touching what the app shows */
  function orderPer(s) {
    const A = app(), st = S(), Cn = C(), key = `${ident(Cn)}|${s.cut}|${ad.knotsFor(s)}|${ad.suggestKey()}`;
    if (memo && memo.key === key) return memo.per;
    const r = A.runPlan(st.w, st.method, { ...A.planBase(), pieces: undefined, Lmax: s.cut / c(), k: ad.knotsFor(s) }, (st.tuned && st.tuned[st.method]) || {}, st.weights, true);
    memo = { key, per: r && r.plan ? perOfPlan(Cn, r.plan) : null }; return memo.per;
  }
  const sameRuns = (a, b) => (!a && !b) || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));
  const ad = {
    id: 'assemble', name: 'Assemble', maxKnots: MAX_KNOTS,
    rules: ['order', 'even', 'full', 'one'],
    ruleOff: (rule) => (rule !== 'order' && !tour() ? 'ring to ring sets its own joints: the cell tour (Plan, method) weaves joints set by a rule' : ''),
    ready: () => !!(m.WS.app && S().w && S().plan),
    unit: () => ({ name: 'cm', cm: 1 }),
    latticeKey: () => `${ident(S().w)}:${c()}`,
    edge: () => (+S().a || 0) * c(),
    spacing: () => C().spacing || ad.edge() / 2,
    knotsFor: (s) => knotsOf(s, ad.spacing()),
    overlapNote(s) { if (s.overlap.mode !== 'length') return ''; const k = ad.knotsFor(s); return `woven here over ${plural(k, 'knot')}`; },
    read() { const s = S(), cur = current(); return { cut: s.lengthCm > 0 ? +s.lengthCm : null, knots: s.overlap | 0, rule: cur.given ? null : 'order' }; },
    hasOwn: () => false,
    busy: () => false,
    apply(s, J) {
      const st = S(), A = app(), Cn = C(), k = ad.knotsFor(s);
      const fit = J ? unpackJoints(Cn, J) : null, free = !!fit && (J.how === 'annealed' || J.how === 'scene');   // joints nobody's rule made: they are taken as they are
      let want = null, how = 'order', bad = false, mode = fit ? 'taken' : 'computed', off = '';
      if (s.rule !== 'order' || free) {
        if (fit) { want = fit; how = J.how || 'rule'; } else { const r = jointsByRule(Cn, s); want = r.per; bad = r.bad; how = 'rule'; }
        if (!tour()) { want = null; how = 'order'; mode = 'kept'; off = 'Ring to ring sets its own joints. The cell tour (Plan, method) weaves the shared ones.'; }
      }
      const runs = want ? knotRuns(Cn, want) : null, had = st.given && st.given.w === st.w ? st.given.pieces : null;
      if (!(near(+st.lengthCm, s.cut) && (st.overlap | 0) === k && sameRuns(runs, had) && st.plan)) {
        st.lengthCm = +txt(s.cut); st.overlap = k; st.given = runs ? { w: st.w, pieces: runs } : null;   // (app.js · planBase passes the pieces to the planner)
        const a = $('nb-len'), b = $('nb-overlap'); if (a) a.value = st.lengthCm; if (b) b.value = k;
        A.saveSettings();
        try { A.replan(); } catch (e) { if (!st.given) throw e; console.error(e); st.given = null; want = null; mode = 'changed'; off = 'These joints could not be planned here: the joints are by the weaving order.'; A.replan(); }
      } else if (runs && had) st.given.pieces = runs;
      const plan = st.plan;
      // woven as given? every piece must have come out as a piece of the plan
      const followed = !!want && plan.strips === 'given' && Cn.strands.every((x, si) => { const n = want[si] ? want[si].length : 1, P = plan.pieces[si]; return (runs[si] ? runs[si].length : 1) === n && !!P && P.list.length === n; });
      const given = !!want && plan.strips === 'given';
      if ((want && !followed) || off.startsWith('These')) mode = 'changed';                                                 // (two joints between the same two knots, a piece without a knot: the plan's own pieces are shown)
      shown = { C: Cn, plan, per: followed ? want : perOfPlan(Cn, plan), how: given ? how : 'order', given, exact: followed, runs: given ? st.given.pieces : null, bad, twice: given ? plan.twice | 0 : 0, off };
      if (!want && fit && mode !== 'kept' && mode !== 'changed') mode = samePieces(Cn, fit, shown.per) ? 'taken' : 'changed';      // by the weaving order: the plan here is the measure
      cache = null;
      return { mode, joints: ad.joints() };
    },
    joints() { const cur = current(); return packJoints(cur.C, cur.per, { how: cur.how, src: 'assemble' }); },
    jointsKey() { const cur = current(); return cur.given ? `g${ident(cur.per)}` : `o${ident(cur.plan)}`; },
    shows(J) { const cur = current(), per = J ? unpackJoints(cur.C, J) : null; return !!per && samePieces(cur.C, per, cur.per); },
    fits: (J) => !!J && !!unpackJoints(C(), J),
    /** the weaving order at settings s, for a workspace that has no planner (Simulate): packed, or null */
    orderJoints(s, like) { if (!ad.ready() || !ad.canSuggest || (like && !alike(like, C()))) return null; const per = orderPer(s); return per ? packJoints(C(), per, { how: 'order', src: 'assemble' }) : null; },
    state() {
      const st = S(), cur = current(), plan = cur.plan, key = `a${ident(plan)}:${ident(cur.per)}:${c()}:${cur.off}`;
      if (cache && cache.key === key) return cache;
      const Cn = cur.C, strands = []; let nP = 0, nJ = 0;
      for (const sp of spansOf(Cn, cur.per)) {
        const cs = Cn.strands[sp.s], P = plan.pieces[sp.s], list = P && P.list ? P.list : [], K = cs.K, n = sp.pieces.length;
        // the plan's piece of every piece here: the one whose middle lies nearest (the plan's reach from knot to knot)
        const rev = !cs.ring && plan.reversed && plan.reversed[sp.s], off = cs.ring && plan.offset ? plan.offset[sp.s] | 0 : 0;
        const mids = list.map((pc) => { const q = (pc.q0 + pc.q1) / 2; return cs.ring ? q + off : rev ? K - 1 - q : q; });
        const nearest = (u) => { let best = -1, bd = Infinity; mids.forEach((x, i) => { let d = Math.abs(x - u); if (cs.ring) d = Math.abs(d - Math.round(d / K) * K); if (d < bd) { bd = d; best = i; } }); return best < 0 ? null : list[best]; };
        const lab = list.length ? String(list[0].label).split('.')[0] : `S${sp.s + 1}`;
        nP += n; nJ += sp.ring ? n : n - 1;
        strands.push({ id: sp.s, label: lab, length: sp.length, ring: sp.ring, pieces: sp.pieces.map((p, j) => { const pc = nearest((p.u0 + p.u1) / 2); return { id: pc ? pc.id : null, label: pc ? pc.label : n > 1 ? `${lab}.${j + 1}` : lab, s0: p.s0, s1: p.s1, length: p.length }; }) });
      }
      // the strips a pattern adds to the lattice's own (the hemp leaf, the star): they are Assemble's alone
      const w = st.wx || st.w, k = c(); let guests = 0;
      if (w.strands.length > Cn.strands.length) for (let si = Cn.strands.length; si < w.strands.length; si++) {
        const P = plan.pieces[si]; if (!P || !P.list || !P.list.length) continue;
        let run = 0; const pieces = P.list.map((pc) => { const a0 = run; run += pc.length; return { id: pc.id, label: pc.label, s0: a0 * k, s1: run * k, length: pc.length * k }; });
        guests += pieces.length; strands.push({ id: si, label: String(P.list[0].label).split('.')[0], length: run * k, ring: false, pieces });
      }
      const all = plan.guests && plan.guests.whole ? plan.guests.jointsAll : plan.guests ? nJ + (plan.guests.joints | 0) : nJ;
      const notes = [];
      if (cur.off) notes.push({ warn: true, text: cur.off });
      if (cur.given && cur.twice) notes.push({ warn: true, text: `${cur.twice === 1 ? '1 piece is' : cur.twice + ' pieces are'} woven from two places: the weaving order does not reach ${cur.twice === 1 ? 'it' : 'them'} in one go with these joints. By the weaving order every piece is woven in one go.` });
      return (cache = { key, strands, pieces: nP + guests, joints: all | 0, how: cur.how, bad: !!cur.bad, notes, woven: 0 });
    },
    /** the pieces at each cut length: by the weaving order the plan is made again each time with Assemble's own planner */
    suggest(s, put, done) { const Cn = C(); return suggestRows(Cn, s, s.rule === 'order' || !tour() ? (t) => orderPer(t) : byRule(Cn), put, done); },
    suggestKey: () => { const st = S(); return [ident(st.w), st.method, st.scale, st.hold, st.weavers, st.rule, JSON.stringify(st.picks || 0), JSON.stringify((st.tuned && st.tuned[st.method]) || 0), st.pattern].join('|'); },
    advanced: {
      note: 'By the weaving order Assemble sets a joint where its plan needs a new piece. Joints set by a rule or placed in Simulate are woven here as they are given. Placing them by curvature or by the structural result is done in Simulate.',
      fields: [{ label: 'holds after', unit: 'knots', min: 1, max: 8, step: 1, title: 'a piece holds once it is woven through this many knots; until then it is in the hand', get: () => S().hold, set: (v) => typeIn($('nb-hold'), Math.max(1, Math.min(8, Math.round(v)))) }],
    },
    pick(id) { const A = app(); if (A.setLengthSel) A.setLengthSel(id == null || id === 'null' ? [] : [+id]); },
  };
  Object.defineProperty(ad, 'canSuggest', { get: () => !!(app() && app().planBase && app().runPlan) });
  REG.assemble = ad;
  return ad;
}

// ---- Assemble's planner without Assemble's page: the weaving order of a lattice file, for a workspace that is used
// before Assemble has been opened. Its plan is Assemble's standard one (the cell tour, one weaver, the start it picks).
let ASM = null, asmWait = null;
function loadPlanner() {
  if (!asmWait) asmWait = Promise.all([import('../assemble/js/weave.js'), import('../assemble/js/algorithms.js'), import('../assemble/js/profile.js')])
    .then(([wv, alg, prof]) => { ASM = { wv, runPlan: alg.runPlan, weights: prof.PROFILES[prof.DEFAULT_PROFILE].w }; })
    .catch((e) => { console.error(e); ASM = false; });
  return asmWait;
}
const stand = { key: '', w: null, C: null, a: 0, memo: new Map() };
/** the weave of a lattice file as Assemble makes it, cm: centimetres per unit of the file */
function standWeave(bytes, name, cm) {
  const key = `${ident(bytes)}:${name}:${cm}`; if (stand.key === key) return stand.w ? stand : null;
  stand.key = key; stand.w = null; stand.memo.clear();
  try {
    const { parseMesh, orientConsistent, orientOutward, buildWeave, medianEdge } = ASM.wv, d = parseMesh(name, bytes), V = Float64Array.from(d.V), F = Int32Array.from(d.F);
    if (!V.length || !F.length) return null;
    orientConsistent(F); orientOutward(V, F);
    const w = buildWeave(V, F);
    stand.a = (d.meta && +d.meta.a) || medianEdge(w);
    stand.C = canonStrands(w.strands.map((sd, si) => { const X = new Float64Array(3 * sd.knots.length); sd.knots.forEach((e, i) => { for (let k = 0; k < 3; k++) X[3 * i + k] = w.edgeMid[3 * e + k]; }); return { id: si, ring: !!sd.closed, E: sd.knots, X }; }), cm);
    stand.w = w;
  } catch (e) { console.error(e); return null; }
  return stand;
}
function standOrder(bytes, name, cm, s) {
  const o = standWeave(bytes, name, cm); if (!o) return null;
  const k = knotsOf(s, o.C.spacing), key = `${s.cut}|${k}`; if (o.memo.has(key)) return o.memo.get(key);
  let J = null;
  try {
    const r = ASM.runPlan(o.w, 'spiral', { K: 1, Lmax: s.cut / cm, k, hold: 4, picks: null, flip: new Set(), lath: { width: 0.2 * o.a, thickness: 0.05 * o.a } }, {}, ASM.weights, true);
    if (r && r.plan) J = packJoints(o.C, perOfPlan(o.C, r.plan), { how: 'order', src: 'assemble', stand: true });
  } catch (e) { console.error(e); }
  if (o.memo.size > 24) o.memo.clear();
  o.memo.set(key, J); return J;
}

// ------------------------------------------------------------------------------------------------ Simulate
const UNIT_CM = { mm: 0.1, cm: 1, m: 100 };
const WEIGHTS = [
  ['sum_curve', 'Σ κ at joints', 'keeps joints out of the bends of a lath'],
  ['max_curve', 'max κ at joints', 'the worst joint counts, not the sum'],
  ['structural', 'structural', 'keeps joints out of the zones where the solved structure works hardest, on the result layer below'],
  ['min_dist', 'joint spacing', 'joints of neighbouring laths apart from each other'],
  ['uniformity_sum', 'Σ |piece − mean|', 'even piece lengths'],
  ['uniformity_range', 'longest − shortest', 'even piece lengths, by the extremes'],
];
const LAYERS = ['Mx', 'My', 'T', 'N', 'disp'];

/** Simulate: the stock length of the scene is the cut length, the joint length is the overlap as a length, a joint is a
 *  point on a lath (scene.joints: arc length from the lath's start, along the lath as it is woven) and the pieces
 *  overlap by the joint length round it. The joints are the shared ones, put into the scene here (by the weaving order,
 *  by a rule, or as Assemble shows them), or the app's annealing moves them (simulate/js/discretize.js). */
export function simulateAdapter(m) {
  const app = () => m.WS.app, A = () => m.WS.app.A, $ = m.$;
  const P = () => A().scene.discretize || {};
  let shown = null, seen = null, geo = null, canon = null, cache = null, fields = null, ref = null;
  import(m.WS.url('js/fields.js')).then((f) => { fields = f; }).catch((e) => console.error(e));   // nodeValues: the same module the app loaded
  const u = () => UNIT_CM[A().scene.units.length] || 1;
  const hasJoints = () => Object.values(A().scene.joints || {}).some((v) => v && v.length);
  const sig = (J) => { let n = 0, sum = 0; for (const [s, v] of Object.entries(J || {})) if (v) for (const x of v) { n++; sum += (+s + 1) * x; } return `${n}:${sum.toFixed(4)}`; };
  const fk = (s, q) => s * 1048576 + q;                                                        // (topology.js · fkey)
  /** the laths as the lattice has them: a knot lies in the middle of its lattice edge (a scene without a lattice: where
   *  the lath passes it) */
  function C() {
    const a = A(), key = `${ident(a.topo)}:${ident(a.model)}:${u()}`; if (canon && canon.key === key) return canon.C;
    const topo = a.topo, st = a.model.st, mid = a.mesh && a.mesh.edgeMidpoints, X0 = st.X0 || st.X;
    const Cn = canonStrands(topo.strands.slice(0, st.S).map((ts, s) => {
      const K = ts.edges.length, X = new Float64Array(3 * K), own = !!mid && ts.edges.every((e) => e >= 0 && 3 * e + 2 < mid.length);
      for (let q = 0; q < K; q++) { const p = own ? 3 * ts.edges[q] : 3 * (st.nodeOffset[s] + (topo.knotNode.get(fk(s, q)) || 0)), from = own ? mid : X0; X[3 * q] = from[p]; X[3 * q + 1] = from[p + 1]; X[3 * q + 2] = from[p + 2]; }
      return { id: s, ring: !!ts.closed, E: own ? ts.edges : ts.edges.map((e, q) => -(s * 65536 + q + 1)), X };
    }), u());
    canon = { key, C: Cn }; return Cn;
  }
  /** the laths as they are woven, on the shape now (joints are arc lengths on it, as the app measures them): the arc
   *  length at every node and at every knot. L: to the last node · LW: once round a ring */
  function woven() {
    const a = A(), st = a.model.st, key = `${ident(a.model)}:${st.iteration}`; if (geo && geo.key === key) return geo.G;
    const X = st.X, topo = a.topo, G = [];
    for (let s = 0; s < st.S; s++) {
      const i0 = st.nodeOffset[s], n = st.nodeOffset[s + 1] - i0, arc = new Float64Array(Math.max(n, 1));
      for (let i = 1; i < n; i++) { const p = 3 * (i0 + i); arc[i] = arc[i - 1] + Math.hypot(X[p] - X[p - 3], X[p + 1] - X[p - 2], X[p + 2] - X[p - 1]); }
      const ts = topo.strands[s], K = ts ? ts.edges.length : 0, ring = !!(ts && ts.closed), kn = new Float64Array(K + 1), L = n > 1 ? arc[n - 1] : 0;
      for (let q = 0; q < K; q++) { const r = topo.knotNode.get(fk(s, q)); kn[q] = r !== undefined && r < n ? arc[r] : q ? kn[q - 1] : 0; }
      let LW = L; if (ring && n > 1) { const p = 3 * (i0 + n - 1), o = 3 * i0; LW = L + Math.hypot(X[p] - X[o], X[p + 1] - X[o + 1], X[p + 2] - X[o + 2]); }
      kn[K] = ring ? LW + kn[0] : L;
      G.push({ s, i0, n, arc, L, LW, kn, K, ring });
    }
    geo = { key, G }; return G;
  }
  /** a place on a lath: knot coordinate → arc length as woven, and back */
  const wOf = (g, x) => {
    const K = g.K; if (K < 2) return 0;
    if (!g.ring) { const v = Math.max(0, Math.min(K - 1, x)), q = Math.min(K - 2, Math.floor(v)); return g.kn[q] + (v - q) * (g.kn[q + 1] - g.kn[q]); }
    const t = Math.floor(x / K), v = x - t * K, q = Math.min(K - 1, Math.floor(v)); return t * g.LW + g.kn[q] + (v - q) * (g.kn[q + 1] - g.kn[q]);
  };
  const uOf = (g, sArc) => {
    const K = g.K; if (K < 2) return 0;
    if (!g.ring) { const v = Math.max(g.kn[0], Math.min(g.kn[K - 1], sArc)); let q = 0; while (q < K - 2 && g.kn[q + 1] <= v) q++; const d = g.kn[q + 1] - g.kn[q]; return q + (d > 0 ? (v - g.kn[q]) / d : 0); }
    const y = sArc - g.kn[0], t = Math.floor(y / g.LW), v = y - t * g.LW + g.kn[0]; let q = 0; while (q < K - 1 && g.kn[q + 1] <= v) q++; const d = g.kn[q + 1] - g.kn[q]; return t * K + q + (d > 0 ? (v - g.kn[q]) / d : 0);
  };
  /** edge a: the one the lattice file names in its head (as Assemble reads it: weave.js · parseOBJ), else the median
   *  edge of the lattice */
  function reference() {
    const a = A(), key = ident(a.model); if (ref && ref.key === key) return ref;
    let named = 0; const B = a.meshBytes;
    if (B && !/\.stl$/i.test(a.meshName || '')) safe(() => { const head = new TextDecoder().decode((B instanceof ArrayBuffer ? new Uint8Array(B) : B).subarray(0, 600)).split('\n').filter((l) => l.startsWith('#')).join(' '), mm = /\ba\s*=\s*([0-9.]+)/.exec(head); if (mm) named = +mm[1] * (+a.scene.mesh.scale || 1); });
    const M = a.mesh, len = []; if (!named && M && M.E) for (let e = 0; e < M.nE; e++) { const i = 3 * M.E[2 * e], j = 3 * M.E[2 * e + 1]; len.push(Math.hypot(M.V[i] - M.V[j], M.V[i + 1] - M.V[j + 1], M.V[i + 2] - M.V[j + 2])); }
    len.sort((x, y) => x - y);
    return (ref = { key, edge: named || (len.length ? len[len.length >> 1] : 0) });
  }
  const canPlace = () => { const a = app(); return !!(a && a.disc && a.display); };
  /** the pieces per into the scene: a joint is the middle of the zone two pieces share */
  function place(per, how, extra = {}) {
    const a = A(), Cn = C(), G = woven(), joints = {}, keys = [];
    per.forEach((pcs, s) => {
      const g = G[s]; if (!g || !pcs || !pcs.length || g.L <= 0) { keys.push(null); return; }
      const n = pcs.length, nj = g.ring ? n : n - 1, eps = 1e-4 * g.L, pts = [];
      for (let j = 0; j < nj; j++) {
        const nx = pcs[(j + 1) % n]; let at = (wOf(g, j + 1 < n ? nx[0] : nx[0] + g.K) + wOf(g, pcs[j][1])) / 2;
        if (g.ring) at -= Math.floor(at / g.LW) * g.LW;
        pts.push(Math.min(g.L - eps, Math.max(eps, at)));
      }
      const sorted = pts.slice().sort((x, y) => x - y), idx = (x) => { let k = 0; while (k < sorted.length && sorted[k] <= x) k++; return k; };
      if (sorted.length) joints[String(s)] = sorted;
      // the app's own pieces of every piece here: it cuts at the joint points, and a ring is open at its seam there
      keys.push(pcs.map((p, j) => { if (!g.ring) return `${s}:${j}`; const c0 = pts[(j - 1 + n) % n], c1 = pts[j]; return c0 < c1 ? `${s}:${idx((c0 + c1) / 2)}` : `${s}:${sorted.length}+${s}:0`; }));
    });
    a.scene.joints = joints; shown = { J: joints, C: Cn, per, how, keys, bad: false, stand: false, noOrder: false, ...extra }; cache = null;
    a.scene.prunePieces();
    const ap = app(); ap.disc.onScene(); ap.display.onJoints(); if (ap.updateSummaries) ap.updateSummaries();
  }
  /** joints that were not put there from here (the annealing moved them, a scene came with them): a joint is its point
   *  and the joint length round it; a ring is open at its seam in the app, so it has a joint there */
  function perOfScene(Cn, J) {
    const G = woven(), jl = +P().joint_length || 0;
    return Cn.strands.map((st, s) => {
      const g = G[s]; if (!g || g.K < 2) return null;
      const list = (J[s] || []).map(Number).filter((x) => x > 0 && x < g.L).sort((x, y) => x - y), n = list.length;
      if (!g.ring) return n ? ownPieces(st, Array.from({ length: n + 1 }, (_, i) => [i ? uOf(g, list[i - 1] - jl / 2) : 0, i < n ? uOf(g, list[i] + jl / 2) : st.K - 1])) : null;
      const B = [0, ...list, g.LW];
      return ownPieces(st, Array.from({ length: n + 1 }, (_, i) => [uOf(g, B[i] - jl / 2), uOf(g, B[i + 1] + jl / 2)]));
    });
  }
  function current() {
    const a = A(), Cn = C(), J = a.scene.joints || {};
    if (shown && shown.J === J && shown.C === Cn) return shown;
    const key = `${ident(J)}:${sig(J)}:${+P().joint_length || 0}:${ident(Cn)}:${ident(a.model)}:${a.model.st.iteration}:${a.disc || a.discResult ? 1 : 0}`;
    if (seen && seen.key === key) return seen;
    return (seen = { key, J, C: Cn, per: perOfScene(Cn, J), how: !hasJoints() ? 'none' : a.disc || a.discResult ? 'annealed' : 'scene', keys: null, bad: false, stand: false, noOrder: false });
  }
  /** the weaving order at settings s: from Assemble when it is open on this lattice, else from its planner with the
   *  standard plan → { per, stand } · 'pending' while the planner loads · null when there is none to be had */
  function orderPer(s) {
    const Cn = C(), a = A(), reg = REG.assemble;
    if (reg && safe(() => reg.ready(), false)) { const J = safe(() => reg.orderJoints(s, Cn)), per = J ? unpackJoints(Cn, J) : null; if (per) return { per, stand: false }; }
    if (!a.meshBytes || !a.mesh) return null;
    if (ASM === null) { loadPlanner(); return 'pending'; }
    if (!ASM) return null;
    const J = standOrder(a.meshBytes, a.meshName || 'lattice.obj', (+a.scene.mesh.scale || 1) * u(), s), per = J ? unpackJoints(Cn, J) : null;
    return per ? { per, stand: true } : null;
  }
  const weightEl = (k) => m.root.querySelector(`#disc-weights [data-w="${k}"]`);
  const field = (label, id, o = {}) => ({ label, ...o, get: () => +$(id).value, set: (v) => typeIn($(id), v) });
  const ad = {
    id: 'simulate', name: 'Simulate', maxKnots: MAX_KNOTS,
    rules: ['order', 'even', 'full', 'one'],
    ruleOff: () => '',
    ready: () => { const a = m.WS.app && m.WS.app.A; return !!(a && a.scene && a.model && a.topo && a.model.st); },
    unit: () => ({ name: A().scene.units.length, cm: u() }),
    latticeKey: () => `${ident(A().scene)}:${ident(A().meshBytes)}:${ident(A().model)}`,
    edge: () => reference().edge * u(),
    spacing: () => C().spacing,
    lengthFor: (s) => (s.overlap.mode === 'length' ? s.overlap.length : s.overlap.knots * ad.spacing()),
    overlapNote: () => '',
    read() { const p = P(), jl = +p.joint_length || 0; return { cut: +p.max_length * u(), length: jl > 0 ? jl * u() : null }; },   // (no joint length: nothing chosen there yet, the panel's overlap stands)
    hasOwn: () => hasJoints() && !(shown && A().scene.joints === shown.J),
    busy: () => !!A().discRunning,
    apply(s, J) {
      const k = u();
      const w = weightEl('clearance'); if (w && +w.value !== 0) { w.value = 0; fire(w, 'input'); fire(w); }   // a joint runs like an overlap, also across knots (Ji, 5 Dec): nothing keeps it clear of them
      typeIn($('nb-dmax'), s.cut / k); typeIn($('nb-djoint'), ad.lengthFor(s) / k);
      if (!canPlace()) return { mode: 'computed', joints: null };
      const Cn = C(), fit = J ? unpackJoints(Cn, J) : null;
      if (fit) { place(fit, J.how || 'rule', { stand: !!J.stand }); return { mode: 'taken', joints: ad.joints() }; }
      if (s.rule === 'order') {
        const o = orderPer(s); if (o === 'pending') return { mode: 'pending', joints: null };
        if (o) { place(o.per, 'order', { stand: o.stand }); return { mode: 'computed', joints: ad.joints() }; }
        const r = jointsByRule(Cn, { ...s, rule: 'even' }); place(r.per, 'rule', { bad: r.bad, noOrder: true });   // (a scene without a lattice file has no weaving order)
        return { mode: 'computed', joints: ad.joints() };
      }
      const r = jointsByRule(Cn, s); place(r.per, 'rule', { bad: r.bad });
      return { mode: 'computed', joints: ad.joints() };
    },
    joints() { const cur = current(); return packJoints(cur.C, cur.per, { how: cur.how === 'none' ? 'scene' : cur.how, src: 'simulate', ...(cur.stand ? { stand: true } : {}) }); },
    jointsKey() { const a = A(), J = a.scene.joints || {}; return `${ident(J)}:${sig(J)}:${+P().joint_length || 0}:${shown && shown.J === J ? ident(shown) : 0}`; },
    shows(J) { const cur = current(), per = J ? unpackJoints(cur.C, J) : null; return !!per && samePieces(cur.C, per, cur.per); },
    fits: (J) => !!J && !!unpackJoints(C(), J),
    state() {
      const a = A(), cur = current(), k = u(), key = `s${ident(cur)}:${ident(a.model)}:${a.model.st.iteration}:${k}`;
      if (cache && cache.key === key) return cache;
      const G = woven(); let nP = 0, nJ = 0, wl = 0;
      const strands = spansOf(cur.C, cur.per).map((sp) => {
        const g = G[sp.s], n = sp.pieces.length; nP += n; nJ += sp.ring ? n : n - 1;
        const pieces = sp.pieces.map((p, j) => {
          if (g) { let a0 = wOf(g, p.u0), a1 = wOf(g, p.u1); if (!sp.ring) { if (j === 0) a0 = 0; if (j === n - 1) a1 = g.L; } wl = Math.max(wl, a1 - a0); }   // (as woven, with the ends of the lath beyond its last knots)
          return { id: cur.keys && cur.keys[sp.s] ? cur.keys[sp.s][j] : `${sp.s}:${j}`, label: n > 1 ? `lath ${sp.s} · piece ${j}` : `lath ${sp.s}`, s0: p.s0, s1: p.s1, length: p.length };
        });
        return { id: sp.s, label: `lath ${sp.s}`, length: sp.length, ring: sp.ring, pieces };
      });
      const notes = [];
      if (cur.noOrder) notes.push({ warn: true, text: 'This scene has no lattice file, so there is no weaving order for it: the joints are set evenly.' });
      if (cur.stand) notes.push({ warn: false, text: 'The weaving order of Assemble\'s standard plan. Assemble puts its own plan in its place when that differs.' });
      return (cache = { key, strands, pieces: nP, joints: nJ, how: cur.how, bad: !!cur.bad, notes, woven: wl * k });
    },
    suggest(s, put, done) { const Cn = C(); return suggestRows(Cn, s, s.rule === 'order' ? (t) => { const o = orderPer(t); return o === 'pending' ? o : o ? o.per : byRule(Cn)({ ...t, rule: 'even' }); } : byRule(Cn), put, done); },
    suggestKey: () => `${ident(A().model)}:${REG.assemble && safe(() => REG.assemble.ready(), false) ? safe(() => REG.assemble.suggestKey(), '') : ''}`,
    canSuggest: true,
    advanced: {
      run: {
        toggle: () => $('btn-disc-run').click(), running: () => !!A().discRunning,
        step: (n) => { const e = $('nb-disc-step'); if (e) e.value = Math.max(1, n | 0); $('btn-disc-step').click(); },
        clear: () => $('btn-disc-reset').click(),
        /** the app's own line; it counts the joints it moves, and a ring has one more where it closes (its seam) */
        text() { const t = $('disc-text') ? $('disc-text').textContent : '', cur = current(), seams = cur.how === 'annealed' ? cur.C.strands.filter((x) => x.ring).length : 0; return seams ? t.replace(/^(\d+) joints/, `$1 joints moved, ${seams} more where the rings close`) : t; },
        title: 'Moves the joints along the laths to lower the score below (simulated annealing), starting from an even division. Curvature and lengths need no solve; structural needs a solved state. The joints it finds are the shared ones: Assemble weaves them.',
      },
      weights: WEIGHTS.map(([k, label, title]) => ({ key: k, label, title, get: () => +(P().weights || {})[k] || 0, set: (v, done) => { const e = weightEl(k); if (!e) return; e.value = v; fire(e, 'input'); if (done) fire(e); } })),
      layer: { options: LAYERS, get: () => P().structural_layer, set: (v) => { const e = $('sel-dlayer'); if (e) { e.value = v; fire(e); } }, note: () => ($('ro-dneeds') ? $('ro-dneeds').textContent : '') },
      fields: [field('extra joints / strand', 'nb-dextra', { min: 0, step: 1 })],
      annealing: [field('temperature steps', 'nb-diter', { min: 1, step: 10 }), field('neighbours / step', 'nb-dmll', { min: 1, step: 10 }), field('initial temperature', 'nb-dtemp', { step: 'any' }), field('cooling', 'nb-dcool', { step: 0.001 }), field('seed', 'nb-dseed', { step: 1 })],
    },
    pick(id) { const ap = app(); if (!ap.setPieceSelection) return; ap.setPieceSelection(new Set(id == null || id === 'null' ? [] : String(id).split('+'))); },
    layers: LAYERS,
    layerUnit(layer) { const un = A().scene.units; return layer === 'disp' ? un.length : layer === 'N' ? un.force : `${un.force}·${un.length}`; },
    momentsKey: () => { const a = A(); return `${ident(a.model)}:${ident(a.results)}:${sig(a.scene.joints)}:${+P().joint_length || 0}:${fields ? 1 : 0}`; },
    /** every joint with the value of a result layer at it: at the joint itself, the largest inside the joint's length,
     *  and that as a share of the largest in the whole structure */
    moments(layer) {
      const a = A(), st = a.model.st, res = a.results, J = a.scene.joints || {}, k = u(), jl = +P().joint_length || 0;
      const solved = !!(res && st.iteration > 0 && fields), rows = [];
      const V = solved ? fields.nodeValues(st, res, layer) : null; let top = 0;
      if (V) for (let i = 0; i < V.length; i++) top = Math.max(top, Math.abs(V[i]));
      for (const g of woven()) {
        const list = (J[g.s] || []).map(Number).filter((x) => x > 0 && x < g.L).sort((x, y) => x - y);
        list.forEach((sj, i) => {
          let at = 0, peak = 0;
          if (V) {
            let j = 0; while (j + 1 < g.n - 1 && g.arc[j + 1] < sj) j++;
            const span = g.arc[j + 1] - g.arc[j], t = span > 0 ? (sj - g.arc[j]) / span : 0; at = (1 - t) * V[g.i0 + j] + t * V[g.i0 + j + 1];
            peak = Math.max(Math.abs(V[g.i0 + j]), Math.abs(V[g.i0 + j + 1]));
            for (let q = 0; q < g.n; q++) if (Math.abs(g.arc[q] - sj) <= jl / 2) peak = Math.max(peak, Math.abs(V[g.i0 + q]));
          }
          rows.push({ id: `${g.s}:${i + 1}`, lath: g.s, n: i + 1, s: sj * k, at, peak, share: top > 0 ? peak / top : 0 });
        });
      }
      rows.sort((x, y) => y.peak - x.peak || x.lath - y.lath || x.n - y.n);
      return { solved, rows, top, unit: ad.layerUnit(layer), length: jl * k };
    },
  };
  REG.simulate = ad;
  return ad;
}
