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
/** which lattice the next workspace works on: 'model' after a change in Model through a command, else what the app shares */
export const made = { by: null };
/** the workspace shows the newest lattice; { taken: its name } when it changed. guard(): throws when work there would be lost */
export async function newest(id, ctx, { guard, fit } = {}) {
  const w = W(), M = w.M, model = M.model;
  if (made.by === 'model' && model?.ready) {
    const cur = w.DEFS.model.lattice.current(model);
    if (cur && (cur.key !== model.latKey || model.dirty || w.store.lattice?.source !== 'model')) { model.share = true; w.publish(model, 'grown'); }
  }
  const was = !!M[id], m = await front(id, ctx), lat = w.store.lattice; if (!lat || w.store.held[id] === lat.version) return { m, taken: was ? null : lat?.name || null };
  if (m.seen === lat.version && made.by !== 'model') return { m, taken: null, kept: true };       // the person chose "Keep this one"
  guard?.(m, lat);
  const q = w.DEFS[id].lattice.check?.(m, lat); if (q && !fit) throw new Error(`The newest lattice (${lat.name}, ${lat.sites} sites) ${q.text} Give the lath a width that fits with weaveaid_set_lath, or grow the lattice at its real size.`);
  await w.take(m, {});
  if (!await until(() => w.store.held[id] === lat.version && !m.busy, 60, ctx)) throw new Error(`${NAME[id]} could not take the lattice ${lat.name}.`);
  await sleep(320); return { m, taken: lat.name };                                                   // the shell and the shared joints follow within a quarter of a second
}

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
export const kept = [];
export function keep(kind, name, what) { const n = kept.filter((k) => k.base === name).length; kept.push({ kind, base: name, name: n ? `${name} (${n + 1})` : name, time: new Date().toTimeString().slice(0, 5), ...what }); while (kept.length > 8) kept.shift(); return kept.at(-1)?.name; }

// ------------------------------------------------------------------ one after the other
let list = null, tail = Promise.resolve(), waiting = 0;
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
  if (waiting > 6) throw new Error('WeaveAid is still busy with earlier commands. Look again in a moment.');
  waiting++; const mine = tail.then(go); tail = mine.then(() => {}, () => {}); try { return await mine; } finally { waiting--; }
}
