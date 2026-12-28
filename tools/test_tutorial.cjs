#!/usr/bin/env node
/* The snowman tutorial (shell/guide.js, workspaces/tutorial.js), walked through with the mouse or a finger as a user does:
   every task is done where the blue ring is.

       python3 weave/serve.py &                              # the app has to be running
       node weave/tools/test_tutorial.cjs                    # laptop, light: about three minutes on a CPU
       node weave/tools/test_tutorial.cjs phone-p dark       # laptop | ipad-l | ipad-p | phone-p | phone-s | phone-l, light | dark
                                                             # (phone-s: what Safari leaves of an upright iPhone)
       node weave/tools/test_tutorial.cjs laptop shots=DIR   # a picture of every task goes to DIR
       node weave/tools/test_tutorial.cjs laptop full        # the two long waits are waited for, not skipped

   The views are not drawn while a solver runs: without a graphics card the drawing takes nearly all the time. */
const { chromium } = require('playwright');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/', arg = process.argv.slice(2);
const SIZES = { laptop: [1440, 900], 'ipad-l': [1180, 820, 1], 'ipad-p': [820, 1180, 1], 'phone-p': [390, 844, 1], 'phone-s': [390, 664, 1], 'phone-l': [844, 390, 1] };
const size = arg.find((a) => SIZES[a]) || 'laptop', [W, H, touch] = SIZES[size], theme = arg.includes('dark') ? 'dark' : 'light', FULL = arg.includes('full');
const DIR = (arg.find((a) => a.startsWith('shots=')) || '').slice(6);
let pass = 0, fail = 0; const T0 = Date.now();
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); } return !!cond; };

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, hasTouch: !!touch, isMobile: size.startsWith('phone') }), p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(15000);
  const cdp = await ctx.newCDPSession(p), sleep = (ms) => p.waitForTimeout(ms);
  const draw = (on) => p.evaluate((on) => { for (const m of Object.values(window.weave.M)) { const v = m.WS.app?.view || m.WS.app?.S?.view, r = v && v.renderer; if (!r) continue; if (on) { if (r._r) { r.render = r._r; delete r._r; if ('needsRender' in v) v.needsRender = true; } } else if (!r._r) { r._r = r.render; r.render = () => {}; } } }, on);
  let nShot = 0; const shot = async (name) => { if (!DIR) return; await draw(true); await sleep(1300); await p.screenshot({ path: `${DIR}/${size}_${theme}_${String(++nShot).padStart(2, '0')}_${name}.png` }).catch((e) => console.log('  (no picture: ' + e.message.split('\n')[0] + ')')); };
  const press = async (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  /** what is on the screen: the line, the rings, the tip, the card */
  const see = () => p.evaluate(() => {
    const g = window.weave.guide, o = document.getElementById('wv-guide'), R = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const m = window.weave.M[window.weave.state.ws], bar = m && (m.pill || m.$('history')), A = window.weave.M.simulate?.WS.app?.A, HB = window.weave.M.assemble?.WS.app?.history;
    return { i: g.state.i, phase: g.state.phase, ws: window.weave.state.ws, text: o.querySelector('.wg-tx').textContent, line: R(o.querySelector('.wg-line')), lineOver: (() => { const t = o.querySelector('.wg-tx'); return t.scrollWidth > t.clientWidth + 1; })(),
      rings: [...o.querySelectorAll('.wg-ring')].reverse().map(R).filter(Boolean), tip: g.tip && { id: g.tip, text: o.querySelector('.wg-tip').innerText.trim(), ...R(o.querySelector('.wg-tip')) }, card: g.card && { id: g.card, text: o.querySelector('.wg-card').innerText.trim(), ...R(o.querySelector('.wg-card')) },
      bar: R(bar), skip: !o.querySelector('[data-w="skip"]').hidden && !o.querySelector('[data-w="skip"]').disabled, it: A?.model?.st?.iteration | 0, run: !!A?.running, k: HB?.k, n: HB?.n };
  });
  const until = async (f, ms, what) => { for (const t = Date.now(); Date.now() - t < ms;) { const s = await see().catch(() => null); if (s && f(s)) return s; await sleep(120); } const s = await see(); ok(what || String(f), false, { i: s.i, phase: s.phase, text: s.text, it: s.it, k: s.k }); return s; };
  const inside = (r) => r && r.x >= -1 && r.y >= -1 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1, over = (a, b) => a && b && a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
  /** the user is asked for task i: its line, its ring */
  const task = async (i, text, ms = 40000) => {
    const s = await until((s) => s.i === i && s.phase === 'run' && s.rings.length > 0, ms, `task ${i + 1} comes up with a ring`); await sleep(350); const t = await see();
    ok(`task ${i + 1}: ${t.text}`, text.test(t.text), t.text); ok(`  the line is on the screen, clear of the bar`, inside(t.line) && !over(t.line, t.bar), [t.line, t.bar]); ok('  the ring is on the screen', t.rings.every(inside), t.rings);
    ok('  no ring lies under the line', !t.rings.some((r) => over(r, t.line)), [t.rings, t.line]); return t;
  };
  /** task i is done: what the line said then (it stands for two seconds only: kept by the page itself) */
  const done = async (i, text, ms, what) => { let t = null; for (const t0 = Date.now(); Date.now() - t0 < ms;) { t = await p.evaluate((i) => window._said[i], i).catch(() => null); if (t) break; await sleep(150); } ok(`  ${t || what}`, !!t && text.test(t), t || await see()); };
  const ring = async (k = 0) => { const s = await see(), r = s.rings[k]; if (!r) return ok('there is a ring to press', false, s); await press(r.x + r.w / 2, r.y + r.h / 2); };
  const tips = {}, tip = async (id, ms = 6000) => { const s = await until((s) => s.tip && s.tip.id === id, ms, `tip ${id} comes`); if (s.tip) { tips[id] = s.tip.text; ok(`tip: ${s.tip.text.replace(/\s+/g, ' ')}`, inside(s.tip) && !over(s.tip, s.line) && !over(s.tip, s.bar), [s.tip, s.line, s.bar]); } return s; };

  console.log(`The snowman tutorial, ${size} ${W} × ${H}, ${theme}`);
  await p.goto(URL0); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => window.weave?.guide?.card === 'start', null, { timeout: 60000 }); let s = await see(); await p.evaluate(() => { window._said = {}; setInterval(() => { const g = window.weave.guide.state; if (g.phase === 'ok') window._said[g.i] ??= document.querySelector('.wg-tx').textContent; }, 40); });
  ok('the start card stands on the first visit', inside(s.card) && /Weave a snowman/.test(s.card.text), s.card);
  await p.waitForFunction(() => window.weave.M.model.WS.app.S.lat?.P.length === 3 * 163, null, { timeout: 60000 }).catch(() => {});
  ok('the lattice of the snowman is there, 163 sites', await p.evaluate(() => window.weave.M.model.WS.app.S.lat?.P.length === 3 * 163)); await shot('start');
  await p.evaluate(() => { const b = document.querySelector('.wg-card .primary').getBoundingClientRect(); window._b = [b.x + b.width / 2, b.y + b.height / 2]; }); await press(...await p.evaluate(() => window._b));

  // 1 the edge a: the thumb is dragged until the read-out says about 3 cm
  s = await task(0, /Drag edge length a/); await shot('edge');
  { const q = await p.evaluate(() => { const e = window.weave.M.model.$('sl-a'), r = e.getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width, f: (e.value - e.min) / (e.max - e.min) }; }), a = () => p.evaluate(() => { const m = window.weave.M.model; return +/([\d.]+) cm/.exec(m.root.querySelector('#sec-density .readout.wv-d').textContent)[1]; }), at = (f) => q.x + 8 + f * (q.w - 16);
    if (touch) { for (let f = q.f; f > 0.02; f -= 0.03) { await p.touchscreen.tap(at(f), q.y); await sleep(60); if (await a() < 3.15) break; } } else { await p.mouse.move(at(q.f), q.y); await p.mouse.down(); for (let f = q.f; f > 0.02; f -= 0.03) { await p.mouse.move(at(f), q.y); await sleep(280); if (await a() < 3.05) break; } await p.mouse.up(); }
    await sleep(200); const cm = await a(); ok(`edge length a is about 3 cm`, Math.abs(cm - 3) <= 0.26, cm); }

  // 2 it grows
  s = await until((s) => s.i === 1 && s.phase === 'run', 10000, 'task 2 comes up'); ok(`task 2: ${s.text}`, /Watch the lattice grow/.test(s.text), s.text); await sleep(2500); await shot('grow'); await draw(false);
  if (!FULL) { await until((s) => s.i !== 1 || s.skip, 20000, 'Skip the wait can be pressed'); if ((await see()).i === 1) await p.click('.wg-line [data-w="skip"]'); }
  await done(1, /covers the snowman: 1[56]\d sites/, FULL ? 400000 : 30000, 'task 2 is done'); await draw(true);
  await tip('five-seven'); await shot('tip57');

  // 3 to 5 Simulate: it leans over
  await task(2, /Open Simulate/); await ring();
  await task(3, /Press run and wait/, 60000); await shot('run'); await ring(); await draw(false);
  await done(3, /leans over/, 70000, 'it leans over'); await shot('leans');
  await tip('supports'); await task(4, /Press reset/); await shot('reset'); await ring(); s = await until((s) => s.it === 0, 5000, 'reset'); await until((s) => /^Open Supports/.test(s.text), 4000, 'then Supports'); await sleep(300); await ring();

  // 6 a window over the base
  s = await task(5, /window over the base/); await shot('window');
  { const r = s.rings[0], a = [Math.max(r.x + 3, 2), r.y + 3], b = [r.x + r.w - 3, Math.min(r.y + r.h - 3, H - 2)];
    if (touch) { const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await t('touchStart', ...a); await sleep(700); for (let k = 1; k <= 8; k++) { await t('touchMove', a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8); await sleep(30); } await t('touchEnd'); }
    else { await p.mouse.move(...a); await p.mouse.down(); for (let k = 1; k <= 8; k++) await p.mouse.move(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8); await p.mouse.up(); }
    await sleep(700); s = await see(); ok('the window selects, the ring goes to Add support', s.rings.length === 1 && s.rings[0].w < 260, s.rings); ok('  Add support is free: no line, tip or bar on it', !over(s.rings[0], s.line) && !over(s.rings[0], s.tip) && !over(s.rings[0], s.bar) && inside(s.rings[0]), [s.rings, s.line, s.tip, s.bar]); await shot('add'); await ring(); }
  await done(5, /base is held/, 8000, 'the base is held');

  // 7 it stands
  await task(6, /Press run again/); await ring(); await draw(false);
  if (!FULL) { await until((s) => s.skip, 30000, 'Skip the wait can be pressed'); await p.click('.wg-line [data-w="skip"]'); }
  await done(6, /It stands\./, FULL ? 400000 : 70000, 'it stands'); await shot('stands');

  // 8 to 12 Assemble
  await task(7, /Open Assemble/); await ring();
  await task(8, /relaxed shape/, 60000); await shot('relaxed'); await ring();
  s = await task(9, /length of your laths/); await shot('lath');
  { const r = s.rings[0], f = await p.evaluate(() => { const e = window.weave.M.assemble.root.querySelector('.wv-disc [data-k="lath"]'), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); ok('  the ring is round the field', over({ x: f[0], y: f[1], w: 2, h: 2 }, r), [f, r]); await press(...f); await p.keyboard.press('Control+A'); await p.keyboard.type('120'); await p.keyboard.press('Enter'); }
  await done(9, /^1[3-6] laths of 120 cm/, 20000, 'the lath length is taken');
  await task(10, /Press next step until the first cell closes/);
  for (let k = 0; k < 25; k++) { s = await see(); if (s.i !== 10 || s.phase !== 'run') break; await ring(); await sleep(900); s = await see(); if (s.tip && !tips[s.tip.id]) { tips[s.tip.id] = s.tip.text; ok(`tip at step ${s.k + 1}: ${s.tip.text}`, inside(s.tip) && !over(s.tip, s.line) && !over(s.tip, s.bar), [s.tip, s.line, s.bar]); await shot('tip_' + s.tip.id); } }
  ok('the tips of the laths in the hand came', !!tips['grey-ends'] && !!tips.clips, tips); await done(10, /first cell is closed/, 5000, 'the first cell closes');
  await task(11, /Press last step/); await ring(); s = await until((s) => s.card && s.card.id === 'end', 10000, 'the last card'); await sleep(400); s = await see(); ok(`last card: ${s.card?.text.replace(/\s+/g, ' ')}`, inside(s.card) && /pieces from 1[3-6] laths of 120 cm/.test(s.card.text), s.card); await shot('end');

  // after it: the joint tip while weaving by hand, the panels as before, the menu
  await p.evaluate(() => [...document.querySelectorAll('.wg-card button')].find((b) => /by hand/.test(b.textContent)).click()); await sleep(500);
  const j = await p.evaluate(() => { const h = window.weave.M.assemble.WS.app.history, k = window.weave.M.assemble.WS.app.S.plan.steps.findIndex((s) => (s.knots || []).some((q) => q.join)); if (k > 0) h.go(k - 1); return k; }); await sleep(900);
  await p.evaluate(() => window.weave.M.assemble.$('h-next').click()); s = await until((s) => s.tip && s.tip.id === 'joint', 6000, `the joint tip at step ${j + 1}`); if (s.tip) { ok(`tip at step ${j + 1}: ${s.tip.text}`, /overlap/.test(s.tip.text) && inside(s.tip) && !over(s.tip, s.bar), s.tip); await shot('tip_joint'); }
  await p.keyboard.press('Escape'); await sleep(300); ok('Esc closes the tip', !(await see()).tip);
  ok('nothing of the guide is left on the screen', await p.evaluate(() => ![...document.querySelectorAll('#wv-guide > *')].some((e) => !e.hidden && e.getClientRects().length)));
  await p.reload(); await p.waitForFunction(() => window.weave?.M?.assemble?.ready || window.weave?.M?.model?.ready, null, { timeout: 60000 }); await sleep(1500); ok('no start card on the second visit', !(await see()).card);
  ok('no page error', !errors.length, errors);
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed, ${Math.round((Date.now() - T0) / 1000)} s`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('stopped:', e.message); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
