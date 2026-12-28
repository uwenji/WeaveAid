/* Weave, the method pages: the figures of the Assemble page, as drafts.
   The weave at a step comes from Assemble's own plan for the snowman (data/snowman-plan.js, made by source/make_plan_data.cjs
   from File, Export, Weaving plan). Each figure is set up by one function. */
(function () {
  'use strict';
  var WP = window.WeavePages, L = WP.layers, D = window.WeavePagesData || {};
  var host = function (id) { return document.getElementById(id); };
  var cm = function (v, n) { return v.toFixed(n == null ? 0 : n) + '\u00a0cm'; };
  var wait = function (id, what) { var h = host(id); if (h) { h.textContent = 'not drawn yet: ' + what; h.style.color = 'var(--dim-ink)'; h.style.fontSize = '13px'; } };
  var figs = {};
  // from the first site closed (light) to the last (dark): one hue
  var EARLY_LATE = ['#dbe9f8', '#a9c9ec', '#6fa3db', '#3d7cc4', '#1c4f8f'];

  /** the plan read for drawing: which pieces a run of a strand belongs to, and when each piece is first in hand */
  var readPlan = function (P) {
    if (P._read) return P._read;
    var of = {}, intro = P.pieces.map(function () { return 1e9; });
    P.pieces.forEach(function (pc, j) { for (var t = 0; t < pc.runs.length; t += 2) { var k = pc.runs[t] + ':' + pc.runs[t + 1]; (of[k] = of[k] || []).push(j); } });
    P.steps.forEach(function (s, k) { if (k < intro[s.piece]) intro[s.piece] = k; });
    var closed = [], n = 0; P.steps.forEach(function (s) { if (s.closes) n++; closed.push(n); });
    return (P._read = { of: of, intro: intro, closed: closed });
  };
  /** a layer: the laths at step k. part 'woven': what is woven, light (and, with rest, what is still to come of the laths already begun, grey);
   *  part 'hand': the lath in hand, strong where it is woven and as an outline where it is still to come */
  var lathsAt = function (P, k, part, rest) {
    var R = readPlan(P), hand = P.steps[k].piece, site = P.steps[k].site;
    return function (sc, g) {
      var E = sc.data.E;
      return L.laths(sc, g, { run: function (si, i, e) {
        var pcs = R.of[si + ':' + i] || [], inHand = pcs.indexOf(hand) >= 0, made = P.knotStep[e] <= k;
        // the lath in hand is strong where it is woven, and where this step lays it: at the knots round the site of the step
        if (part === 'hand') return inHand ? (made || E[2 * e] === site || E[2 * e + 1] === site ? 'hd' : 'gh') : null;
        if (inHand) return null;
        if (made) return 'wv';
        return rest && pcs.some(function (j) { return R.intro[j] <= k; }) ? 'rm' : null;
      } });
    };
  };
  /** what is left of the lath in hand at its two ends at step k, in cm (the app writes it on the lath, in Display: remain) */
  var remain = function (P, k) {
    var pc = P.pieces[P.steps[k].piece], w = [], last = pc.arc[pc.arc.length - 1], end = Math.max(0, (pc.cm - last) / 2);
    pc.steps.forEach(function (st, t) { if (st <= k) w.push(t); });
    if (!w.length) return { piece: pc, woven: 0, a: pc.cm / 2, b: pc.cm / 2 };
    return { piece: pc, woven: w.length, a: pc.arc[w[0]] + end, b: last - pc.arc[w[w.length - 1]] + end };
  };
  var seenKnotOf = function (sc, list) { for (var i = 0; i < list.length; i++) if (sc.seenKnot(list[i])) return list[i]; return null; };

  // ------------------------------------------------------------------ the first screen: the lattice, the order, the weave at one step
  figs.hero = function () {
    var S = D.snowman, P = D.snowmanPlan; if (!S || !P) return wait('fig-hero', 'the plan of the snowman');
    var f = S.facts, pf = P.facts, K = 60, R = readPlan(P), rm = remain(P, K), sc = WP.scene(S, 'front'), st = P.steps[K];
    var handKnots = rm.piece.knots.filter(function (e, t) { return rm.piece.steps[t] <= K; }), comeKnots = rm.piece.knots.filter(function (e, t) { return rm.piece.steps[t] > K; });
    var kHand = seenKnotOf(sc, handKnots.slice().reverse()), kCome = null, far = -1, pH = kHand != null ? sc.knot(kHand).p : null;
    comeKnots.forEach(function (e) { if (!sc.seenKnot(e) || !pH) return; var q = sc.knot(e).p, d = Math.hypot(q[0] - pH[0], q[1] - pH[1]); if (d > far) { far = d; kCome = e; } });   // on its outline, well away from the woven part
    var wovenKnot = null; for (var e = 0; e < P.knotStep.length && wovenKnot == null; e++) if (P.knotStep[e] <= 20 && sc.seenKnot(e) && handKnots.indexOf(e) < 0) wovenKnot = e;
    var labels = [
      { text: 'start', sub: 'the flattest site', at: { site: pf.start }, side: 'right', y: 0.2, show: ['order'] },
      { text: 'lath in hand', short: 'in hand', sub: [rm.piece.label + ', ' + cm(rm.piece.cm)], at: { knot: kHand }, side: 'left', y: 0.5, show: ['step ' + K] },
      { text: 'woven', sub: 'pale', at: { knot: wovenKnot }, side: 'right', y: 0.16, show: ['step ' + K] },
    ];
    if (kCome != null) labels.push({ text: 'still to weave', short: 'to weave', sub: ['its outline'], at: { knot: kCome }, side: 'right', y: 0.62, show: ['step ' + K] });
    WP.figure(host('fig-hero'), {
      data: S, view: 'front', labelPx: 124, labelPxNarrow: 92,
      maxHeight: function () { return Math.max(300, Math.min(560, window.innerHeight - 230)); },
      alt: 'The snowman in three states: the lattice from Model, the order in which its sites are closed, and the weave at step ' + K + ' with the lath in hand.',
      layers: { surface: L.surface, lattice: L.lattice, singular: L.singular, order: L.sitesBy(P.siteStep, EARLY_LATE, { ring: [pf.start] }), woven: lathsAt(P, K, 'woven'), hand: lathsAt(P, K, 'hand') },
      states: [
        { name: 'lattice', show: ['surface', 'lattice', 'singular'], note: 'The lattice as it comes from Model: ' + f.sites + ' sites and ' + f.knots + ' knots, one at the middle of every edge.' },
        { name: 'order', show: ['surface', 'lattice', 'order'], dim: ['lattice'], note: 'The plan: the order in which the sites are closed, from pale to dark, in ' + pf.steps + ' steps. It starts at the ring.' },
        { name: 'step ' + K, show: ['surface', 'lattice', 'woven', 'hand'], dim: ['lattice'], note: 'Step ' + K + ' of ' + pf.steps + '. What is woven is pale. The lath in hand is strong: ' + rm.woven + ' of its ' + rm.piece.knots.length + ' knots are made, and about ' + cm(Math.max(rm.a, rm.b)) + ' and ' + cm(Math.min(rm.a, rm.b)) + ' of it are still to weave.' },
      ],
      labels: labels,
      key: null,
      caption: 'Play steps through it. The plan is Assemble\u2019s own, for laths of ' + cm(pf.lath_cm) + ': ' + pf.strands + ' strands cut into ' + pf.pieces + ' pieces.'
    });
  };

  // ------------------------------------------------------------------ Start: Assemble's screen, its places numbered
  figs.screen = function () {
    var S = D.assembleShots && D.assembleShots.screen; if (!S) return wait('fig-screen', 'a picture of Assemble\u2019s screen, taken from the app');
    var B = S.boxes;
    WP.shot(host('fig-screen'), {
      pic: { w: S.w, h: S.h, light: S.light, dark: S.dark },
      alt: 'Assemble\u2019s screen with the half-woven snowman at step ' + S.says.step + ': the top bar, the rail and its panel on the left, the cube and Display on the right, the History bar at the foot.',
      marks: [                                                         // the numbers hang off the boxes so that they cover no word of the screen
        { box: B.ws, at: 'b', shift: [-0.5, -0.25], name: 'Model, Assemble, Simulate', what: 'the three workspaces' },
        { box: B.file, at: 'b', shift: [-0.5, -0.25], name: 'File menu', what: 'Open, Examples, Export, Model option' },
        { box: B.steps, at: 'b', shift: [-0.5, -0.25], name: 'steps', what: 'how many steps the plan has' },
        { box: B.more, at: 'br', shift: [-0.95, -0.25], name: 'More', what: 'the theme, the panels, Mouse and touch, the method page' },
        { box: B.rail, at: 'b', shift: [-0.5, -0.15], name: 'rail', what: 'Assemble\u2019s groups, in the order of the work' },
        { box: B.panel, at: 'br', name: 'panel', what: 'the settings of the group in front, here Discretise' },
        { box: B.nav, at: 'bl', shift: [-0.85, -0.3], name: 'cube', what: 'click a face to look from there' },
        { box: B.display, at: 'l', shift: [-1.05, -0.5], name: 'Display', what: 'what the view draws, and the relaxed shape' },
        { box: B.history, at: 'tl', shift: [-0.7, -0.7], name: 'History bar', what: 'the plan step by step: the lath in hand, its knots, over or under' },
      ],
      caption: 'Step ' + S.says.step + ' of the snowman with laths of 100\u00a0cm: what is not woven yet of each lath hangs out, in grey.',
    });
  };

  // ------------------------------------------------------------------ Pattern: the five patterns on the same patch of the snowman
  figs.patterns = function () {
    var S = D.assemblePatterns; if (!S) return wait('fig-patterns', 'pictures of the snowman woven in each of the five patterns, taken from the app');
    var say = {
      hex: ['Hexagonal', 'one lath to a strand, open; the weave of this page'],
      star: ['Star', 'each strand a band of thin strips'],
      rounds: ['Star in rounds', 'wide strips that close the surface'],
      hemp: ['Hemp leaf', 'thin strips across every opening'],
      mad: ['Mad', 'a finer lattice, closed, in twill'],
    };
    WP.shots(host('fig-patterns'), {
      panels: S.tiles.map(function (t) { var w = say[t.key] || [t.name, '']; return { light: t.light, dark: t.dark, title: w[0], lines: [t.native, w[1], t.pieces + ' pieces'] }; }),
      ratio: S.ratio, alt: 'The same patch of the snowman woven in each of the five patterns.',
      cols: function (w) { return w < 420 ? 2 : w < 640 ? 3 : 5; },
      caption: '**One lattice, five patterns.** The same patch of the snowman, round a site with ' + (S.site.sides === 5 ? 'five' : S.site.sides) + ' sides, woven to the end with laths of 100 cm.',
    });
  };

  // ------------------------------------------------------------------ Marker: a lath and a site marked from the model, and the marked piece in Check
  figs.marker = function () {
    var S = D.assembleMarks; if (!S) return wait('fig-marker', 'pictures of Assemble with a lath and a site marked, taken from the app');
    var M = S.marker, B = M.parts;
    WP.shot(host('fig-marker'), {
      pic: { w: M.w, h: M.h, light: M.light, dark: M.dark },
      alt: 'Assemble with the Marker panel open: one lath of the snowman is marked in orange and one site in blue.',
      marks: [
        { box: B.add, at: 'r', shift: [0.25, -0.5], name: 'Add from the model\u2026', what: 'then click a lath, or the opening of a site' },
        { box: B.lath, at: 'tr', name: 'a marked lath', what: 'in the colour of its mark; the others turn grey' },
        { box: B.site, at: 'tr', name: 'a marked site', what: 'gets a ring' },
        { box: B.list, at: 'r', shift: [0.25, -0.5], name: 'the list', what: 'show or hide, colour, name, remove' },
        { box: B.show, at: 'r', shift: [0.25, -0.5], name: 'Display', what: 'the marks on or off, all at once' },
        { box: B.clear, at: 'r', shift: [0.25, -0.5], name: 'remove all', what: '' },
      ],
      caption: '**A mark ties the lath in your hands to the one on the screen.** Put a tape of the same colour on the real lath.',
    });
    var C = S.check, h2 = D.assembleMarks && document.getElementById('fig-marker-check');
    if (h2) {
      WP.shot(h2, {
        pic: { w: C.w, h: C.h, light: C.light, dark: C.dark },
        alt: 'Check with the marked piece drawn in its orange among the bars of the pieces.',
        marks: [{ box: C.parts.piece, at: 'r', shift: [0.25, -0.5], name: 'the marked piece', what: 'in its colour, among Check\u2019s bars' }],
        cols: function () { return 1; },
        caption: 'The same lath in Check.',
      });
      h2.classList.add('wp-shot-tall');
    }
  };

  // ------------------------------------------------------------------ Check: the three charts of its Lengths, at one step
  figs.check = function () {
    var S = D.assembleShots && D.assembleShots.check; if (!S) return wait('fig-check', 'a picture of the Check panel, taken from the app');
    var B = S.parts, R = [0.25, -0.5];
    WP.shot(host('fig-check'), {
      pic: { w: S.w, h: S.h, light: S.light, dark: S.dark },
      alt: 'The Check panel at step ' + S.says.step + ' of the snowman: the strands before the cut, the pieces after it, and each strand with its pieces.',
      marks: [
        { box: B.colour, at: 'r', shift: R, name: 'colour', what: 'the bars by what is woven, or by what is highlighted' },
        { box: B.strands, at: 'r', shift: R, name: 'strands, before the cut', what: 'every strand at its length; the dashed line is the lath' },
        { box: B.strips, at: 'r', shift: R, name: 'strips, after the cut', what: 'every piece; none is longer than a lath' },
        { box: B.numbers, at: 'r', shift: R, name: 'the same in numbers', what: '' },
        { box: B.pieces, at: 'r', shift: R, name: 'strands and their pieces', what: 'two bars one above the other are a joint' },
        { box: B.count, at: 'r', shift: R, name: 'strands, rings, pieces, joints', what: '' },
      ],
      cols: function (w) { return w < 520 ? 1 : 2; },
      caption: 'Check at step ' + S.says.step + ', coloured by what is woven: the strong bar is the lath in hand.',
    });
    host('fig-check').classList.add('wp-shot-tall');
  };

  // ------------------------------------------------------------------ Woven: a site woven earlier than the plan has it, and the History bar after it
  figs.woven = function () {
    var S = D.assembleWoven; if (!S) return wait('fig-woven', 'pictures of a site called Woven and of the History bar before and after, taken from the app');
    var B = S.parts, Y = S.says, of = Y.readBefore.replace(/^.*\//, '').trim(), at = function (k) { return (k + 1) + ' / ' + of; };   // the bar's own counter: the step with index k stands at k + 1
    WP.shot(host('fig-woven'), {
      pic: { w: S.w, h: S.h, light: S.light, dark: S.dark },
      alt: 'Three bands of Assemble\u2019s screen: the view with the bar at the pointer offering Woven, the History bar before, and the History bar after.',
      marks: [
        { box: B.site, at: 'tl', name: 'an open site beside the woven part', what: 'woven by hand, ahead of the plan: click it' },
        { box: B.woven, at: 't', shift: [-0.5, -1.2], name: 'Woven', what: 'in the bar at the pointer' },
        { box: B.before, at: 't', shift: [-0.5, -1.2], name: 'before', what: 'the History bar at ' + Y.readBefore.replace(/\s+/g, ' ') + '; the plan had this site at ' + at(Y.site.stepOf) },
        { box: B.after, at: 't', shift: [-0.5, -1.2], name: 'after', what: 'its chip stands next, underlined, at ' + at(Y.after.stepOf) + '; the later sites keep their order' },
      ],
      cols: function (w) { return w < 640 ? 1 : 2; },
      caption: '**Woven: the bar follows the hands.** Click the site again for Undo woven.',
    });
  };

  // ------------------------------------------------------------------ Display: what each layer draws, one at a time
  figs.display = function () {
    var S = D.assembleLayers; if (!S) return wait('fig-display', 'pictures of the view with one Display layer at a time, taken from the app');
    var say = {
      surface: ['surface', 'the shape to weave'],
      lattice: ['lattice', 'its edges; every edge is a knot'],
      singular: ['singular', 'the singular sites with their number of sides, pale until closed'],
      path: ['path', 'the order: solid where woven, dashed ahead'],
      active: ['active', 'the site of this step'],
      laths: ['laths', 'woven, in hand, and what still hangs out'],
      highlight: ['highlight', 'on the lath in hand: its way, and an arrow at the knot to make'],
      remain: ['remain', 'how much of the lath in hand is left'],
      clips: ['clips', 'a ring on every knot that only friction holds, here after step 4'],
      bbox: ['bounding box', 'the three sizes of the lattice'],
      all: ['as Assemble opens', 'all but lattice and clips'],
    };
    WP.shots(host('fig-display'), {
      panels: S.tiles.map(function (t) { var w = say[t.key] || [t.key, '']; return { light: t.light, dark: t.dark, title: w[0], lines: [w[1]] }; }),
      ratio: S.ratio, alt: 'The view of Assemble with one Display layer at a time.',
      cols: function (w) { return w < 420 ? 2 : w < 640 ? 3 : w < 900 ? 4 : 6; },
      caption: '**Display\u2019s layers, one at a time.** The snowman after 60 steps. Singular, path, active and bounding box are drawn on the surface; highlight, remain and clips are seen close up. One layer has no picture: cuts, a fine line across a lath at each joint.',
    });
    host('fig-display').classList.add('wp-shots-many');
  };

  // ------------------------------------------------------------------ History bar: its parts numbered
  figs.history = function () {
    var S = D.assembleShots && D.assembleShots.history; if (!S) return wait('fig-history', 'a picture of the History bar, taken from the app');
    var B = S.parts;
    WP.shot(host('fig-history'), {
      pic: { w: S.w, h: S.h, light: S.light, dark: S.dark },
      alt: 'The History bar at step 61 of 163: the knots of the step above, the steps as a row of chips below, the counter and the speed at the right.',
      marks: [
        { box: B.dir, at: 't', shift: [-0.5, -1.12], name: 'play and reverse', what: 'play the knots of this step; reverse the way this lath is woven' },
        { box: B.tags, at: 't', shift: [-0.5, -1.12], name: 'Direction', what: 'the knots of this step in the order they are made, each over or under' },
        { box: B.move, at: 'b', shift: [-0.5, 0.12], name: 'first, previous, play, next, last', what: 'through the steps' },
        { box: B.chips, at: 'b', shift: [-0.5, 0.12], name: 'steps', what: 'one chip a step; the one in front is framed' },
        { box: B.filter, at: 't', shift: [-0.5, -1.12], name: 'All steps or All sub-steps', what: 'play step by step, or knot by knot' },
        { box: B.read, at: 't', shift: [-0.5, -1.12], name: 'counter', what: 'the step in front of all' },
        { box: B.topo, at: 'r', shift: [0.15, -0.5], name: '\u03c7 and holes', what: 'the woven part read as a surface' },
        { box: B.speed, at: 'b', shift: [-0.5, 0.12], name: 'speed', what: 'steps or knots a second' },
        { box: B.status, at: 'r', shift: [0.15, -0.5], name: 'the lattice', what: 'its sites, knots and strands, in Assemble\u2019s words' },
      ],
      cols: function (w) { return w < 520 ? 1 : w < 760 ? 2 : 3; },
    });
  };

  // ------------------------------------------------------------------ History bar: its chips drawn large, as a key
  figs.chips = function () {
    var S = D.assembleChips; if (!S) return wait('fig-chips', 'the chips of the History bar, read from the app');
    var K = S.kinds, T = S.plans.cellTour;
    // a chip as the app draws it: its two drawings come from the app (data/assemble-chips.js), its look from pages.css
    var chip = function (el, k, more) { var b = WP.htmlEl('span', 'wp-chip ' + k.cls + (more ? ' ' + more : ''), el); b.innerHTML = k.html; return b; };
    var one = function (name, more) { return function (el) { chip(el, K[name], more); }; };
    var marker = function (el) { var m = WP.htmlEl('span', 'wp-chip-marker', el); WP.htmlEl('i', 'line', m); WP.htmlEl('i', 'dot', m); };
    WP.legend(host('fig-chips'), {
      alt: 'The chips of the History bar, drawn large: six kinds of step, and the three states a chip can be in.',
      rows: [
        { title: 'what a step does', items: [
          { draw: one('add'), name: 'a new lath', what: 'a bar in the lath\u2019s own colour' },
          { draw: one('cont'), name: 'the same lath again', what: 'a lath already in the weave goes on' },
          { draw: one('close'), name: 'a site closed', what: 'the site above the lath that closes it; a line ends the steps of that site' },
          { draw: one('start'), name: 'the start', what: 'the site the weaving starts from, yellow' },
          { draw: function (el) { chip(el, K.five); chip(el, K.seven); }, name: 'a singular site', what: 'its number of sides inside: red under six, blue over six' },
          { draw: one('done'), name: 'the weave is complete', what: 'the last chip' },
        ] },
        { title: 'where the bar stands', items: [
          { draw: function (el) { chip(el, K.close, 'cur'); marker(el); }, name: 'in front', what: 'the step the view shows, framed; drag the marker behind it through the steps' },
          { draw: one('closeNew', 'future'), name: 'to come', what: 'pale' },
          { draw: one('close', 'placed'), name: 'woven by you', what: 'a line under the chip, after Woven' },
        ] },
      ],
      cols: function (w) { return w < 520 ? 1 : w < 760 ? 2 : 3; },
      caption: '**One chip a step.** The chips of the History bar, drawn larger than the bar has them. The snowman\u2019s ' + T.steps + ' steps and the finished weave make the ' + T.chips + ' of the counter.',
    });
  };

  // ------------------------------------------------------------------ Start: one lath at a time, the first steps round the start
  figs.step = function () {
    var S = D.snowman, P = D.snowmanPlan; if (!S || !P) return wait('fig-step', 'the plan of the snowman');
    var R = readPlan(P), pf = P.facts, ks = [0, 1, 3, 5, 12], names = ['step 1', 'step 2', 'step 4', 'step 6', 'step 13'];
    var layers = { surface: L.surface, lattice: L.lattice }, states = [];
    var say = [
      function (r) { return 'Step 1. The first lath, piece ' + r.piece.label + ' of ' + cm(r.piece.cm) + ', is laid on the start. Its outline shows where it will run.'; },
      function (r) { return 'Step 2. The second lath crosses the first: one knot. The first lath is now woven there and turns pale.'; },
      function (r) { return 'Step 4. Each step brings one lath and makes the knots it can reach. Grey is what is left of the laths already begun.'; },
      function (r) { return 'Step 6 closes the first site: six laths round one opening.'; },
      function (r, k) { return 'Step 13. The plan goes on from site to site: ' + R.closed[k] + ' are closed. The lath in hand, ' + r.piece.label + ', has about ' + cm(Math.max(r.a, r.b)) + ' and ' + cm(Math.min(r.a, r.b)) + ' left at its ends.'; },
    ];
    ks.forEach(function (k, n) {
      layers['woven' + k] = lathsAt(P, k, 'woven', true); layers['hand' + k] = lathsAt(P, k, 'hand');
      states.push({ name: names[n], show: ['surface', 'lattice', 'woven' + k, 'hand' + k], dim: ['lattice'], note: say[n](remain(P, k), k) });
    });
    WP.figure(host('fig-step'), {
      data: S, view: 'front', box: { site: pf.start, w: 5.6, h: 4.4, dx: -0.5, dy: -0.3 }, labelPx: 0, labelPxNarrow: 0, maxHeight: 420,
      alt: 'The first steps of the plan round the start of the snowman: one lath, a second that crosses it, more laths, the first site closed, and the weave after thirteen steps.',
      layers: layers, states: states, open: 'step 6',
      caption: 'Strong: the lath in hand. Pale: woven. Grey: what is left of a lath already begun. Outline: where the lath in hand will run.'
    });
  };

  // ------------------------------------------------------------------ Discretise: one strand, cut by each of the four rules
  /** The longest strand of the snowman, a ring, laid out straight from the start of its first piece. Its pieces lie in two lanes in turn,
   *  so a joint shows as two bars one above the other, and where the ring closes its first piece is drawn again, lighter: as Assemble's
   *  Check draws strands and their pieces. Drawn in screen pixels and drawn again when its width changes. A finger or a pointer on a piece reads its length. */
  figs.cuts = function () {
    var Q = D.snowmanPlans; if (!Q) return wait('fig-cuts', 'the plans of the snowman under the four cut rules');
    var svgEl = WP.svgEl, htmlEl = WP.htmlEl, el = host('fig-cuts'), si = 0, total = Q.strandCm[si], fam = 'abc'.charAt(Q.strandFamily[si]), LATH = 100;
    el.classList.add('wp-fig', 'wp-chart', 'wp-cuts'); el.textContent = '';
    var stage = htmlEl('div', 'wp-chart-stage', el), read = htmlEl('p', 'wp-chart-read', el), lastW = -1, HINT = 'A piece under the finger or the pointer shows its length as woven, with its ends.';
    read.textContent = HINT;
    // each rule's pieces from the start of the first one
    var rows = Q.cuts.rules.map(function (r) {
      var ps = r.strands[si], x0 = ps[0].from;
      return { rule: r, pieces: ps.map(function (p, i) { return { label: p.label, cm: p.cm, a: p.from - x0, b: p.to - x0, lane: i % 2 }; }) };
    });
    var reach = total; rows.forEach(function (r) { r.pieces.forEach(function (p) { reach = Math.max(reach, p.b); }); });
    var domain = reach + 4;
    var draw = function () {
      var W = stage.clientWidth; if (!W || W === lastW) return; lastW = W; stage.textContent = '';
      var narrow = W < 520, x0 = 1, x1 = W - 1, k = (x1 - x0) / domain, X = function (v) { return x0 + v * k; }, LANE = 11, GAP = 3, y = 0;
      var svg = svgEl('svg', { role: 'img', 'aria-label': 'One strand of the snowman, ' + Math.round(total) + ' cm long, cut by each of the four rules: by the weaving order into ' + rows[0].pieces.length + ' pieces, even, full laths and one length into ' + rows[1].pieces.length + ' each.' }, stage);
      var text = function (cls, x, yy, t, anchor) { var e = svgEl('text', { class: cls, x: x.toFixed(1), y: yy.toFixed(1) }, svg); if (anchor) e.setAttribute('text-anchor', anchor); e.textContent = t; return e; };
      // the stock: one lath, to the same scale
      text('wp-cuts-name dim', x0, y + 12, 'a lath: ' + LATH + '\u00a0cm'); y += 19;
      svgEl('rect', { class: 'wp-cuts-lath', x: X(0).toFixed(1), y: y, width: (LATH * k).toFixed(1), height: LANE, rx: 2 }, svg); y += LANE + 20;
      var pcs = [], bands = [];
      rows.forEach(function (row) {
        var r = row.rule, tot = [[r.pieces, 'pieces'], [r.laths, 'laths'], [r.offcut + '\u00a0%', 'offcut'], [r.cuts, 'cuts']];
        text('wp-cuts-name', x0, y + 12, r.name);
        var t = svgEl('text', { class: 'wp-cuts-tot', x: (narrow ? x0 : x1).toFixed(1), y: (narrow ? y + 30 : y + 12).toFixed(1) }, svg); if (!narrow) t.setAttribute('text-anchor', 'end');
        tot.forEach(function (kv, i) { if (i) svgEl('tspan', null, t).textContent = ' \u00b7 '; svgEl('tspan', { class: 'v' }, t).textContent = String(kv[0]); svgEl('tspan', null, t).textContent = '\u00a0' + kv[1]; });
        y += narrow ? 39 : 21;
        // the joints: where two pieces lie one above the other
        var ps = row.pieces, last = ps[ps.length - 1], again = last.b > total ? { label: ps[0].label, cm: ps[0].cm, a: total, b: Math.min(domain, total + (ps[0].b - ps[0].a)), lane: 1 - last.lane, again: true } : null;
        var all = again ? ps.concat([again]) : ps;
        for (var i = 1; i < all.length; i++) { var ja = all[i].a, jb = Math.min(all[i - 1].b, all[i].b); if (jb > ja) svgEl('rect', { class: 'wp-cuts-joint', x: X(ja).toFixed(1), y: y - 3, width: ((jb - ja) * k).toFixed(1), height: 2 * LANE + GAP + 6, rx: 2 }, svg); }
        bands.push(y);
        all.forEach(function (p) {
          var e = svgEl('rect', { class: 'wp-cuts-pc f' + fam + (p.again ? ' again' : ''), x: X(p.a).toFixed(1), y: y + p.lane * (LANE + GAP), width: Math.max(2, (p.b - p.a) * k).toFixed(1), height: LANE, rx: 2 }, svg);
          if (!p.again) { e.setAttribute('tabindex', '0'); e.setAttribute('aria-label', 'piece ' + p.label + ', ' + p.cm.toFixed(1) + ' cm'); pcs.push([e, r.name + ' \u00b7 piece ' + p.label + ' \u00b7 ' + p.cm.toFixed(1) + '\u00a0cm']); }
        });
        y += 2 * LANE + GAP + 18;
      });
      // where the ring closes, and the scale
      y -= 6; bands.forEach(function (by) { svgEl('path', { class: 'wp-chart-zero', d: 'M' + X(total).toFixed(1) + ' ' + (by - 5) + 'v' + (2 * LANE + GAP + 10) }, svg); });   // beside the bars only, not through the words
      var ax = svgEl('g', { class: 'wp-chart-axis' }, svg); svgEl('path', { d: 'M' + X(0).toFixed(1) + ' ' + (y + 4.5) + 'H' + X(total).toFixed(1), fill: 'none' }, ax);
      for (var v = 0; v <= total; v += 50) { svgEl('path', { d: 'M' + X(v).toFixed(1) + ' ' + (y + 4.5) + 'v4', fill: 'none' }, ax); var tl = svgEl('text', { x: X(v).toFixed(1), y: y + 21, 'text-anchor': v ? 'middle' : 'start' }, ax); tl.textContent = v ? String(v) : '0 cm'; }
      var cl = svgEl('text', { x: X(total).toFixed(1), y: y + 37, 'text-anchor': 'end', class: 'name' }, ax); cl.textContent = Math.round(total) + ' cm: the ring closes \u2191';
      y += 44; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + y); svg.setAttribute('width', W); svg.setAttribute('height', y);
      var on = null, say = function (e, t) { if (on) on.classList.remove('on'); on = e; if (e) e.classList.add('on'); read.textContent = t || HINT; };
      pcs.forEach(function (pt) { ['pointerenter', 'focus', 'click'].forEach(function (ev) { pt[0].addEventListener(ev, function () { say(pt[0], pt[1]); }); }); pt[0].addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') say(null); }); });
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(stage); window.addEventListener('resize', draw); draw();
    var cap = htmlEl('p', 'wp-fig-cap', el), f = Q.cuts.rules;
    htmlEl('b', 'wp-fig-lead', cap, 'The same strand, cut four ways.'); cap.appendChild(document.createTextNode(' Two bars one above the other are a joint. The numbers beside each rule are for the whole snowman: full laths waste least (' + f[2].offcut + '\u00a0%\u00a0offcut), one length asks for the fewest cuts\u00a0(' + f[3].cuts + ').'));
  };

  // ------------------------------------------------------------------ Discretise: a joint, from above and from the side
  /** A sketch, not from data: one strand with the laths that cross it, and two of its pieces that overlap through `K` knots.
   *  The piece that is there first is the lower layer; the end of the next lies on it, and the two pass the crossing laths together.
   *  Above and side view share their knots, so the overlap stands in one column. Drawn in screen pixels, again when the width changes. */
  figs.joint = function () {
    var svgEl = WP.svgEl, htmlEl = WP.htmlEl, el = host('fig-joint'), N = 9, K = 4, FIRST = 3;
    el.classList.add('wp-fig', 'wp-chart', 'wp-joint'); el.textContent = '';
    var stage = htmlEl('div', 'wp-chart-stage', el), lastW = -1;
    var draw = function () {
      var W = Math.min(stage.clientWidth, 640); if (!W || W === lastW) return; lastW = W; stage.textContent = '';
      var d = W / N, w = Math.max(9, Math.min(18, d * 0.36)), X = function (i) { return d * (i + 0.5); }, over = function (i) { return i % 2 === 0; };
      var xB = X(FIRST) - 0.42 * d, xA = X(FIRST + K - 1) + 0.42 * d, half = 2.1 * w, reach = half * 0.866 + w * 0.25;
      var svg = svgEl('svg', { role: 'img', 'aria-label': 'A joint from above and from the side: two pieces of one strand lie on one another through ' + K + ' knots and pass the crossing laths together.' }, stage);
      var text = function (cls, x, y, t, anchor) { var e = svgEl('text', { class: cls, x: x.toFixed(1), y: y.toFixed(1) }, svg); if (anchor) e.setAttribute('text-anchor', anchor); e.textContent = t; return e; };
      // ---- from above
      text('wp-cuts-name dim', 0, 12, 'from above');
      var yP = 12 + 30 + reach, guides = svgEl('g', null, svg);
      var cross = function (i) {
        var th = (i % 2 ? -1 : 1) * Math.PI / 3, c = Math.cos(th), sn = Math.sin(th), x = X(i), px = -sn * w / 2, py = c * w / 2;
        var P = [[x - half * c + px, yP - half * sn + py], [x + half * c + px, yP + half * sn + py], [x + half * c - px, yP + half * sn - py], [x - half * c - px, yP - half * sn - py]];
        svgEl('path', { class: 'wp-joint-x ' + (i % 2 ? 'fc' : 'fb'), d: 'M' + P.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('L') + 'Z' }, svg);
      };
      for (var i = 0; i < N; i++) if (over(i)) cross(i);                    // the strand goes over these
      svgEl('rect', { class: 'wp-joint-a', x: -2, y: (yP - w / 2).toFixed(1), width: (xA + 2).toFixed(1), height: w.toFixed(1) }, svg);
      svgEl('rect', { class: 'wp-joint-b', x: xB.toFixed(1), y: (yP - w / 2).toFixed(1), width: (W - xB + 2).toFixed(1), height: w.toFixed(1) }, svg);
      svgEl('path', { class: 'wp-joint-hid', d: 'M' + xA.toFixed(1) + ' ' + (yP - w / 2 + 1).toFixed(1) + 'v' + (w - 2).toFixed(1) }, svg);   // the end of the lower piece, under the upper one
      for (i = 0; i < N; i++) if (!over(i)) cross(i);                       // and under these
      var yBr = yP - reach - 8;
      svgEl('path', { class: 'wp-joint-br', d: 'M' + xB.toFixed(1) + ' ' + (yBr + 5) + 'v-5H' + xA.toFixed(1) + 'v5' }, svg);
      text('wp-cuts-name', (xB + xA) / 2, yBr - 6, 'overlap: ' + K + ' knots', 'middle');
      var yL = yP + reach + 16;
      text('wp-joint-t', Math.max(0, X(0) - d * 0.4), yL, W < 420 ? 'woven first' : 'the piece woven first');
      text('wp-joint-t', W, yL, W < 420 ? 'next piece' : 'the next piece', 'end');
      // ---- from the side
      var yT = yL + 30; text('wp-cuts-name dim', 0, yT, 'from the side');
      var ts = Math.max(5, w * 0.4), tc = Math.max(7, w * 0.6), cw = Math.min(30, d * 0.5), y0 = yT + 16 + tc / 2 + 2 * ts + 4, amp = tc / 2 + ts / 2 + 1, ramp = 0.3 * d;
      var s = function (x) { return Math.cos(Math.PI * (x - X(0)) / d); }, step = function (t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
      var line = function (cls, xa, xb, yOf) { var dd = '', x; for (x = xa; x <= xb + 0.01; x += 2) dd += (dd ? 'L' : 'M') + x.toFixed(1) + ' ' + yOf(x).toFixed(1); svgEl('path', { class: cls + ' edge', d: dd, 'stroke-width': (ts + 2).toFixed(1) }, svg); svgEl('path', { class: cls, d: dd, 'stroke-width': ts.toFixed(1) }, svg); };
      for (i = 0; i < N; i++) svgEl('rect', { class: 'wp-joint-x ' + (i % 2 ? 'fc' : 'fb'), x: (X(i) - cw / 2).toFixed(1), y: (y0 - tc / 2).toFixed(1), width: cw.toFixed(1), height: tc.toFixed(1), rx: 2 }, svg);
      line('wp-joint-la', -2, xA, function (x) { return y0 - s(x) * amp + ts * step((x - (xB - ramp)) / ramp) * (1 - s(x)) / 2; });          // the lower layer gives way where it passes under
      line('wp-joint-lb', xB, W + 2, function (x) { return y0 - s(x) * amp - ts * (1 - step((x - xA) / ramp)) * (1 + s(x)) / 2; });          // the upper layer rides on it where it passes over
      var yE = y0 + amp + 2 * ts + 18;
      text('wp-joint-t', (xB + xA) / 2, yE, W < 420 ? 'two layers pass together' : 'two layers, over and under together', 'middle');
      // the overlap in one column through both views
      svgEl('path', { class: 'wp-chart-zero', d: 'M' + xB.toFixed(1) + ' ' + (yP + w / 2 + 3).toFixed(1) + 'V' + (y0 + amp + ts + 4).toFixed(1) + 'M' + xA.toFixed(1) + ' ' + (yP + w / 2 + 3).toFixed(1) + 'V' + (y0 + amp + ts + 4).toFixed(1) }, guides);
      var H = yE + 8; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(stage); window.addEventListener('resize', draw); draw();
    var cap = htmlEl('p', 'wp-fig-cap', el); htmlEl('span', 'wp-sketch', cap, 'sketch');
    htmlEl('b', 'wp-fig-lead', cap, 'A joint is woven.'); cap.appendChild(document.createTextNode(' The piece that is there first lies below. The end of the next piece lies on it, and the two go over and under the crossing laths together, here through ' + K + ' knots.'));
  };

  // ------------------------------------------------------------------ Plan: the order of weaving, three times
  figs.orders = function () {
    var S = D.snowman, Q = D.snowmanPlans, B = D.snowmanBelow; if (!S || !Q) return wait('fig-orders', 'the plans of the snowman by cell tour, ring to ring and with two weavers');
    var sc = WP.scene(S, 'front'), scB = B ? WP.scene(B, 'front') : null;                 // the same lattice seen from below (data/snowman-below.js): the base, where two of the starts lie
    var layersOf = function (o, ring) { return { surface: L.surface, lattice: L.lattice, order: L.sitesBy(o.siteStep, EARLY_LATE, { max: o.steps, ring: ring }) }; };
    var front = Q.orders.map(function (o) {
      var seen = o.starts.filter(function (i) { return sc.seenSite(i); }), hid = o.starts.filter(function (i) { return !sc.seenSite(i); });
      var under = scB && hid.every(function (i) { return scB.seenSite(i); }) ? 'underneath' : 'out of sight';
      var where = o.starts.length === 1 ? (hid.length ? 'starts ' + under : 'starts at the ring') : (!hid.length ? 'two starts, both ringed' : hid.length === 1 ? 'two starts: one ringed, one ' + under : 'two starts ' + under);
      return { data: S, view: 'front', layers: layersOf(o, seen), title: o.name, facts: [[o.steps, 'steps'], [o.pieces, 'pieces']], lines: where };
    });
    var below = !scB ? [] : Q.orders.map(function (o) {
      var seen = o.starts.filter(function (i) { return scB.seenSite(i); });
      return { data: B, view: 'front', layers: layersOf(o, seen), title: 'from below', lines: seen.length ? (o.starts.length === 1 ? 'its start, ringed' : 'the second start, ringed') : 'no start here' };
    });
    WP.panels(host('fig-orders'), {
      alt: 'The snowman three times from the front and three times from below, its sites coloured by the step that closes them, from pale to dark: by cell tour, ring to ring, and by cell tour with two weavers.',
      cols: 3, maxHeight: 330,
      panels: front.concat(below),
      states: [{ name: 'order', show: ['surface', 'lattice', 'order'], dim: ['lattice'] }],
      caption: '**One lattice, three orders.** Each site takes the colour of the step that closes it, from pale to dark. Cell tour goes on from site to site; ring to ring closes a whole ring of sites before the next; two weavers start in two places and meet.' + (below.length ? ' The lower row shows the base from below.' : ''),
    });
  };

  // ------------------------------------------------------------------ Profile: a plan is good for someone
  /** Two plans for the snowman on the seven axes of Assemble's profile, A above the line and B below it, on one scale from 0 to 1.
   *  A state is a profile: each axis then shows what it counts for (its row is strong or pale, its weight stands at the right),
   *  and the last row is the fit of the two plans under that profile, as Assemble computes it. Drawn in screen pixels. */
  figs.profile = function () {
    var Q = D.snowmanPlans, F = Q && Q.profile; if (!F) return wait('fig-profile', 'two plans of the snowman and their scores');
    var svgEl = WP.svgEl, htmlEl = WP.htmlEl, el = host('fig-profile'), A = F.plans[0], B = F.plans[1], axes = F.axes, ROW = 30, R = 7.5;
    el.classList.add('wp-fig', 'wp-chart', 'wp-prof'); el.textContent = '';
    var key = htmlEl('div', 'wp-prof-key', el);
    [[A, 'a', 'the plan as it comes'], [B, 'b', 'the plan the search found for fewest joints']].forEach(function (q) { var one = htmlEl('span', 'one', key); htmlEl('span', 'wp-prof-badge ' + q[1], one, q[0].id); one.appendChild(document.createTextNode(q[2] + ': ' + q[0].pieces + ' pieces, ' + q[0].closing + ' closing strips')); });
    var stage = htmlEl('div', 'wp-chart-stage', el), lastW = -1, cur = null, parts = null;
    var preset = function (k) { return F.presets.filter(function (p) { return p.key === k; })[0]; };
    var apply = function (st) {
      cur = st; if (!parts) return; var P = st.profile ? preset(st.profile) : null;
      parts.rows.forEach(function (r, i) { var w = P ? P.w[axes[i].key] : null;
        r.g.style.opacity = w == null ? 1 : (0.45 + 0.55 * w).toFixed(2); r.lab.classList.toggle('heavy', w != null && w >= 0.8); r.w.classList.toggle('heavy', w != null && w >= 0.8);
        r.w.textContent = w == null ? '' : '\u00d7\u00a0' + String(w); });
      parts.head.textContent = P ? 'counts' : '';
      parts.fit.style.display = P ? '' : 'none';
      if (P) { var fa = A.fits[P.key], fb = B.fits[P.key];
        parts.fa.setAttribute('transform', 'translate(' + parts.X(fa / 100).toFixed(1) + ' 0)'); parts.fb.setAttribute('transform', 'translate(' + parts.X(fb / 100).toFixed(1) + ' 0)');
        parts.ta.textContent = fa.toFixed(1) + '\u00a0%'; parts.tb.textContent = fb.toFixed(1) + '\u00a0%';
        [[parts.ta, fa >= fb], [parts.tb, fb > fa]].forEach(function (q) { q[0].setAttribute('x', q[1] ? R + 5 : -(R + 5)); q[0].setAttribute('text-anchor', q[1] ? 'start' : 'end'); });   // each number on the outer side of its dot
        parts.ta.classList.toggle('heavy', fa > fb); parts.tb.classList.toggle('heavy', fb > fa);
        parts.fd.setAttribute('d', 'M' + parts.X(fa / 100).toFixed(1) + ' ' + parts.yF + 'H' + parts.X(fb / 100).toFixed(1)); }
    };
    var draw = function () {
      var W = Math.min(stage.clientWidth, 620); if (!W || W === lastW) return; lastW = W; stage.textContent = '';
      var labW = W < 420 ? 116 : 142, wW = 46, x0 = labW + R + 2, x1 = W - wW - R - 4, X = function (v) { return x0 + (x1 - x0) * v; }, top = 18;
      var svg = svgEl('svg', { role: 'img', 'aria-label': 'Two plans for the snowman scored from 0 to 1 on the seven axes of the profile. Under the profile fewest joints plan B fits better, under stay where the work is plan A.' }, stage);
      var text = function (cls, x, y, t, anchor, into) { var e = svgEl('text', { class: cls, x: x.toFixed(1), y: y.toFixed(1) }, into || svg); if (anchor) e.setAttribute('text-anchor', anchor); e.textContent = t; return e; };
      var yEnd = top + axes.length * ROW;
      [0, 0.5, 1].forEach(function (v) { svgEl('path', { class: 'wp-prof-grid', d: 'M' + X(v).toFixed(1) + ' ' + (top - 2) + 'V' + (yEnd + ROW + 10) }, svg); });
      var head = text('wp-prof-w', W, 11, '', 'end');
      var dot = function (g, cls, letter, x, y, tip) { var d = svgEl('g', { transform: 'translate(' + x.toFixed(1) + ' 0)' }, g); svgEl('circle', { class: 'wp-prof-dot ' + cls, cx: 0, cy: y, r: R }, d); text('wp-prof-let', 0, y + 3.4, letter, 'middle', d); if (tip) svgEl('title', null, d).textContent = tip; return d; };
      var rows = axes.map(function (ax, i) {
        var yc = top + i * ROW + ROW / 2, g = svgEl('g', null, svg), sa = A.scores[ax.key], sb = B.scores[ax.key];
        svgEl('path', { class: 'wp-prof-track', d: 'M' + X(0).toFixed(1) + ' ' + yc + 'H' + X(1).toFixed(1) }, g);
        if (Math.abs(sa - sb) > 0.004) svgEl('path', { class: 'wp-prof-diff', d: 'M' + X(sa).toFixed(1) + ' ' + yc + 'H' + X(sb).toFixed(1) }, g);
        var lab = text('wp-prof-lab', 0, yc + 4.5, ax.label, null, g), w = text('wp-prof-w', W, yc + 4, '', 'end', g);
        dot(g, 'a', 'A', X(sa), yc - 6, ax.label + ': A ' + sa.toFixed(2)); dot(g, 'b', 'B', X(sb), yc + 6, ax.label + ': B ' + sb.toFixed(2));
        return { g: g, lab: lab, w: w };
      });
      // the fit under the profile of the state
      var yF = yEnd + 8 + ROW / 2, fit = svgEl('g', null, svg);
      svgEl('path', { class: 'wp-prof-rule', d: 'M0 ' + (yEnd + 3.5) + 'H' + W }, fit);
      svgEl('path', { class: 'wp-prof-track', d: 'M' + X(0).toFixed(1) + ' ' + yF + 'H' + X(1).toFixed(1) }, fit);
      text('wp-prof-lab heavy', 0, yF + 4.5, 'fit', null, fit);
      var fd = svgEl('path', { class: 'wp-prof-diff' }, fit), fa = dot(fit, 'a', 'A', 0, yF - 6), fb = dot(fit, 'b', 'B', 0, yF + 6);
      var ta = text('wp-prof-w fitv', R + 5, yF - 2, '', null, fa), tb = text('wp-prof-w fitv', R + 5, yF + 10, '', null, fb);
      var yA = yEnd + ROW + 26; text('wp-prof-w', X(0), yA, '0', 'middle'); text('wp-prof-w', X(0.5), yA, '0.5', 'middle'); text('wp-prof-w', X(1), yA, '1, best', 'middle');
      var H = yA + 8; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
      parts = { rows: rows, head: head, fit: fit, fa: fa, fb: fb, ta: ta, tb: tb, fd: fd, X: X, yF: yF }; if (cur) apply(cur);
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(stage); window.addEventListener('resize', draw); draw();
    var name = function (k) { return preset(k).label; }, pc = function (v) { return v.toFixed(1) + '\u00a0%'; };
    WP.player(el, [
      { name: 'two plans', note: 'Two plans for the same snowman, both by cell tour. B has fewer pieces and fewer closing strips. A has the shorter moves.' },
      { name: name('thrift'), profile: 'thrift', note: 'This profile counts few joints and few closing strips most. Under it B fits better: ' + pc(B.fits.thrift) + ' against ' + pc(A.fits.thrift) + '.' },
      { name: name('stay'), profile: 'stay', note: 'This profile counts no jumps and short moves most. Under it A fits better: ' + pc(A.fits.stay) + ' against ' + pc(B.fits.stay) + '.' },
    ], apply, null, name('thrift'));
    var cap = htmlEl('p', 'wp-fig-cap', el);
    htmlEl('b', 'wp-fig-lead', cap, 'A plan is not good or bad; it is good for someone.'); cap.appendChild(document.createTextNode(' Each axis scores a plan from 0 to 1. A profile says what each axis counts, and the fit is the mean of the scores weighted by it.'));
  };

  WP.assembleFigures = figs;
  var run = function () { for (var k in figs) { if (!host('fig-' + k)) continue;
      try { figs[k](); } catch (err) { console.error('figure ' + k + ':', err); wait('fig-' + k, String(err && err.message || err)); } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
