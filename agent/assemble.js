// Commands 8 to 11: Assemble. Plan, compare cut lengths, go to a step, mark.
import { W, front, newest, older, apart, apartNote, keepLattice, some, shot, cm, mm, until, sleep, Yes } from './run.js';
import { discStore } from '../shared/disc-store.js';
import { statsOf } from '../shared/discretisation.js';

const PATTERN = { hexagonal: 'hex', star: 'star', 'star in rounds': 'rounds', 'hemp leaf': 'hemp', 'mad weave': 'mad' }, patternName = (id) => Object.keys(PATTERN).find((k) => PATTERN[k] === id) || id;
const RULE = { 'weaving order': 'order', even: 'even', 'full laths': 'full', 'one length': 'one' }, ruleName = (id) => Object.keys(RULE).find((k) => RULE[k] === id) || id;
const S_ = (m) => m.WS.app.S, settings = () => discStore.own.assemble || discStore.record?.settings;
const early = (m) => (m.order?.record ? m.order.record.edits.length : 0);

function lengths(m) {
  const set = settings(), d = m.disc.state(), t = statsOf(d.strands.flatMap((x) => x.pieces.map((p) => p.length)), set.lath);
  return {
    lath_cm: mm(set.lath), cut_cm: mm(set.cut), overlap: set.overlap.mode === 'length' ? `${mm(set.overlap.length)} cm` : `${set.overlap.knots} knots`, cut_rule: ruleName(set.rule),
    pieces: d.pieces, joints: d.joints, shortest_cm: mm(t.shortest), longest_cm: mm(t.longest), laths_to_buy: t.laths, waste_percent: +t.offcutPct.toFixed(1), saw_cuts: t.sawCuts,
    warnings: [...(t.over ? [`${t.over} pieces are longer than the lath`] : []), ...(d.bad ? ['the overlap is too long for the pieces'] : []), ...d.notes.map((n) => n.text)],
  };
}
export function summary(m) {
  const S = S_(m), L = lengths(m), w = early(m); if (!L.warnings.length) delete L.warnings;
  return { lattice: S.name, cells: S.w.nV, size_cm: S.size.map((x) => cm(x * S.scale)), edge_a_cm: cm(S.aLattice * S.scale), pattern: patternName(S.pattern), strands: (S.wx || S.w).strands.length, ...L, steps: S.plan.steps.length, step: S.step + 1, start_cell: S.plan.start, ...(w ? { cells_marked_woven: w } : {}), ...(m.order?.state === 'ask' ? { question_on_screen: 'keep the woven order, or take the new plan' } : {}) };
}
export function cells(m) {
  const S = S_(m), w = S.w, p = S.plan, rows = Array.from({ length: w.nV }, (_, c) => [c, w.valence[c], w.boundary[c] ? 'rim' : '', ...[0, 1, 2].map((i) => cm(w.V[3 * c + i] * S.scale)), p.stepOf[c] + 1]);
  const by = (f) => rows.reduce((a, b) => (f(b[5], a[5]) ? b : a)).join(', ');
  return { columns: 'cell, sides, rim, x_cm, y_cm, z_cm (up), step that closes it', highest: by((x, y) => x > y), lowest: by((x, y) => x < y), ...some(rows.map((r) => r.join(', '))) };
}
export function pieces(m) {
  const S = S_(m); return { columns: 'piece, length_cm, knots, picked up at step', ...some(S.plan.pieceList.map((p) => [p.label, mm(p.length * S.scale), p.knots.length, p.intro + 1].join(', '))) };
}
export function marks(m) {
  const S = S_(m), label = (x) => S.plan.pieceList.find((p) => p.strand === x.strand && p.knots.includes(x.knot))?.label;
  return { shown: S.markShow, ...(S.markers.length > 300 ? { cut: `only the first 300 of ${S.markers.length}` } : {}), marks: S.markers.slice(0, 300).map((x) => ({ ...(x.kind === 'cell' ? { cell: x.cell } : { piece: label(x) }), name: x.name, colour: x.colour })), woven_early: m.order?.record ? m.order.record.edits.map((e) => e.cell) : [] };
}
const plain = (m) => { m.discPanel.update(); return until(() => S_(m).plan && !S_(m).tuning, 60); };

/** cells marked as woven: without a yes the command stops here; with it the lattice they belong to is kept, and they come back with it */
export function guard(m, replace, what) {
  const n = early(m); if (!n) return null;
  if (!replace) throw new Yes(`${what} replaces the lattice in Assemble, where ${n === 1 ? '1 cell is' : `${n} cells are`} marked as woven already.`, { would_lose: marks(m).woven_early.map((c) => `cell ${c}, woven`) });
  return keepLattice(m);
}

async function plan(args, ctx) {
  let keptAs = null; const had = W().M.assemble?.ready ? summary(W().M.assemble) : null, { m, taken, kept, half } = await newest('assemble', ctx, { guard: (x) => { keptAs = guard(x, args.replace, 'The newest lattice'); } }), A = m.WS.app, { S } = A; await plain(m);
  if (args.overlap_knots != null && args.overlap_cm != null) throw new Error('Give overlap_knots or overlap_cm, not both.');
  const before = summary(m), s = settings(), lath = args.lath_cm ?? s.lath, near = (a, b) => Math.abs(a - b) < 0.05;
  const now = { pattern: (v) => PATTERN[v] === S.pattern, lath_cm: (v) => near(v, s.lath), cut_cm: (v) => near(v, s.cut), overlap_knots: (v) => s.overlap.mode !== 'length' && s.overlap.knots === v, overlap_cm: (v) => s.overlap.mode === 'length' && near(v, s.overlap.length), cut_rule: (v) => RULE[v] === s.rule, start_cell: (v) => S.plan.start === v };
  const change = Object.keys(now).some((k) => args[k] != null && !now[k](args[k]));                  // a value that is set already changes nothing
  if (args.cut_cm != null && args.cut_cm > lath) throw new Error(`cut_cm (${args.cut_cm}) is longer than the lath (${mm(lath)} cm).`);
  if (args.start_cell != null && args.start_cell >= S.w.nV) throw new Error(`There is no cell ${args.start_cell}: the lattice has cells 0 to ${S.w.nV - 1}.`);
  if (change && early(m) && !args.replace) throw new Yes(`${early(m) === 1 ? '1 cell is' : `${early(m)} cells are`} marked as woven already. A new plan does not follow what is woven.`, { would_lose: marks(m).woven_early.map((c) => `cell ${c}, woven`) });
  if (args.pattern != null && PATTERN[args.pattern] !== S.pattern) { m.root.querySelector(`.patcard[data-pat="${PATTERN[args.pattern]}"]`).click(); await plain(m); if (S.w.pattern.id !== PATTERN[args.pattern]) throw new Error(`The pattern ${args.pattern} could not be woven on this lattice.`); }
  if (['lath_cm', 'cut_cm', 'overlap_knots', 'overlap_cm', 'cut_rule'].some((k) => args[k] != null && !now[k](args[k]))) {
    const n = { ...s, lath, overlap: { ...s.overlap } };                                           // what is not given stays: the panel's own set() would put its defaults there
    n.cut = args.cut_cm ?? (s.cut >= s.lath || s.cut > lath ? lath : s.cut); if (args.cut_rule) n.rule = RULE[args.cut_rule];
    if (args.overlap_knots != null) { n.overlap.mode = 'knots'; n.overlap.knots = args.overlap_knots; } else if (args.overlap_cm != null) { n.overlap.mode = 'length'; n.overlap.length = args.overlap_cm; }
    m.discPanel.set(n); await plain(m);
  }
  if (args.start_cell != null && S.plan.start !== args.start_cell) { A.pickCell(args.start_cell, false); await plain(m); }
  if (m.order?.state === 'ask' && args.replace && !keptAs) {                                     // (the record hangs on the lattice that was just kept: at another size the person is asked on the screen)
    m.order.answer(false); await plain(m); }
  await sleep(320); const data = summary(m);
  const notes = []; if (args.start_cell != null && S.plan.start !== args.start_cell) notes.push(`this pattern begins at cell ${S.plan.start} whatever start is asked`);
  if (taken) data.took_lattice = taken; if (half) notes.push(HALF); if (keptAs) notes.push(`the lattice that was here is kept as ${keptAs}`); if (kept) notes.push('the person chose to keep this lattice here, though a newer one exists'); const other = taken ? null : apart(); if (other) notes.push(apartNote(other));
  if (notes.length) data.notes = notes;
  if (change) { const keys = ['pattern', 'lath_cm', 'cut_cm', 'overlap', 'cut_rule', 'start_cell', 'step', 'pieces', 'laths_to_buy', 'waste_percent']; data.before = Object.fromEntries(keys.map((k) => [k, before[k]])); } else if (taken && had) data.before = { lattice: had.lattice, cells: had.cells };
  return { data, picture: args.picture === false ? null : await shot(m), said: `${data.pieces} pieces, ${data.steps} steps` };
}

const HALF = 'it was still growing: this is the lattice of that moment. Freeze it first (weaveaid_freeze), or call this again when it stands still';
async function compare(_, ctx) {
  const { m, taken, half } = await newest('assemble', ctx, { guard: (x, lat) => { const n = early(x); if (n) throw new Error(`Assemble still shows an earlier lattice with ${n} cells marked as woven, and there is a newer one (${lat.name}, ${lat.sites} sites). Ask the person which one to use: weaveaid_plan takes the newer one, for the earlier one they press "Keep this one" in Assemble.`); } }); await plain(m); const s = settings(), rows = [];
  const all = new Promise((done) => { m.disc.suggest(s, (r) => { if (r.stats?.pieces) rows.push(r); }, () => done(true)); }), ok = await Promise.race([all, until(() => ctx.gone(), 100).then(() => false)]);
  if (!rows.length) throw new Error(ok ? 'No cut length works with this overlap: make the overlap shorter or the lath longer.' : 'Comparing took too long.');
  const few = Math.min(...rows.map((r) => r.stats.laths));
  return { data: { lattice: S_(m).name, cells: S_(m).w.nV, ...(taken ? { took_lattice: taken } : {}), ...(half ? { note: HALF } : {}), lath_cm: mm(s.lath), cut_now_cm: mm(s.cut), overlap: s.overlap.mode === 'length' ? `${mm(s.overlap.length)} cm` : `${s.overlap.knots} knots`, cut_rule: ruleName(s.rule),
    lengths: rows.map((r) => ({ cut_cm: mm(r.cut), pieces: r.stats.pieces, laths_to_buy: r.stats.laths, waste_percent: +r.stats.offcutPct.toFixed(1), shortest_cm: mm(r.stats.shortest), saw_cuts: r.stats.sawCuts, ...(r.stats.laths === few ? { fewest_laths: true } : {}) })) }, said: `${rows.length} lengths` };
}

// ------------------------------------------------------------------ steps
const piece = (m, name) => S_(m).plan.pieceList.find((p) => p.label.toLowerCase() === String(name).trim().toLowerCase());
/** what the hand does at step n (0-based) */
function hand(m, k) {
  const { S } = m.WS.app, st = S.plan.steps[k], L = (p) => (p ? p.label : ''); if (!st) return { step: 0, of: S.plan.steps.length, says: 'nothing is woven yet' };
  const knots = (st.knots || []).map((q) => (q.rim ? 'ends at the rim' : [q.lay || !st.piece ? L(q.subject) : '', q.between ? `between ${L(q.pcUnder)} and ${L(q.pcOver)}` : `${q.goesOver ? 'over' : 'under'} ${L(q.partner)}`, q.join ? `(overlap, knot ${q.overlap} of ${q.n}, lies on ${L(q.other)})` : ''].filter(Boolean).join(' ')));
  return { step: k + 1, of: S.plan.steps.length, says: m.$('h-read')?.title || '', cell: st.cell, cell_sides: st.valence, cell_at_cm: [0, 1, 2].map((i) => cm(S.w.V[3 * st.cell + i] * S.scale)), ...(st.rim ? { at_the_rim: true } : {}), ...(st.piece ? { piece: L(st.piece), [st.cont ? 'goes_on_with_it' : 'picks_it_up']: true } : {}), ...(st.closes ? { closes_the_cell: true } : {}), ...((c) => (c.length ? { closes_as_well: c } : {}))([...S.plan.stepOf].flatMap((s, c) => (s === k && c !== st.cell ? [c] : []))), knots, ...(st.clipsNow ? { clips_held: st.clipsNow } : {}), ...(st.placed ? { woven_early: true } : {}), lath_left_cm: (m.remain?.state?.labels || []).map((x) => ({ end: x.end, cm: cm(x.cm) })) };
}
async function step(args, ctx) {
  const m = await front('assemble', ctx), { S, history } = m.WS.app, n = S.plan.steps.length, given = ['step', 'cell', 'piece', 'move'].filter((k) => args[k] != null); await plain(m);
  if (given.length > 1) throw new Error('Give one of step, cell, piece or move.');
  let k = S.step; const was = S.step + 1;
  if (args.step != null) { if (args.step > n) throw new Error(`There are ${n} steps.`); k = args.step - 1; }
  else if (args.cell != null) { if (args.cell >= S.w.nV) throw new Error(`There is no cell ${args.cell}: the lattice has cells 0 to ${S.w.nV - 1}.`); k = S.plan.stepOf[args.cell]; }
  else if (args.piece != null) { const p = piece(m, args.piece); if (!p) throw new Error(`There is no piece ${args.piece}. They are named like ${S.plan.pieceList.slice(0, 3).map((x) => x.label).join(', ')}; weaveaid_look about: pieces has them all.`); k = p.intro; }
  else if (args.move) k = { next: Math.min(n - 1, S.step + 1), back: Math.max(-1, S.step - 1), first: 0, last: n - 1 }[args.move];
  if (given.length) { history.stop?.(); history.go(k); await sleep(900); }                         // the view turns to the cell first
  return { data: { lattice: S.name, ...older('assemble'), ...hand(m, S.step), ...(given.length ? { before: { step: was } } : {}) }, picture: args.picture === false ? null : await shot(m), said: `step ${S.step + 1}` };
}

async function mark(args, ctx) {
  const m = await front('assemble', ctx), A = m.WS.app, { S, history } = A; await plain(m);
  if ((args.cell == null) === (args.piece == null)) throw new Error('Give a cell or a piece.');
  const c = args.cell, p = args.piece != null ? piece(m, args.piece) : null;
  if (args.piece != null && !p) throw new Error(`There is no piece ${args.piece}.`); if (c != null && c >= S.w.nV) throw new Error(`There is no cell ${c}: the lattice has cells 0 to ${S.w.nV - 1}.`);
  const end = async (data, said) => ({ data: { ...older('assemble'), ...data }, picture: args.picture ? await shot(m) : null, said });
  if (args.woven != null) {
    if (c == null) throw new Error('Woven is for a cell, not for a piece.');
    if (m.order?.state === 'ask') throw new Error('WeaveAid asks the person whether to keep the woven order or take the new plan: that has to be answered on the screen first.');
    const was = S.step + 1, noted = () => !!m.order.record?.edits.some((e) => e.cell === c);
    if (!args.woven) { if (!noted()) throw new Error(`Cell ${c} is not marked as woven early.`); history.go(S.plan.stepOf[c]); const a = m.order.act(c); if (a?.label !== 'Undo woven') throw new Error(`Cell ${c} could not be put back.`); a.run(); }
    else { if (S.plan.stepOf[c] <= S.step) throw new Error(`Cell ${c} is woven already at step ${S.plan.stepOf[c] + 1}; the bar stands at step ${S.step + 1}.`); if (S.plan.kind === 'sequence' || S.plan.guests || !S.plan.fan) throw new Error('With this pattern a cell cannot be woven out of turn.');
      const a = m.order.act(c); if (a?.label !== 'Woven') throw new Error(`Cell ${c} has no woven neighbour at step ${S.step + 1}. Go to the step the person has reached first (weaveaid_go_to_step), and ask for it if you do not know it.`); a.run(); }
    await sleep(200); const next = args.woven && !noted() && S.plan.stepOf[c] <= S.step;           // the plan had it next: the bar went on to it, and there is nothing to note
    return end({ cell: c, woven: noted() || next, ...(next ? { note: 'the plan weaves this cell next anyway: the History bar went on to it' } : {}), cells_marked_woven: early(m), step: S.step + 1, before: { step: was } }, args.woven ? `cell ${c} woven` : `cell ${c} back`);
  }
  const at = () => S.markers.findIndex((x) => (p ? x.kind === 'strip' && x.strand === p.strand && p.knots.indexOf(x.knot) >= p.ovTail && p.knots.indexOf(x.knot) < p.knots.length - p.ovHead : x.kind === 'cell' && x.cell === c));
  const had = at(), old = had >= 0 ? { name: S.markers[had].name, colour: S.markers[had].colour } : 'no mark', on = !args.remove;
  if ((had >= 0) !== on) A.markAt(p ? { kind: 'lath', piece: p.id } : { kind: 'cell', cell: c });
  A.setMarkShow(true); const what = p ? { piece: p.label } : { cell: c };
  if (!on) return end({ ...what, mark: 'none', before: old }, 'mark off');
  const i = at(); if (i < 0) throw new Error('The mark could not be put there.');
  const row = m.root.querySelector(`.mkrow[data-i="${i}"]`), put = (q, v) => { const e = row?.querySelector(q); if (e) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } };
  if (args.name != null) put('.mk-name', args.name); if (args.colour) put('.mk-col', args.colour.toLowerCase());
  const x = S.markers[at()]; return end({ ...what, mark: { name: x.name, colour: x.colour }, before: old }, `mark ${x.name || ''}`.trim());
}
export const commands = { plan, compare_cut_lengths: compare, go_to_step: step, mark };
