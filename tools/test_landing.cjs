#!/usr/bin/env node
/* The landing preset (examples/landing.json, shared/landing.js) and the dark pictures of the Examples window.

       python3 weave/serve.py &                 # the app has to be running
       node weave/tools/test_landing.cjs        # about two minutes
       node weave/tools/test_landing.cjs assemble   # one part only (model | assemble | simulate | examples)

   Each part opens a fresh page (nothing kept in the browser) and checks what the workspace shows against the preset of
   26 Dec 2026: the snowman, 30 cm tall, its lattice complete, laths of 100 cm, overlap by length 6 cm, cut by the
   weaving order; Simulate on scenes/snowmen.json. Change the expected values here when the preset changes. (The preset
   before it, the sharp v4 cone, is examples/landing-cone.json; the test for it is in the versions before 26 Dec.) */
const { chromium } = require('playwright');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/';
const PARTS = ['model', 'assemble', 'simulate', 'examples'].filter(k => process.argv.includes(k)), part = (k) => !PARTS.length || PARTS.includes(k);
const RESULT = /26 pieces · 26 joints · 35 to 87 cm .*21 laths · 27 % offcut · 26 cuts/;                                          // Assemble's result line for the snowman
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); } };

async function fresh(browser, hash, theme = 'light') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
  const p = await ctx.newPage(); p.errors = [];
  p.on('pageerror', e => p.errors.push(String(e)));
  await p.goto(URL0 + hash); await p.evaluate(() => localStorage.clear()); await p.reload();
  return p;
}
const discText = async (p, ws) => { await p.evaluate((ws) => { const m = window.weave.M[ws]; m.setGroup(ws === 'assemble' ? 'disc' : 'joints'); m.panels.open('setup'); }, ws); await p.waitForTimeout(1500); return p.evaluate((ws) => { const m = window.weave.M[ws], sel = ws === 'assemble' ? '#sec-disc [data-wv-part="material"]' : '#sec-disc > .body';
  const host = m.root.querySelector(sel);
  return { text: host.innerText.replace(/\s+/g, ' '), values: [...host.querySelectorAll('input, select')].filter(e => e.offsetParent).map(e => e.value) }; }, ws) };

(async () => {
  const browser = await chromium.launch();

  if (part('model')) { console.log('Model');
    const p = await fresh(browser, '#model');
    await p.waitForFunction(() => window.weave?.M?.model?.ready && window.weave.M.model.WS.app.S.carrier, null, { timeout: 120000 });
    const at = () => p.evaluate(() => { const m = window.weave.M.model, S = m.WS.app.S; return { surface: S.carrier.name, scale: S.scale, up: m.$('sel-imp-up').value, size: ['nb-w', 'nb-d', 'nb-h'].map(i => +m.$(i).value), a: m.$('ro-scale').textContent, sites: S.lat ? S.lat.P.length / 3 : 0, steps: S.solver && S.solver.steps, target: S.target }; });
    await p.waitForFunction(() => window.weave.M.model.WS.app.S.lat?.P.length === 163 * 3, null, { timeout: 30000 }).catch(() => {});
    let r = await at();
    ok('opens on the surface snowmen', r.surface === 'snowmen', r.surface);
    ok('scale 0.0868, 30 cm tall', r.scale === 0.08684059 && r.size[2] === 30, [r.scale, r.size]);
    ok('top of the model +Z', r.up === '+z', r.up);
    ok('lattice edge a = 2.89 cm', /a = 2\.89 cm/.test(r.a), r.a);
    ok('its lattice is complete, 163 sites, and does not grow on', r.sites === 163 && r.target === 100, r);
    ok('the start card stands', await p.evaluate(() => window.weave.guide.card === 'start'));
    await p.keyboard.press('Escape'); await p.evaluate(() => { const e = window.weave.M.model.$('nb-a'); e.value = 45; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500); r = await at();
    ok('another edge a grows as far as before, not for 100 steps', r.target === 10000, r);
    await p.evaluate(() => window.weave.M.model.WS.app.loadCarrierByName('v4Cone_sharp')); await p.waitForTimeout(2500); r = await at();
    ok('another surface opens at scale 1', r.surface === 'v4Cone_sharp' && r.scale === 1, r);
    await p.evaluate(() => window.weave.M.model.WS.app.loadCarrierByName('snowmen')); await p.waitForTimeout(2500); r = await at();
    ok('the snowman comes back at 30 cm', r.surface === 'snowmen' && r.size[2] === 30, r);
    ok('no page error', !p.errors.length, p.errors);
    await p.context().close(); }

  if (part('assemble')) { console.log('Assemble');
    const p = await fresh(browser, '#assemble');
    await p.waitForFunction(() => window.weave?.M?.assemble?.ready && window.weave.M.assemble.WS.app.S.plan && window.weave.store.lattice, null, { timeout: 120000 });
    await p.waitForTimeout(5000);
    const r = await p.evaluate(() => { const m = window.weave.M.assemble, S = m.WS.app.S, L = window.weave.store.lattice; return { name: S.name, sites: S.raw.V.length / 3, scale: S.scale, len: S.lengthCm, shared: L && [L.name, L.source, L.sourceKind, L.scale] }; });
    ok('opens on the lattice snowmen_v3_163v_frozen, 163 sites', r.name === 'snowmen_v3_163v_frozen' && r.sites === 163, r);
    ok('scale 0.0868 (from the file)', r.scale === 0.08684059, r.scale);
    ok('it is the shared lattice, as an example', r.shared && r.shared[1] === 'assemble' && r.shared[2] === 'example' && r.shared[3] === 0.08684059, r.shared);
    const d = await discText(p, 'assemble');
    ok('lath length 100, overlap by length 6, cut by the weaving order', d.values.slice(0, 4).join() === '100,length,6,order', d.values);
    ok('result: ' + '26 pieces · 26 joints · 35 to 87 cm, 21 laths · 27 % offcut · 26 cuts', RESULT.test(d.text), d.text.slice(0, 240));
    ok('no page error', !p.errors.length, p.errors);
    // an address with a case of its own keeps that case
    await p.goto(URL0 + '#assemble:cone5'); await p.reload();
    await p.waitForFunction(() => window.weave?.M?.assemble?.ready && window.weave.M.assemble.WS.app.S.plan, null, { timeout: 120000 });
    await p.waitForTimeout(3000);
    const c = await p.evaluate(() => window.weave.M.assemble.WS.app.S.caseId);
    ok('…/#assemble:cone5 opens the case cone5, not the preset', c === 'cone5', c);
    const sc = await p.evaluate(() => window.weave.M.assemble.WS.app.S.scale); ok('… at scale 1, not at the scale of the snowman', sc === 1, sc);
    await p.context().close(); }

  if (part('simulate')) { console.log('Simulate');
    const p = await fresh(browser, '#simulate');
    await p.waitForFunction(() => window.weave?.M?.simulate?.ready && window.weave.M.simulate.WS.app.A.mesh && window.weave.store.lattice, null, { timeout: 120000 });
    await p.waitForTimeout(5000);
    const r = await p.evaluate(() => { const m = window.weave.M.simulate, A = m.WS.app.A, sc = A.scene; return { scene: A.sceneName, mesh: A.meshName, nV: A.mesh.nV, units: sc.units.length + ' ' + sc.units.force, scale: sc.mesh.scale, mat: [sc.material.E, sc.material.G, sc.material.density], sec: [sc.section.width, sc.section.height], beam: sc.beam.mode, gravity: sc.loads.gravity.enabled, anchors: sc.anchors.length, fields: ['nb-E', 'nb-G', 'nb-rho', 'nb-w', 'nb-h'].map(i => +m.$(i).value) }; });
    ok('opens on the scene snowmen with its lattice of 163 sites', r.scene === 'snowmen' && r.mesh === 'snowmen_v3_163v_frozen.obj' && r.nV === 163, r);
    ok('cm and N, scale 0.0868', r.units === 'cm N' && r.scale === 0.08684059, [r.units, r.scale]);
    ok('Material: E 1000000, G 62500, density 700, width 1, height 0.2', r.fields.join() === '1000000,62500,700,1,0.2', r.fields);
    ok('active beam simple, gravity on, one support, at the base', r.beam === 'simple' && r.gravity && r.anchors === 1, r);
    const d = await discText(p, 'simulate');
    ok('Joints: the same pieces and laths', RESULT.test(d.text), d.text.slice(0, 240));
    ok('no page error', !p.errors.length, p.errors);
    await p.context().close(); }

  if (part('examples')) for (const theme of ['light', 'dark']) {
    console.log('Examples window, ' + theme);
    const p = await fresh(browser, '#simulate', theme);
    await p.waitForFunction(() => window.weave?.M?.simulate?.ready, null, { timeout: 120000 });
    await p.click('#wv-lat'); await p.click('text=Examples…');
    await p.waitForSelector('.wv-card img'); await p.waitForTimeout(2500);
    const r = await p.evaluate(() => { const ims = [...document.querySelectorAll('.wv-card img')]; return { n: ims.length, dark: ims.filter(i => /\/dark\//.test(i.src)).length, loaded: ims.filter(i => i.complete && i.naturalWidth > 0).length, first: document.querySelector('.wv-card b')?.textContent }; });
    ok(`${theme}: ${theme === 'dark' ? 'every picture is the dark one' : 'no dark picture'}`, theme === 'dark' ? r.dark === r.n : r.dark === 0, r);
    ok(`${theme}: the pictures load`, r.loaded === r.n, r);
    ok(`${theme}: the cone scene is the first scene`, r.first === 'v4 cone (cm)', r.first);
    await p.context().close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
