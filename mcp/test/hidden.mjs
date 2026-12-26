// WeaveAid behind another tab of the browser, as it is while the person talks to Claude. Needs a screen (or xvfb-run). About 60 s.
// Playwright keeps every tab "visible", so Chromium is driven by its own debugging port here.
import { WebSocket } from 'ws';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve, claude, playwright, nap } from './lib.mjs';
let bad = 0; const ok = (what, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? '  ok  ' : ' FAIL '} ${what}${yes ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
if (!process.env.DISPLAY) { console.log('  --   behind another tab: not tested, there is no screen'); process.exit(0); }
const port = 8842, dbg = 9342, S = await serve(), C = await claude({ port });
const chrome = spawn(process.env.CHROME || playwright().chromium.executablePath(), [`--remote-debugging-port=${dbg}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'weave-tab-'))}`, '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1000,700', 'about:blank'], { stdio: 'ignore' });
const get = async (path, method = 'GET') => (await fetch(`http://127.0.0.1:${dbg}/json/${path}`, { method })).json();
const tab = async (t) => { const s = new WebSocket(t.webSocketDebuggerUrl); let n = 0; const w = new Map(); s.on('message', (b) => { const d = JSON.parse(b); w.get(d.id)?.(d); w.delete(d.id); }); await new Promise((r) => s.on('open', r)); const send = (method, params) => new Promise((r) => { w.set(++n, r); s.send(JSON.stringify({ id: n, method, params })); }); return { send, js: async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value }; };
try {
  for (let i = 0; i < 60; i++) { try { await get('version'); break; } catch { await nap(200); } }
  const own = await get(`new?${encodeURIComponent(S.url)}`, 'PUT'), front = (t) => fetch(`http://127.0.0.1:${dbg}/json/activate/${t.id}`); await front(own); const p = await tab(own); ok('WeaveAid is in front first', (await p.js('document.visibilityState')) === 'visible'); for (let i = 0; i < 100 && !(await p.js('!!window.weave?.M?.model?.ready')); i++) await nap(200);
  await p.js(`localStorage.setItem('weave:claude:port','${port}'); location.reload()`); await nap(1500); for (let i = 0; i < 100 && !(await p.js('!!window.weave?.M?.model?.ready && !!document.querySelector("#wv-more")')); i++) await nap(200);
  const code = /code (\d{3} \d{3})/.exec((await C.call('look')).text)[1];
  await p.js(`document.querySelector('#wv-more').click(); [...document.querySelectorAll('.wv-menu button')].find((b) => /Claude/.test(b.textContent)).click(); document.querySelector('.wv-conn [data-c=go]').click()`); await nap(800);
  await p.js(`(() => { const f = document.querySelector('.wv-conn form'); f.code.value = '${code}'; f.requestSubmit(); })()`); await nap(500); ok('connected', !!(await C.call('look')).data?.in_front);
  await front(await get(`new?${encodeURIComponent('data:text/html,another tab')}`, 'PUT')); await nap(1200); ok('WeaveAid is behind another tab', (await p.js('document.visibilityState')) === 'hidden');
  const g = await C.call('grow', { surface: 'v5Cone_sharp', height_cm: 15, sites: 60, wait_s: 60 }); ok(`a lattice grows (${g.s.toFixed(0)} s)`, g.data?.growing === false && g.pictures.length === 1, g.text); const f = await C.call('freeze'); ok('and freezes', f.data?.frozen, f.text);
  const a = await C.call('plan', { lath_cm: 60 }); ok(`Assemble opens and plans (${a.s.toFixed(0)} s)`, a.data?.pieces > 0 && a.pictures.length === 1, a.text); const s = await C.call('go_to_step', { step: 12 }); ok(`it goes to a step (${s.s.toFixed(0)} s)`, s.data?.step === 12, s.text);
  const u = await C.call('run', { wait_s: 15 }); ok(`Simulate opens and runs (${u.data?.iterations_done} iterations in 15 s)`, u.data?.iterations_done > 20, u.text); const h = await C.call('run', { pause: true }); ok(`and stops (${h.s.toFixed(0)} s)`, h.data?.paused, h.text);
  ok('it was behind all the time', (await p.js('document.visibilityState')) === 'hidden'); await nap(6000);
  const t = await p.js(`new Promise((r) => { const c = window.weave.M.simulate.WS.app.view, t0 = performance.now(); let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f); const w = new Worker(URL.createObjectURL(new Blob(['setTimeout(() => postMessage(0), 4000)']))); w.onmessage = () => r(n / (performance.now() - t0) * 1000); })`); ok(`at rest it draws little (${t?.toFixed(1)} times a second)`, t < 4, t);
} catch (e) { bad++; console.log(' FAIL ', e); }
await C.close(); chrome.kill(); S.stop(); console.log(bad ? `${bad} failed` : 'behind another tab: all good'); process.exit(bad ? 1 : 0);
