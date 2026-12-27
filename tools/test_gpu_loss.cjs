#!/usr/bin/env node
/* The browser takes the graphics chip away from the page and gives it back (shared/gpu.js), as an iPad does.

       python3 weave/serve.py &                 # the app has to be running
       node weave/tools/test_gpu_loss.cjs       # about four minutes on a CPU;   parts: views | pictures | model | simulate | none

   views     the canvas of each workspace is lost and given back, in light and in dark, and with the theme switched meanwhile:
             the ground has the colour of the theme, the picture is the one before
   pictures  the graphics process of the browser is ended: views, labels, the cube and the charts look as before (shots=DIR keeps them)
   model     the graphics process of the browser is ended while Model grows (WebGPU in software): the growth goes on and ends
   simulate  as one that was left alone; the same while Simulate runs
   none      no new device is to be had: the CPU solver goes on */
const { chromium } = require('playwright');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/', parts = process.argv.slice(2), part = (n) => !parts.length || parts.includes(n);
const DIR = (parts.find((a) => a.startsWith('shots=')) || '').slice(6); if (DIR) parts.splice(parts.findIndex((a) => a.startsWith('shots=')), 1);
const WEBGPU = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--disable-gpu-process-crash-limit'];
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); } };

async function open(args = [], scheme = 'light') {
  const browser = await chromium.launch({ args }), p = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, colorScheme: scheme })).newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(30000);
  await p.addInitScript(() => { try { localStorage.setItem('weave:shell:guide:seen', '1'); } catch (e) { /* ignore */ } });
  await p.goto(URL0); await p.waitForFunction(() => window.weave?.M?.model?.ready, null, { timeout: 60000 }); await p.waitForTimeout(args.length ? 500 : 5000);
  const go = async (ws) => { await p.click(`#wv-ws [data-ws="${ws}"]`); await p.waitForFunction((ws) => window.weave.M[ws]?.ready && !window.weave.M[ws].busy, ws, { timeout: 60000 }); await p.waitForTimeout(2500); };
  const until = async (f, ms, arg) => { let s; for (const t = Date.now(); Date.now() - t < ms;) { s = await p.evaluate(f, arg); if (s) return s; await p.waitForTimeout(200); } return s; };
  return { browser, p, errors, go, until };
}

async function views() {
  const { browser, p, errors, go } = await open();
  /** the ground beside the model, the theme's own ground, and the whole picture in small */
  const see = (ws) => p.evaluate((ws) => {
    const m = window.weave.M[ws], v = m.WS.app.view, cv = v.renderer.domElement, gl = v.renderer.getContext(), o = new Uint8Array(4); v.needsRender = true; v.render(); gl.readPixels(cv.width - 30, cv.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o);
    const s = document.createElement('canvas'); s.width = 118; s.height = 82; const c = s.getContext('2d', { willReadFrequently: true }); c.drawImage(cv, 0, 0, 118, 82);
    const h = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim(), rgb = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    return { ground: [...o].slice(0, 3), want: rgb, pic: [...c.getImageData(0, 0, 118, 82).data], lost: gl.isContextLost() };
  }, ws);
  const near = (a, b, d = 2) => a.every((x, i) => Math.abs(x - b[i]) <= d), same = (a, b) => a.pic.filter((x, i) => Math.abs(x - b.pic[i]) > 12).length / a.pic.length;
  const lose = (ws) => p.evaluate((ws) => { const e = window.weave.M[ws].WS.app.view.renderer.getContext().getExtension('WEBGL_lose_context'); window._lost = e; e.loseContext(); }, ws), back = async () => { await p.evaluate(() => window._lost.restoreContext()); await p.waitForTimeout(1200); }, turn = async () => { await p.click('#wv-theme'); await p.waitForTimeout(700); };
  for (const ws of ['model', 'simulate', 'assemble']) {
    console.log(`The view of ${ws}`); await go(ws); const light = await see(ws); ok('light: the ground of the theme', near(light.ground, light.want), [light.ground, light.want]);
    await lose(ws); await p.waitForTimeout(400); await back(); let s = await see(ws); ok('lost and given back: the same ground, the same picture', !s.lost && near(s.ground, light.want) && same(s, light) < 0.01, [s.ground, same(s, light)]);
    await turn(); const dark = await see(ws); ok('dark: the ground of the theme', near(dark.ground, dark.want) && dark.want[0] < 60, [dark.ground, dark.want]);
    await lose(ws); await p.waitForTimeout(400); await back(); s = await see(ws); ok('lost and given back in dark: the same', near(s.ground, dark.want) && same(s, dark) < 0.01, [s.ground, same(s, dark)]);
    await lose(ws); await turn(); await back(); s = await see(ws); ok('dark to light while it is lost: the light ground, the light picture', near(s.ground, light.want) && same(s, light) < 0.01, [s.ground, same(s, light)]);
  }
  await go('model'); const heal = await p.evaluate(async () => {                         // (CPU) a healing that is cut off while a pair is pushed
    const S = window.weave.M.model.WS.app.S, s = S.solver, u = Float64Array.from(s.u), k = s.steps, step = s.step, far = () => s.u.reduce((m, x, i) => Math.max(m, Math.abs(x - u[i])), 0); let n = 0, moved = 0;
    s.step = function (q) { moved = Math.max(moved, far()); if (++n > 3) throw new Error('cut off'); return step.call(s, q); }; await S.api.healNow('motifs'); delete s.step; return { n, moved, left: far(), steps: s.steps - k, healing: S.healing };
  }); ok('a healing that is cut off leaves the lattice of before', heal.moved > 0.1 && heal.left === 0 && heal.steps === 0 && !heal.healing, heal);
  ok('no errors in the page', !errors.length, errors); await browser.close();
}

/** the graphics process of the browser is ended: every canvas is lost at once, the hidden ones and those of labels and charts too */
async function pictures(dir) {
  const { browser, p, errors, go, until } = await open(), shot = {}, WS = ['model', 'assemble', 'simulate'];
  const still = async (ws, name) => { await go(ws); await p.mouse.move(700, 60); await p.waitForTimeout(1500); return p.screenshot(dir ? { path: `${dir}/gpu_${ws}_${name}.png` } : {}); };
  const differ = (a, b) => p.evaluate(async ([a, b]) => {
    const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const A = await px(a), B = await px(b); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 24) n++; return n / (A.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
  console.log('The graphics process ends: every picture of the page'); for (const ws of WS) await go(ws);
  await p.evaluate(async () => {                                                       // labels on the views, charts in the panels
    const { model, assemble, simulate } = window.weave.M; for (const m of [model, assemble, simulate]) m.WS.app.view.setVisible('bbox', true);
    simulate.panels.open('monitor'); simulate.$('btn-step').click(); for (let i = 0; i < 9; i++) assemble.$('h-next').click();
  }); await p.waitForTimeout(4000); await until(() => { const A = window.weave.M.simulate.WS.app.A; return !A.busy && !A.running && A.model.st.iteration > 0; }, 60000);
  for (const ws of WS) shot[ws] = await still(ws, 'before');
  const c = await browser.newBrowserCDPSession(); await c.send('Browser.crashGpuProcess').catch(() => {}); await p.waitForTimeout(4000);
  for (const ws of ['simulate', 'model', 'assemble']) { const d = await differ(shot[ws], await still(ws, 'after')); ok(`${ws}: the whole page as before (${(100 * d).toFixed(2)} % of it differs)`, d < 0.002, d); }
  ok('no errors in the page', !errors.length, errors); await browser.close();
}

/* WebGPU in software makes one step of Model in a second: a short growth is enough to see that it goes on as it was */
const STEPS = 44, N = 600, far = (a, b) => { let m = a.length === b.length ? 0 : Infinity; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const grow = async (t, crash) => {
  await t.p.evaluate(() => { const S = window.weave.M.model.WS.app.S; S.playing = false; S.target = S.solver.steps; }); await t.until(() => { const S = window.weave.M.model.WS.app.S; return !S.pumping && !S.seedPending; }, 60000);
  await t.p.evaluate((n) => { const m = window.weave.M.model, S = m.WS.app.S; m.$('btn-reseed').click(); S.playing = false; S.maxSteps = S.target = n; }, STEPS);
  let at = 0; if (crash) { at = await t.until(() => { const S = window.weave.M.model.WS.app.S; return S.solver.steps > 14 && S.solver.steps; }, 90000); await crash(); }
  await t.until((n) => { const S = window.weave.M.model.WS.app.S; return S.solver.steps >= n && !S.pumping; }, 200000, STEPS);
  return { at, ...await t.p.evaluate(() => { const S = window.weave.M.model.WS.app.S; return { steps: S.solver.steps, backend: S.solver.backend, u: [...S.solver.uHost || S.solver.u], shots: S.solver.snapshots.length }; }) };
};
const run = async (t, crash) => {                                                      // the first iterations of the snowman under its own weight
  await t.p.evaluate((N) => { const m = window.weave.M.simulate, A = m.WS.app.A; A.scene.solver.max_iter = N; m.$('btn-run').click(); }, N);
  let at = 0; if (crash) { at = await t.until(() => { const A = window.weave.M.simulate.WS.app.A; return A.model.st.iteration > 100 && A.model.st.iteration; }, 60000); await crash(); }
  await t.until((N) => { const A = window.weave.M.simulate.WS.app.A; return !A.running && !A.busy && A.model.st.iteration >= N; }, 150000, N);
  return { at, ...await t.p.evaluate(() => { const A = window.weave.M.simulate.WS.app.A; return { it: A.model.st.iteration, backend: A.backend, running: A.running, X: [...A.model.st.X] }; }) };
};
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => !Array.isArray(v)));

async function solvers(which) {                                                       // a browser of its own for each: after a second end Chromium gives no device any more
  const none = which === 'none', model = which === 'model';
  const t = await open(WEBGPU), { p } = t; await p.waitForFunction(() => window.weave.M.model.WS.app.S.solver?.steps > 0 && window.weave.M.model.WS.app.S.target > 0, null, { timeout: 60000 }).catch(() => {});
  if (!await p.evaluate(() => window.weave.M.model.WS.app.S.solver?.backend === 'webgpu')) { ok('WebGPU runs here', false); return t.browser.close(); }
  const said = () => p.evaluate(() => window._said.join(' | ')), quiet = (ws) => p.evaluate((ws) => { window.weave.M[ws].WS.app.view.renderer.render = () => {}; }, ws); await quiet('model');      // drawing would take most of the time
  const crash = none
    ? () => p.evaluate(() => { navigator.gpu.requestAdapter = async () => null; for (const d of [window.weave.M.model.WS.app.S.device, window.weave.M.simulate.WS.app.A.device]) d.destroy(); })
    : async () => { const c = await t.browser.newBrowserCDPSession(); await c.send('Browser.crashGpuProcess').catch(() => {}); };
  if (model) {
    console.log('The graphics process ends while Model grows'); const a = await grow(t), b = await grow(t, crash);
    ok(`left alone: ${a.steps} steps on ${a.backend}`, a.steps === STEPS && a.backend === 'webgpu', brief(a));
    ok(`ended at step ${b.at}: it goes on to ${b.steps} on ${b.backend}`, b.steps === STEPS && b.backend === 'webgpu', brief(b));
    ok(`the same field (largest difference ${far(a.u, b.u).toExponential(1)})`, far(a.u, b.u) < 1e-4); ok(`every snapshot is there (${b.shots})`, a.shots === b.shots && b.shots > 1, [a.shots, b.shots]);
    for (let i = 0; i < 2; i++) { await p.evaluate(() => { const S = window.weave.M.model.WS.app.S; window._d = S.device; S.device.destroy(); }); await t.until(() => { const S = window.weave.M.model.WS.app.S; return S.device && S.device !== window._d && S.solver.dev === S.device; }, 8000); await p.waitForTimeout(500); }
    const c = await p.evaluate(() => { const S = window.weave.M.model.WS.app.S; return { steps: S.solver.steps, backend: S.solver.backend, pumping: S.pumping, shots: S.solver.snapshots.length, u: [...S.solver.uHost] }; });
    ok('lost twice more while nothing runs: the lattice stays as it is', c.steps === STEPS && c.backend === 'webgpu' && !c.pumping && c.shots === b.shots && far(b.u, c.u) === 0, brief(c));
    ok('no errors in the page', !t.errors.length, t.errors); return t.browser.close();
  }
  console.log(none ? 'No new device while Simulate runs' : 'The graphics process ends while Simulate runs');
  await p.waitForFunction(() => { const S = window.weave.M.model.WS.app.S; return S.asBefore && S.solver.steps > 0; }, null, { timeout: 60000 }).catch(() => {});
  const cut = await p.evaluate(() => { const m = window.weave.M.model, S = m.WS.app.S; m.def.lattice.stop(m); return { target: S.target, meant: S.asBefore?.meant }; });
  await t.go('simulate'); await t.until(() => !!window.weave.M.simulate.WS.app.A.model, 20000); await quiet('simulate');
  await p.evaluate(() => { const e = window.weave.M.simulate.$('st-msg'); window._said = []; new MutationObserver(() => window._said.push(e.textContent)).observe(e, { childList: true, characterData: true, subtree: true }); });
  const a = await run(t);
  await p.evaluate(() => window.weave.M.simulate.$('btn-reset').click()); await t.until(() => { const A = window.weave.M.simulate.WS.app.A; return !A.busy && A.model.st.iteration === 0; }, 8000); const X0 = await p.evaluate(() => [...window.weave.M.simulate.WS.app.A.model.st.X]), b = await run(t, crash), size = far(a.X, X0);
  ok(`left alone: ${a.it} iterations on ${a.backend}`, a.it === N && a.backend === 'webgpu', brief(a));
  ok(`ended at iteration ${b.at}: it goes on to ${b.it} on ${b.backend}`, b.it === N && b.backend === (none ? 'cpu' : 'webgpu'), brief(b));
  ok(`the same shape (${far(a.X, b.X).toExponential(1)} of a movement of ${size.toExponential(1)})`, size > 0 && far(a.X, b.X) < 0.01 * size);
  const words = await said(); ok(none ? 'it says that the CPU solver goes on' : 'no solver error is shown', none ? /WebGPU is gone/.test(words) : !/solver error|WebGPU is gone/.test(words), words);
  if (!none) {
    const now = () => p.evaluate(() => { const A = window.weave.M.simulate.WS.app.A; return { it: A.model.st.iteration, busy: A.busy, running: A.running, backend: A.backend }; });
    const lose = () => p.evaluate(() => window.weave.M.simulate.WS.app.A.device.destroy()), press = (id) => p.evaluate((id) => window.weave.M.simulate.$(id).click(), id), gone = () => p.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    await press('btn-reset'); await press('btn-step'); await gone(); await lose(); await t.until(() => { const A = window.weave.M.simulate.WS.app.A; return !A.busy && A.gpu && A.model.st.iteration >= 500; }, 60000); let q = await now(); ok('lost during a step of 500: the step is finished', q.it === 500 && q.backend === 'webgpu', q);
    await press('btn-reset'); await press('btn-step'); await gone(); await p.evaluate(() => { const m = window.weave.M.simulate; m.WS.app.A.device.destroy(); m.$('btn-reset').click(); }); await p.waitForTimeout(6000); q = await now();
    await press('btn-step'); await gone(); await press('btn-reset'); await p.waitForTimeout(4000); const q2 = await now(); ok('reset during a step, nothing lost: the same', q2.it === 0 && !q2.busy, q2); ok('reset meanwhile: the rest of the step is dropped', q.it === 0 && !q.busy && !q.running, q);
    await p.evaluate(() => { const f = GPUQueue.prototype.submit; GPUQueue.prototype.submit = function (...a) { const A = window.weave.M.simulate.WS.app.A; const r = f.apply(this, a); if (A.running && A.device?.queue === this) A.device.destroy(); return r; }; });
    const h = await run(t); ok('work that ends the device each time: the CPU solver takes over', h.it === N && h.backend === 'cpu', brief(h));
  }
  const S1 = await p.evaluate(() => { const S = window.weave.M.model.WS.app.S; return { target: S.target, meant: S.asBefore?.meant }; }); ok(`Model, stopped at step ${cut.target}, stays stopped`, S1.target === cut.target && S1.meant === cut.meant && cut.meant > 0, [cut, S1]);
  if (none) { await t.go('model'); const g = await p.evaluate(() => { const S = window.weave.M.model.WS.app.S, k = S.solver.steps; S.maxSteps = 15000; S.target = k + 40; return { k, b: S.solver.backend }; }); ok('Model has the CPU solver too, and it steps on', g.b === 'cpu' && await t.until((k) => window.weave.M.model.WS.app.S.solver.steps >= k + 40, 30000, g.k), g); }
  ok('no errors in the page', !t.errors.length, t.errors); await t.browser.close();
}

(async () => {
  if (part('views')) await views(); if (part('pictures')) await pictures(DIR); for (const w of ['model', 'simulate', 'none']) if (part(w)) await solvers(w);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
