// Simulate: what its panels say, and where they say it (Ji, 9 Dec 2026: "infobesity"; Model and Assemble are the yardstick).
//
// WeaveSim's page explains itself inside the panels: standing instructions, lines of derived numbers, a summary of the
// values beside every section head, the same button in the tool row and in the section. Here the words are taken down
// to what a row needs. Nothing of the app is replaced: its elements are relabelled, moved or hidden (common.js), so the
// app finds them as before. The sentences the app's modules write while it runs are changed where the app is brought
// in: tools/import_apps.py · WORDS. The look of the (i) and of the small headings: shell/workspace.css, "Simulate: what
// its panels say".
//
// The rules. Each line below carries the number of the rule it follows.
//
//   1  name once            the title of the panel says where you are: no section head under it, and a summary of the
//                           values beside a head only while the section is folded
//   2  one control          what the tool row, the play bar or the bar at the pointer does is not offered again in the
//                           panel (Ji, 3 Dec). It stays under "All", which has no tool row
//   3  explain on demand    how something works is behind the (i) beside the label it belongs to, in about 45 words at
//                           most; the long story is the page Guide and method (More)
//   4  a readout is a result  a number to decide on, in one line; nothing to report, nothing shown; values that follow
//                           from the fields above go one level down
//   5  instruct in place    an instruction stands where the action happens, while it happens (the hint on the view, an
//                           empty list), never as a standing paragraph in the panel
//   6  the project's words  knot (not crossing), lath, piece, joint; plain words for the names of the code (all_start,
//                           half_height); a pointer names a place that exists in this app
//   7  say it once          a state or a count has one home: strands and knots in the play bar, the solve in the Monitor
//
// To change a text: an (i) is in TIPS, a label or what is hidden is in tidy() under its panel, a sentence the app writes
// is in WORDS of the importer (then run it: the script says so when the app's own text has changed).
import { sub, leaveOut, drop, relabel } from './common.js';

/** the (i) texts, by a name of their own. Plain words, the project's vocabulary, places that exist. */
export const TIPS = {
  // Weave
  subdiv: 'Rod segments between two knots. More segments bend more smoothly and solve more slowly. Applies on Regenerate.',
  offset: 'Where the laths start at a knot. Half height: the upper lath is lifted and the lower one lowered by half a thickness, so they do not start inside each other. None: both on the lattice.',
  phase: '0 or 1: which of the two laths lies on top at the first knot. Every other knot follows from it. Applies on Regenerate.',
  // Material
  groups: 'Groups give laths, or single pieces between joints, a material, section and active beam of their own. Click laths in the view, or use Select pieces, then Assign. Clearing the joints drops the piece assignments.',
  embed: 'Stiffness and strength across the grain. Used by the seat law (Contact, knot mechanics) and by the pressure and contact type colours in Display.',
  section: 'Ix, Iy and J follow from width and height. Tick to type them yourself. Below: the stiffnesses and the self-weight the solver uses.',
  beam: 'Each lath is an elastic rod: it bends about both axes, twists, stretches and shears. Activation 1: the lath is flat at rest, so weaving it prestresses it. 0: at rest as built. The equations are in Guide and method (More).',
  // Contact
  strength: 'Stiffness of the spring that keeps two laths apart at a knot. A good value is 20 to 50 times the transverse stiffness of a lath, 4 EIx / l³.',
  mech: 'Rotational (scissor) friction, and the seat law: a lath dents the one it lies on. Both apply on Reset. Their colours in Display: contact type, pressure, utilisation, seat depth, scissor moment.',
  // Loads
  point: 'Select in the view: click a lath beside a knot, Shift-click adds or removes, drag a window for many. Set the vector and the magnitude, then Add.',
  // Supports
  zrange: 'Selects every lath at a knot between the two heights. An empty box means that end of the model; the grey numbers are its lowest and highest knot. Shift-click Select to add.',
  ground: 'A level plane that no lath can pass. A lath that reaches it is pushed back and held sideways by friction μ. At lowest puts it under the lowest point of the laths. Without supports the model can slide and tip on it.',
  fix: 'What a support holds. X Y Z stop movement, rX rY rZ stop rotation. Pin: X Y Z. Fixed: all six.',
  // Solver
  backend: 'WebGPU is fast: single precision with exact sums. CPU f64 is the reference, in double precision. f64 polish finishes a WebGPU solve on the CPU. Converged: the unbalanced force is below the tolerance.',
  // Test
  utm: 'Replays a test of a universal testing machine on the model. Pick the lath the probe presses on, open the csv of the machine, then Replay. The Monitor draws measured and replayed force against travel under Probe · UTM.',
  calib: 'Fits material and contact values to measured tests. Open a calib.json with its scene, lattice and csv files, try the force example, or start from the scene in the view.',
  // Monitor
  conv: 'Residual: the largest unbalanced force, relative to the reference force. Below the dashed tolerance the solve has converged. The kinetic energy drops to zero at every damping restart. Bands: the relax, zero and locked phases.',
  knots: 'Follow up to 8 knots: Pick knots and click them in the view, or take the selection. Each chart draws one quantity for all of them. Hover for the values.',
  stab: 'The softest mode of the stiffness at the current state, relative to the first check. It falls to 0 at buckling and is negative when the state is unstable. A check does not change the solve.',
  // Display
  view: 'Hover a knot for its forces. Keys: H home, F fit, T turntable, P perspective, Space runs. Selecting, turning and zooming: More, Mouse and touch.',
};

/** not this file's to change: the Discretisation panel and the Results that Assemble and Simulate share (shell/disc-panel.js), the Model option rows */
const OTHERS = '.wv-disc, #sec-results, .wv-mo';
const WORD = [[/\bcrossings\b/g, 'knots'], [/\bCrossings\b/g, 'Knots'], [/\bcrossing\b/g, 'knot'], [/\bCrossing\b/g, 'Knot'],
  [/\banchors\b/g, 'supports'], [/\bAnchors\b/g, 'Supports'], [/\banchor\b/g, 'support'], [/\bAnchor\b/g, 'Support']];
const say = (s) => WORD.reduce((t, [a, b]) => t.replace(a, b), s);
/** 6: "crossing" is "knot" and "anchor" is "support" in everything the page shows or says on hover. The names in the files and in the code stay (scene.anchors) */
function words(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const e = n.parentElement; if (!e || /^(STYLE|SCRIPT)$/.test(e.tagName) || e.closest(OTHERS)) continue; const t = say(n.textContent); if (t !== n.textContent) n.textContent = t; }
  for (const e of root.querySelectorAll('[title], [data-tip], [aria-label], optgroup[label]')) { if (e.closest(OTHERS)) continue; for (const a of ['title', 'data-tip', 'aria-label', 'label']) { const v = e.getAttribute(a); if (v && /crossing|anchor/i.test(v)) e.setAttribute(a, say(v)); } }
}

/** the (i) of `key` at the end of `at` (a label, a small heading, the summary of a fold), or after it with `after`.
 *  3: one (i) per thing explained, beside its name. */
function info(at, key, after = false) {
  if (!at) return null;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'info'; b.textContent = 'i'; b.setAttribute('aria-label', 'About this'); b.dataset.tip = TIPS[key];
  if (after) at.after(b); else at.append(b);
  return b;
}

/** before the app starts (prepare): the page as it comes from WeaveSim */
export function tidy(m) {
  const $ = m.$, q = (s) => m.root.querySelector(s), lab = (id) => q(`label[for="${id}"]`), sum = (id) => $(id)?.closest('details')?.querySelector(':scope > summary');
  const hintOf = (rowId) => q(`#${rowId} > .hint`);
  // 3: the app's (i) marks stand at the end of a row or alone on one. Those of the Setup sections are set again beside
  // their labels (below); the four that stay where they are get the shorter text.
  for (const b of m.root.querySelectorAll('#sections .info')) { const row = b.closest('.row.end'); (row || b).classList.add('wv-off'); }
  const keep = { '#card-conv .info': 'conv', '#knot-bar .info': 'knots', '#mon-stab .info': 'stab', '#display h2.with-info .info': 'view' };
  for (const [s, k] of Object.entries(keep)) { const b = q(s); if (b) b.dataset.tip = TIPS[k]; }
  // 4: a readout starts empty, not as a dash
  for (const r of m.root.querySelectorAll('.readout')) if (!r.closest(OTHERS) && r.textContent.trim() === '—') r.textContent = '';

  // ---- Weave
  info(lab('nb-subdiv'), 'subdiv');
  const ov = lab('nb-overhang'); if (ov) ov.title = 'how far a lath runs past its last knot';
  info(lab('sel-offset'), 'offset'); const hh = q('#sel-offset option[value="half_height"]'); if (hh) hh.textContent = 'half height';   // 6
  relabel(lab('nb-phase'), 'seed phase'); info(lab('nb-phase'), 'phase');                                                             // 3: "(0/1)" is in the (i)
  leaveOut($('btn-regen'), $('btn-flipmode'));                                                                                         // 2: Regenerate and Flip knots are the tool row
  const cf = $('btn-clearflips'); if (cf) m.syncs.push(() => cf.classList.toggle('wv-off', !(m.WS.app.A.scene && m.WS.app.A.scene.weave.flip_knots.length)));   // 4: nothing flipped, nothing to clear

  // ---- Material
  const hy = $('ck-hybrid')?.closest('label'); if (hy) info(hy, 'groups', true);
  leaveOut($('btn-lathmode'));                                                                                                         // 2: with Material in front a click on a lath takes it
  const pm = $('btn-piecemode'); if (pm) pm.title = 'click pieces between the joints in the view to add or remove them (the joints are set in Joints; Esc ends)';   // 6
  const se = sum('nb-E90'); if (se) { se.textContent = 'embedment'; info(se, 'embed'); }                                                // 1: E90, fc90 and H are the labels inside
  const so = sum('ck-override'), ro = $('ro-section');
  if (so) { so.textContent = 'section constants'; info(so, 'section'); const ck = $('ck-override')?.closest('label'); relabel(ck, 'set by hand'); if (ro) so.parentElement.append(ro); }   // 4: Ix … GJ follow from the fields above
  const sb = sum('sel-beammode'); if (sb) info(sb, 'beam');

  // ---- Contact
  const st = info(lab('nb-str'), 'strength'), rc = $('ro-contact'); drop(rc);                                                           // 3: the guide value is in the (i), with the number as it is now
  if (st && rc) m.syncs.push(() => { const v = /≈\s*([^()]+?)\s*\(/.exec(rc.textContent || ''), t = TIPS.strength + (v ? ` Now about ${v[1]}.` : ''); if (st.dataset.tip !== t) st.dataset.tip = t; });
  const sm = sum('ck-rotf'); if (sm) { sm.textContent = 'knot mechanics'; info(sm, 'mech'); }                                            // 6: W2 and W3 are names of the code

  // ---- Loads
  const gr = $('ck-grav')?.closest('label'); if (gr) { relabel(gr, 'gravity'); gr.title = 'the self-weight of the laths, along the direction beside it'; }               // 3: "(self-weight)" is the hover text
  const ud = $('ck-udl')?.closest('label'); if (ud) ud.title = 'a uniformly distributed load, per length of lath or per area';
  const h3 = q('#sec-loads h3'); if (h3) info(h3, 'point');                                                                             // 5: how to select is asked for, not standing (the app's line: WORDS)

  // ---- Supports
  for (const [id, t, tip] of [['btn-sel-start', 'starts', 'select the first knot of every strand'], ['btn-sel-end', 'ends', 'select the last knot of every strand']]) { const b = $(id); if (b) { b.textContent = t; b.title = tip; } }
  info(hintOf('row-selz'), 'zrange'); drop($('ro-zrange'));                                                                             // 3: the extent is the grey numbers in the two boxes
  info(hintOf('row-floor'), 'ground'); info(hintOf('fix-dofs'), 'fix');
  const add = $('btn-addanchor');
  if (add) {
    leaveOut(add);                                                                                                                     // 2: Add support is the tool row, and the bar at the pointer
    const at = document.createElement('span'); at.className = 'hint wv-d'; at.textContent = 'add at'; at.title = 'a support by rule: it follows when the lattice changes'; add.before(at);
    for (const b of add.parentElement.querySelectorAll('[data-anchorsel]')) { const k = b.dataset.anchorsel; b.textContent = k === 'all_start' ? 'starts' : k === 'all_end' ? 'ends' : k; b.title = `a support at ${k === 'all_start' ? 'the first knot of every strand' : k === 'all_end' ? 'the last knot of every strand' : 'every knot on the boundary'}, fixed as ticked`; }   // 6
  }

  // ---- Solver
  const bl = q('#sec-solve .row > label'); if (bl) info(bl, 'backend'); drop($('ro-backend'));                                          // 3: what a backend is was a paragraph under the buttons

  // ---- Test: two sections under one title, each under its small heading
  const ub = q('#sec-utm > .body'); if (ub) { const h = sub('UTM test'); info(h, 'utm'); ub.prepend(h); }

  // ---- Monitor, Display
  const sp = $('btn-knotpick'); if (sp) sp.title = 'click knots in the view to follow them (up to 8); click again to remove';
  words(m.root.querySelector('.wv-body') || m.root);
}

/** after the app has started (ready): what its modules build then. The calibration part is written by its module when
 *  the app starts, so its small heading is set once it is there. */
export function tidyReady(m) {
  const head = () => { const cb = m.$('calib-body'); if (!cb || !cb.children.length || cb.querySelector(':scope > .wv-sub')) return; const h = sub('calibration'); info(h, 'calib'); cb.prepend(h); words(cb); };
  head(); m.syncs.push(head);
  words(m.root.querySelector('.wv-body') || m.root);
}
