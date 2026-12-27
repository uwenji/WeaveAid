// Commands 1 to 4: say what is open, a picture, open, export.
import { W, front, newest, older, apart, apartNote, keepLattice, shot, view, kept, b64, bytes, cm, round, until, NAME, sleep } from './run.js';
import { examples } from '../shared/examples.js';
import { describe } from '../shared/lattice.js';
import * as model from './model.js';
import * as assemble from './assemble.js';
import * as simulate from './simulate.js';

const PARTS = { model, assemble, simulate };
const DIRS = { front: [0, -1, 0.12], back: [0, 1, 0.12], left: [-1, 0, 0.12], right: [1, 0, 0.12], top: [0, 0, 1], below: [0, 0, -1], corner: [0.55, -0.72, 0.42] };
const LISTS = { 'singular sites': ['model', 'sites'], laths: ['model', 'laths'], cells: ['assemble', 'cells'], pieces: ['assemble', 'pieces'], marks: ['assemble', 'marks'] };

function shared() {
  const w = W(), L = w.store.lattice; if (!L) return null; const k = L.scale > 0 ? L.scale : null;
  return { name: L.name, sites: L.sites, ...(k ? { edge_a_cm: cm(L.a * k), size_cm: L.size.map((v) => cm(v * k)) } : { edge_a_units: round(L.a), size_units: L.size.map((v) => round(v)), note: 'the file gives no scale' }), from: L.source ? NAME[L.source] : 'a file' };
}
async function look({ about = 'overview' }) {
  const w = W();
  if (about !== 'overview') {
    const [ws, what] = LISTS[about], m = w.M[ws]; if (!m?.ready) throw new Error(`${NAME[ws]} is not open yet: nothing to list.`);
    return { data: { ...older(ws), [about.replace(' ', '_')]: PARTS[ws][what](m) } };
  }
  const data = { in_front: NAME[w.state.ws], shared_lattice: shared() };
  for (const id of ['model', 'assemble', 'simulate']) { const m = w.M[id]; try { data[id] = m?.ready && m.WS.app ? { ...PARTS[id].summary(m), ...older(id) } : 'not opened yet'; } catch { data[id] = 'opening'; } }
  const own = apart(); if (own && data.model?.surface) data.model.not_shared = apartNote(own);
  if (kept.length) data.kept = kept.map((k) => ({ name: k.name, kind: k.kind, at: k.time }));
  return { data };
}

async function picture({ workspace, from, width = 720 }, ctx) {
  const m = await front(workspace || W().state.ws, ctx), v = view(m);
  if (from) v.lookFrom(DIRS[from], { ms: 0, dist: v.fitDistance(), target: typeof v.centre === 'function' ? v.centre() : v.center, zoom: v.fitZoom() });
  return { data: { workspace: NAME[m.id], ...(from ? { from } : {}) }, picture: await shot(m, width) };
}

// ------------------------------------------------------------------ open
const stem = (f) => f.replace(/\.[^.]+$/, '');
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(), of = (x) => stem((x.file || '').split('/').pop());
/** an example by its name, the line of the list, its id, its file, or the first words of its name when only one has them */
function called(list, n) {
  const all = list.find((x) => same(x.name, n) || (x.note && same(`${x.name}: ${x.note}`, n)) || (x.id && same(x.id, n)) || same(of(x), n)); if (all) return all;
  const L = list.filter((x) => same(x.name.split(',')[0], n)); return L.length === 1 ? L[0] : undefined;
}
const guarded = (to, replace, what) => { const m = W().M[to]; return m?.ready ? PARTS[to].guard(m, replace, what) : null; };
const more = (o) => ({ ...(o.notes?.length ? { notes: o.notes } : {}), before: o.before });
async function lattice({ name, fileName, data, scale, height_cm }, to, ctx, replace) {
  const w = W(), before = shared(), notes = [], D = (() => { try { return describe(fileName, data); } catch { return null; } })();
  if (height_cm) { if (!(D?.size[2] > 1e-9)) throw new Error(`${fileName} is flat, so a height cannot give its size.`); scale = height_cm / D.size[2]; }
  else if (D && !(scale > 0) && !(D.scale > 0)) { scale = 1; notes.push('the file does not say how large it is: 1 unit was taken as 1 cm. Tell the person the size, and open it again with height_cm if it is wrong'); }
  if (!replace) guarded(to, false, 'Another lattice');                                                 // asks before anything changes; what is there is kept once the new one fits
  try { w.store.set({ name, fileName, bytes: data, scale, sourceKind: 'file' }, null); } catch { throw new Error(`${fileName} is not a lattice WeaveAid can read (OBJ or STL).`); }
  if (!w.store.lattice.triangles) throw new Error(`${fileName} has no triangles: a lattice is a triangle mesh.`);
  if (w.M.model) w.M.model.share = false;
  let k = null; const { m } = await newest(to, ctx, { guard: (x) => { k = PARTS[to].guard(x, true); } }); if (k) notes.push(`what was in ${NAME[to]} is kept as ${k}`); return { m, before, notes };
}
async function open(args, ctx) {
  const w = W(), to = args.in || 'assemble', ex = await examples();
  const n = [args.example, args.file, args.kept].filter((x) => x != null).length; if (n > 1) throw new Error('Give one of example, file or kept.');
  const H = args.height_cm, scene = async (name, what, load) => {                                      // a scene brings its own size
    if (H != null) throw new Error('height_cm is for a surface or a lattice: a scene has its own size.');
    const m = await front('simulate', ctx), k = simulate.guard(m, args.replace, what); await load(m); await sleep(400);
    return { data: { opened: name, simulate: simulate.summary(m), ...(k ? { notes: [`the scene that was here is kept as ${k}`] } : {}) }, picture: await shot(m), said: name };
  };
  if (args.kept != null) {
    const k = kept.find((x) => same(x.name, args.kept)); if (!k) throw new Error(`Nothing is kept under the name ${args.kept}. Kept: ${kept.map((x) => x.name).join(', ') || 'nothing'}.`);
    if (k.kind === 'scene') return scene(k.name, 'The kept scene', (m) => simulate.restore(m, k.snapshot));
    const r = await lattice({ name: k.lattice || stem(k.fileName), fileName: k.fileName, data: k.bytes, scale: k.scale, height_cm: H }, to, ctx, args.replace);
    return { data: { opened: k.name, in: NAME[to], lattice: shared(), ...more(r) }, picture: await shot(r.m), said: k.name };
  }
  if (args.example != null) {
    const s = called(ex.scenes, args.example), l = called(ex.lattices, args.example);
    if (l && !(s && args.as === 'scene')) {
      const r = await fetch(l.url); if (!r.ok) throw new Error(`The example ${l.name} could not be read.`);
      const o = await lattice({ name: stem(l.file.split('/').pop()), fileName: l.file.split('/').pop(), data: new Uint8Array(await r.arrayBuffer()), scale: l.scale, height_cm: H }, to, ctx, args.replace);
      return { data: { opened: l.name, in: NAME[to], lattice: shared(), ...(l.note ? { about: l.note } : {}), ...more(o) }, picture: await shot(o.m), said: l.name };
    }
    if (s) return scene(s.name, 'Another scene', (m) => simulate.example(m, s.url));
    if (ex.surfaces.some((x) => same(x.name, args.example))) throw new Error(`${args.example} is a surface: grow a lattice on it with weaveaid_grow (surface, height_cm, and sites or edge_a_cm).`);
    throw new Error(`There is no example ${args.example}. Call this without values for the list.`);
  }
  if (args.file != null) {
    const F = args.files || [], f = F[0]; if (!f) throw new Error('The file did not arrive.');
    const end = f.name.split('.').pop().toLowerCase(), as = args.as || (end === 'json' ? 'scene' : ['ply', 'off', 'lshc'].includes(end) ? 'surface' : 'lattice');
    if (as === 'scene') {
      if (end !== 'json') throw new Error('A scene is a .json file.');
      return scene(f.name, 'Another scene', (m) => simulate.files(m, F.map((x) => new File([bytes(x.data)], x.name))));
    }
    if (as === 'surface') { const r = await model.surfaceFile({ ...args, name: f.name, data: bytes(f.data) }, ctx); return { ...r, said: f.name }; }
    if (!['obj', 'stl'].includes(end)) throw new Error('A lattice is an .obj or .stl file. Give as: surface to grow on this mesh.');
    const o = await lattice({ name: stem(f.name), fileName: f.name, data: bytes(f.data), height_cm: H }, to, ctx, args.replace);
    return { data: { opened: f.name, in: NAME[to], lattice: shared(), ...more(o) }, picture: await shot(o.m), said: f.name };
  }
  if (args.in) {
    let k = null; const own = args.model_lattice ? apart() : null, { m, taken } = await newest(to, ctx, { force: true, own: !!own, guard: (x) => { k = PARTS[to].guard(x, args.replace, 'The newest lattice') || (own && to === 'assemble' ? keepLattice(x) : null); } }), left = taken ? null : apart();   // asked for by name: also over "Keep this one"
    return { data: { in: NAME[to], lattice: shared(), ...(taken ? { taken } : { note: `${NAME[to]} shows the ${left ? 'shared' : 'newest'} lattice already${left ? `. ${apartNote(left, to)}` : ''}` }), ...(k ? { kept_as: k } : {}) }, picture: await shot(m), said: `newest lattice in ${NAME[to]}` };
  }
  return { data: { surfaces: ex.surfaces.map((x) => x.name), lattices: ex.lattices.map((x) => (x.note ? `${x.name}: ${x.note}` : x.name)), scenes: ex.scenes.map((x) => x.name), kept: kept.map((k) => `${k.name} (${k.kind})`), use: 'surfaces: weaveaid_grow with surface and height_cm. lattices and scenes: this command with example.' } };
}

// ------------------------------------------------------------------ export
/** the files a button of the app would download, caught on their way */
async function caught(fn) {
  const make = URL.createObjectURL, click = HTMLAnchorElement.prototype.click, blobs = new Map(), got = [];
  URL.createObjectURL = (b) => { const u = make.call(URL, b); blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () { if (this.download && blobs.has(this.href)) got.push({ name: this.download, blob: blobs.get(this.href) }); else click.call(this); };
  try { await fn(); await until(() => got.length, 90); await sleep(60); } finally { URL.createObjectURL = make; HTMLAnchorElement.prototype.click = click; }
  if (!got.length) throw new Error('WeaveAid made no file. Look at the message in its top bar.');
  return Promise.all(got.map(async (g) => ({ name: g.name, raw: new Uint8Array(await g.blob.arrayBuffer()) })));
}
async function exportFile({ what, name, text }, ctx) {
  const w = W(), need = (id) => { const m = w.M[id]; if (!m?.ready || !m.WS.app) throw new Error(`${NAME[id]} is not open yet: there is nothing to export from it.`); return m; };
  const enc = new TextEncoder(); let files;
  if (what === 'lattice') { const m = need(w.state.ws), o = w.DEFS[m.id].lattice.export(m); if (!o?.bytes?.length) throw new Error('There is no lattice yet.'); files = [{ name: o.fileName, raw: o.bytes }]; }
  else if (what === 'plan' || what === 'tapes') { const m = need('assemble'), $ = m.$; m.WS.app[what === 'plan' ? 'exportPlan' : 'exportTapes'](); files = [{ name: $('modal-download').download, raw: enc.encode($('modal-text').value) }]; $('modal').hidden = true; }
  else if (what === 'scene') { const m = need('simulate'), A = m.WS.app.A; files = [...(await caught(() => m.$('btn-save').click())), { name: A.meshName.split('/').pop(), raw: A.meshBytes }]; }
  else if (what === 'results') { const m = need('simulate'); if (!(m.WS.app.A.model.st.iteration > 0)) throw new Error('Nothing is calculated yet: run first.'); files = await caught(() => m.$('btn-export-results').click()); }
  else if (what === 'rhino') { const m = need('simulate'); files = await caught(() => m.WS.app.export3dm()); }
  else if (what === 'picture') { const m = need(w.state.ws); files = [{ name: `${(w.DEFS[m.id].lattice.current(m)?.name || 'weave').replace(/[^\w.-]+/g, '_')}_${m.id}.png`, raw: bytes(view(m).screenshotDataURL().split(',')[1]) }]; }
  else { const k = kept.find((x) => name != null && same(x.name, name)); if (!k) throw new Error(`Give the name of something kept: ${kept.map((x) => x.name).join(', ') || 'nothing is kept'}.`); files = k.kind === 'scene' ? [{ name: `${k.base}.json`, raw: enc.encode(JSON.stringify(k.snapshot.scene, null, 1)) }, { name: k.snapshot.meshName.split('/').pop(), raw: k.snapshot.meshBytes }] : [{ name: k.fileName, raw: k.bytes }]; }
  const from = { plan: 'assemble', tapes: 'assemble', scene: 'simulate', results: 'simulate', rhino: 'simulate' }[what] || (what === 'kept' ? 'model' : w.state.ws), data = { exported: what, ...older(from) }; if (text && /\.(json|csv|obj|txt)$/i.test(files[0].name)) { const t = new TextDecoder().decode(files[0].raw); data.text = t.slice(0, 20000); if (t.length > 20000) data.text_is_cut = `the first 20 000 of ${t.length} characters`; }
  return { data, files: files.map((f) => ({ name: f.name, data: b64(f.raw) })), said: files[0].name };
}
export const commands = { look, picture, open, export: exportFile };
