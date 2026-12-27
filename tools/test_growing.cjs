#!/usr/bin/env node
/* Leaving Model while its lattice still grows (shell/shell.js · leave, follow, handOn): the complete lattice is handed on.

       python3 weave/serve.py &                 # the app has to be running
       node weave/tools/test_growing.cjs        # about five minutes on a CPU

   The views are not drawn: without a graphics card the drawing takes nearly all the time. */
const { chromium } = require('playwright');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/';
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); } };

(async () => {
  const browser = await chromium.launch(), p = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(20000);
  const quiet = () => p.evaluate(() => { for (const m of Object.values(window.weave.M)) { const v = m.WS.app?.view || m.WS.app?.S?.view, r = v && v.renderer; if (r && !r._r) { r._r = r.render; r.render = () => {}; } } });
  const at = () => p.evaluate(() => { const W = window.weave, m = W.M.model, s = m?.WS.app?.S, f = W.M[W.state.ws], L = W.store.lattice; return { ws: W.state.ws, model: s?.lat ? s.lat.P.length / 3 : 0, steps: s?.solver?.steps, target: s?.target, growing: !!(s && m.def.lattice.growing(m)), shared: L && [L.source, L.sites], here: f?.def.lattice.current(f)?.sites, notice: f?.banner && !f.banner.hidden ? f.banner.innerText.replace(/\s+/g, ' ') : '' }; });
  const until = async (f, ms) => { let s; for (const t = Date.now(); Date.now() - t < ms;) { s = await at().catch(() => null); if (s && f(s)) return s; await p.waitForTimeout(250); } return s; };
  const go = async (ws) => { await p.click(`#wv-ws [data-ws="${ws}"]`); await p.waitForFunction((ws) => window.weave.M[ws]?.ready && !window.weave.M[ws].busy, ws, { timeout: 60000 }); await quiet(); };
  const setA = (v) => p.evaluate((v) => { const e = window.weave.M.model.$('nb-a'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const say = (k) => p.evaluate((k) => window.weave.M[window.weave.state.ws].banner.querySelector(`[data-ba="${k}"]`)?.click(), k);

  await p.goto(URL0); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('weave:shell:guide:seen', '1'); }); await p.reload();
  await p.waitForFunction(() => window.weave?.M?.model?.WS.app?.S?.lat?.P.length === 163 * 3, null, { timeout: 60000 }); await quiet();

  console.log('A complete lattice is handed on at once');
  await go('assemble'); let s = await until((s) => s.shared && s.shared[0] === 'model', 20000); ok('Assemble shows it, 163 sites, no notice', s.shared[1] === 163 && s.here === 163 && !s.notice, s);

  console.log('Left while it grows: it comes when it is complete');
  await go('model'); await setA(50); await p.waitForTimeout(1500); await go('assemble'); s = await until((s) => /still growing/.test(s.notice), 5000);
  ok('Assemble keeps its lattice', s.here === 163, s); ok(`the notice: ${s.notice}`, /snowmen is still growing in Model(: \d+ sites so far)?\. It comes here when it is complete\./.test(s.notice), s);
  s = await until((s) => !s.notice, 180000); await p.waitForTimeout(1500); s = await at(); ok(`then it comes by itself: ${s.here} sites`, s.here > 60 && s.here < 90 && s.here === s.shared[1] && s.here === s.model && !s.notice, s); const whole = s.here;

  console.log('Something was done with the lattice meanwhile: it asks first');
  await go('model'); await setA(52); await p.waitForTimeout(800); await go('assemble'); await until((s) => /still growing/.test(s.notice), 5000); await p.click('#h-next'); await p.click('#h-next'); s = await until((s) => /You are asked/.test(s.notice), 4000); ok(`the notice: ${s.notice}`, /You are asked when it is complete/.test(s.notice), s);
  s = await until((s) => /The lattice changed in Model/.test(s.notice), 180000); await p.waitForTimeout(1000); s = await at(); ok(`then: ${s.notice}`, s.here === whole && s.shared[1] === s.model && /The lattice changed in Model.*Update.*Keep this one/.test(s.notice) && await p.evaluate(() => window.weave.M.assemble.WS.app.history.k === 2), s);
  await say('update'); s = await until((s) => !s.notice && s.here === s.shared[1], 10000); ok('Update takes it', !s.notice && s.here === s.shared[1], s);

  console.log('Take it as it is');
  await go('model'); await setA(48); await until((s) => s.model > 8 && s.steps < 2500, 60000); await go('assemble'); await until((s) => /still growing/.test(s.notice), 5000); await say('now');
  s = await until((s) => !s.notice && s.here < whole, 10000); ok(`Assemble shows the ${s.here} sites of now, Model has stopped`, s.here === s.model && !s.growing && s.target === s.steps, s); const part = s.here;
  await go('model'); await setA(46); await p.waitForTimeout(800); s = await at(); ok('the next lattice grows as far as before', s.target === 10000, s);

  console.log('Keep this lattice');
  await go('simulate'); s = await until((s) => /still growing/.test(s.notice) && s.here === s.shared[1], 30000); const kept = s.here; await say('own'); await p.waitForTimeout(600); s = await at(); ok('the notice goes, Simulate keeps its lattice', !s.notice && s.here === kept, s);

  console.log('Another lattice is opened meanwhile');
  await go('model'); await p.waitForTimeout(500); await go('assemble'); await until((s) => /still growing/.test(s.notice), 5000);
  await p.evaluate(async () => { const m = window.weave.M.assemble, r = await fetch(new URL('examples/lattices/v4Cone_sharp_v4_103v.obj', location.href.split('#')[0])), f = new File([await r.arrayBuffer()], 'v4Cone_sharp_v4_103v.obj'); const i = m.root.querySelector('input[type="file"]'), d = new DataTransfer(); d.items.add(f); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
  s = await until((s) => s.here === 103 && s.shared[1] === 103, 15000); await p.waitForTimeout(1200); s = await at(); ok('it stays, the notice about Model is gone', s.here === 103 && s.shared[0] === 'assemble' && !/still growing/.test(s.notice), s);

  ok('no page error', !errors.length, errors);
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('stopped:', e.message); process.exit(1); });
