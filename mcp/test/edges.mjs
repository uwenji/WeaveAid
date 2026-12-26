// What is easily wrong and seldom seen: two lattices at once, a lath too wide for the new one, a scene that breaks, joints of an earlier plan, the names of the laths. About 60 s.
import { readFileSync, writeFileSync } from 'node:fs';
import { serve, claude, browser, connect } from './lib.mjs';
let bad = 0; const ok = (what, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? '  ok  ' : ' FAIL '} ${what}${yes ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
const port = 8845, S = await serve(), C = await claude({ port }), { b, x } = await browser({ port }), p = await x.newPage(); await p.setViewportSize({ width: 640, height: 420 });
const go = (cmd, a = {}) => C.call(cmd, a), app = (f, a) => p.evaluate(f, a), quick = { picture: false };
try {
  const errors = await connect(p, S.url, C); let r = await go('grow', { surface: 'v5Cone_sharp', height_cm: 15, sites: 60, wait_s: 90, ...quick }); await go('freeze', quick); await go('plan', { lath_cm: 50, cut_cm: 12, ...quick }); ok('a lattice of Model, planned', r.data?.growing === false, r.text); const n = r.data.sites;
  // joints: the names of the pieces, and a plan made since
  await go('set_lath', { width_mm: 3, thickness_mm: 0.5 }); await go('supports_and_loads', { remove_supports: 'all', add_supports: [{ place: 'rim' }], self_weight: true, ...quick }); await go('run', { wait_s: 1, ...quick }); await go('run', { pause: true, ...quick });
  r = await go('read_results', { about: 'joints' }); const J = r.data?.joints; ok(`joints: each with the two pieces that meet`, J?.hardest?.length === 8 && J.hardest.every((j) => j.between?.length === 2 && j.between.every((l) => l.startsWith(`${j.in_assemble}.`))) && !J.note, r.text);
  await go('plan', { cut_cm: 9, ...quick }); r = await go('read_results', { about: 'joints' }); ok('after another plan: it says that these are the earlier joints', /planned again/.test(r.data?.joints.note) && !r.data.joints.hardest.some((j) => j.between), r.text);
  // freeze called again only to read, after the person set another size in Assemble
  await app(() => { const e = window.weave.M.assemble.$('nb-h'); e.value = 30; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(700); await go('freeze', quick); r = await go('compare_cut_lengths'); r = (await go('look')).data; ok('the size the person set in Assemble stays', Math.abs(r.assemble.size_cm[2] - 30) < 0.5, r.assemble);
  // two lattices
  await go('open', { example: 'tube, 84 cells' }); r = await go('plan', quick); ok('a lattice opened in Assemble stays, and Model\'s own is named', r.data?.cells === 84 && r.data.notes?.some((t) => t.includes(`${n} sites`)), r.text);
  r = await go('open', { in: 'assemble' }); ok('it is not taken by the way', r.data?.lattice.sites === 84 && /model_lattice/.test(r.data.note), r.text); r = await go('open', { in: 'assemble', model_lattice: true }); ok('it is when asked for, and the other is kept', r.data?.lattice.sites === n && !!r.data.kept_as, r.text);
  // a lath too wide for the lattice that comes in
  await go('open', { example: 'v5 dome (cm)', replace: true }); await go('set_lath', { width_mm: 50 }); await go('supports_and_loads', { add_loads: [{ place: 'top', newton: 50 }], ...quick }); r = await go('open', { example: 'capped cylinder, 158 cells', in: 'simulate' }); ok('a scene with a load is asked for', !!r.data?.needs_yes, r.text);
  const kept = async () => ((await go('look')).data.kept || []).length, k0 = await kept(); r = await go('open', { example: 'capped cylinder, 158 cells', in: 'simulate', replace: true }); ok('too wide: it says what to call', r.error && /weaveaid_set_lath with a width_mm that fits \(\d+(\.\d)? at most\)/.test(r.text) && (await kept()) === k0, r.text);
  r = await go('set_lath', { width_mm: 10 }); ok('that asks for the scene too', !!r.data?.needs_yes && !!r.data.or, r.text); r = await go('set_lath', { width_mm: 10, replace: true }); ok('and then takes the lattice', r.data?.took_lattice && r.data.lath.width_mm === 10 && (await kept()) === k0 + 1, r.text);
  // the names of the laths on a closed shape
  await go('plan', { lath_cm: 100, cut_cm: 60, ...quick });
  await go('supports_and_loads', { remove_supports: 'all', add_supports: [{ place: 'ground ring' }], self_weight: true, ...quick }); await go('run', { wait_s: 1, ...quick }); await go('run', { pause: true, ...quick }); r = await go('read_results', { about: 'joints' }); const names = new Map((r.data?.joints.hardest || []).map((j) => [j.lath, j.in_assemble])); ok('laths of a closed shape: each its own name', names.size > 1 && new Set(names.values()).size === names.size, [...names]);
  // a scene that breaks half way
  const f = (await go('export', { what: 'scene' })).data.saved.map((q) => q.path), sc = JSON.parse(readFileSync(f[0], 'utf8')); sc.anchors = [{ select: { type: 'strand', strand: 999 }, fix: [1, 1, 1, 0, 0, 0] }]; const g = f[0].replace('.json', '_b.json'); writeFileSync(g, JSON.stringify(sc));
  await go('supports_and_loads', { add_loads: [{ place: 'top', newton: 5 }], ...quick }); r = await go('open', { file: g, replace: true }); const left = await app(() => { const A = window.weave.M.simulate.WS.app.A; return [A.model.scene === A.scene, A.scene.loads.point.length]; }); ok('a scene that does not fit together: the one that was open is back', r.error && /still there/.test(r.text) && left[0] && left[1] === 1, [r.text, left]);
  ok('the page had no error of its own', errors.every((e) => /topology|strand|anchor|frame/i.test(e)), errors);
} catch (e) { bad++; console.log(' FAIL ', e); }
await C.close(); await b.close(); S.stop(); console.log(bad ? `${bad} failed` : 'the edges: all good'); process.exit(bad ? 1 : 0);
