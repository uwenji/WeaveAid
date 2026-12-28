/* Weave, the method pages: the figure kit.

   A figure of these pages follows one standard (agreed 26 Dec 2026):
     · it is drawn from the app's own example files (pages/data/*.js, made by tools/make_page_data.mjs),
       in the app's colours, and follows the app's light or dark;
     · it starts complete; Play steps through it, nothing runs by itself;
     · its labels stand beside the drawing, in the app's words;
     · a sketch says "sketch".

   WeavePages.scene(data, view)     an example seen from one of its prepared directions
   WeavePages.lathLine(scene, s)    the centre line of a strand, sampled (tools/make_page_data.mjs uses the same line)
   WeavePages.layers                surface · lattice · laths · singular: each draws one <g> of a scene
   WeavePages.figure(host, spec)    a figure with its states, labels and step player
   WeavePages.panels(host, spec)    several small drawings side by side at one scale, each with its numbers beneath
   WeavePages.variant(base, v)      another lattice on the surface of an example (the surface's view is shared)
   WeavePages.flat(spec)            a flat piece of lattice as data, for a drawing that is not on an example

   Plain script, no modules and no fetch: the pages also open from a folder. */
(function () {
  'use strict';
  const WP = (window.WeavePages = window.WeavePages || {});
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (name, attrs, parent) => { const e = document.createElementNS(NS, name); if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  const htmlEl = (name, cls, parent, text) => { const e = document.createElement(name); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const f1 = (v) => (Math.round(v * 10) / 10).toString();
  WP.svgEl = svgEl; WP.htmlEl = htmlEl;
  let uid = 0;
  const FACE = 0.03;                                                         // how far a normal must face the eye to count as turned to it (the same in tools/make_page_data.mjs)

  // ------------------------------------------------------------------ a scene: the example in one view
  /** view coordinates: x to the right, y up, z towards the eye, in model units. The drawing flips y. */
  WP.scene = function (data, viewName) {
    const view = data.views[viewName || 'front'], R = view.R, V = data.V, N = data.N, E = data.E;
    const rot = (x, y, z) => [x * R[0][0] + y * R[0][1] + z * R[0][2], x * R[1][0] + y * R[1][1] + z * R[1][2], x * R[2][0] + y * R[2][1] + z * R[2][2]];
    const site = (i) => rot(V[3 * i], V[3 * i + 1], V[3 * i + 2]);
    const siteN = (i) => rot(N[3 * i], N[3 * i + 1], N[3 * i + 2]);
    const knot = (e) => {                                                  // a knot: the middle of a lattice edge, and the normal there
      const a = E[2 * e], b = E[2 * e + 1], pa = site(a), pb = site(b), na = siteN(a), nb = siteN(b);
      const n = [na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]], l = Math.hypot(n[0], n[1], n[2]) || 1;
      return { p: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], n: [n[0] / l, n[1] / l, n[2] / l] };
    };
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const loop of view.outline) for (let i = 0; i < loop.length; i += 2) { x0 = Math.min(x0, loop[i]); x1 = Math.max(x1, loop[i]); y0 = Math.min(y0, loop[i + 1]); y1 = Math.max(y1, loop[i + 1]); }
    const bit = (s, i) => !!s && s.charCodeAt(i) === 49;
    return {
      data, view, rot, site, siteN, knot, box: { x0, y0, x1, y1 },
      seenSite: (i) => bit(view.seenSites, i), seenKnot: (e) => bit(view.seenKnots, e),
      singular: (i) => data.val[i] !== 6 && !bit(data.rim, i),              // as the app counts them: not the sites on a rim
      over: (si, i) => ((data.strands[si].over0 ^ (i & 1)) === 1),
    };
  };

  /** The centre line of a strand with its normal, in view coordinates: SUB samples from one knot to the next,
   *  on a Catmull-Rom curve through the knots, as Model draws a lath, and then laid on the surface. Sample i·SUB is knot i. */
  WP.LATH_SUB = 8;
  WP.lathLine = function (sc, s) {
    const SUB = WP.LATH_SUB, K = s.knots.length, closed = s.closed, nodes = s.knots.map(sc.knot), C = [], N = [];
    const at = (i) => closed ? nodes[((i % K) + K) % K] : nodes[Math.max(0, Math.min(K - 1, i))];
    const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return [0, 1, 2].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)); };
    const nSeg = K < 2 ? 0 : closed ? K : K - 1;
    for (let j = 0; j < nSeg; j++) for (let q = 0; q < SUB; q++) {
      const t = q / SUB, a = at(j), b = at(j + 1); C.push(cr(at(j - 1).p, a.p, b.p, at(j + 2).p, t));
      const n = [0, 1, 2].map(k => a.n[k] + (b.n[k] - a.n[k]) * t), l = Math.hypot(n[0], n[1], n[2]) || 1; N.push([n[0] / l, n[1] / l, n[2] / l]);
    }
    if (nSeg && !closed) { C.push(nodes[K - 1].p); N.push(nodes[K - 1].n); }
    // the lath lies on the surface: where the data carries the line laid on it (steps of a tenth of a unit, in the model's axes), that line is taken
    // and the surface's own normal along it (steps of a hundredth), which keeps the band flat on the surface where the lattice is coarse
    const steps = (list, unit, set) => { if (!list || list.length !== 3 * C.length) return; let x = 0, y = 0, z = 0; for (let m = 0; m < C.length; m++) { x += list[3 * m]; y += list[3 * m + 1]; z += list[3 * m + 2]; set(m, sc.rot(x / unit, y / unit, z / unit)); } };
    steps(s.line, 10, (m, p) => { C[m] = p; });
    steps(s.norm, 100, (m, n) => { const l = Math.hypot(n[0], n[1], n[2]) || 1; N[m] = [n[0] / l, n[1] / l, n[2] / l]; });
    return { C, N, K, closed, SUB };
  };

  /** a window on a scene, w × h lattice edges wide and high, around a site, a knot or a point of the view; dx, dy move it, in edges */
  WP.cropBox = function (sc, c) {
    const a = sc.data.a, p = c.site != null ? sc.site(c.site) : c.knot != null ? sc.knot(c.knot).p : c.point;
    const w = (c.w || 4) * a, h = (c.h || c.w || 4) * a, x = p[0] + (c.dx || 0) * a, y = p[1] + (c.dy || 0) * a;
    return { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
  };

  /** Another lattice on the surface of an example: v carries the lattice (V, F, E, N, val, rim, facts, strands) and, per view,
   *  what is seen of it; the outline and the shading of the surface are the base's. */
  WP.variant = function (base, v) {
    const views = {};
    for (const name in base.views) views[name] = Object.assign({}, base.views[name], { seenLath: null }, (v.views || {})[name]);
    return Object.assign({}, base, { strands: [] }, v, { views: views });
  };

  /** A flat piece of lattice as data: V = [[x, y], …] in lattice edges, F = [[i, j, k], …]. Seen from above; a = `a` model units.
   *  strands (optional): [{ knots, closed, family, over0 }] as the app traces them, with knots as indices into `edges` = [[i, j], …]. */
  WP.flat = function (spec) {
    const a = spec.a || 40, n = spec.V.length, V = [], N = [], F = [], E = [], val = new Array(n).fill(0), count = new Map();
    for (const p of spec.V) { V.push(p[0] * a, p[1] * a, 0); N.push(0, 0, 1); }
    const key = (i, j) => (i < j ? i + ',' + j : j + ',' + i);
    if (spec.edges) for (const e of spec.edges) { E.push(e[0], e[1]); val[e[0]]++; val[e[1]]++; }
    for (const t of spec.F) { F.push(t[0], t[1], t[2]); for (let q = 0; q < 3; q++) { const i = t[q], j = t[(q + 1) % 3], k = key(i, j); if (!count.has(k) && !spec.edges) { E.push(Math.min(i, j), Math.max(i, j)); val[i]++; val[j]++; } count.set(k, (count.get(k) || 0) + 1); } }
    const rim = new Array(n).fill(0); for (const [k, c] of count) if (c === 1) for (const i of k.split(',')) rim[+i] = 1;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, V[3 * i]); x1 = Math.max(x1, V[3 * i]); y0 = Math.min(y0, V[3 * i + 1]); y1 = Math.max(y1, V[3 * i + 1]); }
    const m = (spec.margin == null ? 0.25 : spec.margin) * a;
    return { key: spec.key || 'flat', flat: true, a: a, cm: spec.cm || 1, V: V, F: F, N: N, E: E, val: val, rim: rim.join(''), strands: spec.strands || [], facts: spec.facts || {},
      views: { front: { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], outline: [[x0 - m, y0 - m, x1 + m, y0 - m, x1 + m, y1 + m, x0 - m, y1 + m]], seenSites: '1'.repeat(n), seenKnots: '1'.repeat(E.length / 2) } } };
  };

  // ------------------------------------------------------------------ the layers
  const L = (WP.layers = {});

  /** the surface: its outline, filled, with its shading laid over (a grey picture used as a mask, so it takes the theme's colour) */
  L.surface = function (sc, g) {
    const v = sc.view, id = 'wpm' + (++uid);
    const d = v.outline.map(loop => { let s = ''; for (let i = 0; i < loop.length; i += 2) s += (i ? 'L' : 'M') + f1(loop[i]) + ' ' + f1(-loop[i + 1]); return s + 'Z'; }).join('');
    const defs = svgEl('defs', null, g), mask = svgEl('mask', { id: id, maskUnits: 'userSpaceOnUse', x: v.shade.x, y: -v.shade.y, width: v.shade.w, height: v.shade.h, style: 'mask-type:luminance' }, defs);
    svgEl('image', { href: v.shade.png, x: v.shade.x, y: -v.shade.y, width: v.shade.w, height: v.shade.h, preserveAspectRatio: 'none' }, mask);
    const clip = svgEl('clipPath', { id: id + 'c' }, defs); svgEl('path', { d: d, 'clip-rule': 'evenodd' }, clip);     // even-odd: a hole in the outline stays a hole
    sc.clipId = id + 'c';                                                  // what lies on the surface is cut at its outline
    svgEl('path', { d: d, class: 'wp-surf', 'fill-rule': 'evenodd' }, g);
    svgEl('rect', { x: v.shade.x, y: -v.shade.y, width: v.shade.w, height: v.shade.h, class: 'wp-surf-shade', mask: 'url(#' + id + ')', 'clip-path': 'url(#' + id + 'c)' }, g);
    svgEl('path', { d: d, class: 'wp-surf-edge' }, g);
    return g;
  };

  /** the lattice: its edges and its sites, where they are seen. An edge that runs round the rim of what is seen is drawn up to the rim. */
  L.lattice = function (sc, g, opts) {
    const D = sc.data, o = opts || {}; let d = '';
    for (let e = 0; e < D.E.length / 2; e++) {
      const ia = D.E[2 * e], ib = D.E[2 * e + 1], sa = sc.seenSite(ia), sb = sc.seenSite(ib);
      if (!sa && !sb) continue;
      const a = sc.site(ia), b = sc.site(ib);
      if (sa && sb) { d += 'M' + f1(a[0]) + ' ' + f1(-a[1]) + 'L' + f1(b[0]) + ' ' + f1(-b[1]); continue; }
      const p = sa ? a : b, q = sa ? b : a, fp = sc.siteN(sa ? ia : ib)[2], fq = sc.siteN(sa ? ib : ia)[2];
      if (fq >= FACE || fp <= 0) continue;                                 // the far site is hidden behind something, not by the turn of the surface: leave the edge out
      const t = Math.max(0, Math.min(1, fp / (fp - fq)));
      d += 'M' + f1(p[0]) + ' ' + f1(-p[1]) + 'L' + f1(p[0] + (q[0] - p[0]) * t) + ' ' + f1(-(p[1] + (q[1] - p[1]) * t));
    }
    const cls = o.onField ? ' on-field' : '';                              // on the pattern's colours the lattice is drawn light
    svgEl('path', { d: d, class: 'wp-lat' + cls, 'clip-path': sc.clipId ? 'url(#' + sc.clipId + ')' : null }, g);
    if (o.sites !== false) for (let i = 0; i < D.V.length / 3; i++) {
      if (!sc.seenSite(i) || sc.singular(i)) continue;
      const p = sc.site(i); svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-site' + cls }, g);
    }
    return g;
  };
  L.latticeOnField = (sc, g) => L.lattice(sc, g, { onField: true });

  /** the singular sites: a disc in the colour of its valence, with the number, as the app draws them */
  L.singular = function (sc, g) {
    const D = sc.data;
    for (let i = 0; i < D.V.length / 3; i++) {
      if (!sc.singular(i) || !sc.seenSite(i)) continue;
      const p = sc.site(i), k = svgEl('g', { class: 'wp-sing v' + D.val[i], transform: 'translate(' + f1(p[0]) + ' ' + f1(-p[1]) + ')' }, g);
      svgEl('circle', null, k); svgEl('text', { 'text-anchor': 'middle', dy: '.35em' }, k).textContent = D.val[i];
    }
    return g;
  };

  /** the sites coloured by a number each, from the first colour of `stops` (the least) to the last (the most): values[i] for site i, a negative one is left out */
  const mixHex = (c0, c1, t) => { const h = (c, k) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16); return '#' + [0, 1, 2].map(k => Math.round(h(c0, k) + (h(c1, k) - h(c0, k)) * t).toString(16).padStart(2, '0')).join(''); };
  WP.ramp = (stops, t) => { const x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)); return mixHex(stops[i], stops[i + 1], x - i); };
  L.sitesBy = (values, stops, opts) => function (sc, g) {
    const o = opts || {}; let hi = o.max; if (hi == null) { hi = 0; for (const v of values) if (v > hi) hi = v; }
    for (let i = 0; i < sc.data.V.length / 3; i++) {
      if (!sc.seenSite(i) || values[i] < 0) continue;
      const p = sc.site(i); svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-ord', fill: WP.ramp(stops, values[i] / (hi || 1)) }, g);
    }
    for (const i of o.ring || []) { if (!sc.seenSite(i)) continue; const p = sc.site(i); svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-start' }, g); }
    return g;
  };

  /** a dot at the knots named by `which`: a string with one character per knot ('1' = marked, as data.selfAt) or a list of
   *  knot numbers. Only the knots seen from this side are drawn. */
  L.knots = (which, cls) => function (sc, g) {
    const n = sc.data.E.length / 2, set = typeof which === 'string' ? null : new Set(which || []);
    for (let e = 0; e < n; e++) {
      if (!(set ? set.has(e) : which.charCodeAt(e) === 49) || !sc.seenKnot(e)) continue;
      const p = sc.knot(e).p; svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-knot-dot' + (cls ? ' ' + cls : '') }, g);
    }
    return g;
  };

  /** The laths, as Model draws them: a band of width w·a through the knots of each strand, over or under at each knot.
   *  A band is cut into one run per knot. The runs that go under are drawn first and reach one sample under their
   *  neighbours, so the run on top covers the join. The data says for every sample of the line whether it is seen (1),
   *  turned away past the rim of what is seen (2), or hidden behind something nearer (0). A band is drawn where it is
   *  seen; where it turns away it is carried one sample on, and the outline of the surface cuts it. */
  L.laths = function (sc, g, opts) {
    const D = sc.data, o = opts || {}, w = (o.width == null ? 0.18 : o.width) * D.a, SUB = WP.LATH_SUB, H = SUB / 2;
    const inner = svgEl('g', { 'clip-path': sc.clipId ? 'url(#' + sc.clipId + ')' : null }, g), under = svgEl('g', null, inner), shadeG = o.shade ? svgEl('g', null, inner) : null, overG = svgEl('g', null, inner);
    D.strands.forEach((s, si) => {
      const line = WP.lathLine(sc, s), C = line.C, N = line.N, M = C.length, K = line.K, closed = line.closed; if (M < 2) return;
      const seenStr = sc.view.seenLath ? sc.view.seenLath[si] : null;
      const idx = (m) => closed ? ((m % M) + M) % M : m;
      const inside = (m) => closed || (m >= 0 && m < M);
      const state = (m) => !inside(m) ? 0 : seenStr ? seenStr.charCodeAt(idx(m)) - 48 : N[idx(m)][2] > FACE ? 1 : 2;
      const edge = (m) => {                                                // the two edges of the band at sample m
        const i = idx(m), p = C[i], a = C[closed ? idx(m - 1) : Math.max(0, m - 1)], b = C[closed ? idx(m + 1) : Math.min(M - 1, m + 1)], n = N[i], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let bx = t[1] * n[2] - t[2] * n[1], by = t[2] * n[0] - t[0] * n[2]; const bz = t[0] * n[1] - t[1] * n[0], l = Math.hypot(bx, by, bz) || 1; bx *= w / 2 / l; by *= w / 2 / l;
        return [p[0] + bx, p[1] + by, p[0] - bx, p[1] - by];
      };
      const fam = s.family >= 0 ? 'abc'[s.family % 3] : 'x'; let tag = '';
      const along = (pts) => { let left = '', right = ''; pts.forEach((q, n) => { left += (n ? 'L' : 'M') + f1(q[0]) + ' ' + f1(-q[1]); right = 'L' + f1(q[2]) + ' ' + f1(-q[3]) + right; }); return [left, right]; };
      // a seen stretch m0..m1 of a run: its fill may reach one sample further than its edge lines (under a neighbour)
      const draw = (m0, m1, layer, isOver, lo, hi) => {
        const line = []; for (let m = m0; m <= m1; m++) line.push(edge(m));
        const fill = line.slice();
        const before = state(m0 - 1), after = state(m1 + 1);
        if (before === 2) { const e = edge(m0 - 1); line.unshift(e); fill.unshift(e); } else if (before === 1 && m0 === lo && !isOver) fill.unshift(edge(m0 - 1));
        if (after === 2) { const e = edge(m1 + 1); line.push(e); fill.push(e); } else if (after === 1 && m1 === hi && !isOver) fill.push(edge(m1 + 1));
        if (fill.length < 2) return;
        const [fl, fr] = along(fill); svgEl('path', { d: fl + fr + 'Z', class: 'wp-lath f' + fam + tag }, layer);
        if (line.length > 1) { const [ll, lr] = along(line); svgEl('path', { d: ll + 'M' + lr.slice(1), class: 'wp-lath-edge f' + fam + tag }, layer); }
      };
      // close-ups: the lath on top throws a soft shade on the one beneath, for the width of the crossing
      const shade = (i) => {
        const c = i * SUB; for (let m = c - 1; m <= c + 1; m++) if (state(m) !== 1) return;
        // no further than the lath beneath is wide (two laths cross at about 60 degrees), and no wider than a fifth of the lath
        const mid = edge(c), reach = (m) => { const e = edge(m), a = C[idx(c)], b = C[idx(m)], f = Math.min(1, 0.56 * w / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)); return mid.map((v, k) => v + (e[k] - v) * f); };
        const [ll, lr] = along([reach(c - 1), mid, reach(c + 1)]); svgEl('path', { d: ll + 'M' + lr.slice(1), class: 'wp-lath-shade', style: 'stroke-width: min(calc(5px * var(--u)), ' + (0.2 * w).toFixed(2) + 'px)' }, shadeG);
      };
      for (let i = 0; i < K; i++) {
        const isOver = sc.over(si, i), layer = isOver ? overG : under, lo = i * SUB - H, hi = i * SUB + H;
        if (o.run) { const r = o.run(si, i, s.knots[i]); if (r == null || r === false) continue; tag = r ? ' ' + r : ''; }   // o.run(strand, index, knot): leaves a run out (null) or gives it a class
        if (isOver && shadeG) shade(i);
        let m0 = null;
        for (let m = lo; m <= hi + 1; m++) {
          const on = m <= hi && state(m) === 1;
          if (on && m0 === null) m0 = m;
          if (!on && m0 !== null) { draw(m0, m - 1, layer, isOver, lo, hi); m0 = null; }
        }
      }
    });
    return g;
  };


  /** the pattern on the surface, as a picture made for this view (tools/make_page_data.mjs): the surface layer is drawn first, its outline cuts the picture */
  L.field = (name) => function (sc, g) {
    const f = (sc.view.fields || {})[name]; if (!f) return g;
    svgEl('image', { href: f.png, x: f.x, y: -f.y, width: f.w, height: f.h, preserveAspectRatio: 'none', class: 'wp-field', 'clip-path': sc.clipId ? 'url(#' + sc.clipId + ')' : null }, g);
    if (sc.view.outline) svgEl('path', { d: sc.view.outline.map(loop => { let s = ''; for (let i = 0; i < loop.length; i += 2) s += (i ? 'L' : 'M') + f1(loop[i]) + ' ' + f1(-loop[i + 1]); return s + 'Z'; }).join(''), class: 'wp-surf-edge' }, g);
    return g;
  };

  /** marks on the lattice: edges = [[i, j], …] drawn strong, sites = [i, …] ringed, arrows = [[from, to], …]. cls: 'now' (what an edit touches) · 'was' (what it took away) */
  L.mark = (o) => function (sc, g) {
    let d = ''; for (const e of o.edges || []) { if (!sc.seenSite(e[0]) && !sc.seenSite(e[1])) continue; const a = sc.site(e[0]), b = sc.site(e[1]); d += 'M' + f1(a[0]) + ' ' + f1(-a[1]) + 'L' + f1(b[0]) + ' ' + f1(-b[1]); }
    if (d) svgEl('path', { d: d, class: 'wp-mark-e ' + (o.cls || 'now'), 'clip-path': sc.clipId ? 'url(#' + sc.clipId + ')' : null }, g);
    for (const i of o.sites || []) { if (!sc.seenSite(i)) continue; const p = sc.site(i); svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-mark-s ' + (o.cls || 'now') }, g); }
    for (const e of o.arrows || []) {                                      // from a site to the site it steps on to, as the app draws a move; the path is set when the drawing is sized
      if (!sc.seenSite(e[0]) || !sc.seenSite(e[1])) continue; const a = sc.site(e[0]), b = sc.site(e[1]);
      svgEl('path', { class: 'wp-mark-a', 'data-ab': [f1(a[0]), f1(-a[1]), f1(b[0]), f1(-b[1])].join(' ') }, g);
    }
    return g;
  };
  /** the path of an arrow from a disc to a ring, for one screen pixel = u model units */
  const arrowPath = (ab, u, narrow) => {
    const q = ab.split(' ').map(Number), dx = q[2] - q[0], dy = q[3] - q[1], l = Math.hypot(dx, dy) || 1, ex = dx / l, ey = dy / l;
    const r0 = ((narrow ? R_DISC_NARROW : R_DISC) + 2.5) * u, r1 = (R_RING + 2) * u, h = 6.5 * u, c = Math.cos(0.5), sn = Math.sin(0.5);
    const x0 = q[0] + ex * r0, y0 = q[1] + ey * r0, x1 = q[2] - ex * r1, y1 = q[3] - ey * r1;
    const w = (rx, ry) => 'M' + (x1 - h * rx).toFixed(2) + ' ' + (y1 - h * ry).toFixed(2) + 'L' + x1.toFixed(2) + ' ' + y1.toFixed(2);
    return 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + 'L' + x1.toFixed(2) + ' ' + y1.toFixed(2) + w(ex * c - ey * sn, ex * sn + ey * c) + w(ex * c + ey * sn, -ex * sn + ey * c);
  };

  /** a measure beside the drawing: an upright line with a tick at each end and its text. from, to: heights in the box (0 = top, 1 = foot);
   *  out: how far outside the box it stands, in lattice edges; side 'left' | 'right' */
  L.measure = (o) => function (sc, g) {
    const b = sc.box, a = sc.data.a, left = o.side !== 'right', x = left ? b.x0 - (o.out == null ? 0.6 : o.out) * a : b.x1 + (o.out == null ? 0.6 : o.out) * a;
    const y0 = -b.y1 + (o.from || 0) * (b.y1 - b.y0), y1 = -b.y1 + (o.to == null ? 1 : o.to) * (b.y1 - b.y0), t = 0.16 * a;
    svgEl('path', { d: 'M' + f1(x) + ' ' + f1(y0) + 'L' + f1(x) + ' ' + f1(y1) + 'M' + f1(x - t) + ' ' + f1(y0) + 'L' + f1(x + t) + ' ' + f1(y0) + 'M' + f1(x - t) + ' ' + f1(y1) + 'L' + f1(x + t) + ' ' + f1(y1), class: 'wp-measure' }, g);
    svgEl('text', { x: f1(x + (left ? -1 : 1) * 0.3 * a), y: f1((y0 + y1) / 2), 'text-anchor': left ? 'end' : 'start', dy: '.35em', class: 'wp-measure-t' }, g).textContent = o.text;
    return g;
  };

  /** a frame on the whole view, where a close-up looks: the same window as its crop */
  L.window = (crop) => function (sc, g) {
    const b = WP.cropBox(sc, crop);
    svgEl('rect', { x: f1(b.x0), y: f1(-b.y1), width: f1(b.x1 - b.x0), height: f1(b.y1 - b.y0), class: 'wp-window' }, g);
    return g;
  };

  // ------------------------------------------------------------------ one drawing
  /** spec: { data, view, layers: { name: (scene, g) => … }, box: a crop (see cropBox), margin: { l, r, t, b } room around the box in lattice edges }
   *  The layers are drawn once, in their order (the surface first: it gives the outline that cuts the others). */
  const R_SITE = 2.1, R_DISC = 8.2, R_DISC_NARROW = 6.2, R_DOT = 2.4, R_RING = 6.5, NARROW = 500, FS = 13, FS_SUB = 12;
  function drawing(stage, spec) {
    const sc = WP.scene(spec.data, spec.view);
    if (spec.box) { sc.box = WP.cropBox(sc, spec.box); sc.cropped = true; }
    const m = spec.margin || {}, a = sc.data.a || 0, b = sc.box;
    const fitBox = { x0: b.x0 - (m.l || 0) * a, x1: b.x1 + (m.r || 0) * a, y0: b.y0 - (m.b || 0) * a, y1: b.y1 + (m.t || 0) * a };
    const svg = svgEl('svg', { role: 'img', 'aria-label': spec.alt || String(spec.caption || '').split('**').join('') || spec.title || '' }, stage);
    let root = svg, clipRect = null, frame = null;
    if (sc.cropped) { const id = 'wpx' + (++uid); clipRect = svgEl('rect', null, svgEl('clipPath', { id: id }, svgEl('defs', null, svg))); root = svgEl('g', { 'clip-path': 'url(#' + id + ')' }, svg); }
    const groups = {};
    for (const name in spec.layers) { groups[name] = svgEl('g', { class: 'wp-layer', 'data-layer': name }, root); spec.layers[name](sc, groups[name]); }
    if (sc.cropped) frame = svgEl('rect', { class: 'wp-crop' }, svg);
    const rr = (sel, px, u) => svg.querySelectorAll(sel).forEach(c => c.setAttribute('r', (px * u).toFixed(2)));          // radii as attributes: they hold where the style sheet does not reach
    /** k screen pixels to a model unit; the drawing takes W × Hpx pixels. yTop: the top of the picture in drawing coordinates (left out: the box stands in the middle) */
    const size = (k, W, Hpx, narrow, yTop) => {
      const u = 1 / k, cx = (fitBox.x0 + fitBox.x1) / 2, top = yTop == null ? -(fitBox.y0 + fitBox.y1) / 2 - Hpx * u / 2 : yTop;
      svg.setAttribute('viewBox', [f1(cx - W * u / 2), f1(top), f1(W * u), f1(Hpx * u)].join(' '));
      svg.style.height = Hpx + 'px'; svg.style.setProperty('--u', u.toFixed(4)); svg.classList.toggle('wp-narrow', !!narrow);
      rr('circle.wp-site', R_SITE, u); rr('.wp-sing circle', narrow ? R_DISC_NARROW : R_DISC, u); rr('circle.wp-leader-dot', R_DOT, u); rr('circle.wp-mark-s', R_RING, u); rr('circle.wp-knot-dot', narrow ? 1.5 : 1.9, u); rr('circle.wp-ord', narrow ? 3.4 : 4.4, u); rr('circle.wp-start', narrow ? 6.5 : 8, u);
      svg.querySelectorAll('path.wp-mark-a').forEach(a => a.setAttribute('d', arrowPath(a.getAttribute('data-ab'), u, narrow)));
      for (const r of [clipRect, frame]) if (r) { r.setAttribute('x', f1(b.x0)); r.setAttribute('y', f1(-b.y1)); r.setAttribute('width', f1(b.x1 - b.x0)); r.setAttribute('height', f1(b.y1 - b.y0)); r.setAttribute('rx', (5 * u).toFixed(2)); }
      return u;
    };
    return { sc: sc, svg: svg, groups: groups, box: fitBox, size: size };
  }

  // ------------------------------------------------------------------ the states of a figure and their step player
  /** states: [{ name, show: [layer names], dim: [layer names], note }]; the last one is the complete figure, and the figure opens on it
   *  unless open names another state.
   *  apply(state) shows it. Returns { show(i, say), cur() }; with fewer than two states nothing is built. */
  const PLAY = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 1.4v9.2l7.6-4.6z"/></svg>', PAUSE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 1.6h2.6v8.8H2.4zM7 1.6h2.6v8.8H7z"/></svg>';
  function player(host, states, apply, pace, open) {
    const at = states.findIndex(st => st.name === open);
    let cur = at >= 0 ? at : states.length - 1, timer = null;
    const bar = htmlEl('div', 'wp-fig-bar', host);
    const play = htmlEl('button', 'wp-fig-play', bar); play.type = 'button';
    const steps = htmlEl('div', 'wp-fig-steps', bar); steps.setAttribute('role', 'group'); steps.setAttribute('aria-label', 'The states of the figure');
    const notes = htmlEl('div', 'wp-fig-notes', host), said = htmlEl('span', 'wp-sr', host); said.setAttribute('aria-live', 'polite');
    const noteEls = states.map(st => htmlEl('p', 'wp-fig-note', notes, st.note || ''));      // all in one place: the longest sets the height, so nothing below moves
    const tabs = states.map((st, i) => { const t = htmlEl('button', 'wp-fig-step', steps); t.type = 'button'; htmlEl('span', 'n', t, String(i + 1)); htmlEl('span', 't', t, st.name); t.addEventListener('click', () => { stop(); show(i, true); }); return t; });
    function show(i, say) {
      cur = i; const st = states[i];
      apply(st);
      tabs.forEach((t, k) => { t.classList.toggle('on', k === i); t.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
      noteEls.forEach((n, k) => { n.classList.toggle('on', k === i); n.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      if (say) said.textContent = st.name + '. ' + (st.note || '');
      host.dataset.state = st.name;
    }
    const stay = (st) => pace || Math.min(6500, 1700 + 150 * (st.note || '').split(/\s+/).length);
    function stop() { if (timer) { clearTimeout(timer); timer = null; } play.classList.remove('on'); play.innerHTML = PLAY; play.setAttribute('aria-label', 'Play: step through the figure'); play.title = 'Play: step through the figure'; }
    function run() {
      play.classList.add('on'); play.innerHTML = PAUSE; play.setAttribute('aria-label', 'Pause'); play.title = 'Pause';
      const next = (i) => { show(i, true); if (i >= states.length - 1) { timer = setTimeout(stop, 400); return; } timer = setTimeout(() => next(i + 1), stay(states[i])); };
      next(cur >= states.length - 1 ? 0 : cur + 1);                        // from the start, or on from where it was paused
    }
    play.addEventListener('click', () => (timer ? stop() : run()));
    if (states.length < 2) { bar.remove(); notes.remove(); said.remove(); }
    stop(); show(cur);
    return { show: show, cur: () => cur };
  }
  WP.player = player;                                                        // for a figure that draws itself and wants the same row of states
  const layerState = (groups, st) => { for (const name in groups) { groups[name].classList.toggle('off', st.show.indexOf(name) < 0); groups[name].classList.toggle('dim', !!st.dim && st.dim.indexOf(name) >= 0); } };
  /** a key for colours that run from one end to the other: spec.key = { stops: [colours], from, to, text } */
  const keyOf = (host, spec) => {
    const k = spec.key; if (!k) return;
    const el = htmlEl('div', 'wp-key', host); if (k.text) htmlEl('span', 'wp-key-t', el, k.text);
    htmlEl('span', 'wp-key-e', el, k.from || 'low'); htmlEl('span', 'wp-key-bar', el).style.background = 'linear-gradient(90deg, ' + k.stops.join(', ') + ')'; htmlEl('span', 'wp-key-e', el, k.to || 'high');
  };
  // a caption; what stands between two ** is the one sentence the figure is there for, set in the text colour
  const captionOf = (host, spec) => { if (spec.caption || spec.sketch) { const c = htmlEl('p', 'wp-fig-cap', host); if (spec.sketch) htmlEl('span', 'wp-sketch', c, 'sketch'); String(spec.caption || '').split('**').forEach((part, i) => { if (!part) return; if (i % 2) htmlEl('b', 'wp-fig-lead', c, part); else c.appendChild(document.createTextNode(part)); }); } };

  // ------------------------------------------------------------------ a figure
  /** spec: {
   *    data, view, layers, box, margin                         one drawing (see above)
   *    states: [{ name, show: ['surface', …], dim: ['lattice'], note }]   the last one is the complete figure: the page opens on it
   *    labels: [{ text, short (on a narrow figure), sub (a line or lines; left out on a narrow figure),
   *               at: {site} | {knot} | {mid: [strand, knot]} | {point: [x, y]} | {box: [fx, fy]}     what it names; box: a place in the drawing, 0 0 = top left, 1 1 = bottom right
   *               mark: true (draws the edge of the knot), side: 'left' | 'right',
   *               y: where the text stands, 0 = the top of the drawing, 1 = its foot, show: [state names] }]
   *    labelPx, labelPxNarrow: the room for the labels on each side, in screen pixels
   *    maxHeight: the most the drawing may take, in screen pixels (a number, or a function of nothing)
   *    pace: milliseconds a state stays during Play (left out: by the length of its note)
   *    caption: text, sketch: true (marks the figure as a sketch), alt }
   *  The drawing takes the width it is given; the labels keep their size on screen and stand in a column beside it. */
  WP.figure = function (host, spec) {
    host.classList.add('wp-fig'); host.textContent = '';
    const stage = htmlEl('div', 'wp-fig-stage', host), D = drawing(stage, spec), sc = D.sc, svg = D.svg, groups = D.groups;
    const b = D.box, bw = b.x1 - b.x0, bh = b.y1 - b.y0, PAD = 10, GAP = 14;
    // the labels: a text beside the drawing and a thin line to the thing it names
    const labelG = svgEl('g', { class: 'wp-labels' }, svg), labels = [];
    for (const lb of spec.labels || []) {
      let p = null;
      if (lb.at.site != null) p = sc.site(lb.at.site);
      else if (lb.at.knot != null) p = sc.knot(lb.at.knot).p;
      else if (lb.at.mid) { const st = sc.data.strands[lb.at.mid[0]], K = st.knots.length, q0 = sc.knot(st.knots[lb.at.mid[1] % K]).p, q1 = sc.knot(st.knots[(lb.at.mid[1] + 1) % K]).p; p = [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2]; }   // on a lath, half way between two of its knots
      else if (lb.at.point) p = lb.at.point;
      else if (lb.at.box) p = [b.x0 + lb.at.box[0] * bw, b.y1 - lb.at.box[1] * bh];
      if (!p) continue;
      const g = svgEl('g', { class: 'wp-label' }, labelG), right = lb.side !== 'left', subs = [].concat(lb.sub || []);
      if (lb.mark && lb.at.knot != null) { const q0 = sc.site(sc.data.E[2 * lb.at.knot]), q1 = sc.site(sc.data.E[2 * lb.at.knot + 1]); svgEl('path', { d: 'M' + f1(q0[0]) + ' ' + f1(-q0[1]) + 'L' + f1(q1[0]) + ' ' + f1(-q1[1]), class: 'wp-mark' }, g); }
      const leader = svgEl('path', { class: 'wp-leader' }, g), disc = lb.at.site != null && sc.singular(lb.at.site);   // a singular site has its disc: the line stops at its rim
      if (!disc) svgEl('circle', { cx: f1(p[0]), cy: f1(-p[1]), class: 'wp-leader-dot' }, g);
      const t = svgEl('text', { 'text-anchor': right ? 'start' : 'end' }, g), main = svgEl('tspan', { class: 'wp-label-t', dy: '.35em' }, t);
      for (const line of subs) svgEl('tspan', { class: 'wp-label-s', dy: '1.3em' }, t).textContent = line;
      labels.push({ lb, g, t, main, leader, p, right, disc, nSub: subs.length, show: lb.show, sy: 0 });
    }
    const together = (A, B) => !A.show || !B.show || A.show.some(n => B.show.indexOf(n) >= 0);    // two labels that are on screen in one state
    function place(u, narrow) {
      const top = -b.y1, foot = -b.y0, half = FS * 0.62 * u;
      for (const l of labels) { l.main.textContent = narrow && l.lb.short ? l.lb.short : l.lb.text; l.below = half + (narrow ? 0 : l.nSub * FS_SUB * 1.3 * u); l.sy = top + (l.lb.y == null ? 0.5 : l.lb.y) * (foot - top); }
      for (const side of [true, false]) {                                  // labels of one side keep clear of each other
        const col = labels.filter(l => l.right === side).sort((p, q) => p.sy - q.sy);
        for (let j = 1; j < col.length; j++) for (let i = 0; i < j; i++) if (together(col[i], col[j])) col[j].sy = Math.max(col[j].sy, col[i].sy + col[i].below + half + 4 * u);
        for (let j = col.length - 1; j >= 0; j--) {                        // and inside the height of the drawing
          col[j].sy = Math.min(col[j].sy, foot - col[j].below);
          for (let i = j + 1; i < col.length; i++) if (together(col[i], col[j])) col[j].sy = Math.min(col[j].sy, col[i].sy - half - 4 * u - col[j].below);
          col[j].sy = Math.max(col[j].sy, top + half);
        }
      }
      const rDisc = (narrow ? R_DISC_NARROW : R_DISC) + 0.9;
      for (const l of labels) {
        const x = l.right ? b.x1 + GAP * u : b.x0 - GAP * u; l.t.setAttribute('x', f1(x)); l.t.setAttribute('y', f1(l.sy)); for (const ts of l.t.querySelectorAll('tspan')) ts.setAttribute('x', f1(x));
        const x0 = x + (l.right ? -4 : 4) * u, dx = l.p[0] - x0, dy = -l.p[1] - l.sy, len = Math.hypot(dx, dy) || 1, cut = l.disc ? Math.min(1, rDisc * u / len) : 0;
        l.leader.setAttribute('d', 'M' + f1(x0) + ' ' + f1(l.sy) + 'L' + f1(l.p[0] - dx * cut) + ' ' + f1(-l.p[1] - dy * cut));
      }
    }
    // the size: as large as the width and the height allow; --u is one screen pixel in model units, so lines and letters keep their size
    let lastW = -1, lastH = -1;
    const fit = (force) => {
      const W = stage.clientWidth, maxH = (typeof spec.maxHeight === 'function' ? spec.maxHeight() : spec.maxHeight) || 560; if (!W) return;
      if (force !== true && W === lastW && Math.abs(maxH - lastH) < 120) return;   // a phone's address bar comes and goes: the figure keeps its size
      lastW = W; lastH = maxH;
      const narrow = W < NARROW, room = labels.length ? (narrow ? (spec.labelPxNarrow == null ? 92 : spec.labelPxNarrow) : (spec.labelPx == null ? 112 : spec.labelPx)) : 0;
      const k = Math.max(0.25, Math.min((W - 2 * room - 4) / bw, (maxH - 2 * PAD) / bh)), u = 1 / k, Hpx = Math.round(bh * k + 2 * PAD);
      D.size(k, W, Hpx, narrow, -b.y1 - PAD * u);
      place(u, narrow);
    };
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(stage); window.addEventListener('resize', () => fit()); fit(true);

    const states = spec.states || [{ name: 'all', show: Object.keys(spec.layers) }];
    const P = player(host, states, (st) => { layerState(groups, st); labels.forEach(l => l.g.classList.toggle('off', !!l.show && l.show.indexOf(st.name) < 0)); }, spec.pace, spec.open);
    keyOf(host, spec); captionOf(host, spec);
    return { scene: sc, show: P.show, svg, states, refit: () => fit(true) };
  };

  // ------------------------------------------------------------------ panels
  /** A picture of the app's own screen with numbered places, and the names of the places beneath it.
   *  spec: { pic: { w, h, light, dark }     the picture, w × h in the pixels of the screen it was taken from, as two addresses (light, dark)
   *          marks: [{ box: [x, y, w, h], name, what, at }]   a place: its box in those pixels. at: where its number sits on the box,
   *                                          'tl' (default) 'tr' 'bl' 'br' or 't' 'b' 'l' 'r' for the middle of a side; shift: [x, y] moves the number off that point, in its own size
   *          cols, alt, caption }            cols(width) → how many columns the names take */
  WP.shot = function (host, spec) {
    host.classList.add('wp-fig', 'wp-shot'); host.textContent = '';
    const P = spec.pic, pic = htmlEl('div', 'wp-shot-pic', host); pic.style.aspectRatio = P.w + ' / ' + P.h;
    for (const th of ['light', 'dark']) { const im = htmlEl('img', 'wp-shot-img ' + th, pic); im.src = P[th] || P.light; im.alt = th === 'light' ? (spec.alt || '') : ''; im.decoding = 'async'; im.draggable = false; }
    const pc = (v, of) => (100 * v / of).toFixed(3) + '%', key = htmlEl('ol', 'wp-shot-key', host);
    spec.marks.forEach((m, i) => {
      const b = m.box, at = m.at || 'tl', box = htmlEl('div', 'wp-shot-box', pic);
      box.style.left = pc(b[0], P.w); box.style.top = pc(b[1], P.h); box.style.width = pc(b[2], P.w); box.style.height = pc(b[3], P.h);
      const x = at.indexOf('r') >= 0 ? b[0] + b[2] : at === 't' || at === 'b' ? b[0] + b[2] / 2 : b[0], y = at.indexOf('b') >= 0 ? b[1] + b[3] : at === 'l' || at === 'r' ? b[1] + b[3] / 2 : b[1];
      const n = htmlEl('span', 'wp-shot-n', pic, String(i + 1)); n.style.left = pc(x, P.w); n.style.top = pc(y, P.h); n.setAttribute('aria-hidden', 'true');
      if (m.shift) n.style.transform = 'translate(' + (100 * m.shift[0]) + '%, ' + (100 * m.shift[1]) + '%)';   // where the number sits about its point, in its own size: [-0.5, -0.5] (default) is centred on it
      const li = htmlEl('li', null, key); htmlEl('span', 'wp-shot-n', li, String(i + 1)).setAttribute('aria-hidden', 'true');
      const t = htmlEl('span', 'wp-shot-t', li); htmlEl('b', null, t, m.name); if (m.what) t.appendChild(document.createTextNode(' ' + m.what));
    });
    const fit = () => { const w = host.clientWidth; if (!w) return; const n = (typeof spec.cols === 'function' ? spec.cols(w) : spec.cols) || (w < 520 ? 1 : w < 760 ? 2 : 3); key.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))'; host.classList.toggle('wp-narrow', w < 520); };
    fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(host);
    captionOf(host, spec);
    return { host: host };
  };

  /** A row of pictures taken from the app's own view, each named beneath as a panel is.
   *  spec: { panels: [{ light, dark, title, lines }], ratio: 'w / h', cols, alt, caption } */
  WP.shots = function (host, spec) {
    host.classList.add('wp-fig', 'wp-pans', 'wp-shots'); host.textContent = '';
    const row = htmlEl('div', 'wp-pan-row', host);
    if (spec.alt) { row.setAttribute('role', 'group'); row.setAttribute('aria-label', spec.alt); }
    for (const p of spec.panels) {
      const cell = htmlEl('div', 'wp-pan', row), pic = htmlEl('div', 'wp-shots-pic', cell), cap = htmlEl('div', 'wp-pan-cap', cell); if (spec.ratio) pic.style.aspectRatio = spec.ratio;
      for (const th of ['light', 'dark']) { const im = htmlEl('img', 'wp-shot-img ' + th, pic); im.src = p[th] || p.light; im.alt = th === 'light' ? (p.title || '') : ''; im.decoding = 'async'; im.draggable = false; }
      if (p.title) htmlEl('div', 'wp-pan-t', cap, p.title);
      for (const line of [].concat(p.lines || [])) htmlEl('div', 'wp-pan-l', cap, line);
    }
    const fit = () => { const w = row.clientWidth; if (!w) return; const n = Math.max(1, Math.min(spec.panels.length, (typeof spec.cols === 'function' ? spec.cols(w) : spec.cols) || spec.panels.length)); row.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))'; };
    fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(host);
    captionOf(host, spec);
    return { host: host };
  };

  /** Several small drawings side by side, to compare. spec: {
   *    panels: [{ data, view, layers, box, margin         one drawing each (see above)
   *               title, facts: [[value, name], …]        beneath it: a title, and its numbers in one line ("163 sites · 483 knots")
   *               lines: text or [text, …]                further lines beneath }]
   *    cols: a number, or (width in px) => a number        how many stand in one row (left out: all of them)
   *    scale: 'one' (left out: all panels at one scale, so sizes compare) | 'own' (each as large as its room allows)
   *    small: true                                        the small discs and marks of a narrow figure, for crowded drawings
   *    states, pace, maxHeight, caption, sketch, alt      as in a figure; a state shows and dims the layers of every panel }
   *  A panel has no labels: what it shows is named beneath it. */
  WP.panels = function (host, spec) {
    host.classList.add('wp-fig', 'wp-pans'); host.textContent = '';
    const row = htmlEl('div', 'wp-pan-row', host), PAD = 8;
    if (spec.alt) { row.setAttribute('role', 'group'); row.setAttribute('aria-label', spec.alt); }
    const items = spec.panels.map((p) => {
      const cell = htmlEl('div', 'wp-pan', row), box = htmlEl('div', 'wp-pan-draw', cell), D = drawing(box, p), cap = htmlEl('div', 'wp-pan-cap', cell);
      if (p.title) htmlEl('div', 'wp-pan-t', cap, p.title);
      if (p.facts && p.facts.length) { const f = htmlEl('div', 'wp-pan-f', cap); p.facts.forEach((kv, i) => { if (i) htmlEl('span', 'sep', f, ' · '); const one = htmlEl('span', 'one', f); htmlEl('span', 'v', one, String(kv[0])); if (kv[1]) one.appendChild(document.createTextNode('\u00a0' + kv[1])); }); }
      for (const line of [].concat(p.lines || [])) htmlEl('div', 'wp-pan-l', cap, line);
      return { p: p, box: box, D: D };
    });
    let lastW = -1, lastH = -1;
    const fit = (force) => {
      const Wrow = row.clientWidth, maxH = (typeof spec.maxHeight === 'function' ? spec.maxHeight() : spec.maxHeight) || 360; if (!Wrow) return;
      if (force !== true && Wrow === lastW && Math.abs(maxH - lastH) < 120) return;
      lastW = Wrow; lastH = maxH;
      const n = Math.max(1, Math.min(items.length, (typeof spec.cols === 'function' ? spec.cols(Wrow) : spec.cols) || items.length));
      row.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))';
      const ks = items.map((it) => { const W = it.box.clientWidth, b = it.D.box; return Math.max(0.05, Math.min((W - 2 * PAD) / (b.x1 - b.x0), (maxH - 2 * PAD) / (b.y1 - b.y0))); });
      const one = spec.scale !== 'own', kAll = Math.min.apply(null, ks);
      const hs = items.map((it, i) => Math.round((it.D.box.y1 - it.D.box.y0) * (one ? kAll : ks[i]) + 2 * PAD));
      const Hof = (i) => Math.max.apply(null, hs.slice(i - i % n, i - i % n + n));   // one height for the drawings that stand side by side, not for all of them
      items.forEach((it, i) => it.D.size(one ? kAll : ks[i], it.box.clientWidth, Hof(i), spec.small || Wrow < NARROW || it.box.clientWidth < 230));   // small drawings take the small discs
      row.classList.toggle('wp-pans-tight', Wrow / n < 230);                 // narrow columns: one fact to a line, no dot left at a line's end
    };
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(row); window.addEventListener('resize', () => fit()); fit(true);
    const states = spec.states || [{ name: 'all', show: null }];
    const P = player(host, states, (st) => { if (st.show) items.forEach(it => layerState(it.D.groups, st)); }, spec.pace, spec.open);
    keyOf(host, spec); captionOf(host, spec);
    return { items: items, show: P.show, states: states, refit: () => fit(true) };
  };

  /** A legend of the app's own small marks, drawn large: the marks stand in rows as they do in the app, each with a number,
   *  and the numbers are named beneath.
   *  spec: { rows: [{ title, items: [{ draw(el), name, what }] }]   an item is one number; draw puts its mark, or marks, into el
   *          unit: how large one pixel of the app is drawn, in px (left out: 2.5); up to a quarter smaller where a row would not fit,
   *                or where that puts all rows side by side; a row that still does not fit takes a second line
   *          cols(width), alt, caption }
   *  The marks take their size from the CSS length --chip-u, which the kit sets on the figure. */
  WP.legend = function (host, spec) {
    host.classList.add('wp-fig', 'wp-leg'); host.textContent = '';
    const rows = htmlEl('div', 'wp-leg-rows', host), key = htmlEl('ol', 'wp-shot-key', host); let n = 0;
    if (spec.alt) { rows.setAttribute('role', 'img'); rows.setAttribute('aria-label', spec.alt); }
    for (const r of spec.rows) {
      const box = htmlEl('div', 'wp-leg-row', rows); if (r.title) htmlEl('div', 'wp-leg-title', box, r.title);
      const line = htmlEl('div', 'wp-leg-line', box);
      for (const it of r.items) {
        n++; const cell = htmlEl('div', 'wp-leg-item', line); htmlEl('span', 'wp-shot-n', cell, String(n)).setAttribute('aria-hidden', 'true'); it.draw(htmlEl('div', 'wp-leg-mark', cell));
        const li = htmlEl('li', null, key); htmlEl('span', 'wp-shot-n', li, String(n)).setAttribute('aria-hidden', 'true');
        const t = htmlEl('span', 'wp-shot-t', li); htmlEl('b', null, t, it.name); if (it.what) t.appendChild(document.createTextNode(' ' + it.what));
      }
    }
    const U = spec.unit || 2.5, LEAST = 0.72 * U, SIDE = 0.68 * U, GAP = 12; let lastW = -1;
    const fit = () => {
      const w = rows.clientWidth; if (!w || w === lastW) return; lastW = w;
      const set = (u) => host.style.setProperty('--chip-u', u.toFixed(3) + 'px'), boxes = Array.from(rows.children);
      host.classList.add('wp-leg-measure');                                  // while measuring, a row keeps to one line
      let u = U; set(u);
      for (let i = 0; i < 4; i++) {                                          // as large as asked; smaller until the widest row fits, but not below LEAST: there a row takes a second line
        let over = 1; for (const b of boxes) over = Math.max(over, b.scrollWidth / Math.max(1, b.clientWidth));
        if (over <= 1.002) break; u = Math.max(LEAST, u / over * 0.985); set(u); if (u === LEAST) break;
      }
      if (boxes.length > 1) {                                                // all rows side by side, where that takes no more than a third off the size
        const total = () => boxes.reduce((t, b) => t + b.getBoundingClientRect().width, 0) + GAP * (boxes.length - 1);
        let t = total(), v = u;
        for (let i = 0; i < 4 && t > w - 1; i++) { v = v * (w - 1) / t * 0.99; if (v < SIDE) break; set(v); t = total(); }
        if (v < SIDE || t > w - 1) set(u);                                    // not without making the marks too small: the rows stand one above the other
      }
      host.classList.remove('wp-leg-measure');
      const wk = host.clientWidth, c = (typeof spec.cols === 'function' ? spec.cols(wk) : spec.cols) || (wk < 520 ? 1 : wk < 760 ? 2 : 3); key.style.gridTemplateColumns = 'repeat(' + c + ', minmax(0, 1fr))';
    };
    fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(host);
    captionOf(host, spec);
    return { host: host };
  };
})();
