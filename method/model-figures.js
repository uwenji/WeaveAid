/* Weave, the method pages: the figures of the Model page, as drafts.
   Each figure is set up by one function; a figure whose data is not there yet leaves its place empty and says so. */
(function () {
  'use strict';
  var WP = window.WeavePages, L = WP.layers, D = window.WeavePagesData || {};
  var host = function (id) { return document.getElementById(id); };
  var cm = function (v, n) { return v.toFixed(n == null ? 1 : n) + '\u00a0cm'; };
  var wait = function (id, what) { var h = host(id); if (h) { h.textContent = 'not drawn yet: ' + what; h.style.color = 'var(--dim-ink)'; h.style.fontSize = '13px'; } };
  var figs = {};

  var on = function (v) { return WP.variant(D.snowman, v); };          // a lattice grown on the snowman, on the snowman's own picture
  var MINUS = '\u2212';
  /** the singular sites as Display writes them on its chips: "v5 · 14" */
  var chips = function (valence) { return Object.keys(valence).map(Number).filter(function (n) { return n !== 6; }).sort(function (p, q) { return p - q; }).map(function (n) { return 'v' + n + '\u00a0\u00b7\u00a0' + valence[n]; }).join('\u2003'); };
  /** what the singular sites add up to: each site counts 6 less its neighbours ("3 + 14 − 5 = 12") */
  var sumOf = function (valence) {
    var ns = Object.keys(valence).map(Number).filter(function (n) { return n !== 6; }).sort(function (p, q) { return p - q; }), total = 0, out = '';
    ns.forEach(function (n, i) { var t = (6 - n) * valence[n]; total += t; out += (i ? (t < 0 ? ' ' + MINUS + ' ' : ' + ') : (t < 0 ? MINUS : '')) + Math.abs(t); });
    return out + ' = ' + (total < 0 ? MINUS : '') + Math.abs(total);
  };
  var seenSingular = function (data, view) { var sc = WP.scene(data, view), n = 0; for (var i = 0; i < data.V.length / 3; i++) if (sc.singular(i) && sc.seenSite(i)) n++; return n; };

  // ------------------------------------------------------------------ Start: the first steps
  figs.start = function () {
    var S = D.snowman, f = S.facts, G = D.by_uniform ? on(D.by_uniform) : S, withLaths = G.strands && G.strands.length;
    WP.panels(host('fig-start'), {
      alt: 'The snowman in four moments: the surface opened, its size set, the lattice grown with Uniform field, the laths switched on.',
      cols: function (w) { return w < 520 ? 2 : 4; }, maxHeight: 300,
      panels: [
        { data: S, view: 'front', layers: { surface: L.surface }, title: '1  A surface', lines: 'File menu: Examples' },
        { data: S, view: 'front', margin: { l: 1.6 }, layers: { surface: L.surface, size: L.measure({ text: cm(f.height_cm, 0), out: 0.5 }) }, title: '2  Its size', lines: 'File menu: Model option' },
        { data: G, view: 'front', layers: { surface: L.surface, lattice: L.lattice, singular: L.singular }, title: '3  The lattice', lines: 'Singular: Uniform field' },
        { data: withLaths ? G : S, view: 'front', layers: { surface: L.surface, laths: L.laths }, title: '4  The laths', lines: 'Display: laths' },
      ],
    });
  };

  // ------------------------------------------------------------------ Start: Model's screen with its places named. The picture is taken from the app
  // itself (data/model-shots.js); the boxes are the places as the app's own page measured them when the picture was taken.
  figs.screen = function () {
    var S = D.shots && D.shots.screen; if (!S) return wait('fig-screen', 'a picture of Model\u2019s screen, taken from the app');
    var B = S.boxes;
    WP.shot(host('fig-screen'), {
      pic: { w: S.w, h: S.h, light: S.light, dark: S.dark },
      alt: 'Model\u2019s screen with the snowman in the middle: the top bar, the rail and its panel on the left, the cube and Display on the right, the play bar at the foot.',
      marks: [                                                         // the numbers hang off the boxes so that they cover no word of the screen
        { box: B.ws, at: 'b', shift: [-0.5, -0.25], name: 'Model, Assemble, Simulate', what: 'the three workspaces' },
        { box: B.file, at: 'b', shift: [-0.5, -0.25], name: 'File menu', what: 'Open, Examples, Export, Model option' },
        { box: B.slot, at: 'b', shift: [-0.5, -0.25], name: 'message', what: 'what the app just did; it fades' },
        { box: B.more, at: 'br', shift: [-0.95, -0.25], name: 'More', what: 'the theme, the panels, Mouse and touch, the lattice equations' },
        { box: B.rail, at: 'b', shift: [-0.5, -0.15], name: 'rail', what: 'Model\u2019s groups, in the order of the work' },
        { box: B.panel, at: 'br', name: 'panel', what: 'the tools and settings of the group in front' },
        { box: B.nav, at: 'bl', shift: [-0.85, -0.3], name: 'cube', what: 'click a face to look from there; Home, Fit and Perspective beside it' },
        { box: B.display, at: 'l', shift: [-1.05, -0.5], name: 'Display', what: 'what the view draws' },
        { box: B.pill, at: 'tl', shift: [-0.7, -0.7], name: 'play bar', what: 'runs the forming; the step, the sites, the singular sites, the edge' },
      ],
    });
  };

  // ------------------------------------------------------------------ Density: the snowman at three edge lengths
  figs.density = function () {
    var keys = ['den80', 'by_uniform', 'den320'], how = ['Sites: 80 typed', 'the edge Model opens with', 'Sites: 320 typed'];
    if (!keys.every(function (k) { return D[k]; })) return wait('fig-density', 'the snowman grown at three edge lengths');
    WP.panels(host('fig-density'), {
      alt: 'The snowman three times, with a long, a middle and a short lattice edge: wider laths and fewer knots, or narrower laths and more knots.',
      cols: 3, maxHeight: 330,
      panels: keys.map(function (k, i) {
        var v = on(D[k]), f = v.facts;
        return { data: v, view: 'front', layers: { surface: L.surface, lattice: L.lattice, laths: L.laths },
          title: 'a ' + cm(f.a_cm, 2), facts: [[f.sites, 'sites'], [f.knots, 'knots']], lines: how[i] };
      }),
      states: [
        { name: 'lattice', show: ['surface', 'lattice'], note: 'The same snowman, 30\u00a0cm tall. A longer edge a gives fewer sites.' },
        { name: 'laths', show: ['surface', 'laths'], note: 'Fewer sites give wider laths and fewer knots.' },
      ],
      open: 'lattice',
    });
  };

  // the comparison of the methods on 23 test shapes, each shape grown at one edge length by every method
  // (TopOpiTriWeave, zoo_equal_edge/index.csv, 10 Nov 2026; the bar chart of the earlier Model method page).
  // Counted: sites away from the rim that do not have six neighbours. 'SH-global' there is Uniform field,
  // 'SH-local' is Local centre. holes: genus1_torus 24 and 36, genus2 38 and 42, genus3 48 and 57.
  var ZOO = { shapes: 23, uniform: 261, local: 348, fewer: 12, same: 9, more: 2, holes: { uniform: 110, local: 135 } };

  // ------------------------------------------------------------------ Singular: the same snowman by the three methods
  figs.methods = function () {
    var keys = ['by_uniform', 'by_curvature', 'by_local'];
    if (!keys.every(function (k) { return D[k]; })) return wait('fig-methods', 'the snowman grown by each of the three methods');
    WP.panels(host('fig-methods'), {
      alt: 'The snowman three times, grown by Uniform field, From curvature and Local centre: the singular sites sit in different places.',
      cols: 3, maxHeight: 330,
      panels: keys.map(function (k) {
        var v = on(D[k]), f = v.facts;
        return { data: v, view: 'front', layers: { surface: L.surface, lattice: L.lattice, singular: L.singular },
          title: D[k].title, facts: [[f.sites, 'sites'], [f.singular, 'singular']], lines: seenSingular(v, 'front') + ' of the ' + f.singular + ' on this side' };
      }),
      caption: '**Uniform field usually gives the best lattice.** On ' + ZOO.shapes + ' test shapes, each grown at one edge by both, it left ' + ZOO.uniform + ' singular sites in all, Local centre ' + ZOO.local + '. The snowman is an exception: here Local centre leaves fewer.',
    });
  };

  // ------------------------------------------------------------------ Singular: the least each shape asks for
  figs.shapes = function () {
    if (!D.torus || !D.two_holes || !D.by_uniform) return wait('fig-shapes', 'a lattice on the snowman, on the torus and on the shape with two holes');
    var one = function (data, name, from) { var f = data.facts; return { data: data, view: 'front', layers: { surface: L.surface, lattice: L.lattice, singular: L.singular }, title: name, facts: [[sumOf(f.valence), '']], lines: [chips(f.valence), from + ': ' + seenSingular(data, 'front') + ' of the ' + f.singular + ' on this side'] }; };
    WP.panels(host('fig-shapes'), {
      alt: 'Three closed shapes with a lattice: the snowman, a torus, and a shape with two holes. What their singular sites add up to is 12, 0 and minus 12.',
      cols: function (w) { return w < 420 ? 1 : 3; }, scale: 'own', maxHeight: 270, small: true,
      panels: [one(on(D.by_uniform), 'no hole: 12', 'the snowman'), one(D.torus, 'one hole: 0', 'the torus'), one(D.two_holes, 'two holes: ' + MINUS + '12', 'two holes')],
      caption: 'A 5 counts 1, a 7 counts ' + MINUS + '1, a 3 counts 3, an 8 counts ' + MINUS + '2. Over a closed lattice the counts add up to a number the shape fixes. **Uniform field usually leaves fewer singular sites than Local centre:** on test shapes with one, two and three holes ' + ZOO.holes.uniform + ' in all against ' + ZOO.holes.local + '.',
    });
  };

  // ------------------------------------------------------------------ Edit: Flip, Collapse and Split
  figs.edits = function () {
    if (!D.edits) return wait('fig-edits', 'the three edits on a flat piece of lattice');
    var said = { Flip: 'each end loses one, each site opposite gains one', Collapse: 'the ends become one site, each site opposite loses one', Split: 'a new site with 4, each site opposite gains one' };
    var panels = [];
    D.edits.edits.forEach(function (e) {
      var before = WP.flat({ V: e.before.V, F: e.before.F, a: 40 }), after = WP.flat({ V: e.after.V, F: e.after.F, a: 40 });
      panels.push({ data: before, view: 'front', layers: { lattice: L.lattice, mark: L.mark({ edges: [e.edge] }), singular: L.singular }, title: e.name, lines: 'click this edge' });
      panels.push({ data: after, view: 'front', layers: { lattice: L.lattice, mark: L.mark({ edges: e.name === 'Collapse' ? [] : e.made }), singular: L.singular }, title: 'after', lines: said[e.name] });
    });
    WP.panels(host('fig-edits'), {
      alt: 'Flip, Collapse and Split, each on a flat piece of lattice, before and after.',
      cols: function (w) { return w < 620 ? 2 : 6; }, maxHeight: 190, panels: panels,
      caption: 'A disc shows a site that no longer has six neighbours, with their number.',
    });
  };

  // ------------------------------------------------------------------ Edit: the snowman of this page before Edit, after Heal all and after Move pair
  // winding as the app counts it (workspaces/model-move.js): the knots where a strand crosses itself, as a share of all knots
  figs.stages = function () {
    if (!D.by_uniform || !D.stage_healed || !D.snowman) return wait('fig-stages', 'the snowman at three stages of Edit');
    var A = on(D.by_uniform), B = on(D.stage_healed), Z = D.snowman, moves = D.move && D.move.chain ? D.move.chain.length - 1 : null;
    var pct = function (f) { return Math.round(100 * f.selfKnots / f.knots); };
    var one = function (data, title, lines) {
      var f = data.facts;
      return { data: data, view: 'front', layers: { surface: L.surface, lattice: L.lattice, knots: L.knots(data.selfAt), singular: L.singular },
        title: title, facts: [[f.singular, 'singular'], ['winding ' + pct(f) + '\u00a0%', '']], lines: lines };
    };
    WP.panels(host('fig-stages'), {
      alt: 'The snowman three times: as it formed, after Heal all and after Move pair. Heal all leaves fewer singular sites, Move pair far fewer knots where a strand crosses itself.',
      cols: 3, maxHeight: 330,
      panels: [
        one(A, 'formed', 'step 10\u202f000, then Post Edit'),
        one(B, 'after Heal all', (A.facts.singular - B.facts.singular) + ' singular sites fewer'),
        one(Z, 'after Move pair', (moves ? moves + ' moves: ' : '') + (Z.facts.singular - B.facts.singular) + ' singular sites more'),
      ],
      caption: 'A blue dot: a knot where a strand crosses itself. Winding is the share of such knots.',
    });
  };

  // ------------------------------------------------------------------ Edit: Move pair on the snowman
  /** The winding by the number of moves accepted, as bars; a pointer or a finger on a bar reads the card's numbers of that move.
   *  Drawn in screen pixels and drawn again when its width changes, so that its letters keep their size. */
  function chain(el, C) {
    var svgEl = WP.svgEl, htmlEl = WP.htmlEl, n = C.length, first = C[0], last = C[n - 1], lastW = -1, at = null;
    htmlEl('p', 'wp-chain-t', el, 'winding, by the number of moves accepted');
    var stage = htmlEl('div', 'wp-chain-stage', el), read = htmlEl('p', 'wp-chain-read', el), bars = [];
    var whole = 'winding ' + first.winding + '\u00a0% \u2192 ' + last.winding + '\u00a0% \u00b7 twist ' + first.twist.toFixed(1) + '\u00b0 \u2192 ' + last.twist.toFixed(1) + '\u00b0 \u00b7 singular ' + first.singular + ' \u2192 ' + last.singular;
    var say = function (i) {
      at = i; bars.forEach(function (b, k) { b.classList.toggle('on', k === i); });
      if (i == null) { read.textContent = whole; return; }
      var c = C[i]; read.textContent = (i ? 'move ' + i + ' \u00b7 ' + c.what : 'before the first move') + ' \u00b7 winding ' + c.winding + '\u00a0% \u00b7 twist ' + c.twist.toFixed(1) + '\u00b0 \u00b7 ' + c.singular + ' singular';
    };
    var draw = function () {
      var W = Math.min(540, stage.clientWidth); if (!W || W === lastW) return; lastW = W; stage.textContent = ''; bars = [];
      var H = 112, mL = 6, mR = 6, mT = 18, mB = 22, col = (W - mL - mR) / n, bw = Math.min(34, col * 0.56), top = Math.max.apply(null, C.map(function (c) { return c.winding; }));
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'The winding after 0 to ' + (n - 1) + ' accepted moves: ' + C.map(function (c) { return c.winding + ' percent'; }).join(', ') + '.' }, stage);
      svgEl('line', { x1: mL, x2: W - mR, y1: H - mB + 0.5, y2: H - mB + 0.5, class: 'wp-chain-base' }, svg);
      C.forEach(function (c, i) {
        var x = mL + col * (i + 0.5), h = Math.max(2, (H - mT - mB) * c.winding / top), y = H - mB - h;
        bars.push(svgEl('path', { d: 'M' + (x - bw / 2) + ' ' + (H - mB) + 'V' + (y + 4) + 'q0 -4 4 -4H' + (x + bw / 2 - 4) + 'q4 0 4 4V' + (H - mB) + 'Z', class: 'wp-chain-bar' }, svg));
        svgEl('text', { x: x, y: y - 5, 'text-anchor': 'middle' }, svg).textContent = c.winding + (i === 0 || i === n - 1 ? '\u00a0%' : '');
        svgEl('text', { x: x, y: H - 7, 'text-anchor': 'middle', class: 'x' }, svg).textContent = String(i);
        var hit = svgEl('rect', { x: x - col / 2, y: 0, width: col, height: H, fill: 'transparent' }, svg);
        hit.addEventListener('pointerenter', function () { say(i); }); hit.addEventListener('click', function () { say(i); });
      });
      svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') say(null); });
      say(at);
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(stage); window.addEventListener('resize', draw); draw();
  }
  figs.move = function () {
    if (!D.move || !D.move_after || !D.healed) return wait('fig-move', 'one Move pair on the snowman');
    var before = D.healed, after = WP.variant(D.healed, D.move_after), M = D.move, sc = WP.scene(before, 'move'), a = before.a;
    // one window for both pictures: the row of edges that flips, with the sites that step
    var ids = {}; M.flipped.concat(M.made).forEach(function (e) { ids[e[0]] = ids[e[1]] = 1; }); M.fromSites.concat(M.toSites).forEach(function (s) { ids[s] = 1; });
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; Object.keys(ids).forEach(function (s) { var q = sc.site(+s); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    var crop = { point: [(x0 + x1) / 2, (y0 + y1) / 2], w: (x1 - x0) / a + 1.5, h: (y1 - y0) / a + 1.9 };
    var was = M.valenceChanges.filter(function (c) { return c.before !== 6; }).map(function (c) { return c.before; }), same = was.length === 2 && was[0] === was[1];
    var who = was.length === 1 ? 'the ' + was[0] : same ? 'the two ' + was[0] + 's' : 'the ' + was.join(' and the ');
    var fig = WP.panels(host('fig-move'), {
      alt: 'One Move pair on the snowman: the lattice before, the lattice after, and where on the snowman it is.',
      cols: function (w) { return w < 620 ? 2 : 3; }, scale: 'own', maxHeight: 300,
      panels: [
        { data: before, view: 'move', box: crop, layers: { surface: L.surface, lattice: L.lattice, mark: L.mark({ edges: M.flipped, sites: M.toSites, arrows: M.fromSites.map(function (s, i) { return [s, M.toSites[i]]; }) }), singular: L.singular }, title: 'before', facts: [['twist ' + M.before.twist.toFixed(1) + '\u00b0', ''], ['winding ' + M.before.winding + '\u00a0%', '']], lines: 'the ' + M.flipped.length + ' marked edges will flip; an arrow shows where a singular site steps' },
        { data: after, view: 'move', box: crop, layers: { surface: L.surface, lattice: L.lattice, mark: L.mark({ edges: M.made }), singular: L.singular }, title: 'after', facts: [['twist ' + M.after.twist.toFixed(1) + '\u00b0', ''], ['winding ' + M.after.winding + '\u00a0%', '']], lines: 'flipped, and smoothed again as the app does: ' + who + (was.length > 1 ? ' have each moved' : ' has moved') + ' one edge further' },
        { data: before, view: 'move', layers: { surface: L.surface, lattice: L.lattice, singular: L.singular, window: L.window(crop) }, title: 'where', lines: 'the snowman after Heal all; the frame is the window of the two pictures' },
      ],
      caption: 'The first move the app suggests on the snowman of this page, after Post Edit and Heal all. The bars: Accept pressed until nothing more was suggested.',
    });
    if (M.chain && M.chain.length > 1) { var el = WP.htmlEl('div', 'wp-chain'), cap = host('fig-move').querySelector('.wp-fig-cap'); host('fig-move').insertBefore(el, cap); chain(el, M.chain); }
    return fig;
  };

  // ------------------------------------------------------------------ Display: the layers, each on the same window of the snowman (pictures taken from the app)
  figs.layers = function () {
    var S = D.shots && D.shots.layers; if (!S || !S.looks) return wait('fig-layers', 'pictures of the view, layer by layer, taken from the app');
    var one = function (k, title, lines) { var q = S.looks[k]; return q ? { light: q.light, dark: q.dark, title: title, lines: lines } : null; };
    WP.shots(host('fig-layers'), {
      alt: 'The upper ball of the snowman six times, as Model draws it with different layers of Display switched on.',
      ratio: S.w + ' / ' + S.h, cols: function (w) { return w < 560 ? 2 : 3; },
      panels: [
        one('lattice', 'lattice, singular', 'the lines and the discs, on a plain surface'),
        one('strand', 'laths: by strand', 'nine colours in turn, strand by strand'),
        one('app', 'surface shows: field u', 'the pattern the lattice is read from'),
        one('strain', 'strain', 'a bar where two families cross: blue shorter than a, red longer'),
        one('orient', 'orient', 'an arrow at each site with six neighbours'),
        one('curvature', 'surface shows: Gaussian curvature', 'red on domes, blue in necks'),
      ].filter(Boolean),
      caption: 'The upper ball of the snowman of this page, as Model draws it.',
    });
  };

  // ------------------------------------------------------------------ Display: one knot up close
  var strandsAt = function (S, e) { var out = []; S.strands.forEach(function (st, si) { st.knots.forEach(function (k, i) { if (k === e) out.push({ strand: si, index: i, over: ((st.over0 ^ (i & 1)) === 1), family: st.family }); }); }); return out; };
  figs.knot = function () {
    var S = D.snowman, e = 387, crop = { knot: e, w: 2.9, h: 2.3 }, here = strandsAt(S, e), FAM = ['blue', 'yellow', 'red'];
    var top = here.filter(function (h) { return h.over; })[0], low = here.filter(function (h) { return !h.over; })[0];
    if (!top || !low || top.family === low.family) console.warn('pages/model-figures.js: knot ' + e + ' is no longer a knot of two families, one over and one under');
    var sc = WP.scene(S, 'front'), E = S.E, p0 = sc.site(E[2 * e]), p1 = sc.site(E[2 * e + 1]), len = Math.hypot(p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]) * S.cm;
    var nextKnot = S.strands[top.strand].knots[(top.index + 1) % S.strands[top.strand].knots.length];
    WP.figure(host('fig-knot'), {
      data: S, view: 'front', box: crop, maxHeight: 400, labelPx: 150, labelPxNarrow: 88,
      alt: 'One knot of the snowman up close: an edge of the lattice between two sites, and the two laths that cross at its middle, one over the other.',
      layers: { surface: L.surface, lattice: L.lattice, laths: function (scene, g) { return L.laths(scene, g, { shade: true }); }, singular: L.singular },
      states: [
        { name: 'edge', show: ['surface', 'lattice', 'singular'], note: 'An edge of the lattice runs from one site to the next. Its middle is where a knot will be.' },
        { name: 'laths', show: ['surface', 'lattice', 'laths', 'singular'], dim: ['lattice'], note: 'Two laths cross at the middle of the edge. The ' + FAM[top.family] + ' one lies on top here, and goes under at its next knot.' },
      ],
      labels: [
        { text: 'site', at: { site: E[2 * e] }, side: 'left', y: 0.42, show: ['edge'] },
        { text: 'edge of the lattice', short: 'edge', sub: 'this one: ' + cm(len), at: { knot: e }, mark: true, side: 'right', y: 0.3, show: ['edge'] },
        { text: 'knot', sub: FAM[top.family] + ' over ' + FAM[low.family], at: { knot: e }, side: 'right', y: 0.42, show: ['laths'] },
        { text: 'the next knot', short: 'next knot', sub: FAM[top.family] + ' goes under', at: { knot: nextKnot }, side: 'left', y: 0.26, show: ['laths'] },
        { text: 'lath', sub: (0.18 * S.facts.a_cm).toFixed(2) + '\u00a0cm wide', at: { mid: [low.strand, low.index] }, side: 'left', y: 0.66, show: ['laths'] },
      ],
      caption: 'A window on the upper ball of the snowman.',
    });
  };

  // ------------------------------------------------------------------ Formation: the snowman settling, at four steps
  figs.growth = function () {
    var keys = ['grow10', 'grow800', 'grow3200', 'grow10000'];
    if (!keys.every(function (k) { return D[k]; })) return wait('fig-growth', 'the recorded run at four steps');
    var first = on(D[keys[0]]), fu = first.views.front.fields && first.views.front.fields.u, G = D.growth, n0 = on(D[keys[0]]).facts.singular, n1 = on(D[keys[3]]).facts.singular;
    var since = G && G.steps ? G.steps.filter(function (s) { return s.singular === n1; })[0] : null, sp = function (v) { return String(v).replace(/(\d)(?=(\d{3})+$)/g, '$1\u00a0'); };
    WP.panels(host('fig-growth'), {
      alt: 'The snowman at four steps of one run with Uniform field: the pattern covers the whole surface from the first steps, and the singular sites become fewer as it settles.',
      cols: function (w) { return w < 520 ? 2 : 4; }, maxHeight: 300,
      panels: keys.map(function (k) {
        var v = on(D[k]), f = v.facts, step = +k.replace('grow', '');
        return { data: v, view: 'front', layers: { surface: L.surface, pattern: L.field('u'), lattice: L.latticeOnField, singular: L.singular },
          title: 'step ' + sp(step), facts: [[f.sites, 'sites'], [f.singular, 'singular']] };
      }),
      states: [
        { name: 'pattern', show: ['surface', 'pattern'], note: 'With Uniform field the pattern covers the whole surface from the start. The steps let it settle.' },
        { name: 'lattice', show: ['surface', 'pattern', 'lattice', 'singular'], note: 'Model reads the lattice from the pattern: a site at every spot, and an edge between two spots that are neighbours. As the pattern settles, the singular sites become fewer: ' + n0 + ' at step 10, ' + n1 + ' at step 10\u00a0000.' },
      ],
      key: fu ? { stops: fu.key, from: 'low', to: 'high', text: 'the pattern u' } : null,
      caption: 'One recorded run, drawn in the colours the app shows the pattern in.',
    });
  };

  // ------------------------------------------------------------------ Formation: where a seed dies, is pinned, or grows
  /** The map of the two pattern parameters, from the app's own front speed (data/model-figures.js · frontmap). Drawn in screen pixels and drawn again
   *  when its width changes, so that its letters keep their size. A pointer or a finger on the map reads the place under it. */
  function frontMap(el, M) {
    var svgEl = WP.svgEl, htmlEl = WP.htmlEl, f2 = function (v) { return (Math.round(v * 100) / 100).toString(); };
    el.classList.add('wp-fig', 'wp-chart'); el.textContent = '';
    var stage = htmlEl('div', 'wp-chart-stage', el), read = htmlEl('p', 'wp-chart-read', el), lastW = -1;
    var minus = function (v, n) { return v.toFixed(n).replace('-', '\u2212'); };
    var stateAt = function (r, b) {
      var t = (b - M.b[0]) / (M.b[1] - M.b[0]) * (M.nb - 1), j = Math.max(0, Math.min(M.nb - 2, Math.floor(t))), w = t - j;
      var die = M.die[j] + w * (M.die[j + 1] - M.die[j]), grow = M.grow[j] + w * (M.grow[j + 1] - M.grow[j]);
      if (r < die) return { state: 'dies' }; if (r < grow) return { state: 'pinned' };
      // above the growth edge: the speed at this distance from the edge, between the two nearest rows and columns of the app's own values
      var G = M.byEdge, xs = G.xs, x = Math.max(0, r - grow), i0 = 0; while (i0 < xs.length - 2 && xs[i0 + 1] < x) i0++;
      var fy = Math.max(0, Math.min(1, (x - xs[i0]) / (xs[i0 + 1] - xs[i0]))), tb = (b - M.b[0]) / (M.b[1] - M.b[0]) * (G.nb - 1), j0 = Math.max(0, Math.min(G.nb - 2, Math.floor(tb))), fx = tb - j0;
      var q = function (i, jj) { return G.v[i * G.nb + jj]; };
      return { state: 'advance', v: (1 - fy) * ((1 - fx) * q(i0, j0) + fx * q(i0, j0 + 1)) + fy * ((1 - fx) * q(i0 + 1, j0) + fx * q(i0 + 1, j0 + 1)) };
    };
    var say = function (r, b) {
      var st = stateAt(r, b), what = st.state === 'dies' ? 'the seed dies' : st.state === 'pinned' ? 'pinned: the patch stays, and does not grow' : 'the front advances ' + st.v.toFixed(2) + ' a per 100 steps';
      read.textContent = 'r ' + minus(r, 3) + ' \u00b7 b ' + b.toFixed(2) + ' \u00b7 ' + what + (+r.toFixed(3) > 0 ? ' \u00b7 r > 0: patterns nucleate everywhere' : '');
    };
    var draw = function () {
      var W = stage.clientWidth; if (!W || W === lastW) return; lastW = W; stage.textContent = '';
      var narrow = W < 460, mL = 54, mR = narrow ? 30 : 34, mT = 12, mB = 43, pw = W - mL - mR, ph = Math.round(Math.max(190, Math.min(330, pw * 0.6))), H = ph + mT + mB;
      var X = function (b) { return mL + (b - M.b[0]) / (M.b[1] - M.b[0]) * pw; }, Y = function (r) { return mT + (M.r[1] - r) / (M.r[1] - M.r[0]) * ph; };
      var bs = []; for (var j = 0; j < M.nb; j++) bs.push(M.b[0] + (M.b[1] - M.b[0]) * j / (M.nb - 1));
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'A map of the two pattern parameters r and b. Below the lower edge a seed dies. Between the two edges it is pinned. Above the upper edge the front advances, faster towards the top. Model\u2019s setting lies in the part where the front advances.' }, stage);
      var defs = svgEl('defs', null, svg), pid = 'wph' + Math.random().toString(36).slice(2, 8), pat = svgEl('pattern', { id: pid, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 7, class: 'wp-chart-hatch' }, pat);
      var cid = pid + 'c'; svgEl('rect', { x: mL, y: mT, width: pw, height: ph }, svgEl('clipPath', { id: cid }, defs));
      var g = svgEl('g', { 'clip-path': 'url(#' + cid + ')' }, svg);
      var clampR = function (r) { return Math.max(M.r[0], Math.min(M.r[1], r)); };
      var line = function (rs) { var d = '', pen = false; for (var j = 0; j < M.nb; j++) { if (rs[j] == null) { pen = false; continue; } d += (pen ? 'L' : 'M') + f2(X(bs[j])) + ' ' + f2(Y(rs[j])); pen = true; } return d; };
      // between a lower curve and an upper one (null: the top of the map), over the whole width
      var band = function (lo, hi) { var d = '', j; for (j = 0; j < M.nb; j++) d += (j ? 'L' : 'M') + f2(X(bs[j])) + ' ' + f2(Y(clampR(lo[j] == null ? M.r[1] : lo[j]))); for (j = M.nb - 1; j >= 0; j--) d += 'L' + f2(X(bs[j])) + ' ' + f2(Y(clampR(hi && hi[j] != null ? hi[j] : M.r[1]))); return d + 'Z'; };
      var floor = bs.map(function () { return M.r[0]; });
      svgEl('rect', { x: mL, y: mT, width: pw, height: ph, class: 'wp-chart-ground' }, g);
      svgEl('path', { d: band(floor, M.die), class: 'wp-chart-dies' }, g);
      svgEl('path', { d: band(floor, M.die), fill: 'url(#' + pid + ')' }, g);
      svgEl('path', { d: band(M.die, M.grow), class: 'wp-chart-pinned' }, g);
      var curves = [M.grow].concat(M.levels.map(function (l) { return l.r; }));
      for (var k = 0; k < curves.length; k++) svgEl('path', { d: band(curves[k], curves[k + 1] || null), class: 'wp-chart-adv', style: 'fill-opacity:' + (0.14 + 0.66 * k / (curves.length - 1)).toFixed(2) }, g);
      for (k = 0; k < M.levels.length; k++) svgEl('path', { d: line(M.levels[k].r), class: 'wp-chart-level' }, g);
      svgEl('path', { d: line(M.die), class: 'wp-chart-edge' }, g); svgEl('path', { d: line(M.grow), class: 'wp-chart-edge' }, g);
      svgEl('path', { d: 'M' + mL + ' ' + f2(Y(0)) + 'H' + (mL + pw), class: 'wp-chart-zero' }, g);
      svgEl('rect', { x: mL, y: mT, width: pw, height: ph, class: 'wp-chart-frame' }, svg);
      // the axes, in the words of the two sliders
      var ax = svgEl('g', { class: 'wp-chart-axis' }, svg), t;
      for (var b = M.b[0]; b <= M.b[1] + 1e-9; b += 0.5) { svgEl('path', { d: 'M' + f2(X(b)) + ' ' + (mT + ph) + 'v4' }, ax); t = svgEl('text', { x: f2(X(b)), y: mT + ph + 20, 'text-anchor': 'middle' }, ax); t.textContent = b.toFixed(1); }
      for (var r = M.r[1]; r >= M.r[0] - 1e-9; r -= 0.1) { svgEl('path', { d: 'M' + mL + ' ' + f2(Y(r)) + 'h-4' }, ax); t = svgEl('text', { x: mL - 7, y: f2(Y(r)), 'text-anchor': 'end', dy: '.35em' }, ax); t.textContent = minus(Math.abs(r) < 1e-9 ? 0 : r, 1); }
      t = svgEl('text', { x: mL + pw / 2, y: H - 5, 'text-anchor': 'middle', class: 'name' }, ax); t.textContent = 'b (quadratic)';
      t = svgEl('text', { x: 8, y: mT + ph / 2, 'text-anchor': 'middle', dy: '.35em', class: 'name' }, ax); t.textContent = 'r';
      // the names of the three parts, on the map
      var lab = svgEl('g', { class: 'wp-chart-label' }, svg), put = function (text, b0, r0, anchor, cls) { var e = svgEl('text', { x: f2(X(b0)), y: f2(Y(r0)), 'text-anchor': anchor || 'start', dy: '.35em', class: cls || '' }, lab); e.textContent = text; return e; };
      put('the seed dies', 0.62, -0.3, 'start', 'on-ground');
      put('pinned', 1.975, narrow ? -0.425 : -0.45, 'end', 'on-ground');
      put('the front advances', narrow ? 1.02 : 1.12, -0.035, 'start', 'on-fill');
      put('r > 0 \u00b7 patterns nucleate everywhere', 0.53, 0.062, 'start', 'on-fill small');      // the words of the app's own map
      // the lines of equal speed, each named outside the map where it leaves on the right: a name inside would sit in a band, not on its line
      var out = svgEl('g', { class: 'wp-chart-axis' }, svg);
      for (k = 0; k < M.levels.length; k++) { var rs = M.levels[k].r, re = rs[M.nb - 1]; if (re == null || re > M.r[1] || re < M.r[0]) continue; svgEl('path', { d: 'M' + (mL + pw) + ' ' + f2(Y(re)) + 'h4' }, out); t = svgEl('text', { x: mL + pw + 7, y: f2(Y(re)), 'text-anchor': 'start', dy: '.35em' }, out); t.textContent = String(M.levels[k].v); }
      // Model's own setting
      var mk = svgEl('g', { class: 'wp-chart-at' }, svg), ax0 = X(M.at.b), ay0 = Y(M.at.r);
      svgEl('circle', { cx: f2(ax0), cy: f2(ay0), r: 5.5 }, mk);
      var tx = svgEl('text', { x: f2(ax0 - 10), y: f2(ay0 + 1), 'text-anchor': 'end', dy: '.35em' }, mk); tx.textContent = narrow ? 'Model' : 'Model\u2019s setting';
      // a pointer or a finger reads the place under it
      var cross = svgEl('g', { class: 'wp-chart-cross', style: 'display:none' }, svg), cv = svgEl('path', null, cross), cdot = svgEl('circle', { r: 3.5 }, cross);
      var hit = svgEl('rect', { x: mL, y: mT, width: pw, height: ph, fill: 'transparent', style: 'cursor:crosshair; touch-action: pan-y' }, svg);
      var move = function (ev) {
        var box = svg.getBoundingClientRect(), px = Math.max(mL, Math.min(mL + pw, ev.clientX - box.left)), py = Math.max(mT, Math.min(mT + ph, ev.clientY - box.top));
        var bb = M.b[0] + (px - mL) / pw * (M.b[1] - M.b[0]), rr = M.r[1] - (py - mT) / ph * (M.r[1] - M.r[0]);
        cross.style.display = ''; cv.setAttribute('d', 'M' + f2(px) + ' ' + mT + 'V' + (mT + ph) + 'M' + mL + ' ' + f2(py) + 'H' + (mL + pw)); cdot.setAttribute('cx', f2(px)); cdot.setAttribute('cy', f2(py));
        say(rr, bb);
      };
      hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
      hit.addEventListener('pointerleave', function () { cross.style.display = 'none'; say(M.at.r, M.at.b); });
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(stage); window.addEventListener('resize', draw); draw();
    say(M.at.r, M.at.b);
    htmlEl('p', 'wp-fig-cap', el, 'The lines 0.5 to 2 say how far a straight front on a flat sheet advances in 100 steps, in edges a, at the time step Model opens with (dt ' + M.dt + '). They are the app\u2019s own values. In one recorded run of the snowman with Local centre the front averaged about 0.3. With Uniform field the pattern starts everywhere, so no front has to cross the surface.');
  }
  figs.map = function () {
    if (!D.frontmap) return wait('fig-map', 'the map of the two pattern parameters');
    frontMap(host('fig-map'), D.frontmap);
  };

  WP.modelFigures = figs;
  var run = function () { for (var k in figs) { if (!host('fig-' + k)) continue;          // a page draws only the figures it has a place for
      try { figs[k](); } catch (err) { console.error('figure ' + k + ':', err); wait('fig-' + k, String(err && err.message || err)); } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
