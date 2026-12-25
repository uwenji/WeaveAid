// The Discretisation panel: one panel, the same in Assemble and in Simulate (Ji, 5 and 6 Dec 2026).
//
//   mount(el, adapter)             the panel: lath length, overlap by knots or by length, Suggest length, the cut rule,
//                                  what comes out of it, and "advanced" (closed) with what the workspace has for placing
//                                  the joints. Its values and the joints are the shared record (shared/disc-store.js): a
//                                  change here makes the other workspace say "Needs update" with Update and Keep current,
//                                  and Update gives it the same joints.
//   mountStrands(el, adapter)      the diagram "strands and their pieces": a row per strand, its pieces in two lanes, so
//                                  a joint shows as two bars one above the other (Assemble: Check, after "strips, after
//                                  the cut" · Simulate: Results)
//   mountJointMoments(el, adapter) Simulate, Results: the joints with the moment at them, the hardest worked on top
//
// Each returns { update(), destroy() }. update() is cheap when nothing changed: call it from the workspace's syncs.
// The adapter (workspaces/disc-adapters.js) is all the panel knows of an app. Everything is looked up from `el`, so
// it works inside a shadow root; nothing is positioned against the window and no listener is put on it.

import { discStore, clean, same, DEFAULTS } from '../shared/disc-store.js';
import { statsOf } from '../shared/discretisation.js';

const NAME = { model: 'Model', assemble: 'Assemble', simulate: 'Simulate' };
const RULE = { order: 'by the weaving order', even: 'even', full: 'full laths', one: 'one length' };
const RULE_TIP = 'by the weaving order: a joint where the weaving plan of Assemble needs a new piece, so every piece is woven in one go · even: the fewest pieces, as equal as they can be · full laths: whole lengths and one remainder per strand · one length: every piece the same, the difference goes into longer overlaps';
const HOW = { order: 'joints by the weaving order', rule: '', annealed: 'joints placed by the annealing', scene: 'joints as they came with the scene', none: '' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f0 = (x) => Math.round(x).toString();
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
const fg = (x) => { const a = Math.abs(x); return a === 0 ? '0' : a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : a >= 1 ? x.toFixed(2) : x.toPrecision(2); };
const near = (a, b, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const safe = (fn, d) => { try { return fn(); } catch (e) { console.error(e); return d; } };
/** write only what changed: update() runs four times a second */
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const putHTML = (el, h) => { if (el.__h !== h) { el.__h = h; el.innerHTML = h; } };
const INFO = 'The lath length is what the material gives. Consecutive pieces of a strand overlap at a joint: by knots (the woven overlap) or by length (a carpenter joint in solid timber). Assemble and Simulate share these values and the joints that come of them.';

// ------------------------------------------------------------------------------------------------ the panel
export function mount(el, ad) {
  el.classList.add('wv-disc'); el.dataset.ws = ad.id;
  const A = ad.advanced || {}, num = (f, i, grp) => `<div class="row wd-f wd-w"${f.title ? ` title="${esc(f.title)}"` : ''}><label>${esc(f.label)}</label><input type="number" class="num sm" data-${grp}="${i}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''} step="${f.step ?? 'any'}" autocomplete="off"><span class="wd-u">${esc(f.unit || '')}</span></div>`;
  el.innerHTML = `
    <div class="wd-notice" data-k="notice" hidden></div>
    <div class="wv-sub" title="${esc(INFO)}">material</div>
    <div class="row wd-f"><label>lath length</label><input type="number" class="num sm" data-k="lath" min="1" step="10" autocomplete="off" aria-label="lath length"><span class="wd-u" data-k="u1"></span></div>
    <div class="row wd-f"><label>overlap</label><select data-k="mode" aria-label="overlap by" title="by knots: two pieces share that many knots · by length: a joint of that length, as milled into solid timber"><option value="knots">by knots</option><option value="length">by length</option></select><input type="number" class="num xs" data-k="ov" min="0" autocomplete="off" aria-label="overlap"><span class="wd-u" data-k="ovunit"></span></div>
    <div class="readout wd-approx" data-k="ovapprox"></div>
    <div class="row wd-f wd-sg"><button class="btn sm" type="button" data-k="suggest" title="the cut lengths at or below the lath length, with the laths and the offcut each one needs">Suggest length</button><span class="readout" data-k="rosuggest"></span></div>
    <div class="wd-list" data-k="lenlist" hidden></div>
    <div class="row wd-f"><label>cut</label><select data-k="rule" aria-label="cut rule" title="${esc(RULE_TIP)}">${ad.rules.map((r) => `<option value="${r}">${RULE[r]}</option>`).join('')}</select></div>
    <div class="readout wd-approx" data-k="rocut"></div>
    <div class="readout wd-res" data-k="result"></div>
    <details class="sub wv-adv" data-k="adv"><summary>advanced</summary>
      ${A.note ? `<div class="readout wd-note">${esc(A.note)}</div>` : ''}
      ${A.run ? `<div class="wv-sub" title="${esc(A.run.title || '')}">place the joints</div>
      <div class="row wd-run"><button class="btn primary sm" type="button" data-k="run">Run</button><button class="btn sm" type="button" data-k="step" title="so many temperature steps">Step</button><input type="number" class="num xs" data-k="nstep" value="20" min="1" step="1" aria-label="temperature steps per Step"><button class="btn sm" type="button" data-k="clear" title="back to the joints of the cut rule">Reset joints</button></div>
      <div class="readout" data-k="rorun"></div>` : ''}
      ${A.weights ? `<div class="wv-sub">what a good place is</div>${A.weights.map((w, i) => `<div class="row slider"><label title="${esc(w.title)}">${esc(w.label)}</label><input type="range" min="0" max="1" step="0.01" data-w="${i}" aria-label="${esc(w.label)}"><output class="mono"></output></div>${w.key === 'structural' && A.layer ? `<div class="row wd-f wd-in"><label>result layer</label><select data-k="layer" aria-label="structural layer">${A.layer.options.map((x) => `<option>${esc(x)}</option>`).join('')}</select><span class="readout wd-warn" data-k="rolayer"></span></div>` : ''}`).join('')}` : ''}
      ${(A.fields || []).map((f, i) => num(f, i, 'fa')).join('')}
      ${A.annealing ? `<details class="sub wv-adv"><summary>annealing</summary>${A.annealing.map((f, i) => num(f, i, 'fb')).join('')}</details>` : ''}
    </details>`;
  const q = (k) => el.querySelector(`[data-k="${k}"]`), all = (sel) => [...el.querySelectorAll(sel)];
  const active = () => { const r = el.getRootNode(); return r && r.activeElement; };
  const S = { latKey: undefined, sg: null, resKey: '', jKey: '', pend: null, chk: null };
  const id = ad.id;
  const own = () => discStore.own[id] || (discStore.record && discStore.record.settings) || DEFAULTS;
  /** this workspace shows the shared record (it is not out of date and did not keep its own) */
  const held = () => discStore.held[id] !== undefined && !discStore.stale(id) && !discStore.kept[id];
  /** the app shows exactly the shared joints? are they of its lattice at all? (asked four times a second while it is
   *  out of date: remembered) */
  function check() {
    const rec = discStore.record; if (!rec || !rec.joints) return { yes: false, fits: false };
    const key = `${rec.version}|${safe(() => ad.jointsKey(), '')}|${safe(() => ad.latticeKey(), '')}`;
    if (!S.chk || S.chk.key !== key) S.chk = { key, yes: !!safe(() => ad.shows(rec.joints), false), fits: !!safe(() => ad.fits(rec.joints), false) };
    return S.chk;
  }
  const shows = () => check().yes;

  /** the settings base with what the app holds now (its own controls may have been used, or a scene opened) */
  function fromApp(base) {
    const s = clean(base), r = safe(() => ad.read(), null); if (!r) return s;
    if (r.cut != null && !near(r.cut, s.cut)) { const follow = near(s.cut, s.lath, 1e-4) || r.cut > s.lath; s.cut = r.cut; if (follow) s.lath = r.cut; }
    if (r.knots != null && ad.knotsFor && r.knots !== ad.knotsFor(s)) { s.overlap.mode = 'knots'; s.overlap.knots = r.knots; }
    if (r.length != null && ad.lengthFor && !near(r.length, ad.lengthFor(s), 2e-3)) { s.overlap.mode = 'length'; s.overlap.length = r.length; }
    if (r.rule && r.rule !== s.rule) s.rule = r.rule;                                         // (the app follows another rule than it was asked to: ring to ring in Assemble)
    return clean(s);
  }
  /** The app follows settings s and takes the joints J (none: it sets them by the rule of s); what comes of it goes to
   *  the shared record. why: 'edit' a value changed here · 'new' nothing was shared yet · 'first' this workspace takes
   *  the record for the first time · 'update' the user pressed Update · 'lattice' another lattice here */
  function go(s, J, why, wasHeld = held()) {
    const r = safe(() => ad.apply(s, J, why), null) || { mode: 'computed', joints: null };
    if (r.mode === 'pending') { S.pend = { s, J, why, wasHeld }; if (why === 'edit') discStore.own[id] = clean(s); return; }   // (the planner is loading: update() comes back to it)
    S.pend = null; S.jKey = safe(() => ad.jointsKey(), ''); S.chk = null;
    const rec = discStore.record, mine = () => { discStore.own[id] = fromApp(s); discStore.keep(id, true); };
    if (why === 'edit' || why === 'new' || !rec) discStore.set(r.mode === 'kept' ? fromApp(s) : s, id, r.joints);
    else if (why === 'update' || why === 'first') {
      if (r.mode === 'kept') mine();                                                          // it cannot follow them: it shows its own and says so
      else if (r.mode === 'changed' || (r.mode === 'computed' && !rec.joints)) discStore.set(s, id, r.joints);   // its joints are the shared ones now
      else discStore.take(id);                                                                // (taken, or the record's joints are of another lattice: nothing to say)
    } else if (wasHeld) { if (r.mode === 'kept') mine(); else if (r.mode !== 'taken') discStore.set(s, id, r.joints); }   // another lattice here: the new joints are shared
  }
  /** a value changed in this panel: the app follows and it is the shared one now */
  function edit(change) {
    if (!ad.ready()) return;
    const s = clean(own()); change(s); const n = clean(s); if (same(n, own()) && held() && !S.pend) { render(); return; }
    go(n, null, 'edit'); render();
  }
  function act(what) {
    const rec = discStore.record; if (!rec || !ad.ready()) return;
    if (what === 'update') go(rec.settings, rec.joints, 'update'); else discStore.keep(id, !same(own(), rec.settings) || !shows());
    render();
  }

  // ---- what the user does
  q('lath').addEventListener('change', (e) => { const v = parseFloat(e.target.value) * ad.unit().cm; if (v >= 1) edit((s) => { const follow = near(s.cut, s.lath, 1e-4) || s.cut > v; s.lath = v; if (follow) s.cut = v; }); else render(); });
  q('mode').addEventListener('change', (e) => edit((s) => {
    const o = s.overlap, sp = Math.max(ad.spacing(), 1e-9), u = ad.unit().cm; o.mode = e.target.value;
    if (o.mode === 'length') o.length = Math.round(o.knots * sp / u * 2) / 2 * u || 10 * u; else o.knots = Math.max(0, Math.min(ad.maxKnots, Math.round(o.length / sp)));
  }));
  q('ov').addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (v >= 0) edit((s) => { const o = s.overlap; if (o.mode === 'length') o.length = v * ad.unit().cm; else o.knots = Math.max(0, Math.min(ad.maxKnots, Math.round(v))); }); else render(); });
  q('rule').addEventListener('change', (e) => edit((s) => { s.rule = e.target.value; }));
  q('suggest').addEventListener('click', () => { if (S.sg) stopSuggest(); else startSuggest(); render(); });
  q('lenlist').addEventListener('click', (e) => { const b = e.target.closest('[data-cut]'); if (b) edit((s) => { s.cut = Math.min(s.lath, +b.dataset.cut); }); });
  q('notice').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });
  if (A.run) {
    q('run').addEventListener('click', () => { safe(() => A.run.toggle()); render(); });
    q('step').addEventListener('click', () => { safe(() => A.run.step(Math.max(1, parseInt(q('nstep').value, 10) || 1))); render(); });
    q('clear').addEventListener('click', () => { safe(() => A.run.clear()); if (ad.ready()) go(clean(own()), null, 'edit'); render(); });
  }
  for (const r of all('[data-w]')) {
    const w = A.weights[+r.dataset.w], out = r.parentElement.querySelector('output');
    r.addEventListener('input', () => { out.textContent = (+r.value).toFixed(2); safe(() => w.set(+r.value, false)); });
    r.addEventListener('change', () => { safe(() => w.set(+r.value, true)); render(); });
  }
  if (A.layer) q('layer').addEventListener('change', (e) => { safe(() => A.layer.set(e.target.value)); render(); });
  for (const [grp, list] of [['fa', A.fields || []], ['fb', A.annealing || []]]) for (const inp of all(`[data-${grp}]`)) inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) safe(() => list[+inp.dataset[grp]].set(v)); render(); });

  // ---- Suggest length: the rows come one by one where the workspace plans each of them
  const sgKey = () => { const s = own(); return JSON.stringify([s.lath, s.overlap.mode, s.overlap.mode === 'length' ? s.overlap.length : s.overlap.knots, s.rule, safe(() => ad.suggestKey && ad.suggestKey(), '')]); };
  function stopSuggest() { if (S.sg && S.sg.stop) safe(() => S.sg.stop()); S.sg = null; }
  function startSuggest() {
    stopSuggest(); if (!ad.ready() || !ad.canSuggest) return;
    const g = S.sg = { key: sgKey(), rows: [], running: true, stop: null };
    g.stop = safe(() => ad.suggest(clean(own()), (row) => { if (S.sg === g) { g.rows.push(row); renderList(); } }, () => { if (S.sg === g) { g.running = false; renderList(); } }), null);
  }
  function renderList() {
    const box = q('lenlist'), g = S.sg && ad.ready() ? S.sg : null, s = own(); box.hidden = !g; q('suggest').classList.toggle('on', !!g);
    q('suggest').hidden = !ad.canSuggest;
    if (!g) { putHTML(box, ''); put(q('rosuggest'), ''); return; }
    const u = ad.unit(), rows = g.rows.filter((r) => r.stats && r.stats.pieces), best = rows.length ? Math.min(...rows.map((r) => r.stats.laths)) : 0;
    put(q('rosuggest'), g.running ? `planning ${g.rows.length + 1} …` : rows.length ? 'at or below the lath' : 'no length fits this overlap');
    putHTML(box, rows.map((r) => {
      const now = near(r.cut, s.cut, 5e-4), t = r.stats;
      return `<div class="wd-lrow${!g.running && t.laths === best ? ' best' : ''}${now ? ' now' : ''}"><button type="button" class="wd-use" data-cut="${r.cut}" title="${now ? 'the cut length now' : 'cut the pieces to this length'}">${f1(r.cut / u.cm)} ${esc(u.name)}</button><span class="wd-lt" title="${t.pieces} pieces, ${f0(t.shortest / u.cm)} to ${f0(t.longest / u.cm)} ${esc(u.name)}, ${t.sawCuts} cuts">${t.laths} laths · ${f0(t.offcutPct)} % offcut</span>${r.mark ? `<span class="wd-tag" title="the lath ${r.mark}">${r.mark}</span>` : ''}${now ? '<span class="wd-tag">now</span>' : ''}</div>`;
    }).join(''));
  }

  // ---- the first time, another lattice, a change made past the panel: called while the workspace is in front
  function sync() {
    if (!ad.ready()) { render(); return; }
    const rec = discStore.record, lk = ad.latticeKey();
    if (S.pend) { const p = S.pend; if (lk === S.latKey) { go(p.s, p.J, p.why, p.wasHeld); render(); return; } S.pend = null; }
    if (discStore.held[id] === undefined) {                                                   // the first time this workspace has a lattice
      S.latKey = lk;
      if (!rec) { const s = fromApp(DEFAULTS); if (ad.hasOwn()) { S.jKey = safe(() => ad.jointsKey(), ''); discStore.set(s, id, safe(() => ad.joints(), null)); } else go(s, null, 'new'); }   // nothing shared yet: what it shows is it
      else if (ad.hasOwn()) { const s = fromApp(rec.settings); S.jKey = safe(() => ad.jointsKey(), ''); if (same(s, rec.settings) && shows()) discStore.take(id); else discStore.differ(id, s); }   // it shows joints of its own: asked, not replaced
      else go(rec.settings, rec.joints, 'first');                                             // it takes the shared one, as it takes the lattice
    } else if (lk !== S.latKey) {                                                             // another lattice here (or another scene, another size)
      S.latKey = lk; stopSuggest();
      if (ad.hasOwn()) adopt(true); else go(clean(own()), held() && rec ? rec.joints : null, 'lattice');
    } else if (rec && discStore.stale(id) && same(own(), rec.settings) && (shows() || (rec.joints && !check().fits))) discStore.take(id);   // it shows them already, or they are of another lattice or size: nothing to ask
    else adopt(false);
    if (S.sg && S.sg.key !== sgKey()) startSuggest();
    render();
  }
  /** the app's own controls were used, it made another plan, its annealing moved the joints, or it opened a scene:
   *  that is a change made here */
  function adopt(force) {
    if (safe(() => ad.busy(), false)) return;                                                 // the annealing runs: when it stops
    const now = fromApp(own()), jk = safe(() => ad.jointsKey(), ''), sc = !same(now, own()); if (!sc && jk === S.jKey && !force) return;
    S.jKey = jk; const rec = discStore.record;
    if (!held()) { discStore.own[id] = now; if (discStore.kept[id] && rec) discStore.kept[id] = !same(now, rec.settings) || !shows(); return; }
    if (!sc && shows()) return;                                                               // (another plan with the same joints)
    discStore.set(now, id, safe(() => ad.joints(), null));
  }

  function render() {
    const ready = ad.ready(), s = own(), o = s.overlap, rec = discStore.record, focus = active();
    const u = ready ? ad.unit() : { name: 'cm', cm: 1 }, sp = ready ? Math.max(safe(() => ad.spacing(), 0), 1e-9) : 1, a = ready ? safe(() => ad.edge(), 0) : 0;
    for (const c of all('input, select, button')) if (!c.closest('[data-k="notice"]') && c.disabled !== !ready) c.disabled = !ready;
    // the notice
    const nt = q('notice'); let h = '';
    if (ready && rec && discStore.stale(id)) h = `<span><b>Needs update.</b> ${rec.source && rec.source !== id ? `Lath length and joints changed in ${NAME[rec.source] || rec.source}. ${ad.name} still shows its earlier ones.` : `${ad.name} shows a lath length and joints of its own, not the shared ones.`}</span><span class="wd-nb"><button type="button" class="btn primary sm" data-act="update">Update</button><button type="button" class="btn sm" data-act="keep">Keep current</button></span>`;
    else if (ready && rec && discStore.kept[id]) h = `<span>Kept: ${ad.name} shows a lath length or joints of its own, not the shared ones.</span><span class="wd-nb"><button type="button" class="btn sm" data-act="update">Update</button></span>`;
    if (nt.dataset.h !== h) { nt.dataset.h = h; nt.innerHTML = h; nt.hidden = !h; nt.classList.toggle('quiet', !h.includes('Needs')); }
    // the values
    const lath = q('lath'), ov = q('ov'), mode = q('mode'), rule = q('rule');
    const sv = (el, v) => { if (focus !== el && el.value !== String(v)) el.value = v; };
    sv(lath, +(s.lath / u.cm).toPrecision(6));
    sv(mode, o.mode); sv(rule, s.rule);
    if (ready) { let why = ''; for (const op of rule.options) { const off = safe(() => ad.ruleOff(op.value), ''); if (op.disabled !== !!off) op.disabled = !!off; if (off) why = off; } const t = RULE_TIP + (why ? ` · ${why}` : ''); if (rule.title !== t) rule.title = t; }
    sv(ov, o.mode === 'length' ? +(o.length / u.cm).toPrecision(6) : o.knots);
    const stp = o.mode === 'length' ? 'any' : '1'; if (ov.step !== stp) ov.step = stp; if (o.mode === 'length') { if (ov.hasAttribute('max')) ov.removeAttribute('max'); } else if (ov.max !== String(ad.maxKnots)) ov.max = ad.maxKnots;
    put(q('u1'), u.name); put(q('ovunit'), o.mode === 'length' ? u.name : 'knots');
    const note = ready ? safe(() => ad.overlapNote(s), '') : '';
    put(q('ovapprox'), !ready ? '' : (o.mode === 'length' ? `≈ ${f1(o.length / sp)} knots` : `≈ ${f1(o.knots * sp / u.cm)} ${u.name}`) + `, from edge a ${f1(a / u.cm)} ${u.name}` + (note ? ` · ${note}` : ''));
    put(q('rocut'), !ready ? '' : near(s.cut, s.lath, 5e-4) ? 'to the lath length' : `to ${f1(s.cut / u.cm)} ${u.name}, ${Math.floor(s.lath / s.cut + 1e-6)} from a lath`);
    // what comes out of it: the pieces the workspace really has
    const res = q('result');
    if (!ready) { if (S.resKey !== '-') { S.resKey = '-'; res.textContent = 'no lattice yet'; } }
    else {
      const st = safe(() => ad.state(), null), key = S.pend ? 'pending' : st ? `${st.key}|${s.lath}|${u.cm}` : '?';
      if (key !== S.resKey) {
        S.resKey = key;
        if (S.pend) res.textContent = 'working out the weaving order …';
        else if (!st) res.textContent = '';
        else {
          const t = statsOf(st.strands.flatMap((x) => x.pieces.map((p) => p.length)), s.lath), how = HOW[st.how] || '';
          res.innerHTML = (st.bad ? `<span class="wd-warn">${f1(s.cut / u.cm)} ${esc(u.name)} is too short for this overlap on some strands.</span>\n` : '')
            + `${st.pieces} pieces · ${st.joints} joint${st.joints === 1 ? '' : 's'} · ${f0(t.shortest / u.cm)} to ${f0(t.longest / u.cm)} ${esc(u.name)}\n${t.laths} laths · ${f0(t.offcutPct)} % offcut · ${t.sawCuts} cuts`
            + (t.over ? `\n<span class="wd-warn">${t.over} piece${t.over === 1 ? ' is' : 's are'} longer than a lath</span>` : '') + (how ? `\n${how}` : '')
            + (st.notes || []).map((n) => `\n<span class="${n.warn ? 'wd-warn' : 'wd-quiet'}">${esc(n.text)}</span>`).join('')
            + (st.woven > s.lath * 1.0005 ? `\n<span class="wd-quiet">Lengths are along the lattice, from knot to knot. As woven in ${esc(ad.name)}, over and under and with the lath ends, the longest piece is ${f1(st.woven / u.cm)} ${esc(u.name)}.</span>` : '');
        }
      }
    }
    renderList();
    // advanced
    if (A.run) {
      const on = ready && !!safe(() => A.run.running(), false), b = q('run'); put(b, on ? 'Pause' : 'Run'); b.classList.toggle('running', on);
      put(q('rorun'), ready ? safe(() => A.run.text(), '') : '');
    }
    if (ready) {
      for (const r of all('[data-w]')) { if (focus === r) continue; const v = safe(() => A.weights[+r.dataset.w].get(), 0); if (+r.value !== +v) r.value = v; put(r.parentElement.querySelector('output'), (+v).toFixed(2)); }
      if (A.layer) { const v = safe(() => A.layer.get(), ''); if (focus !== q('layer') && q('layer').value !== v) q('layer').value = v; put(q('rolayer'), safe(() => A.layer.note(), '')); }
      for (const [grp, list] of [['fa', A.fields || []], ['fb', A.annealing || []]]) for (const inp of all(`[data-${grp}]`)) { if (focus === inp) continue; const v = safe(() => list[+inp.dataset[grp]].get(), ''); if (v !== '' && v != null && String(inp.value) !== String(+v)) inp.value = +v; }
    }
  }

  const off = discStore.onChange(() => safe(render));
  safe(render);
  return {
    update: sync, render, destroy() { off(); stopSuggest(); },
    /** the settings s, and the joints J when no rule makes them again, as if they were set in the panel */
    set(s, J = null) { if (!ad.ready()) return; go(clean(s), J, 'edit'); render(); },
  };
}

// ------------------------------------------------------------------------------------------------ strands and their pieces
// In the look of Assemble's length charts (assemble/js/app.js · drawChart): rows, an axis below.
const TIP = 'One row per strand, the longest at the top, on one axis from its start. Its pieces lie in two lanes in turn, so a joint shows as two bars one above the other, as long as the overlap. Where a ring closes, its first piece is drawn again, lighter. Click a piece to see it on the model.';
export function mountStrands(el, ad, { heading = 'strands and their pieces', maxHeight = 260 } = {}) {
  el.classList.add('wv-disc', 'wd-strands');
  el.innerHTML = `${heading ? `<div class="wv-sub" title="${esc(TIP)}">${esc(heading)}</div>` : ''}<div class="wd-chart" data-k="map"></div><div class="readout" data-k="ro"></div>`;
  const map = el.querySelector('[data-k="map"]'), ro = el.querySelector('[data-k="ro"]');
  let key = '';
  function update() {
    if (!ad.ready()) { if (key !== '-') { key = '-'; map.innerHTML = ''; ro.textContent = ''; } return; }
    const st = safe(() => ad.state(), null), W = Math.max(180, Math.round(map.clientWidth) || 298), k = st ? `${st.key}|${W}` : '?'; if (k === key) return; key = k;
    if (!st || !st.strands.length) { map.innerHTML = ''; ro.textContent = ''; return; }
    const u = ad.unit();
    const order = st.strands.slice().sort((a, b) => b.length - a.length), endOf = (s) => (s.ring ? s.pieces[s.pieces.length - 1].s1 - s.pieces[0].s0 : Math.max(s.length, s.pieces[s.pieces.length - 1].s1));
    const hi = Math.max(...order.map(endOf), 1e-9), left = 2, right = 10, pw = W - left - right, ROW = 10, H = order.length * ROW + 2, X = (v) => left + pw * Math.max(0, Math.min(v, hi)) / hi;
    let b = `<line class="axis" x1="${left}" y1="0" x2="${left}" y2="${H}"/>`;
    const bar = (a, c, lane, y, cls, tip, pid) => `<rect class="${cls}"${pid != null ? ` data-id="${esc(pid)}"` : ''} x="${X(a).toFixed(1)}" y="${(y + (lane ? 4.6 : 0.6)).toFixed(1)}" width="${Math.max(1.5, X(c) - X(a) - 0.8).toFixed(1)}" height="3.4" rx="1.2"><title>${esc(tip)}</title></rect>`;
    order.forEach((s, r) => {
      const y = 1 + r * ROW, pcs = s.pieces, n = pcs.length, o = s.ring ? pcs[0].s0 : 0, L = s.length;
      pcs.forEach((p, i) => { b += bar(Math.max(0, p.s0 - o), s.ring ? p.s1 - o : Math.min(Math.max(L, p.s1), p.s1), i % 2, y, 'bar', `${p.label}: ${f1(p.length / u.cm)} ${u.name}${s.ring ? ' · ring' : ''}`, p.id); });
      if (s.ring && endOf(s) > L + 1e-6) b += bar(L, endOf(s), 1 - ((n - 1) % 2), y, 'bar ghost', `${pcs[0].label} again: the ring closes here`, pcs[0].id);
    });
    map.innerHTML = `<div class="wd-scroll" style="max-height:${maxHeight}px"><svg class="wd-bars" viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="every strand with its pieces">${b}</svg></div>`
      + `<svg class="wd-axis" viewBox="0 0 ${W} 15" style="height:15px" aria-hidden="true"><line class="axis" x1="${left}" y1="1" x2="${W - right}" y2="1"/><text x="${left}" y="12">0</text><text x="${W - right}" y="12" text-anchor="end">${f0(hi / u.cm)} ${esc(u.name)}</text></svg>`;
    const rings = order.filter((s) => s.ring).length;
    ro.textContent = `${order.length} strands${rings ? `, ${rings} of them ring${rings === 1 ? '' : 's'}` : ''} · ${st.pieces} pieces · ${st.joints} joint${st.joints === 1 ? '' : 's'}`;
  }
  map.addEventListener('click', (e) => { const r = e.target.closest('rect[data-id]'); if (ad.pick) safe(() => ad.pick(r ? r.dataset.id : null)); for (const x of map.querySelectorAll('rect.sel')) x.classList.remove('sel'); if (r) for (const x of map.querySelectorAll(`rect[data-id="${CSS.escape(r.dataset.id)}"]`)) x.classList.add('sel'); });
  const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => update()) : null; if (obs) obs.observe(map);
  update();
  return { update, destroy() { if (obs) obs.disconnect(); } };
}

// ------------------------------------------------------------------------------------------------ joints and their moment
const JTIP = 'Every joint with the result at it: the largest value inside the joint, over the length of the overlap. The bar is its share of the largest value anywhere in the structure, so a long bar is a joint in a zone that works hard. The hardest worked joint is on top. Click a row to see the piece on the model.';
export function mountJointMoments(el, ad, { heading = 'joints and their moment', maxHeight = 240 } = {}) {
  el.classList.add('wv-disc', 'wd-joints');
  const layers = ad.layers || ['Mx'];
  el.innerHTML = `${heading ? `<div class="wv-sub" title="${esc(JTIP)}">${esc(heading)}</div>` : ''}<div class="row wd-f"><label>result layer</label><select data-k="layer" aria-label="result layer">${layers.map((x) => `<option>${esc(x)}</option>`).join('')}</select><span class="readout" data-k="unit"></span></div><div class="readout" data-k="ro"></div><div class="wd-jl" data-k="list" style="max-height:${maxHeight}px" hidden></div>`;
  const q = (k) => el.querySelector(`[data-k="${k}"]`), list = q('list');
  let key = '';
  function update() {
    if (!ad.ready() || !ad.moments) { if (key !== '-') { key = '-'; list.hidden = true; list.innerHTML = ''; q('ro').textContent = ad.moments ? 'no lattice yet' : ''; q('unit').textContent = ''; } return; }
    const layer = q('layer').value, k = `${safe(() => ad.momentsKey(), '?')}|${layer}`; if (k === key) return; key = k;
    const M = safe(() => ad.moments(layer), null), u = ad.unit(); if (!M) return;
    q('unit').textContent = M.solved ? M.unit : '';
    if (!M.rows.length) { list.hidden = true; list.innerHTML = ''; q('ro').textContent = 'no joints yet: set them in Joints'; return; }
    if (!M.solved) { list.hidden = true; list.innerHTML = ''; q('ro').textContent = `${M.rows.length} joints · needs a solve: run the solver, then every joint is listed with its ${layer}`; return; }
    const worst = M.rows[0];
    q('ro').textContent = `${M.rows.length} joints · the hardest worked reaches ${f0(100 * worst.share)} % of the largest |${layer}| in the structure`;
    list.hidden = false;
    list.innerHTML = M.rows.map((r) => `<button type="button" class="wd-jrow" data-id="${r.lath}:${r.n}" title="lath ${r.lath}, joint ${r.n} at ${f1(r.s / u.cm)} ${esc(u.name)} from the lath's start\n${layer} at the joint ${fg(r.at)} ${esc(M.unit)} · largest inside the joint ${fg(r.peak)} ${esc(M.unit)} · ${f0(100 * r.share)} % of the largest in the structure"><span class="wd-jn">lath ${r.lath} · ${f0(r.s / u.cm)} ${esc(u.name)}</span><span class="wd-jbar"><i style="width:${Math.max(1, Math.round(100 * r.share))}%"></i></span><span class="wd-jv mono">${fg(r.peak)}</span></button>`).join('');
  }
  q('layer').addEventListener('change', update);
  list.addEventListener('click', (e) => { const r = e.target.closest('[data-id]'); if (r && ad.pick) safe(() => ad.pick(r.dataset.id)); for (const x of list.querySelectorAll('.sel')) x.classList.remove('sel'); if (r) r.classList.add('sel'); });
  update();
  return { update, destroy() {} };
}
