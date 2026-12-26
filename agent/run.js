// Carries one command out: finds it, runs it after the one before, and gives back what the server sends to Claude.
//
//   { data, pictures: [{ type, data }], files: [{ name, data }] }
//
// A command is a function (args, ctx) → { data, picture?, files?, said? }. ctx.gone() says that nobody waits any more, ctx.far(text)
// says how far it is. A problem is thrown as an Error with a sentence that Claude can act on.
import { sleep } from './awake.js';

export const W = () => window.weave;
export { sleep };
/** until test() is true; false when the time is over or nobody waits any more */
export async function until(test, seconds = 30, ctx = null, every = 60) {
  const t0 = performance.now();
  for (;;) { let r = false; try { r = await test(); } catch { /* not there yet */ } if (r) return r; if (performance.now() - t0 > 1000 * seconds || ctx?.gone?.()) return false; await sleep(every); }
}
/** something would be lost: the answer is a question for the person, not an error */
export class Yes extends Error { constructor(what, extra = {}) { super(what); this.extra = extra; } }

export const round = (v, n = 3) => (Number.isFinite(v) ? +(+v).toPrecision(n) : null);
/** lengths that something is cut to: always with the tenth */
export const mm = (v) => (Number.isFinite(v) ? +(+v).toFixed(1) : null);
export const cm = (v) => (Number.isFinite(v) ? +(+v).toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) : null);
export const NAME = { model: 'Model', assemble: 'Assemble', simulate: 'Simulate' };

// ------------------------------------------------------------------ workspaces
/** a workspace, in front and with its first lattice in */
export async function front(id, ctx) {
  const w = W(); if (w.state.ws !== id || !w.M[id]) await w.switchTo(id);
  const said = () => { const e = document.getElementById('wv-load'), t = document.getElementById('wv-load-text')?.textContent || ''; return e?.classList.contains('show') && /could not be opened/.test(t) ? t : ''; };
  const ok = await until(() => { if (said()) return true; const m = w.M[id]; return m && m.ready && !m.busy && m.WS.app && (id === 'model' ? m.WS.app.S.carrier && m.WS.app.S.solver : id === 'assemble' ? m.latKey !== undefined && m.WS.app.S.plan : m.latKey !== undefined && m.WS.app.A.model); }, 60, ctx);
  if (said()) throw new Error(said()); if (!ok) throw new Error(`${NAME[id]} did not open in WeaveAid. The person can open it by hand and look for a message there.`);
  return w.M[id];
}
/** when a command last changed the lattice in Model (0: never). half(m): it is still growing. Both are set by model.js */
export const made = { at: 0, half: () => false };
/** the lattice of Model, when it is newer than the shared one: Claude changed it after the last lattice was shared, or the
 *  shared one is Model's own and it went on since. What the person opened or resized elsewhere later on stays the newest. */
function waiting() {
  const w = W(), m = w.M.model, L = w.store.lattice; if (!m?.ready || !(made.at || L?.source === 'model') || (L && L.source !== 'model' && made.at <= L.time)) return null;
  let cur = null; try { cur = w.DEFS.model.lattice.current(m); } catch { /* growing */ } return cur && (cur.key !== m.latKey || m.dirty || L?.source !== 'model') ? cur : null;
}
/** another lattice in Model while the shared one is newer and comes from elsewhere: it is only taken when it is asked for */
export function apart() {
  const w = W(), m = w.M.model, L = w.store.lattice; if (!m?.ready || !L || L.source === 'model' || waiting()) return null;
  try { return w.DEFS.model.lattice.current(m); } catch { return null; }
}
export const apartNote = (cur, id = 'assemble') => `Model holds another lattice (${cur.name}, ${cur.sites} sites), which is not the shared one: weaveaid_open with in: ${id} and model_lattice: true takes it`;
const broken = new Set();
/** the workspace shows the newest lattice; { taken: its name, half: it was still growing } when it changed.
 *  guard(m, lat) throws when work there would be lost, and keeps it otherwise; before(m, lat) runs after it; fits(lat): a
 *  width that before() sets goes with it; force: also over "Keep this one"; own: the lattice of Model, whatever is shared */
export async function newest(id, ctx, { guard, before, fits, force, own } = {}) {
  const w = W(), M = w.M, model = M.model, L = w.store.lattice, half = !!model?.ready && (!!waiting() || w.state.ws === 'model') && made.half(model);
  const stay = !force && !!L && M[id]?.ready && M[id].seen === L.version && w.store.held[id] !== L.version && made.at <= L.time;   // "Keep this one", and nothing was grown by a command since
  if ((waiting() && !stay) || (own && apart())) { model.share = true; w.publish(model, 'grown'); }
  const was = !!M[id], m = await front(id, ctx), lat = w.store.lattice; if (!lat || w.store.held[id] === lat.version) return { m, taken: was ? null : lat?.name || null, half: !was && half };
  const no = new Error(`${NAME[id]} could not take the lattice ${lat.name}.`), nr = `${id} ${lat.version}`;
  if (m.seen === lat.version && !force) { if (broken.has(nr)) throw no; return { m, taken: null, kept: true }; }   // the person chose "Keep this one"
  const wide = () => { const q = w.DEFS[id].lattice.check?.(m, lat), most = widest(lat); if (q) throw new Error(`The newest lattice (${lat.name}, ${lat.sites} sites) ${q.text} Call weaveaid_set_lath with a width_mm that fits${most ? ` (${most} at most)` : ''}: it takes the lattice in the same call. Or grow the lattice at its real size.`); };
  if (!fits?.(lat)) wide(); guard?.(m, lat);                                                         // nothing is changed or kept for a lattice that cannot come in
  if (before) { before(m, lat); await until(() => !(id === 'simulate' && m.WS.app.A.busy), 20, ctx); wide(); }
  await w.take(m, {});
  if (!await until(() => w.store.held[id] === lat.version && !m.busy, 60, ctx)) { broken.add(nr); throw no; }
  await sleep(320); return { m, taken: lat.name, half };                                             // the shell and the shared joints follow within a quarter of a second
}
/** the widest lath in mm that can be woven on a lattice: half its edge a. null when it does not say how large it is */
export const widest = (lat) => (lat.a > 0 && lat.scale > 0 ? Math.floor(50 * lat.a * lat.scale) / 10 : null);
/** what a command says that reads an earlier lattice than the newest one: nothing when there is no newer one */
export function older(id) {
  const w = W(), m = w.M[id], L = w.store.lattice; if (!m?.ready || id === 'model') return {};
  const cur = waiting(), next = cur ? { name: cur.name, sites: cur.sites } : L && w.store.stale(id) && m.seen !== L.version ? L : null; if (!next) return {};
  const here = w.DEFS[id].lattice.current(m); return { older_lattice: `${NAME[id]} still shows the earlier lattice (${here?.sites ?? '?'} sites). The newest is ${next.name} with ${next.sites} sites${cur ? ', in Model' : ''}: ${id === 'assemble' ? 'weaveaid_plan' : 'weaveaid_set_lath without values'} takes it.` };
}
/** the first rows of a long list, and how many there are when it is cut */
export const some = (rows, n = 700) => ({ count: rows.length, ...(rows.length > n ? { cut: `only the first ${n} of ${rows.length}` } : {}), rows: rows.slice(0, n) });

// ------------------------------------------------------------------ pictures
const bytes64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const b64 = (x) => bytes64(typeof x === 'string' ? new TextEncoder().encode(x) : x instanceof Uint8Array ? x : new Uint8Array(x));
export const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const view = (m) => m.WS.app.view;
export async function shot(m, width = 720) {
  await sleep(40); const url = view(m).screenshotDataURL(), im = new Image(); im.src = url; await im.decode();
  const k = Math.min(1, width / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--canvas') || '#f6f6f5'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  return { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1] };
}

// ------------------------------------------------------------------ kept: a copy of what a command replaced
const nth = new Map();
export const kept = [];
export function keep(kind, name, what) { const n = (nth.get(name) || 0) + 1; nth.set(name, n); kept.push({ kind, base: name, name: n > 1 ? `${name} (${n})` : name, time: new Date().toTimeString().slice(0, 5), ...what }); while (kept.length > 8) kept.shift(); return kept.at(-1).name; }
/** the lattice a workspace shows, kept with its own name: marks and the woven order hang on that name */
export function keepLattice(m) { const o = W().DEFS[m.id].lattice.export(m); return o ? keep('lattice', o.fileName, { fileName: o.fileName, lattice: o.name, bytes: o.bytes, scale: o.scale }) : null; }

// ------------------------------------------------------------------ one after the other
let list = null, tail = Promise.resolve(), queue = 0;
const load = async () => (list ??= Object.assign({}, ...(await Promise.all(['./everywhere.js', './model.js', './assemble.js', './simulate.js'].map((f) => import(f)))).map((x) => x.commands)));
export async function run(name, args, ctx) {
  const all = await load(), f = Object.hasOwn(all, name) ? all[name] : null; if (!f) throw new Error(`This WeaveAid page has no command ${name}: it may be an older version than the server. Reload the page.`);
  const go = async () => {
    if (ctx.gone()) throw new Error('stopped');
    ctx.begin?.();
    try {
      const r = (await f(args || {}, ctx)) || {}, out = { data: r.data ?? {}, pictures: [] };
      if (r.picture) out.pictures.push(r.picture); if (r.files) out.files = r.files;
      return { out, said: r.said || '' };
    } catch (e) { if (e instanceof Yes) return { out: { data: { needs_yes: e.message, ...e.extra, then: 'Ask the person. Call this command again with replace: true only after they said yes.' }, pictures: [] }, said: 'asks first' }; throw e; }
  };
  if (name === 'look') return go();                                                                 // reading what is open does not wait for a run
  if (queue > 6) throw new Error('WeaveAid is still busy with earlier commands. Look again in a moment.');
  queue++; const mine = tail.then(go); tail = mine.then(() => {}, () => {}); try { return await mine; } finally { queue--; }
}
