// The discretisation the workspaces share: how long a lath is, how long the pieces are cut, how they overlap at a
// joint, by which rule the joints are set, and the joints themselves. Assemble and Simulate both set it; the other one
// is told and offers "Update" or "Keep current" (Ji, 5 Dec 2026: "like lattice (mesh) data from model share to assembly
// and simulate. it will show needs update or keep current"; 6 Dec: "both assembly and simulation take the assembly joint
// and vice versa"). It works like the lattice in store.js, beside it.
//
//   record   = { version, source, time, settings, joints }   what is shared now; null until a workspace has set one
//   settings = { lath, cut, overlap: { mode: 'knots' | 'length', knots, length }, rule: 'order' | 'even' | 'full' | 'one' }
//   joints   = the pieces of every strand as the source shows them, in the form every workspace reads
//              (shared/discretisation.js · packJoints), with how: 'order' | 'rule' | 'annealed' | 'scene'; null: none yet
//
//   lath     the length the material comes in, in centimetres
//   cut      the longest piece, at or below the lath (Suggest length sets it); equal to the lath when nothing is chosen
//   overlap  by knots: two pieces share that many knots (the woven joint) · by length: a zone of that many centimetres
//            (a carpenter joint in solid timber). The mode not in use keeps its last value for when it is chosen again
//   rule     where the joints go: 'order' by the weaving order (Assemble's plan sets them) · 'even', 'full', 'one' by a
//            rule along every strand (shared/discretisation.js · jointsByRule)
//
// held[ws]  the version a workspace shows (undefined: it has not taken any yet)
// own[ws]   the settings a workspace shows; they differ from the record while it is out of date or was kept
// kept[ws]  the user chose "Keep current" there (or the workspace cannot follow the record) and it differs
//
// The settings are kept in the browser, so a reload starts from them. The joints are not: they belong to a lattice, and
// the first workspace that shows the lattice sets them again.

const KEY = 'weave:disc2', KEY1 = 'weave:disc';     // (KEY1: the first version, where the rule was Simulate's alone: its lengths are taken over, its rule is not)
const listeners = new Set();
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

export const DEFAULTS = Object.freeze({ lath: 100, cut: 100, overlap: Object.freeze({ mode: 'knots', knots: 2, length: 10 }), rule: 'order' });
export const RULES = ['order', 'even', 'full', 'one'];

/** any object → well-formed settings (a copy) */
export function clean(s) {
  const o = (s && s.overlap) || {}, lath = Math.max(1, num(s && s.lath, DEFAULTS.lath));
  return {
    lath, cut: Math.min(lath, Math.max(1, num(s && s.cut, lath))),
    overlap: { mode: o.mode === 'length' ? 'length' : 'knots', knots: Math.max(0, Math.round(num(o.knots, DEFAULTS.overlap.knots))), length: Math.max(0, num(o.length, DEFAULTS.overlap.length)) },
    rule: RULES.includes(s && s.rule) ? s.rule : DEFAULTS.rule,
  };
}
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
/** the same discretisation? (the value of the overlap mode that is not in use does not count) */
export function same(a, b) {
  if (!a || !b) return a === b;
  return near(a.lath, b.lath) && near(a.cut, b.cut) && a.rule === b.rule && a.overlap.mode === b.overlap.mode
    && (a.overlap.mode === 'length' ? near(a.overlap.length, b.overlap.length) : a.overlap.knots === b.overlap.knots);
}

function saved() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.settings) return clean(d.settings);
    const d1 = JSON.parse(localStorage.getItem(KEY1) || 'null'); return d1 && d1.settings ? clean({ ...d1.settings, rule: DEFAULTS.rule }) : null;
  } catch { return null; }
}
function save() { try { if (discStore.record) localStorage.setItem(KEY, JSON.stringify({ settings: discStore.record.settings })); } catch { /* private mode */ } }
const tell = () => { for (const fn of [...listeners]) { try { fn(discStore.record); } catch (e) { console.error(e); } } };

const first = typeof localStorage !== 'undefined' ? saved() : null;
export const discStore = {
  record: first ? { version: 1, source: null, time: Date.now(), settings: first, joints: null } : null,
  held: {}, own: {}, kept: {},
  /** ws sets the shared discretisation, with the joints it shows: it is the current one, the others are out of date */
  set(settings, ws, joints = null) {
    const s = clean(settings), version = (discStore.record ? discStore.record.version : 0) + 1;
    discStore.record = { version, source: ws || null, time: Date.now(), settings: s, joints: joints || null };
    if (ws) { discStore.held[ws] = version; discStore.own[ws] = clean(s); discStore.kept[ws] = false; }
    save(); tell(); return discStore.record;
  },
  /** ws shows the shared one now (it has just taken it) */
  take(ws) { const r = discStore.record; if (!r) return; discStore.held[ws] = r.version; discStore.own[ws] = clean(r.settings); discStore.kept[ws] = false; tell(); },
  /** ws keeps its own for now: not asked again until the shared one changes */
  keep(ws, differs = null) { const r = discStore.record; if (!r) return; discStore.held[ws] = r.version; discStore.kept[ws] = differs === null ? !same(discStore.own[ws], r.settings) : !!differs; tell(); },
  /** ws shows settings of its own that were not taken from the record (first entry with joints of its own): it is asked */
  differ(ws, settings) { discStore.own[ws] = clean(settings); if (discStore.held[ws] === undefined) discStore.held[ws] = 0; tell(); },
  stale(ws) { const r = discStore.record; return !!r && discStore.held[ws] !== undefined && discStore.held[ws] !== r.version; },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  /** for tests: forget everything, also what the browser kept */
  reset() { discStore.record = null; discStore.held = {}; discStore.own = {}; discStore.kept = {}; try { localStorage.removeItem(KEY); localStorage.removeItem(KEY1); } catch { /* */ } tell(); },
};
