/* Weave, the notes page: its two figures. Hosts: fig-dates (the three programs as three laths that become one weave), fig-compare
   (singular sites left by nine ways to cover 23 shapes). Needs figures.js, figures-live.js, notes.css. */
(function () {
  'use strict';
  var WP = window.WeavePages, own = WP.own, svgEl = WP.svgEl;

  // ------------------------------------------------------------------ fig-dates
  // months as numbers: 9.5 is the middle of September. The time before August is drawn short, with a break.
  var LANES = [ { cls: 'a', name: 'Simulate', from: 2.5, at: [2.5, 8.85, 10.0, 10.48, 10.55, 10.65, 11.82] }, { cls: 'b', name: 'Model', from: 10.45, at: [10.52, 10.58] }, { cls: 'c', name: 'Assemble', from: 11.2, at: [11.2, 11.65] } ];
  var JOIN = 12.13, END = 13, MONTHS = [[2.5, 'Feb'], [9, 'Sep'], [10, 'Oct'], [11, 'Nov'], [12, 'Dec']];
  var drawDates = function (stage, W) {
    var H = 236, x0 = 8, xe = W - 8, xb = x0 + 0.13 * (xe - x0), w = W < 420 ? 9 : 11;
    var X = function (m) { return m < 8.5 ? x0 + 10 + (m - 2.5) / 6 * (xb - x0 - 10) : xb + (m - 8.5) / (END - 8.5) * (xe - xb); };
    var svg = own.svg(stage, W, H, 'Three laths, one for each program. Simulate begins in February 2026, Model in October, Assemble in November. On 5 December they come together and go on as one plait.');
    // from the 5th of December on a plait of three: each lath swings from side to side, a third of a turn after the one before
    var y0 = [52, 104, 156], mid = 104, xj = X(JOIN), blend = Math.min(58, (xe - xj) * 0.55), T = (xe - xj) * 1.02, A = 20, PH = [0, 2 * Math.PI / 3, 4 * Math.PI / 3], q0 = xj - blend * 0.35;
    var turn = function (i, x) { return 2 * Math.PI * (x - q0) / T + PH[i] + Math.PI / 2; };
    var yAt = function (i, x) { var u = Math.max(0, Math.min(1, (x - q0) / blend)), k = u * u * (3 - 2 * u); return y0[i] * (1 - k) + (mid - A * Math.sin(turn(i, x))) * k; };
    var run = function (i, a, b) { var P = [], x; for (x = a; x < b; x += 1.5) P.push([x, yAt(i, x)]); P.push([b, yAt(i, b)]); return own.path(P); };
    MONTHS.forEach(function (m) { var x = X(m[0]); if (m[0] > 8) svgEl('path', { class: 'wp-dm-grid wp-chart-grid', d: 'M' + x.toFixed(1) + ' 24V' + (H - 34), stroke: 'var(--border)' }, svg); own.text(svg, 'wp-own-t', x, H - 16, m[1], 'middle'); });
    own.text(svg, 'wp-own-t', x0, H - 2, '2026');
    var lath = function (i, a, b, over) { if (over) svgEl('path', { class: 'wp-nt-lane edge', d: run(i, a, b), 'stroke-width': w + 4 }, svg); svgEl('path', { class: 'wp-nt-lane ' + LANES[i].cls, d: run(i, over ? a - 1 : a, over ? Math.min(xe, b + 1) : b), 'stroke-width': w }, svg); };
    LANES.forEach(function (L, i) { lath(i, X(L.from), xe); });
    for (var a = 0; a < 3; a++) for (var b = a + 1; b < 3; b++) for (var x = q0; x < xe - 2; x += 1) {
      if ((yAt(a, x) - yAt(b, x)) * (yAt(a, x + 1) - yAt(b, x + 1)) > 0) continue;          // where two laths cross, the upper one is drawn once more
      lath(Math.sin(2 * turn(a, x)) > Math.sin(2 * turn(b, x)) ? a : b, Math.max(q0, x - w * 1.25), Math.min(xe, x + w * 1.25), true);
    }
    LANES.forEach(function (L, i) { L.at.forEach(function (m) { svgEl('circle', { class: 'wp-nt-dot', cx: X(m).toFixed(1), cy: y0[i], r: w / 2 - 1.2 }, svg); }); own.text(svg, 'wp-nt-name', Math.max(x0, X(L.from) - 4), y0[i] - w - 4, L.name); });
    var bx = xb - 4; svgEl('path', { d: 'M' + (bx - 5) + ' ' + (y0[0] + 10) + 'l5 -20M' + (bx + 1) + ' ' + (y0[0] + 10) + 'l5 -20', stroke: 'var(--canvas)', 'stroke-width': 3, fill: 'none' }, svg);
    own.text(svg, 'wp-nt-name', xe, mid - A - w - 6, 'Weave', 'end');
  };

  // ------------------------------------------------------------------ fig-compare
  var GROUP = [['all', 'all 23'], [0, '4 flat sheets, bent'], [1, '6 cones'], [2, '7 open, curved'], [3, '2 branching'], [4, '4 closed']];
  var WAYS = [['Uniform field', [0, 10, 17, 79, 155], 'Model', 1], ['Local centre', [0, 11, 36, 118, 183], 'Model', 1], ['Instant Meshes', [42, 66, 103, 132, 153]], ['start pattern alone', [0, 14, 21, 192, 278], 'Model', 1], ['pmp-library', [132, 132, 152, 262, 200]], ['MeshLab', [133, 182, 205, 311, 389]], ['CGAL', [213, 208, 274, 482, 326]], ['Gmsh', [165, 188, 228, 518, 424]], ['Mmg', [224, 263, 322, 486, 367]]];
  var val = function (w, g) { return g === 'all' ? w[1].reduce(function (a, b) { return a + b; }, 0) : w[1][g]; }, num = function (v) { return String(v).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); };
  var drawCompare = function (stage, W, now) {
    var R = WAYS.slice().sort(function (a, b) { return val(a, now.choice) - val(b, now.choice) || (b[3] || 0) - (a[3] || 0); }), row = 27, left = W < 460 ? 132 : 190, right = 48, H = R.length * row + 8, top = Math.max.apply(null, R.map(function (r) { return val(r, now.choice); }));
    var svg = own.svg(stage, W, H, 'Singular sites left, ' + GROUP.filter(function (g) { return g[0] === now.choice; })[0][1] + ': ' + R.map(function (r) { return r[0] + ' ' + val(r, now.choice); }).join(', ') + '.');
    R.forEach(function (r, i) {
      var y = 4 + i * row, v = val(r, now.choice), w = (W - left - right) * v / top, us = r[3] ? ' us' : '';
      own.text(svg, 'wp-nt-n' + us, left - 10, y + 17, r[0], 'end');
      if (w > 0.5) svgEl('path', { class: 'wp-nt-bar' + us, d: 'M' + left + ' ' + (y + 5) + 'h' + Math.max(0, w - 4).toFixed(1) + 'q4 0 4 4v8q0 4 -4 4h-' + Math.max(0, w - 4).toFixed(1) + 'z' }, svg);
      own.text(svg, 'wp-nt-v', left + w + 7, y + 17, num(v));
    });
    svgEl('path', { d: 'M' + (left - 0.5) + ' 2V' + (H - 2), stroke: 'var(--dim-ink)', 'stroke-width': 1 }, svg);
  };

  own.start('dates', function () { own('dates', { cls: 'wp-nt', max: 560, draw: drawDates, lead: 'Three programs, one weave.', caption: 'Each lath is one of the programs, with a dot at its dates. On 5 December 2026 the three became one app.' }); });
  own.start('compare', function () {
    own('compare', { cls: 'wp-nt', max: 640, draw: drawCompare, choice: { label: 'shapes', options: GROUP, value: 'all' },
      lead: 'Singular sites left.', caption: 'Added up over the shapes, all with the same edge length. Blue is Model: its two ways to place the singular sites, and the start pattern before the lattice has grown.' });
  });
})();
