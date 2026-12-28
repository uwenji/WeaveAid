/* M2, Model, Singular (Method): the three stripe families, the sites where they meet, the laths between them, and a 5 beside a 7 where two stripes end.
   Host: fig-stripes. Needs figures.js, own-kit.js, own-kit.css, data/stripes-pair.js (made by source/make_stripes.cjs).
   A flat piece of lattice of edge 1; the first three states are straight stripes, the last one is the lattice with one pair in it. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, D = window.WeavePagesData || {}, PI = Math.PI, R3 = Math.sqrt(3), FAM = ['fa', 'fb', 'fc'];
  /** the straight lines of a family inside the frame: at whole numbers of the stripe distance (crests), or halfway between them (laths) */
  var straight = function (k, half, X, Y) {
    var a = k * PI / 3, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]], out = [];
    for (var j = -14; j <= 14; j++) { var c = (j + (half ? 0.5 : 0)) * R3 / 2, far = 12; if (Math.abs(c) > Math.abs(n[0]) * X + Math.abs(n[1]) * Y + 0.3) continue; out.push([[c * n[0] - far * d[0], c * n[1] - far * d[1]], [c * n[0] + far * d[0], c * n[1] + far * d[1]]]); }
    return out;
  };
  var draw = function (stage, W, now) {
    var st = now.state, T = D.stripesPair, X = W < 420 ? 3.1 : 5, Y = W < 420 ? 2.75 : 2.7, u = W / (2 * X), H = Math.round(2 * Y * u), S = function (p) { return [W / 2 + p[0] * u, H / 2 - p[1] * u]; };
    var svg = own.svg(stage, W, H, st.alt), id = 'wp-st-clip'; svgEl('rect', { width: W, height: H, rx: 8 }, svgEl('clipPath', { id: id }, svgEl('defs', null, svg)));
    svgEl('rect', { class: 'wp-st-ground', width: W, height: H, rx: 8 }, svg);
    var g = svgEl('g', { 'clip-path': 'url(#' + id + ')' }, svg), line = function (cls, P, w) { svgEl('path', { class: cls, d: own.path(P.map(S)), 'stroke-width': (w * u).toFixed(1) }, g); };
    var fams = st.fams || [0, 1, 2], pair = st.pair;
    fams.forEach(function (k) { (pair ? T.lines.filter(function (l) { return l.k === k && !l.half; }) : straight(k, 0, X, Y).map(function (P) { return { p: P }; })).forEach(function (l) { line('wp-st-crest ' + FAM[k] + (st.laths ? ' pale' : l.ends ? ' ends' : ''), l.p, 0.3); }); });
    if (st.laths) {
      var w = 0.24, lath = function (k, P) { line('wp-st-lath edge', P, w); svgEl('path', { class: 'wp-st-lath ' + FAM[k], d: own.path(P.map(S)), 'stroke-width': Math.max(1, w * u - 2).toFixed(1) }, g); };
      [0, 1, 2].forEach(function (k) { straight(k, 1, X, Y).forEach(function (P) { lath(k, P); }); });
      // the first family goes over the third: its short pieces at their knots once more, on top
      // knots of the first and third family: the middles of the lattice edges along the second direction
      for (var j = -8; j <= 8; j++) for (var i = -14; i <= 14; i++) { var m = [i + j / 2 + 0.25, (j + 0.5) * R3 / 2]; if (Math.abs(m[0]) < X + 0.5 && Math.abs(m[1]) < Y + 0.5) { line('wp-st-lath edge', [[m[0] - 0.2, m[1]], [m[0] + 0.2, m[1]]], w); svgEl('path', { class: 'wp-st-lath fa', d: own.path([S([m[0] - 0.23, m[1]]), S([m[0] + 0.23, m[1]])]), 'stroke-width': (w * u - 2).toFixed(1) }, g); } }
    }
    // the sites
    var r = Math.max(2.6, 0.062 * u);
    if (st.sites) {
      if (pair) T.sites.forEach(function (s) { var p = S(s), odd = s[2] === 5 || s[2] === 7; if (!odd) svgEl('circle', { class: 'wp-st-site', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: r.toFixed(1) }, g); });
      else for (var b = -8; b <= 8; b++) for (var a = -14; a <= 14; a++) { var q = [a + b / 2, b * R3 / 2]; if (Math.abs(q[0]) > X + 0.2 || Math.abs(q[1]) > Y + 0.2) continue; var c = S(q); svgEl('circle', { class: 'wp-st-site', cx: c[0].toFixed(1), cy: c[1].toFixed(1), r: r.toFixed(1) }, g); }
    }
    if (pair) {
      T.sites.forEach(function (s, i) { if (s[2] !== 5 && s[2] !== 7) return; T.edges.forEach(function (e) { if (e[0] !== i && e[1] !== i) return; var o = T.sites[e[0] === i ? e[1] : e[0]]; line('wp-st-edge', [s, o], 0.03); }); });
      T.sites.forEach(function (s) { if (s[2] !== 5 && s[2] !== 7) return; var p = S(s), R = W < 420 ? 9.5 : 12, d = svgEl('g', { class: 'wp-cv-disc v' + s[2] }, svg); svgEl('circle', { cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: R }, d); own.text(d, '', p[0], p[1] + R * 0.37, String(s[2]), 'middle'); });
    }
    if (st.gauge) {                                                             // the distance of two stripes
      var xg = W < 420 ? -1.6 : -3.4, A = S([xg, 0]), B = S([xg, R3 / 2]); own.arrow(svg, 'wp-st-gauge', S([xg, R3 / 4]), B, 7); own.arrow(svg, 'wp-st-gauge', S([xg, R3 / 4]), A, 7);
      own.text(svg, 'wp-own-t strong halo', A[0] + 9, (A[1] + B[1]) / 2 + 4, '0.87 a');
    }
    svgEl('rect', { class: 'wp-chart-frame', x: 0.5, y: 0.5, width: W - 1, height: H - 1, rx: 8 }, svg);
  };
  own.start('stripes', function () {
    if (!D.stripesPair) throw new Error('data/stripes-pair.js');
    own('stripes', {
      cls: 'wp-st', max: 640, sketch: true, draw: draw, open: 'two stripes end',
      states: [
        { name: 'one family', fams: [0], gauge: true, alt: 'Parallel stripes of one family.', note: 'One family: stripes along one direction of the lattice, 0.87 of the edge a apart.' },
        { name: 'three families', sites: true, alt: 'Three families of stripes, turned by 60 degrees, with a dot where all three cross.', note: 'The same stripes turned by 60° and by 120°. Where all three meet there is a site.' },
        { name: 'the laths', sites: true, laths: true, alt: 'Laths of three directions running halfway between the stripes.', note: 'The laths run halfway between the stripes, so every site has a hexagon of laths round it.' },
        { name: 'two stripes end', sites: true, pair: true, alt: 'Three families of stripes; one stripe of the second and one of the third family end at the same place, and there a site with five neighbours stands beside one with seven.', note: 'Above the pair two families have one stripe more than below it. Where these two stripes end, a 5 stands beside a 7.' },
      ],
      lead: 'Three sets of stripes make the lattice.', caption: 'As long as every stripe runs on, all sites have six neighbours.'
    });
  });
})();
