#!/usr/bin/env node
/* The pictures of the Examples window, 480 × 360: weave/examples/previews/<kind>/<file name>.jpg on the light ground, and
   weave/examples/previews/<kind>/dark/<file name>.jpg on the dark ground, for the dark theme (Ji, 10 Dec).

       python3 weave/serve.py &                              # the app has to be running
       node weave/tools/make_example_previews.js             # every example that has no picture yet
       node weave/tools/make_example_previews.js --all       # every example again
       node weave/tools/make_example_previews.js lattices    # one kind only (surfaces | lattices | scenes)
       node weave/tools/make_example_previews.js --dark      # one theme only (--light | --dark)

   Each example is opened in its workspace as the Examples window would open it, and the view is photographed without
   panels. It needs Playwright; a browser without a graphics card draws slowly, so the surfaces take a few minutes. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const EX = path.resolve(__dirname, '..', 'examples');
const URL0 = process.env.WEAVE_URL || 'http://localhost:8090/weave/';
const HIDE = '#statusbar, #nav, .wv-vb, .wv-pill, #history, #legend, .wv-banner, #pickhint, #mode-banner, #drop, .wv-panel, .wv-dockhint, #hud, #probe-tip{ display: none !important; }';
const WS = { surfaces: 'model', lattices: 'assemble', scenes: 'simulate' };

(async () => {
  const args = process.argv.slice(2), all = args.includes('--all'), kinds = args.filter(a => WS[a]);
  const themes = ['light', 'dark'].filter(t => args.includes('--' + t)); if (!themes.length) themes.push('light', 'dark');
  const list = JSON.parse(fs.readFileSync(path.join(EX, 'examples.json'), 'utf8'));
  const browser = await chromium.launch();
  let made = 0;
  for (const theme of themes) {                                       // the app follows the system's theme until its switch is used: a page per theme
  const page = await (await browser.newContext({ viewport: { width: 960, height: 720 + 44 }, deviceScaleFactor: 1, colorScheme: theme })).newPage();
  page.on('pageerror', e => console.log('  page error:', String(e).slice(0, 200)));
  await page.goto(URL0, { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* none */ } });
  for (const kind of kinds.length ? kinds : Object.keys(WS)) {
    const ws = WS[kind], todo = (list[kind] || []).filter(x => fs.existsSync(path.join(EX, x.file)) && (all || !fs.existsSync(out(kind, x, theme))));
    if (!todo.length) continue;
    fs.mkdirSync(path.dirname(out(kind, todo[0], theme)), { recursive: true });
    await page.goto(URL0 + '#' + ws, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
    await page.waitForFunction((w) => window.weave?.M?.[w]?.ready, ws, { timeout: 90000 });
    await page.waitForTimeout(4000);
    await page.evaluate(({ ws, css }) => {                            // the view alone: no rail, no panels, nothing floating on it
      const m = window.weave.M[ws], st = document.createElement('style'); st.textContent = css; m.root.append(st);
      const s2 = document.createElement('style'); s2.textContent = '#wv-rail, #wv-pop{ display: none !important; }'; document.head.append(s2);
      for (const id of m.panels.ids) m.panels.P[id].closed = true;
      m.root.querySelector('#chips [data-layer="remain"].on')?.click();   // Assemble: no labels of the lath in hand (as the first pictures, made before them)
      m.panels.railZone = () => 0; m.panels.changed();
    }, { ws, css: HIDE });
    for (const x of todo) {
      const ok = await page.evaluate(async ({ ws, kind, x, base }) => {
        const m = window.weave.M[ws], app = m.WS.app, url = new URL(x.file, base).href;
        try {
          if (kind === 'surfaces') await app.loadCarrierByName(x.name);
          else if (kind === 'scenes') await app.loadExample(url);
          else if (x.id) await app.loadCase(x.id);
          else { const r = await fetch(url); const d = app.parseMesh(x.file, await r.arrayBuffer()); const sc = x.scale > 0 ? x.scale : d.meta && d.meta.scale; if (sc > 0) app.S.scale = sc; app.setLattice(d, x.name); }   // (its own scale, as when it is opened: the sizes on the picture are the model's)
          return true;
        } catch (e) { return String(e); }
      }, { ws, kind, x, base: URL0 + 'examples/' });
      if (ok !== true) { console.log(`  ${x.file}: could not be opened (${ok})`); continue; }
      await page.waitForTimeout(kind === 'surfaces' ? 9000 : 4500);
      const box = await page.evaluate((ws) => { const r = window.weave.M[ws].viewport.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, ws);
      const png = await page.screenshot({ clip: box });
      const jpg = await page.evaluate(async (b64) => {
        const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
        const c = document.createElement('canvas'); c.width = 480; c.height = 360; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 480, 360);
        return c.toDataURL('image/jpeg', 0.84).split(',')[1];
      }, png.toString('base64'));
      fs.writeFileSync(out(kind, x, theme), Buffer.from(jpg, 'base64')); made++; console.log('  ' + path.relative(EX, out(kind, x, theme)));
    }
  }
  await page.context().close();
  }
  await browser.close();
  console.log(`previews: ${made} written`);
  function out(kind, x, theme) { return path.join(EX, 'previews', kind, ...(theme === 'dark' ? ['dark'] : []), path.basename(x.file).replace(/\.\w+$/, '') + '.jpg'); }
})();
