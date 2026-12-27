// The ready data of the tutorial's "Skip the wait": node tools/make_tutorial_ready.cjs [address] [field|run]
// It walks through the snowman tutorial in a headless browser (python3 serve.py first; the address defaults to
// http://localhost:8090/weave/) and keeps what the real runs come to, in examples/tutorial/ (snowman.json says what is in snowman-field.bin and
// snowman-run.bin; shared/ready.js reads them):
//   field  the field of Model on the surface snowmen, 30 cm tall, grown at a = 2.89 cm for 9604 steps: 163 sites, closed
//   run    the state of Simulate's solver on that lattice, with a support at the base (the knots in the lowest 12 % of the
//          height) and the ground on, at the end of the run
// Each part takes two to three minutes. Run both again when the surface, Model's growth, the landing scene of Simulate or its
// solver change: the tutorial still works with old data, but "Skip the wait" then opens nothing that fits.
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
const BASE = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'http://localhost:8090/weave/';
const only = process.argv.slice(2).filter((a) => !/^https?:/.test(a)), DIR = path.resolve(__dirname, '..', 'examples', 'tutorial'), STEPS = 9604, A = 33.26750644528021;
const size = { f4: 4, f8: 8, u1: 1 };
const fileOf = (k) => (k === 'field' ? 'snowman-field.bin' : 'snowman-run.bin');
/** the arrays one after the other, each at a multiple of 8 bytes */
function write(meta, arr) {
  const index = {}, parts = {};
  for (const [k, [type, b64]] of Object.entries(arr)) { const b = Buffer.from(b64, 'base64'), f = fileOf(k), p = (parts[f] ??= []), at = p.reduce((n, x) => n + x.length, 0); index[k] = [type, at, b.length / size[type], f]; p.push(b, Buffer.alloc((8 - b.length % 8) % 8)); }
  fs.mkdirSync(DIR, { recursive: true }); for (const [f, p] of Object.entries(parts)) { const b = Buffer.concat(p); fs.writeFileSync(path.join(DIR, f), b); console.log(`examples/tutorial/${f}: ${(b.length / 1024).toFixed(0)} KB`); }
  const { surface = 'snowmen', a, steps, sites, run } = meta, list = Object.entries(index).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  fs.writeFileSync(path.join(DIR, 'snowman.json'), JSON.stringify({ surface, a, steps, sites, run }, null, 1).replace(/\n\}$/, `,\n "arrays": {\n${list}\n }\n}\n`));
}
function read() {
  const f = path.join(DIR, 'snowman.json'); if (!fs.existsSync(f)) return { meta: {}, arr: {} };
  const { arrays, ...meta } = JSON.parse(fs.readFileSync(f)), files = {};
  return { meta, arr: Object.fromEntries(Object.entries(arrays).map(([k, [t, at, n, name]]) => { const b = (files[name] ??= fs.readFileSync(path.join(DIR, name))); return [k, [t, b.subarray(at, at + n * size[t]).toString('base64')]]; })) };
}
/** in the page: an array as [type, base64] */
const PACK = `window.__pack = (a, T) => { const v = T.from(a), u = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return [{ Float32Array: 'f4', Float64Array: 'f8', Uint8Array: 'u1' }[T.name], btoa(s)]; };`;
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 900, height: 700 } }); page.on('pageerror', (e) => console.log('page:', e.message));
  await page.addInitScript(PACK); await page.goto(BASE); await page.waitForFunction(() => window.weave?.guide?.card === 'start', null, { timeout: 60000 });
  const task = (i) => page.waitForFunction((i) => window.weave.guide.state.i === i && window.weave.guide.state.phase === 'run', i, { timeout: 120000 }), g = (f) => page.evaluate((f) => window.weave.guide[f](), f);
  await page.waitForTimeout(4000); await g('start'); await task(0); let { meta, arr } = read();        // (the page has put its landing lattice in by then)
  if (!only.length || only.includes('field')) {
    await page.evaluate(([a, n]) => { const m = window.weave.M.model, s = m.WS.app.S, e = m.$('nb-a'); window.weave.guide.leave(); e.value = a; e.dispatchEvent(new Event('change', { bubbles: true })); s.asBefore?.(); s.api.run(n); }, [A, STEPS]);
    await page.waitForFunction((n) => { const s = window.weave.M.model.WS.app.S; return s.solver.steps >= n && !s.pumping; }, STEPS, { timeout: 600000, polling: 1000 });
    const r = await page.evaluate(() => { const s = window.weave.M.model.WS.app.S; return { steps: s.solver.steps, sites: s.lat.P.length / 3, tris: s.lat.tris.length / 3, field: window.__pack(s.solver.u ?? s.solver.field(), Float32Array) }; });
    console.log(`field: ${r.steps} steps, ${r.sites} sites, ${r.tris} triangles`); if (r.steps !== STEPS || r.tris !== 2 * (r.sites - 2)) throw new Error('the lattice does not close'); meta = { ...meta, a: A, steps: r.steps, sites: r.sites }; arr = { field: r.field }; delete meta.run; write(meta, arr);
    await page.reload(); await page.waitForFunction(() => window.weave?.M.model?.ready); g('start'); await task(0);
  }
  if (!only.length || only.includes('run')) {
    g('next'); await task(1); await page.waitForFunction(() => !document.querySelector('.wg-line [data-w="skip"]').disabled); g('skip'); await task(2); g('next'); await task(3);
    // nothing is drawn meanwhile: without a graphics card that is what takes the time
    await page.evaluate(() => { const r = window.weave.M.simulate.WS.app.view.renderer; r.render = () => {}; window.weave.guide.next(); }); await page.waitForTimeout(1500); g('skip'); await task(4); g('next'); await task(5); g('next'); await task(6);
    const t = Date.now(); g('next'); await page.waitForFunction(() => { const A = window.weave.M.simulate.WS.app.A; return A.model.st.iteration > 0 && !A.running; }, null, { timeout: 900000, polling: 200 });
    const r = await page.evaluate(() => {
      const A = window.weave.M.simulate.WS.app.A, md = A.model, s = md.st, c = md.contact, f = md.floor, p = window.__pack, F = Float64Array, out = { X0: p(s.X0, Float32Array), X: p(s.X, F), Q: p(s.Q, F), u: p(s.u, F), nPrev: p(s.nPrev, F), slip: p(s.slip, F), lam: p(s.lam, F), stuck: p(s.stuck, Uint8Array) };
      for (const k of ['theta0', 'rotSlip', 'dent', 'dentE', 'climb', 'tanpsi', 'Fn', 'penAcc']) if (c && c[k]) out['c_' + k] = p(c[k], F);
      if (f) { out.f_ax = p(f.ax, F); out.f_ay = p(f.ay, F); }
      return { arr: out, run: { n: s.n, m: s.m, K: s.K, iteration: s.iteration, residual: s.residual, converged: md.converged, moved: +window.weave.guide.content.test.movedCm().toFixed(3), held: md.anchors.fixedNodes.length } };
    });
    console.log(`run: ${JSON.stringify(r.run)}, ${((Date.now() - t) / 1000).toFixed(0)} s`); if (!r.run.converged) throw new Error('the run has not converged');
    write({ ...meta, run: r.run }, { field: arr.field, ...r.arr });
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
