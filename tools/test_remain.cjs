// The remaining length of the lath in hand (the labels on Assemble's view, the tag "remain" in Display) and the line of a
// bar under the Lengths charts (Check), checked in the running app: node tools/test_remain.cjs [address] [part]
// (python3 serve.py first; the address defaults to http://localhost:8090/weave/). It drives Assemble through a headless
// browser and counts what is not as it should be (exit code 1 when anything is). It clears what the app keeps in the
// browser for that address. About three minutes. The parts: labels, lines, touch. Every part starts from a clean page.
const { chromium } = require('playwright');
const BASE = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'http://localhost:8090/weave/';
const ONLY = process.argv.slice(2).filter((a) => !/^https?:/.test(a));
const GL = ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];
let failed = 0, count = 0;
const ok = (cond, what, got = '') => { count++; if (cond) console.log('  ok   ' + what); else { failed++; console.log('  FAIL ' + what + (got !== '' ? '\n       got: ' + String(typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 700) : '')); } };

async function session(opts = {}) {
  const b = await chromium.launch({ args: GL });
  const p = await (await b.newContext({ viewport: opts.viewport || { width: 1400, height: 900 }, hasTouch: !!opts.touch, isMobile: !!opts.mobile })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /Assemble · remain/.test(m.text()))) errs.push(m.text().slice(0, 300)); });
  const asm = (fn, arg) => p.evaluate(([fn, arg]) => { const m = window.weave.M.assemble, app = m.WS.app; return (new Function('m', 'app', 'S', 'root', 'arg', 'return (' + fn + ')(m, app, app.S, m.root, arg)'))(m, app, app.S, m.root, arg); }, [fn.toString(), arg]);
  await p.goto(BASE + '#assemble'); await p.waitForTimeout(3000); await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(BASE + '#assemble'); await p.waitForTimeout(8000);
  const click = async (sel, ms = 500) => { const r = await asm((m, app, S, root, sel) => { const e = root.querySelector(sel); if (!e) return false; e.click(); return true; }, sel); await p.waitForTimeout(ms); return r; };
  const change = async (sel, v, ms = 800) => { await asm((m, app, S, root, [sel, v]) => { const e = root.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]); await p.waitForTimeout(ms); };
  const planned = async () => { for (let i = 0; i < 120; i++) { await p.waitForTimeout(500); if (i > 2 && await asm((m, app, S) => !!S.plan && !S.busy && !S.planning)) return; } };
  const lattice = async (id, pattern = 'hex') => { await asm((m, app, S, root, id) => app.loadCase(id), id); await planned(); await click(`#pat-grid [data-pat="${pattern}"]`, 300); await planned(); };
  const state = () => asm((m) => ({ ...m.remain.state, lines: m.barLines.state }));
  const rectOf = (sel, k = 0) => asm((m, app, S, root, [sel, k]) => { const e = root.querySelectorAll(sel)[k]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [sel, k]);
  return { b, p, errs, asm, click, change, planned, lattice, state, rectOf };
}

/** every sub-step and tick of the plan shown: the numbers against the plan (worked out here from the piece's own arc
 *  lengths, as the app's line for a selected strip does), the places against the hanging parts the view draws */
const sweep = (s) => s.asm((m, app, S) => {
  const v = app.view, plan = S.plan, out = { steps: plan.steps.length, checked: 0, withLabels: 0, bad: [] };
  const hg = v.hangGeo, P = hg.attributes.position.array, pid = hg.attributes.pid.array, s0 = hg.attributes.s0.array, s1 = hg.attributes.s1.array, a = v.opts.a;
  for (let k = 0; k < plan.steps.length; k++) {
    const st = plan.steps[k];
    for (let t = -1; t < Math.max(0, st.nTicks); t++) {
      v.setStep(k, t); const us = v.u.uStep.value, L = m.remain.state.labels; out.checked++; if (L.length) out.withLabels++;
      let by = null; if (st.kind === 'add') by = st; else if (st.kind === 'lay' || st.kind === 'close') for (let q = k - 1; q >= st.first && q >= 0; q--) if (plan.steps[q].kind === 'add') { by = plan.steps[q]; break; }
      const pc = by && by.piece; if (!pc) { if (L.length) out.bad.push([k, t, 'labels, and no lath in hand']); continue; }
      const ks = pc.kStep, n = pc.knots.length; let lo = -1, hi = -1; for (let q = 0; q < n; q++) if (ks[q] <= us) { if (lo < 0) lo = q; hi = q; }
      const exp = [];
      if (lo >= 0) { const A = pc.arcOf(lo), B = pc.length - pc.arcOf(hi); if (lo > 0 && A > 0.05 * a) exp.push(['start', A]); if (hi < n - 1 && B > 0.05 * a) exp.push(['end', B]); }
      else if (us >= pc.intro) { let m0 = 0; for (let q = 1; q < n; q++) if (ks[q] < ks[m0]) m0 = q; const A = pc.arcOf(m0), B = pc.length - A; if (A > 0.05 * a) exp.push(['start', A]); if (B > 0.05 * a) exp.push(['end', B]); }
      if (L.length !== exp.length || L.some((l, i) => l.end !== exp[i][0] || Math.abs(l.cm - exp[i][1] * v.scale) > 1e-6 || l.text !== `${l.cm.toFixed(l.cm >= 100 ? 0 : 1)} cm`)) out.bad.push([k, t, 'numbers', L.map((l) => l.end + ' ' + l.text), exp]);
      for (const l of L) {                                         // the hanging part of this lath that runs through the label's place
        const stubs = new Map();
        for (let i = 0; i < pid.length; i++) {
          if (Math.abs(pid[i] - pc.id) > 0.5 || us < s0[i] || us >= s1[i]) continue;
          const dx = P[3 * i] - l.p[0], dy = P[3 * i + 1] - l.p[1], dz = P[3 * i + 2] - l.p[2], lam = dx * l.t[0] + dy * l.t[1] + dz * l.t[2], rho = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - lam * lam));
          const key = s0[i] + ':' + s1[i], e = stubs.get(key) || { n: 0, rho: 0, max: -Infinity, min: Infinity }; e.n++; e.rho += rho; e.max = Math.max(e.max, lam); e.min = Math.min(e.min, lam); stubs.set(key, e);
        }
        let best = null; for (const e of stubs.values()) { e.rho /= e.n; if (e.min <= 1e-6 && e.max > 0 && e.rho <= 0.75 * v.opts.width && (!best || e.rho < best.rho)) best = e; }   // (another hanging part of the lath may lie on the same line, further along)
        const R = l.cm / v.scale;
        if (!best) out.bad.push([k, t, 'no hanging part at the label', l.end]);
        else if (Math.abs(best.max - 0.3 * R) > 0.03 * R + 0.02 * a || best.min > 1e-6) out.bad.push([k, t, 'place', l.end, +(best.max / R).toFixed(3), +best.min.toFixed(3)]);
      }
    }
  }
  v.setStep(S.step, null); out.bad = out.bad.slice(0, 6); return out;
});

/** on the screen: the panel of every label, and how near the middle line of its lath comes to it (pixels; the lath is
 *  followed two edges each way from the label's place) */
const onScreen = (s) => s.asm((m, app) => {
  const v = app.view, cam = v.camera, r = v.canvas.getBoundingClientRect(), out = [];
  cam.updateMatrixWorld(); const V3 = cam.position.constructor;
  const px = (q) => { const c = q.clone().project(cam); return [(c.x + 1) / 2 * r.width, (1 - c.y) / 2 * r.height]; };
  for (const sp of v.layers.remain.children) {
    if (!sp.visible) continue;
    const w = sp.getWorldPosition(new V3()), vp = w.clone().applyMatrix4(cam.matrixWorldInverse), ppu = cam.isPerspectiveCamera ? (r.height / 2) * cam.projectionMatrix.elements[5] / -vp.z : (r.height / 2) * cam.projectionMatrix.elements[5];
    const c0 = px(w), cx = c0[0] - (sp.center.x - 0.5) * sp.scale.x * ppu, cy = c0[1] + (sp.center.y - 0.5) * sp.scale.y * ppu, hw = 0.5 * sp.userData.frac * sp.scale.x * ppu, hh = 0.5 * 0.75 * sp.scale.y * ppu;
    const t = sp.userData.t.clone().transformDirection(sp.parent.matrixWorld); let near = Infinity;
    for (let i = -40; i <= 40; i++) { const q = px(w.clone().addScaledVector(t, i * 0.05 * v.opts.a)), dx = Math.max(Math.abs(q[0] - cx) - hw, 0), dy = Math.max(Math.abs(q[1] - cy) - hh, 0); near = Math.min(near, Math.hypot(dx, dy)); }
    out.push({ end: sp.userData.end, near: +near.toFixed(1), half: +(0.5 * v.opts.width * ppu).toFixed(1), h: +(2 * hh).toFixed(1), inside: cx - hw > 0 && cx + hw < r.width && cy - hh > 0 && cy + hh < r.height });
  }
  return out;
});

async function labels() {
  console.log('labels: the remaining length of the lath in hand, on the view');
  const s = await session();
  await s.change('#sel-follow', 'off', 300);
  const tags = await s.asm((m, app, S, root) => [...root.querySelectorAll('#chips .chip')].map((c) => ({ layer: c.dataset.layer, text: c.textContent, on: c.classList.contains('on'), title: c.title })));
  const i = tags.findIndex((t) => t.layer === 'remain');
  ok(i >= 0 && tags[i].text === 'remain' && tags[i].title.length > 20, 'Display has the tag "remain", with a line of hover text', tags.map((t) => t.text));
  ok(i >= 0 && i === tags.length - 2 && tags[tags.length - 1].layer === 'bbox', 'it stands before "bounding box", which stays last', tags.map((t) => t.text));
  ok(i >= 0 && tags[i].on && (await s.state()).on, 'a fresh page shows the labels: the tag is on');
  // the first sub-step: the lath is in hand, none of its knots made
  let st = await s.state(); const len0 = await s.asm((m, app, S) => S.plan.steps[0].piece.length * S.scale);
  ok(st.labels.length === 2 && Math.abs(st.labels[0].cm + st.labels[1].cm - len0) < 1e-6, 'first sub-step, nothing woven yet: two labels that add up to the lath', [st.labels.map((l) => l.text), len0]);
  ok(st.labels.every((l) => /^\d+(\.\d)? cm$/.test(l.text)), 'the labels are lengths in centimetres, written as the bounding box writes its sizes', st.labels.map((l) => l.text));
  const box = await s.asm((m, app) => { const b = app.view.layers.bbox && app.view.layers.bbox.children.find((c) => c.isSprite); return b ? b.scale.toArray() : null; });
  ok(box && st.labels.every((l) => Math.abs(l.scale[0] - box[0]) < 1e-9 && Math.abs(l.scale[1] - box[1]) < 1e-9), 'a label has the size of a bounding-box label', [box, st.labels.map((l) => l.scale)]);
  // every sub-step and tick
  let r = await sweep(s);
  ok(r.checked > 100 && r.withLabels > 50 && !r.bad.length, `ideal cone, hexagonal: at all ${r.checked} ticks of ${r.steps} sub-steps the numbers are the plan's, and each label stands 0.3 of the way in from the free end of its hanging part`, r);
  // the app's own line for the selected strip gives the same two lengths
  const same = await s.asm((m, app, S) => {
    const v = app.view, plan = S.plan, bad = []; let n = 0;
    for (const k of [2, 5, 9, 14, 20]) {
      const st = plan.steps[k]; if (!st || st.kind !== 'add') continue; v.setStep(k, 0); app.selectPiece(st.piece.id);
      const t = m.root.getElementById('st-strip').title, g = /loose: ([\d.]+) cm at its start, ([\d.]+) cm at its end/.exec(t); app.selectPiece(st.piece.id);
      if (!g) continue; n++;
      for (const l of m.remain.state.labels) { const want = l.end === 'start' ? g[1] : g[2], got = Math.abs(l.cm) >= 100 ? l.cm.toFixed(0) : l.cm.toFixed(1); if (want !== got) bad.push([k, l.end, got, want]); }
    }
    v.setStep(S.step, null); return { n, bad };
  });
  ok(same.n >= 3 && !same.bad.length, `the app's own line for the selected strip ("loose: … at its start, … at its end") gives the same lengths (${same.n} sub-steps)`, same);
  // beside the lath on the screen, from four sides
  await s.asm((m, app, S) => { app.view.setStep(9, null); }); await s.p.waitForTimeout(300);
  const views = [];
  for (const [x, y, z] of [[1, -1.4, 0.9], [-1.5, 0.4, 0.5], [0.2, 1.6, 1.2], [0.05, -0.05, 2]]) {
    await s.asm((m, app, S, root, d) => { const v = app.view, tg = v.controls.target, L = v.camera.position.distanceTo(tg), n = Math.hypot(d[0], d[1], d[2]); v.anim = null; v.camera.position.set(tg.x + d[0] / n * L, tg.y + d[1] / n * L, tg.z + d[2] / n * L); v.controls.update(); }, [x, y, z]);
    await s.p.waitForTimeout(350); views.push(...await onScreen(s));
  }
  ok(views.length >= 6 && views.every((q) => q.near >= q.half - 1), 'from four sides the label lies beside its lath, not on it', views);
  ok(views.every((q) => q.h > 10), 'the label is tall enough to read at the size the model has on the screen', views.map((q) => q.h));
  // the three ways a remainder is shown
  await s.change('#sel-deactive', 'surface', 500);
  const surf = await s.asm((m, app, S) => { const v = app.view, pc = S.plan.steps[v.step].piece, g = v.lathGeo, P = g.attributes.position.array, vp = v.lathVertPiece, out = []; for (const l of m.remain.state.labels) { let d = Infinity; for (let i = 0; i < vp.length; i++) if (vp[i] === pc.id) d = Math.min(d, Math.hypot(P[3 * i] - l.p[0], P[3 * i + 1] - l.p[1], P[3 * i + 2] - l.p[2])); out.push(d / v.opts.width); } return { out, labels: m.remain.state.labels.map((l) => l.text) }; });
  ok(surf.out.length === 2 && surf.out.every((d) => d < 0.8), 'remainder "on the surface": the labels stand on the path of the lath', surf);
  await s.change('#sel-deactive', 'hidden', 500);
  const hid = await s.asm((m, app, S) => { const v = app.view; return { labels: m.remain.state.labels.map((l) => l.text), a: v.opts.a }; });
  ok(hid.labels.length === 2 && hid.labels.join() === surf.labels.join(), 'remainder "hidden": the same two lengths, where the lath leaves the weave', hid);
  await s.change('#sel-deactive', 'hanging', 500);
  // the tag, and the laths
  await s.click('#chips [data-layer="remain"]'); st = await s.state();
  ok(!st.on && !st.shown, 'the tag switches the labels off');
  await s.click('#h-next', 400); st = await s.state();
  ok(!st.shown, 'and they stay off at the next sub-step');
  await s.click('#chips [data-layer="remain"]'); st = await s.state();
  ok(st.on && st.shown && st.labels.length > 0, 'the tag switches them on again');
  await s.click('#chips [data-layer="laths"]'); st = await s.state();
  ok(st.labels.length === 0, 'with the laths hidden there is no label');
  await s.click('#chips [data-layer="laths"]'); st = await s.state();
  ok(st.labels.length > 0, 'and with the laths shown they are back');
  // the last sub-step, the dark theme, another lattice
  await s.click('#h-last', 600); st = await s.state();
  ok(st.labels.length === 0, 'the finished weave has no lath in hand, and no label');
  await s.click('#h-first', 400); await s.click('#h-next', 400);
  await s.p.evaluate(() => document.getElementById('wv-theme').click()); await s.p.waitForTimeout(900);
  const dark = await s.asm((m, app) => ({ dark: app.view.dark, painted: app.view.layers.remain.children.filter((c) => c.visible).map((c) => c.userData.dark) }));
  ok(dark.dark && dark.painted.length > 0 && dark.painted.every((d) => d === true), 'in the dark theme the labels are painted dark', dark);
  await s.p.evaluate(() => document.getElementById('wv-theme').click()); await s.p.waitForTimeout(600);
  await s.lattice('cylinder_v6_104v', 'hex'); r = await sweep(s);
  ok(r.checked > 200 && !r.bad.length, `another lattice (a cylinder, strands cut into pieces with joints): all ${r.checked} ticks`, r);
  await s.change('#sel-method', 'rings', 300); await s.change('#nb-weavers', '3', 300); await s.planned(); r = await sweep(s);
  ok(r.checked > 200 && !r.bad.length, `ring by ring, three weavers: all ${r.checked} ticks`, r);
  const mask = await s.asm((m, app, S) => { const v = app.view, k = S.plan.steps.findIndex((st) => st.kind === 'add' && st.weaver === 1); v.setStep(k, 0); const before = m.remain.state.labels.length; v.setWeaverMask([true, false, true]); const off = m.remain.state.labels.length; v.setWeaverMask(null); return { k, before, off, after: m.remain.state.labels.length }; });
  ok(mask.before > 0 && mask.off === 0 && mask.after === mask.before, 'a weaver switched off in the History bar: no label for that weaver\'s lath', mask);
  await s.change('#nb-weavers', '1', 300); await s.change('#sel-method', 'spiral', 300); await s.lattice('cone5', 'star'); r = await sweep(s);
  ok(r.checked > 500 && !r.bad.length, `the star weave (strips beside the strands): all ${r.checked} ticks`, r);
  await s.lattice('cylinder_v6_104v', 'rounds'); r = await sweep(s);
  ok(r.checked > 200 && !r.bad.length, `star in rounds (wide strips): all ${r.checked} ticks`, r);
  ok(!s.errs.length, 'nothing in the console', s.errs.slice(0, 4));
  await s.b.close();
}

async function lines(touch) {
  console.log(touch ? 'touch: a tap on a bar, on an upright iPad' : 'lines: Check, what a bar says under its chart');
  const s = await session(touch ? { viewport: { width: 820, height: 1180 }, touch: true } : {});
  await s.lattice('cylinder_v6_104v', 'hex');
  await s.asm((m) => { m.setGroup('check'); m.panels.open('setup'); }); await s.p.waitForTimeout(900);
  const hit = async (sel, k, mods = []) => { const r = await s.rectOf(sel, k); await s.p.waitForTimeout(150); const q = await s.rectOf(sel, k), x = q.x + Math.min(12, q.w / 2), y = q.y + q.h / 2; for (const mod of mods) await s.p.keyboard.down(mod); if (touch) await s.p.touchscreen.tap(x, y); else await s.p.mouse.click(x, y); for (const mod of mods) await s.p.keyboard.up(mod); await s.p.waitForTimeout(500); return r; };
  const tip = (sel, k) => s.asm((m, app, S, root, [sel, k]) => root.querySelectorAll(sel)[k].querySelector('title').textContent, [sel, k]);
  const sel = () => s.asm((m, app, S) => (S.selSet && S.selSet.length ? S.selSet.length : S.selPiece >= 0 ? 1 : 0));
  const place = () => s.asm((m, app, S, root) => { const a = root.getElementById('len-strands'), l = root.querySelector('.wv-barline'), n = root.querySelectorAll('.wv-barline').length; return { n, after: a.nextElementSibling === l, shown: !l.hidden && l.getBoundingClientRect().height > 8, below: l.getBoundingClientRect().top >= a.getBoundingClientRect().bottom - 1, next: l.nextElementSibling.textContent.trim().slice(0, 22) }; });
  let st = await s.state();
  ok(st.lines.strand === '' && st.lines.strip === '', 'nothing selected: no line under either chart', st.lines);
  // a strand cut into two strips
  const two = await s.asm((m, app, S, root) => [...root.querySelectorAll('#len-strands rect.bar')].findIndex((b) => / 2 strips$/.test(b.querySelector('title').textContent)));
  await hit('#len-strands rect.bar', two); st = await s.state(); let t = await tip('#len-strands rect.bar', two);
  ok(st.lines.strand === t && /^strand \d+ of \d+: [\d.]+ cm/.test(t), `a ${touch ? 'tap' : 'click'} on a strand's bar writes what the bar says under the chart: "${t}"`, st.lines);
  const pl = await place();
  ok(pl.n === 1 && pl.after && pl.shown && pl.below && /^strips, after the cut/.test(pl.next), 'the line stands between the strands chart and "strips, after the cut"', pl);
  ok(/^2 strips selected · [\d.]+ – [\d.]+ cm$/.test(st.lines.strip), 'its two strips are selected, and the strips chart says so as before', st.lines.strip);
  if (!touch) {
    const other = two === 0 ? 1 : 0, n2 = +/ (\d+) strips?$/.exec(await tip('#len-strands rect.bar', other))[1];
    await hit('#len-strands rect.bar', other, ['Shift']); st = await s.state();
    ok(/^2 strands selected · [\d.]+ – [\d.]+ cm$/.test(st.lines.strand) && await sel() === 2 + n2, 'Shift and a second strand: "2 strands selected" with their range', [st.lines, await sel(), n2]);
  }
  // one strip
  const k = await s.asm((m, app, S, root) => [...root.querySelectorAll('#len-pieces rect.bar')].findIndex((b) => !b.classList.contains('sel')));
  await hit('#len-pieces rect.bar', k); st = await s.state(); t = await tip('#len-pieces rect.bar', k);
  const partial = await s.asm((m, app, S) => { const pc = S.plan.pieceList[S.selSet[0]]; return S.plan.pieces[pc.strand].list.length > 1; });
  ok(st.lines.strip === t && /: [\d.]+ cm · \d+ crossings/.test(t), `a ${touch ? 'tap' : 'click'} on a strip's bar writes what that bar says in place of "1 strip selected": "${t}"`, st.lines);
  ok(partial ? st.lines.strand === '' : /^strand /.test(st.lines.strand), 'the strands line goes when only a part of a strand is selected', [partial, st.lines.strand]);
  ok(await s.asm((m, app, S, root) => { const b = root.getElementById('btn-lensel-clear'), r = b.getBoundingClientRect(); return r.width > 0 && !root.getElementById('ro-lensel').hidden; }), '"clear" stays beside it');
  // a lath picked in the view
  await s.asm((m, app, S) => app.clearLengthSel()); await s.p.waitForTimeout(200);
  const pick = await s.asm((m, app, S, root) => { app.selectPiece(3); return root.querySelector('#len-pieces rect.bar.sel title').textContent; }); await s.p.waitForTimeout(300); st = await s.state();
  ok(st.lines.strip === pick, 'a lath picked in the view: its line stands under the strips chart too', [st.lines, pick]);
  await s.click('#btn-lensel-clear', 300); st = await s.state();
  ok(st.lines.strand === '' && st.lines.strip === '' && await sel() === 0, '"clear" takes both lines away', st.lines);
  if (!touch) {
    await s.p.keyboard.press('Escape'); await s.p.waitForTimeout(300); st = await s.state();
    ok(st.lines.strand === '' && st.lines.strip === '', 'Esc takes both lines away', st.lines);
    await hit('#len-strands rect.bar', two); await s.click('#pat-grid [data-pat="star"]', 300); await s.planned(); st = await s.state();
    ok(st.lines.strand === '' && st.lines.strip === '', 'a new plan: no line left over from the old one', st.lines);
    const hover = await s.asm((m, app, S, root) => root.querySelectorAll('#len-strands rect.bar title').length);
    ok(hover > 0, 'the bars keep their hover text for the mouse');
    await s.lattice('cone5', 'hex'); await hit('#len-strands rect.bar', 2); st = await s.state();
    ok(/^strand 3 of \d+: .* · 1 strip$/.test(st.lines.strand) && /: [\d.]+ cm · \d+ crossings/.test(st.lines.strip), 'a strand of one strip: its line under the strands chart, the strip\'s under the strips chart', st.lines);
  }
  ok(!s.errs.length, 'nothing in the console', s.errs.slice(0, 4));
  await s.b.close();
}

(async () => {
  const want = (part) => !ONLY.length || ONLY.includes(part);
  if (want('labels')) await labels();
  if (want('lines')) await lines(false);
  if (want('touch')) await lines(true);
  console.log(failed ? `\n${failed} of ${count} checks failed` : `\nall ${count} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
