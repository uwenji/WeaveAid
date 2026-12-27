#!/usr/bin/env node
/* The other ways through the snowman tutorial (shell/guide.js, workspaces/tutorial.js): not the straight path, which
   test_tutorial.cjs walks with the mouse, but back and forth, from another workspace, with something else open before.

       python3 weave/serve.py &                              # the app has to be running
       node weave/tools/test_tutorial_ways.cjs               # all parts: about five minutes on a CPU
       node weave/tools/test_tutorial_ways.cjs menu back     # only these: menu | opened | back | window | own | early

   The tasks are done with the arrow (the app does them), so that a part gets quickly to what it looks at. */
const { chromium } = require('playwright');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/', parts = process.argv.slice(2), want = (k) => !parts.length || parts.includes(k);
let pass = 0, fail = 0; const T0 = Date.now(), errors = [];
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); } return !!cond; };

(async () => {
  const browser = await chromium.launch(); let p;
  const sleep = (ms) => p.waitForTimeout(ms);
  const open = async () => {
    if (p) await p.context().close(); p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(URL0); await p.waitForFunction(() => window.weave?.guide?.card === 'start', null, { timeout: 60000 }); await p.waitForFunction(() => window.weave.M.model.WS.app.S.lat, null, { timeout: 60000 });
  };
  const see = () => p.evaluate(() => {
    const W = window.weave, g = W.guide, m = W.M.model, A = W.M.simulate?.WS.app?.A, s = m.WS.app.S; return { i: g.state.i, phase: g.state.phase, on: g.state.on, card: g.card, tip: g.tip, ws: W.state.ws, text: document.querySelector('.wg-tx').textContent, line: !document.querySelector('.wg-line').hidden,
      a: +m.$('nb-a').value * s.scale, surface: s.carrier?.name, scale: s.scale, sites: s.lat ? s.lat.P.length / 3 : 0, it: A?.model?.st?.iteration | 0, run: !!A?.running, sel: A?.selection.length | 0, sup: A?.scene?.anchors.length | 0, lattice: W.store.lattice && `${W.store.lattice.sites} ${W.store.lattice.source}`,
      held: W.M.simulate && W.store.lattice ? W.store.held.simulate === W.store.lattice.version : null, toast: [...document.querySelectorAll('.wv-toast, #wv-toast')].map((e) => e.textContent).join(' ') };
  });
  const until = async (f, ms, what) => { for (const t = Date.now(); Date.now() - t < ms;) { const s = await see().catch(() => null); if (s && f(s)) return s; await sleep(120); } const s = await see(); ok(what, false, s); return s; };
  const draw = (on) => p.evaluate((on) => { for (const m of Object.values(window.weave.M)) { const v = m.WS.app?.view || m.WS.app?.S?.view, r = v && v.renderer; if (!r) continue; if (on) { if (r._r) { r.render = r._r; delete r._r; if ('needsRender' in v) v.needsRender = true; } } else if (!r._r) { r._r = r.render; r.render = () => {}; } } }, on);
  const press = (k) => p.evaluate((k) => document.querySelector(`.wg-line [data-w="${k}"]`).click(), k);
  const card = (label) => p.evaluate((label) => [...document.querySelectorAll('.wg-card button')].find((b) => b.textContent.startsWith(label)).click(), label);
  /** to task n with the arrow, or with Skip the wait */
  const go = async (n) => {
    for (const t = Date.now(); Date.now() - t < 150000;) {
      const s = await see(); if (!s.on || (s.i >= n && s.phase === 'run')) break; if (s.phase !== 'run') { await sleep(200); continue; }
      await draw(false); const w = await p.evaluate(() => { const b = document.querySelector('.wg-line [data-w="skip"]'); return b.hidden ? 0 : b.disabled ? 1 : 2; });
      if (w === 2) await press('skip'); else if (w === 0) await press('next'); else if (s.ws === 'simulate' && !s.run) await p.evaluate(() => window.weave.M.simulate.WS.app.startRun());
      await until((q) => q.i !== s.i || q.phase !== 'run' || w === 1, 60000, `task ${s.i + 1} goes on`); await sleep(250);
    }
    await draw(true); const s = await see(); ok(`task ${n + 1} is reached: ${s.text}`, s.i === n && s.phase === 'run', s); return s;
  };
  const stays = async (i, ms, what) => { await sleep(ms); const s = await see(); ok(what, s.i === i && s.phase === 'run', s); return s; };
  let s;

  if (want('menu')) {
    console.log('from the menu, with another surface open'); await open();
    await card('Look around'); await sleep(200); s = await see(); ok('Look around closes the card and says where the tutorial is', !s.card && /⋯ menu/.test(await p.evaluate(() => document.body.innerText)), s);
    await p.evaluate(() => { return window.weave.M.model.WS.app.loadCarrierByName('Bunny'); }); await until((s) => s.surface === 'Bunny', 20000, 'Bunny opens'); await sleep(600);
    const was = (await see()).scale; await p.evaluate(() => { const m = window.weave.M.model, e = m.$('nb-scale'); e.value = 3; e.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300); ok('the scale of the other surface is its own', was === 1 && (await see()).scale === 3, [was, (await see()).scale]);
    await p.evaluate(() => window.weave.guide.open()); await sleep(2500); s = await see(); ok('the start card from the menu stays, and says what it takes the place of', s.card === 'start' && await p.evaluate(() => /takes the place of what is open/.test(document.querySelector('.wg-card').textContent)), s);
    await card('Start'); await until((s) => s.i === 0 && s.phase === 'run', 40000, 'task 1 comes up'); s = await see(); ok('the snowman is open, 30 cm tall', s.surface === 'snowmen' && await p.evaluate(() => { const S = window.weave.M.model.WS.app.S, P = S.carrier.P || S.carrier.V; if (!P) return true; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } return Math.abs(Math.max(...hi.map((h, k) => h - lo[k])) * S.scale - 30) < 0.6; }), s);
    await press('leave'); await sleep(200); s = await see(); ok('Leave ends it', !s.on && !s.line, s);
    await p.evaluate(() => window.weave.M.model.WS.app.loadCarrierByName('Bunny')); await until((s) => s.surface === 'Bunny', 20000, 'Bunny opens again'); await sleep(500); s = await see(); ok('the other surface has its scale again', s.scale === 3, s.scale);
  }

  if (want('opened')) {
    console.log('a lattice opened in Assemble and a scene opened in Simulate before'); await open(); await card('Look around');
    await p.evaluate(() => window.weave.switchTo('assemble')); await p.waitForFunction(() => window.weave.M.assemble?.ready && window.weave.M.assemble.WS.app.S.plan, null, { timeout: 60000 }); await p.evaluate(() => window.weave.M.assemble.WS.app.loadCase('v5Cone_sharp')); await until((s) => /assemble/.test(s.lattice || ''), 20000, 'the lattice opened in Assemble is the shared one');
    await p.evaluate(() => window.weave.switchTo('simulate')); await p.waitForFunction(() => window.weave.M.simulate?.ready && window.weave.M.simulate.WS.app.A.model, null, { timeout: 60000 }); await sleep(1500);
    await p.evaluate(() => window.weave.guide.open()); await card('Start'); await go(3); s = await see(); ok('Simulate shows the snowman', /^16\d model/.test(s.lattice || '') && s.held === true, s); s = await stays(3, 2500, 'the tutorial goes on');
  }

  if (want('back')) {
    console.log('back and forth'); await open(); await card('Start'); await go(2);
    await press('back'); await until((s) => s.i === 1 && s.phase === 'run', 20000, 'back to task 2'); s = await stays(1, 3500, 'task 2 stays, and can be left with the arrow');
    await press('back'); await until((s) => s.i === 0 && s.phase === 'run', 20000, 'back to task 1'); s = await stays(0, 4000, 'task 1 stays');
    await p.evaluate(() => { const m = window.weave.M.model, e = m.$('nb-a'); e.value = 3.1 / m.WS.app.S.scale; e.dispatchEvent(new Event('change', { bubbles: true })); }); await until((s) => s.i === 1, 8000, 'a drag there finishes it'); await until((s) => s.i === 1 && s.phase === 'run', 8000, 'task 2 runs');
    await p.evaluate(() => window.weave.switchTo('assemble')); await sleep(600); s = await see(); ok('elsewhere the line says where the task is', /This task is in Model/.test(s.text) && s.i === 1, s.text); await press('next'); await sleep(900); s = await see(); ok('and the arrow goes there', s.ws === 'model' && s.i === 1, s);
    await go(7); await press('back'); await until((s) => s.i === 6 && s.phase === 'run', 20000, 'back to task 7'); await press('back'); await until((s) => s.i === 5 && s.phase === 'run', 20000, 'back to task 6'); s = await see(); ok('the support is still there', s.sup > 0, s); await press('next'); await until((s) => s.i === 6 && s.phase === 'run', 20000, 'on to task 7'); s = await see(); ok(`task 7 again: ${s.text}`, /Press run again/.test(s.text) && s.it === 0, s);
    await go(8); s = await see(); ok('Assemble offers the relaxed shape', /relaxed shape/.test(s.text), s); await go(11); await press('next'); s = await until((s) => s.card === 'end', 10000, 'the last card comes'); ok('the last card comes', s.card === 'end', s);
  }

  if (want('window')) {
    console.log('the wrong window, and run before the line has gone on'); await open(); await card('Start'); await go(5);
    const pick = (f) => p.evaluate((f) => { const a = window.weave.M.simulate.WS.app, A = a.A, F = window._frames(); a.select(F.filter(new Function('x', 'return ' + f)).map((x) => x.f)); return A.selection.length; }, f);
    await p.evaluate(() => { window._frames = () => window.weave.guide.content.test.frames(); });
    let n = await pick('x.h > 0.8').catch((e) => String(e)); s = await until((s) => /^That is not the base/.test(s.text), 8000, 'the line says what is wrong'); ok(`a window at the top (${n}): ${s.text}`, /^That is not the base/.test(s.text), s);
    n = await p.evaluate(() => { const a = window.weave.M.simulate.WS.app, F = window._frames().filter((x) => x.h <= 0.05); a.select(F.slice(0, 2).map((x) => x.f)); return a.A.selection.length; }); s = await until((s) => /^That holds too few knots/.test(s.text), 8000, 'the line says what is wrong'); ok(`too small a window (${n}): ${s.text}`, /^That holds too few knots/.test(s.text), s);
    await press('next'); await until((s) => s.sup > 0, 9000, 'the support comes'); await p.evaluate(() => window.weave.M.simulate.WS.app.startRun()); await until((s) => s.i === 6 && s.phase === 'run', 20000, 'task 7 comes up'); await sleep(500); s = await see(); ok(`a run that was started early goes on: ${s.text}`, s.run && /Wait until/.test(s.text), s);
  }

  if (want('own')) {
    console.log('a lath length of the user'); await open(); await card('Start'); await go(9);
    await p.evaluate(() => { const f = window.weave.M.assemble.root.querySelector('.wv-disc [data-k="lath"]'); f.focus(); f.select(); }); await p.keyboard.type('150'); await sleep(1500); s = await see(); ok(`the line waits: ${s.text}`, s.i === 9 && s.phase === 'run' && /press Enter/.test(s.text), s);
    const r = await p.evaluate(() => { const b = document.querySelector('.wg-line [data-w="next"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.mouse.click(...r); await until((s) => s.i !== 9 || s.phase === 'ok', 15000, 'the arrow goes on'); s = await see(); ok(`the arrow keeps the length that was typed: ${s.text}`, /laths of 150 cm/.test(s.text) || await p.evaluate(() => +window.weave.M.assemble.root.querySelector('.wv-disc [data-k="lath"]').value === 150), s);
  }

  if (want('early')) {
    console.log('Start pressed while the page still loads'); await p?.context().close(); p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(String(e)));
    await p.route(/surfaces\/.*snowmen/i, async (r) => { await new Promise((q) => setTimeout(q, 5000)); await r.continue(); }); await p.goto(URL0); await p.waitForFunction(() => window.weave?.guide?.card === 'start', null, { timeout: 60000 });
    const early = await p.evaluate(() => !window.weave.M.model.WS.app.S.carrier); await card('Start'); await until((s) => s.i === 0 && s.phase === 'run', 40000, 'task 1 comes up'); s = await see(); ok(`task 1 waits for the snowman (${early ? 'pressed before it was there' : 'it was there already'})`, early && s.surface === 'snowmen' && Math.abs(s.a - 4) < 0.05, s);
    s = await stays(0, 2500, 'and stays');
  }

  ok('no page error', !errors.length, errors);
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed, ${Math.round((Date.now() - T0) / 1000)} s`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('stopped:', e.message); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
