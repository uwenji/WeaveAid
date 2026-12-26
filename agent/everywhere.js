// Commands 1 to 4: say what is open, a picture, open, export.
import { W, front, newest, made, shot, view, kept, keep, b64, bytes, cm, round, until, NAME, sleep } from './run.js';
import { examples } from '../shared/examples.js';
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
    return { data: { [about.replace(' ', '_')]: PARTS[ws][what](m) } };
  }
  const data = { in_front: NAME[w.state.ws], shared_lattice: shared() };
  for (const id of ['model', 'assemble', 'simulate']) { const m = w.M[id]; try { data[id] = m?.ready && m.WS.app ? PARTS[id].summary(m) : 'not opened yet'; } catch { data[id] = 'opening'; } }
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
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(), called = (x, n) => same(x.name, n) || (x.note && same(`${x.name}: ${x.note}`, n)) || (x.id && same(x.id, n));   // the name, the line of the list, or the id
async function lattice({ name, fileName, data, scale }, to, ctx, replace) {
  const w = W(), before = shared();
  if (to === 'simulate' && w.M.simulate?.ready) simulate.guard(w.M.simulate, replace, 'Another lattice');
  try { w.store.set({ name, fileName, bytes: data, scale, sourceKind: 'file' }, null); } catch { throw new Error(`${fileName} is not a lattice WeaveAid can read (OBJ or STL).`); }
  if (!w.store.lattice.triangles) throw new Error(`${fileName} has no triangles: a lattice is a triangle mesh.`);
  if (w.M.model) w.M.model.share = false; made.by = 'file';
  const { m } = await newest(to, ctx, {}); return { m, before };
}
async function open(args, ctx) {
  const w = W(), to = args.in || 'assemble', ex = await examples();
  const n = [args.example, args.file, args.kept].filter((x) => x != null).length; if (n > 1) throw new Error('Give one of example, file or kept.');
  if (args.kept != null) {
    const k = kept.find((x) => same(x.name, args.kept)); if (!k) throw new Error(`Nothing is kept under the name ${args.kept}. Kept: ${kept.map((x) => x.name).join(', ') || 'nothing'}.`);
    if (k.kind === 'scene') { const m = await front('simulate', ctx); simulate.guard(m, args.replace, 'The kept scene'); simulate.restore(m, k.snapshot); made.by = 'file'; await sleep(400); return { data: { opened: k.name, simulate: simulate.summary(m) }, picture: await shot(m), said: k.name }; }
    const r = await lattice({ name: stem(k.fileName), fileName: k.fileName, data: k.bytes, scale: k.scale }, to, ctx, args.replace);
    return { data: { opened: k.name, in: NAME[to], lattice: shared(), before: r.before }, picture: await shot(r.m), said: k.name };
  }
  if (args.example != null) {
    const s = ex.scenes.find((x) => called(x, args.example) || same(stem(x.file.split('/').pop()), args.example)), l = ex.lattices.find((x) => called(x, args.example));
    if (l && !(s && args.as === 'scene')) {
      const r = await fetch(l.url); if (!r.ok) throw new Error(`The example ${l.name} could not be read.`);
      const o = await lattice({ name: stem(l.file.split('/').pop()), fileName: l.file.split('/').pop(), data: new Uint8Array(await r.arrayBuffer()), scale: l.scale }, to, ctx, args.replace);
      return { data: { opened: l.name, in: NAME[to], lattice: shared(), ...(l.note ? { note: l.note } : {}), before: o.before }, picture: await shot(o.m), said: l.name };
    }
    if (s) { const m = await front('simulate', ctx); simulate.guard(m, args.replace, 'Another scene'); await simulate.example(m, s.url); made.by = 'file'; await sleep(400); return { data: { opened: s.name, simulate: simulate.summary(m) }, picture: await shot(m), said: s.name }; }
    if (ex.surfaces.some((x) => same(x.name, args.example))) throw new Error(`${args.example} is a surface: grow a lattice on it with weaveaid_grow (surface, height_cm, and sites or edge_a_cm).`);
    throw new Error(`There is no example ${args.example}. Call this without values for the list.`);
  }
  if (args.file != null) {
    const F = args.files || [], f = F[0]; if (!f) throw new Error('The file did not arrive.');
    const end = f.name.split('.').pop().toLowerCase(), as = args.as || (end === 'json' ? 'scene' : ['ply', 'off', 'lshc'].includes(end) ? 'surface' : 'lattice');
    if (as === 'scene') {
      if (end !== 'json') throw new Error('A scene is a .json file.'); const m = await front('simulate', ctx); simulate.guard(m, args.replace, 'Another scene');
      await simulate.files(m, F.map((x) => new File([bytes(x.data)], x.name))); made.by = 'file'; await sleep(400); return { data: { opened: f.name, simulate: simulate.summary(m) }, picture: await shot(m), said: f.name };
    }
    if (as === 'surface') { const r = await model.surfaceFile({ ...args, name: f.name, data: bytes(f.data) }, ctx); return { ...r, said: f.name }; }
    if (!['obj', 'stl'].includes(end)) throw new Error('A lattice is an .obj or .stl file. Give as: surface to grow on this mesh.');
    const o = await lattice({ name: stem(f.name), fileName: f.name, data: bytes(f.data) }, to, ctx, args.replace);
    return { data: { opened: f.name, in: NAME[to], lattice: shared(), before: o.before }, picture: await shot(o.m), said: f.name };
  }
  if (args.in) {
    if (to === 'simulate' && w.M.simulate?.ready && w.store.stale('simulate')) simulate.guard(w.M.simulate, args.replace, 'The newest lattice');
    const { m, taken } = await newest(to, ctx, { guard: (x) => { if (to === 'simulate') simulate.guard(x, args.replace, 'The newest lattice'); } });
    return { data: { in: NAME[to], lattice: shared(), ...(taken ? { taken } : { note: `${NAME[to]} shows the newest lattice already` }) }, picture: await shot(m), said: `newest lattice in ${NAME[to]}` };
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
  const data = { exported: what }; if (text && /\.(json|csv|obj|txt)$/i.test(files[0].name)) { const t = new TextDecoder().decode(files[0].raw); data.text = t.slice(0, 20000); if (t.length > 20000) data.text_is_cut = `the first 20 000 of ${t.length} characters`; }
  return { data, files: files.map((f) => ({ name: f.name, data: b64(f.raw) })), said: files[0].name };
}
export const commands = { look, picture, open, export: exportFile };
