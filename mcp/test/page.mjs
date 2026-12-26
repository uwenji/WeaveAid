// The Connect button in a real browser window: the code, a reload, another tab in front, a closed Claude, two WeaveAid windows. About 60 s.
// With a screen (or xvfb-run) the hidden tab is really hidden; without one Chromium says "visible" for every tab and that part is skipped.
import { serve, claude, browser, connect, nap } from './lib.mjs';
let bad = 0; const ok = (what, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? '  ok  ' : ' FAIL '} ${what}${yes ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
const port = 8841, S = await serve(), headless = !process.env.DISPLAY, { b, x } = await browser({ port, headless }), p = await x.newPage(), chip = p.locator('.wv-claude'), panel = p.locator('.wv-conn');
const menu = async () => { if (!(await panel.count())) { await p.click('#wv-more'); await p.click('.wv-menu button:has-text("Claude")'); } };
let C;
try {
  await p.goto(S.url); await p.waitForFunction(() => window.weave?.M?.model?.ready); ok('no line is opened before the button is pressed', !(await chip.count()));
  await menu(); ok('the panel says what it does', /grow, plan and calculate/.test(await panel.innerText())); await p.click('.wv-conn [data-c=go]'); await p.waitForSelector('.wv-conn [data-c=help]', { timeout: 15e3 }); ok('without a server: said, with the way out', /no WeaveAid server/.test(await panel.innerText()));
  C = await claude({ port }); await p.click('.wv-conn [data-c=go]'); await p.waitForSelector('.wv-conn input'); ok('it asks for the code', /Ask Claude/.test(await panel.innerText()));
  const code = /code (\d{3} \d{3})/.exec((await C.call('look')).text)[1]; await p.fill('.wv-conn input', '12'); await p.keyboard.press('Enter'); ok('a short code', /six digits/.test(await panel.innerText()));
  await p.fill('.wv-conn input', String((+code.replace(' ', '') + 1) % 1e6).padStart(6, '0')); await p.keyboard.press('Enter'); await p.waitForFunction(() => /not the code/.test(document.querySelector('.wv-conn')?.textContent)); ok('a wrong code', true);
  await p.fill('.wv-conn input', code); await p.keyboard.press('Enter'); await chip.waitFor(); ok('connected: the chip is there', /Claude/.test(await chip.innerText())); await p.keyboard.press('Escape');
  const r = await C.call('grow', { surface: 'v5Cone_sharp', height_cm: 15, sites: 60, wait_s: 40 }); ok('Claude grows a lattice', r.data?.sites > 30, r.text); await chip.click(); ok('the panel lists what was done', /Grow/.test(await panel.innerText()), await panel.innerText()); await p.keyboard.press('Escape');
  await p.reload(); await p.waitForFunction(() => window.weave?.M?.model?.ready); await chip.waitFor({ timeout: 10e3 }); ok('after a reload it connects by itself', (await C.call('look')).data?.in_front === 'Model');
  const q = await x.newPage(); await q.goto('about:blank'); const cdp = await x.newCDPSession(p); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }); await q.bringToFront(); await nap(500); const hidden = await p.evaluate(() => document.hidden);
  if (hidden) {
    const g = await C.call('grow', { surface: 'v5Cone_sharp', height_cm: 15, sites: 60, wait_s: 50 }); ok(`behind another tab: a lattice grows (${g.s.toFixed(0)} s)`, g.data?.growing === false, g.text); const f = await C.call('freeze'); ok('and freezes', f.data?.frozen, f.text);
    const a = await C.call('plan', { lath_cm: 60 }); ok(`and Assemble opens and plans (${a.s.toFixed(0)} s)`, a.data?.pieces > 0 && a.pictures.length === 1, a.text); const s = await C.call('go_to_step', { step: 12 }); ok('and goes to a step', s.data?.step === 12, s.text);
    const u = await C.call('run', { wait_s: 15 }); ok(`and Simulate runs (${u.data?.iterations_done} iterations in 15 s)`, u.data?.iterations_done > 20, u.text); await C.call('run', { pause: true });
  } else console.log('  --   behind another tab: not tested, there is no screen');
  await p.bringToFront(); await q.close();
  const home = C.home; await C.close(); await p.waitForFunction(() => document.querySelector('.wv-claude .wv-dot.stale'), null, { timeout: 8e3 }); ok('Claude is closed: the chip says so', /connecting/.test(await chip.innerText()));
  C = await claude({ port, home }); let on = null; for (let i = 0; i < 40 && !on?.data; i++) { await nap(300); on = await C.call('look'); } ok('Claude opens again: connected without a code', !!on?.data, on?.text);
  const w = await x.newPage(); await w.goto(S.url); await w.waitForFunction(() => window.weave?.M?.model?.ready); ok('a second window does not connect by itself', !(await w.locator('.wv-claude').count())); await w.click('#wv-more'); await w.click('.wv-menu button:has-text("Claude")'); await w.locator('.wv-claude .wv-dot').waitFor(); await nap(300);
  ok('it does when asked, and the first lets go', !(await chip.isVisible())); await nap(1500); ok('and stays off', !(await chip.isVisible()) && (await w.locator('.wv-claude').isVisible()));
  await w.click('.wv-conn [data-c=off]'); await nap(300); ok('Disconnect ends it', !(await w.locator('.wv-claude').isVisible()) && /code/.test((await C.call('look')).text)); await w.reload(); await w.waitForFunction(() => window.weave?.M?.model?.ready); await nap(800); ok('also after a reload', !(await w.locator('.wv-claude').count()));
} catch (e) { bad++; console.log(' FAIL ', String(e.message).split('\n')[0], e.stack.split('\n').find((l) => l.includes('page.mjs'))); }
await C?.close(); await b.close(); S.stop(); console.log(bad ? `${bad} failed` : 'the button: all good'); process.exit(bad ? 1 : 0);
