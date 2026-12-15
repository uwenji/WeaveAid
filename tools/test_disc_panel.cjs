// The Discretisation panel in the running app, checked from outside: node weave/tools/test_disc_panel.cjs [address]
// (python3 weave/serve.py first; the address defaults to http://localhost:8090/weave/). It drives the panel in Assemble
// and in Simulate through a headless browser and counts what is not as it should be (exit code 1 when anything is).
// It clears what the app keeps in the browser for that address. About five minutes; every part starts from a clean page,
// so one can be run alone: node weave/tools/test_disc_panel.cjs <address> annealing   (the parts: assemble, rules,
// annealing, results, ringtoring, closed, simulatefirst).
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8090/weave/';
let failed = 0;
const ok = (cond, what, got = '') => { if (cond) console.log('  ok   ' + what); else { failed++; console.log('  FAIL ' + what + (got !== '' ? '\n       got: ' + String(got).slice(0, 500) : '')); } };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  const inWs = (ws, fn, arg) => p.evaluate(([ws, fn, arg]) => { const root = document.querySelector(`.wv-host[data-ws="${ws}"]`).shadowRoot; return (new Function('root', 'arg', 'return (' + fn + ')(root, arg)'))(root, arg); }, [ws, fn.toString(), arg]);
  const D = '#sec-disc .wv-disc';
  const set = async (ws, k, v, ms = 1200) => { await inWs(ws, (root, [k, v]) => { const e = root.querySelector(`#sec-disc .wv-disc [data-k="${k}"]`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); await p.waitForTimeout(ms); };
  const pick = async (ws, id, v, ms = 2500) => { await inWs(ws, (root, [id, v]) => { const e = root.querySelector('#' + id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]); await p.waitForTimeout(ms); };
  const click = async (ws, sel, ms = 700) => { const r = await inWs(ws, (root, sel) => { const e = root.querySelector(sel); if (!e) return false; e.click(); return true; }, sel); await p.waitForTimeout(ms); return r; };
  const text = (ws, sel = D) => inWs(ws, (root, sel) => { const d = root.querySelector(sel); return d ? d.innerText.replace(/\s*\n+\s*/g, ' | ') : ''; }, sel);
  /** the two lines that say what came out: pieces, joints, lengths · laths, offcut, cuts */
  const lines = async (ws) => (await text(ws, D + ' [data-k="result"]')).split(' | ').filter((l) => /pieces ·|laths ·/.test(l)).join(' | ');
  const notice = (ws) => text(ws, D + ' [data-k="notice"]');
  const rules = (ws) => inWs(ws, (root) => [...root.querySelector('#sec-disc .wv-disc [data-k="rule"]').options].map((o) => o.textContent + (o.disabled ? ' (off)' : '')).join(', '));
  const go = async (ws, ms) => { await p.evaluate((ws) => { [...document.querySelectorAll('button[data-ws]')].find((x) => x.dataset.ws === ws).click(); }, ws); await p.waitForTimeout(ms); };
  const store = () => p.evaluate(async (base) => { const s = (await import(new URL('shared/disc-store.js', base).href)).discStore, j = s.record && s.record.joints; return { record: s.record && { version: s.record.version, source: s.record.source, settings: s.record.settings }, joints: j && { how: j.how, src: j.src, stand: !!j.stand, pieces: j.pieces, joints: j.joints }, held: s.held, kept: s.kept, own: s.own }; }, BASE);
  const sim = (fn) => p.evaluate((fn) => { const app = globalThis.__weave.ws.simulate.app; return (new Function('app', 'A', 'return (' + fn + ')(app, app.A)'))(app, app.A); }, fn.toString());
  const asm = (fn) => p.evaluate((fn) => { const app = globalThis.__weave.ws.assemble.app; return (new Function('app', 'S', 'return (' + fn + ')(app, app.S)'))(app, app.S); }, fn.toString());
  const points = () => sim((app, A) => Object.values(A.scene.joints).reduce((a, v) => a + v.length, 0));
  const strips = () => asm((app, S) => S.plan.strips);
  const fresh = async (hash) => { await p.goto(BASE + hash); await p.waitForTimeout(3000); await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(BASE + hash); await p.waitForTimeout(6000); };
  const update = (ws, ms = 2500) => click(ws, D + ' [data-act="update"]', ms);
  /** the shell's banner "The lattice changed in …": Update */
  const takeLattice = async (ws, ms = 9000) => { const had = await click(ws, '.wv-banner [data-ba="update"]', ms); if (had) await click(ws, '.wv-banner [data-ba="asis"]', ms); return had; };

  /** from a clean start: Assemble with a lath of 30 cm, then Simulate entered for the first time */
  const both = async () => { await fresh('#assemble'); await set('assemble', 'lath', 30, 1500); await go('simulate', 9000); };
  /** go to a workspace and take what the other one shared, if it asks */
  const over = async (ws, ms = 2500) => { await go(ws, ms); if (/Needs update/.test(await notice(ws))) await update(ws, 3000); };
  let t, s;

  const PARTS = {
    async assemble() {
      console.log('Assemble');
      await fresh('#assemble'); t = await text('assemble'); s = await store();
      ok(/lath length/.test(t) && await rules('assemble') === 'by the weaving order, even, full laths, one length', 'the panel is in Discretise, with the four cut rules', await rules('assemble'));
      ok(s.record && s.record.source === 'assemble' && s.record.settings.rule === 'order' && s.record.settings.cut === await asm((app, S) => S.lengthCm), 'with nothing shared yet, Assemble\'s own values are the record, the joints by the weaving order', JSON.stringify(s.record));
      ok(s.joints && s.joints.how === 'order' && s.joints.pieces === await asm((app, S) => S.plan.pieceList.length), 'the record carries the plan\'s joints', JSON.stringify(s.joints));
      ok(await inWs('assemble', (root) => !root.querySelector('#nb-len').offsetParent), 'the app\'s own length fields are out of sight');
      await set('assemble', 'lath', 60);
      ok(await asm((app, S) => S.lengthCm) === 60, 'lath length 60: the plan is made again at 60 cm', await asm((app, S) => S.lengthCm));
      const n60 = await asm((app, S) => S.plan.pieceList.length); t = await text('assemble');
      ok(new RegExp(`\\b${n60} pieces`).test(t) && /joints by the weaving order/.test(t), `the result counts the plan's own pieces (${n60}) and says how the joints were set`, t);
      await click('assemble', D + ' [data-k="suggest"]', 5000); t = await text('assemble');
      ok(/÷ 2/.test(t) && /laths · \d+ % offcut/.test(t), 'Suggest length lists cut lengths at or below the lath', t);
      ok(await click('assemble', D + ' [data-cut="30"]', 1500) && await asm((app, S) => S.lengthCm) === 30, 'a click on 30 cm cuts the pieces to 30 cm');
      ok(/to 30 cm, 2 from a lath/.test(await text('assemble')), 'the cut row says 2 from a lath', await text('assemble'));
      await click('assemble', D + ' [data-k="suggest"]', 300);
      await set('assemble', 'mode', 'length'); await set('assemble', 'ov', 17); t = await text('assemble');
      // (about 3.4 knots on the lattice the app started on until 10 Dec; on the cone of the landing preset about 7)
      const about = parseFloat((/≈ ([\d.]+) knots/.exec(t) || [0, 'x'])[1]), over = +(/woven here over (\d+) knots/.exec(t) || [0, -1])[1];
      ok(about > 0 && Math.abs(over - Math.min(10, about)) <= 0.55 && await asm((app, S) => S.overlap) === over, `overlap by length 17 cm: about ${about} knots, planned over ${over}`, t);
      // by knots: up to 10 (Ji, 15 Dec; the panel stopped at 4, the planner at 6)
      await set('assemble', 'mode', 'knots'); await set('assemble', 'ov', 10); t = await text('assemble');
      const lap = await asm((app, S) => ({ S: S.overlap, plan: S.plan.overlap, most: Math.max(...S.plan.pieceList.map((pc) => Math.max(pc.ovTail | 0, pc.ovHead | 0))) }));
      ok(lap.S === 10 && lap.plan === 10 && lap.most === 10 && await inWs('assemble', (root, D) => root.querySelector(D + ' [data-k="ov"]').max, D) === '10', 'overlap by knots: 10 is taken, and the plan weaves its joints over 10 knots', JSON.stringify(lap));
      await set('assemble', 'ov', 12);
      ok(await asm((app, S) => S.overlap) === 10 && await inWs('assemble', (root, D) => root.querySelector(D + ' [data-k="ov"]').value, D) === '10', 'more than 10 knots is brought back to 10');
      await set('assemble', 'mode', 'length'); await set('assemble', 'ov', 17);
      ok(/strands and their pieces/.test(await text('assemble', '#sec-len .wd-strands')) && await inWs('assemble', (root) => root.querySelectorAll('#sec-len .wd-strands rect.bar').length) >= await asm((app, S) => S.plan.pieceList.length), 'Check has the diagram, a bar for every piece');

      console.log('Simulate, entered for the first time: the same joints');
      const la = await lines('assemble');
      await go('simulate', 9000); s = await store();
      const d = await sim((app, A) => ({ max: A.scene.discretize.max_length, jl: A.scene.discretize.joint_length, cl: A.scene.discretize.weights.clearance }));
      ok(s.held.simulate === s.record.version && s.record.source === 'assemble' && !(await notice('simulate')), 'it takes the shared record without asking, as it takes the lattice', await notice('simulate'));
      ok(Math.abs(d.max - 30) < 1e-6 && Math.abs(d.jl - 17) < 1e-6 && d.cl === 0, 'stock length 30, joint length 17, nothing keeps joints clear of knots', JSON.stringify(d));
      ok(await rules('simulate') === 'by the weaving order, even, full laths, one length', 'the same four cut rules', await rules('simulate'));
      ok(await lines('simulate') === la && la.length > 20, 'the same pieces, joints and lengths as in Assemble', `${la}  ≠  ${await lines('simulate')}`);
      ok(await points() === s.joints.joints && s.joints.joints > 0, `every joint of Assemble's plan is a joint of the scene (${s.joints.joints})`, await points());
      ok(await inWs('simulate', (root) => !root.querySelector('#mon-disc').offsetParent && !root.querySelector('#nb-dmax').offsetParent), 'the Monitor\'s Discretisation group and the section\'s own fields are out of sight');
    },

    async rules() {
      console.log('A rule set in Simulate is woven in Assemble');
      await both();
      await set('simulate', 'rule', 'full'); const full = await lines('simulate'); await set('simulate', 'rule', 'even'); const even = await lines('simulate'); s = await store();
      ok(full !== even, 'full laths and even give different pieces', full);
      ok(s.record.source === 'simulate' && s.joints.how === 'rule', 'the joints of the rule are the shared ones, set in Simulate', JSON.stringify(s.joints));
      await go('assemble', 2500); t = await notice('assemble');
      ok(/Needs update\. Lath length and joints changed in Simulate\. Assemble still shows its earlier ones\./.test(t), 'Assemble says it needs an update', t);
      ok(await strips() === 'own', 'and still shows its own plan');
      await update('assemble'); s = await store();
      ok(!(await notice('assemble')) && await strips() === 'given' && s.held.assemble === s.record.version && s.record.source === 'simulate', 'Update: the plan weaves the given joints', await strips());
      ok(await lines('assemble') === even, 'and Assemble shows the same pieces, joints and lengths as Simulate', `${even}  ≠  ${await lines('assemble')}`);
      ok(await asm((app, S) => S.plan.steps.length) > 10 && /strips/.test(await text('assemble', '#sum-disc')), 'the plan has its steps and the app\'s own summary');

      console.log('Keep current, and a later change');
      await go('simulate', 2500); await set('simulate', 'lath', 90); await go('assemble', 2500);
      ok(/Needs update/.test(await notice('assemble')), 'a longer lath in Simulate asks again');
      await click('assemble', D + ' [data-act="keep"]'); t = await notice('assemble'); s = await store();
      ok(/^Kept/.test(t) && s.held.assemble === s.record.version && await asm((app, S) => S.lengthCm) === 30, 'Keep current: Assemble keeps its own and says so', t);
      await go('simulate', 2500); await set('simulate', 'rule', 'order', 3000); const order = await lines('simulate'); s = await store();
      ok(s.joints.how === 'order' && !s.joints.stand && /joints by the weaving order/.test(await text('simulate')), 'by the weaving order, chosen in Simulate: the joints of Assemble\'s plan at these lengths', JSON.stringify(s.joints));
      await go('assemble', 2500); ok(/Needs update/.test(await notice('assemble')), 'Assemble is asked again');
      await update('assemble'); s = await store();
      ok(!(await notice('assemble')) && await strips() === 'own' && await asm((app, S) => S.lengthCm) === 90 && s.record.source === 'simulate', 'Update: Assemble plans by its weaving order at 90 cm and nothing is left to say', `${await notice('assemble')} · ${await strips()} · ${await asm((app, S) => S.lengthCm)} · ${s.record.source}`);
      ok(await lines('assemble') === order, 'the same in both', `${order}  ≠  ${await lines('assemble')}`);
      await set('assemble', 'lath', 40); await go('simulate', 2500);
      ok(/Needs update\. Lath length and joints changed in Assemble/.test(await notice('simulate')), 'a change made in Assemble asks in Simulate');
      await update('simulate');
      ok(await lines('simulate') === await lines('assemble') && !(await notice('simulate')), 'Update there: the same again', await lines('simulate'));
    },

    async annealing() {
      console.log('The annealing of Simulate');
      await both();
      const v0 = (await store()).record.version;
      await click('simulate', D + ' [data-k="run"]', 4000); t = await text('simulate');
      ok(/joints placed by the annealing/.test(t) && /step \d+\/\d+/.test(t), 'Run places the joints by annealing and says how far it is', t);
      ok((await store()).record.version === v0 || !(await sim((app, A) => A.discRunning)), 'while it runs the record is left alone');
      if (await sim((app, A) => A.discRunning)) await click('simulate', D + ' [data-k="run"]', 1500);
      s = await store();
      ok(s.joints.how === 'annealed' && s.record.source === 'simulate' && s.record.version > v0, 'when it stops, its joints are the shared ones', JSON.stringify(s.joints));
      await go('assemble', 2500); ok(/Needs update/.test(await notice('assemble')), 'Assemble is asked');
      await update('assemble', 3000); t = await text('assemble');
      ok(await strips() === 'given' && /joints placed by the annealing/.test(t), 'Update: Assemble weaves the annealed joints', `${await strips()} · ${t}`);
      await over('simulate');                                                          // (joints Assemble could not weave as they were: its version comes back)
      ok(await lines('simulate') === await lines('assemble') && !(await notice('simulate')), 'and both show the same pieces, joints and lengths', `${await lines('assemble')}  ≠  ${await lines('simulate')}`);
      await click('simulate', D + ' [data-k="clear"]', 1500); t = await text('simulate'); s = await store();
      ok(await points() > 0 && s.joints.how === 'order' && !/annealing/.test(t.split('advanced')[0]), 'Reset joints: back to the joints of the cut rule', JSON.stringify(s.joints));
      await click('simulate', D + ' [data-k="step"]', 1500);
      ok(await sim((app, A) => A.disc && A.disc.iteration) === 20, 'Step makes 20 temperature steps');
      await inWs('simulate', (root) => { const r = root.querySelector('#sec-disc .wv-disc [data-w="2"]'); r.value = 0.5; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
      ok(await sim((app, A) => A.scene.discretize.weights.structural) === 0.5, 'the structural weight reaches the scene');
    },

    async results() {
      console.log('Simulate, Results');
      await both(); await set('simulate', 'rule', 'even');
      t = await text('simulate', '#sec-results .wd-joints');
      ok(/needs a solve/.test(t), 'before a solve the joint list says so', t);
      await click('simulate', '#btn-run', 12000); if (await sim((app, A) => A.running)) await click('simulate', '#btn-run', 2500); else await p.waitForTimeout(1500);
      t = await text('simulate', '#sec-results .wd-joints');
      const rows = await inWs('simulate', (root) => root.querySelectorAll('#sec-results .wd-jrow').length);
      ok(rows === await points() && rows > 0 && /% of the largest \|Mx\| in the structure/.test(t), `after a solve every joint is listed with its moment (${rows})`, t);
      ok(await inWs('simulate', (root) => root.querySelectorAll('#sec-results .wd-strands rect.bar').length) > 0, 'Results has the strands and their pieces');
      const picked = await inWs('simulate', (root) => { const r = root.querySelectorAll('#sec-results .wd-strands rect.bar'), x = r[Math.min(3, r.length - 1)]; x.dispatchEvent(new MouseEvent('click', { bubbles: true })); return x.dataset.id; });
      ok(await sim((app, A) => [...A.pieceSel].join('+')) === picked, 'a click on a bar selects the piece on the model', picked);

      console.log('A scene that brings joints of its own');
      await sim((app, A) => { const j = A.scene.toJSON(); j.joints = { 0: [40], 3: [50, 100] }; j.discretize = { ...j.discretize, max_length: 150, joint_length: 12 }; app.setScene(app.Scene.fromJSON(j, 'with-joints'), A.meshBytes, A.meshName); });
      await p.waitForTimeout(4000); t = await text('simulate'); s = await store();
      ok(await sim((app, A) => JSON.stringify(A.scene.joints)) === JSON.stringify({ 0: [40], 3: [50, 100] }), 'its joints are left as they are', await sim((app, A) => JSON.stringify(A.scene.joints)));
      ok(/joints as they came with the scene/.test(t) && s.record.source === 'simulate' && s.record.settings.cut === 150 && s.record.settings.overlap.mode === 'length' && s.record.settings.overlap.length === 12 && s.joints.how === 'scene', 'its lengths and joints become the shared ones, set in Simulate', JSON.stringify(s.record) + t);
    },

    async ringtoring() {
      console.log('Ring to ring in Assemble');
      await both(); await set('simulate', 'rule', 'even'); await over('assemble');
      ok(await strips() === 'given', 'Assemble weaves the even joints (cell tour)', await strips());
      await pick('assemble', 'sel-method', 'rings'); s = await store();
      ok(await rules('assemble') === 'by the weaving order, even (off), full laths (off), one length (off)' && s.record.settings.rule === 'order' && s.record.source === 'assemble', 'ring to ring sets its own joints: the other rules are off, and its joints are the shared ones', await rules('assemble'));
      await over('simulate');
      await set('simulate', 'rule', 'full'); await go('assemble', 2500); await update('assemble');
      t = await text('assemble');
      ok(/^Kept/.test(await notice('assemble')) && /Ring to ring sets its own joints/.test(t), 'joints of a rule cannot be woven ring to ring: Assemble keeps its own and says why', await notice('assemble'));
      await pick('assemble', 'sel-method', 'spiral'); await update('assemble');
      ok(await strips() === 'given' && !(await notice('assemble')) && await lines('assemble') === await lines('simulate'), 'back on the cell tour, Update weaves them', await lines('assemble'));
    },

    async closed() {
      console.log('A closed shape: rings');
      await fresh('#assemble'); await pick('assemble', 'sel-case', 'cylinder_v6_104v', 5000); await set('assemble', 'lath', 100, 2500);
      const rings = await asm((app, S) => S.w.strands.filter((x) => x.closed).length), lc = await lines('assemble');
      await go('simulate', 10000); await takeLattice('simulate'); if (/Needs update/.test(await notice('simulate'))) await update('simulate');
      ok(rings > 0 && await sim((app, A) => A.topo.strands.filter((x) => x.closed).length) === rings, `the lattice went over with its ${rings} rings`);
      ok(await lines('simulate') === lc && !(await notice('simulate')), 'the joints by the weaving order are the same on the rings', `${lc}  ≠  ${await lines('simulate')}`);
      ok(/from edge a ([\d.]+) cm/.exec(await text('simulate'))?.[1] === /from edge a ([\d.]+) cm/.exec(await text('assemble'))?.[1], 'edge a reads the same in both');
      await set('simulate', 'rule', 'even', 2000); const le = await lines('simulate');
      await go('assemble', 2500); await update('assemble', 3500); t = await text('assemble');
      ok(await lines('assemble') === le && await strips() === 'given', 'even joints on rings: the same in both', `${le}  ≠  ${await lines('assemble')}`);
      ok(/woven from two places/.test(t) === (await asm((app, S) => S.plan.twice) > 0), 'Assemble says when pieces are woven from two places with given joints', t);
    },

    async simulatefirst() {
      console.log('Simulate opened before Assemble');
      await fresh('#simulate'); await p.waitForTimeout(3000);
      s = await store(); t = await text('simulate');
      ok(s.record && s.record.source === 'simulate' && s.record.settings.rule === 'order' && s.joints.how === 'order' && s.joints.stand, 'by the weaving order without Assemble: its planner with the standard plan', JSON.stringify(s.joints));
      ok(/Assemble's standard plan/.test(t) && await points() > 0, 'the panel says so', t);
      const ls = await lines('simulate');
      await go('assemble', 8000); s = await store();
      ok(await lines('assemble') === ls && !(await notice('assemble')) && await strips() === 'own', 'Assemble, opened after, plans the same joints and has nothing to ask', `${ls}  ≠  ${await lines('assemble')} · ${await notice('assemble')}`);
    },
  };
  const only = process.argv.slice(3).filter((x) => PARTS[x]);
  for (const [name, part] of Object.entries(PARTS)) if (!only.length || only.includes(name)) await part();

  ok(errs.length === 0, 'no errors in the page', errs.join(' · '));
  await b.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
