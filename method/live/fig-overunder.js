/* A1, Assemble, Start: over and under at one knot, from above and from the side. Host: fig-overunder. Needs figures.js, own-kit.js, own-kit.css.
   The lath in hand runs from left to right: strong where it is woven, an outline where it is still to come, as on the app's view; the tags are those beside Direction in the History bar. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own;
  var draw = function (stage, W, now) {
    var up = now.state.up, narrow = W < 460, d = W / 3, w = narrow ? 24 : 34, X = function (i) { return d * (i + 0.5); }, over = function (i) { return i === 1 ? up : !up; }, half = narrow ? 58 : 76;
    var yT = 14, yP = yT + 22 + half * 0.87 + 8, f = function (v) { return v.toFixed(1); };
    var svg = own.svg(stage, W, 10, 'Three knots along the lath in hand, from above and from the side. At the middle one it goes ' + now.state.name + ' the crossing lath.');
    // the tags
    [0, 1, 2].forEach(function (i) { var g = svgEl('g', { class: 'wp-ou-tag' + (i === 1 ? ' on' : i === 2 ? ' next' : '') }, svg); svgEl('rect', { x: f(X(i) - 29), y: 1, width: 58, height: 24, rx: 7 }, g); own.text(g, '', X(i), 17.5, over(i) ? 'over' : 'under', 'middle'); });
    // ---- from above
    var cross = function (i) { var th = (i % 2 ? -1 : 1) * Math.PI / 3, c = Math.cos(th), s = Math.sin(th), px = -s * w / 2, py = c * w / 2, x = X(i); svgEl('path', { class: 'wp-joint-x ' + (i % 2 ? 'fc' : 'fb'), d: own.path([[x - half * c + px, yP - half * s + py], [x + half * c + px, yP + half * s + py], [x + half * c - px, yP + half * s - py], [x - half * c - px, yP - half * s - py]], true) }, svg); };
    var xE = X(1) + (narrow ? 26 : 40);
    [0, 1, 2].forEach(function (i) { if (over(i)) cross(i); });
    svgEl('rect', { class: 'wp-ou-come', x: f(xE), y: f(yP - w / 2), width: f(W - 6 - xE), height: w }, svg);
    svgEl('rect', { class: 'wp-ou-hand', x: 1, y: f(yP - w / 2), width: f(xE - 1), height: w }, svg);
    own.arrow(svg, 'wp-ou-arrow', [X(0) - d * 0.3, yP], [xE - 6, yP], narrow ? 11 : 14);
    [0, 1, 2].forEach(function (i) { if (!over(i)) cross(i); });
    svgEl('circle', { class: 'wp-ou-ring', cx: f(X(1)), cy: f(yP), r: narrow ? 25 : 34 }, svg);
    // ---- from the side
    var th = narrow ? 8 : 10, tc = narrow ? 11 : 14, cw = narrow ? 30 : 42, y0 = yP + half * 0.87 + 24 + tc / 2 + th, amp = tc / 2 + th / 2 + 1.5, side = function (x) { var i = (x - X(0)) / d; return y0 - (up ? -1 : 1) * Math.cos(Math.PI * i) * amp; };
    var run = function (a, b) { var P = []; for (var x = a; x <= b + 0.01; x += 3) P.push([x, side(x)]); return own.path(P); };
    [0, 1, 2].forEach(function (i) { svgEl('rect', { class: 'wp-joint-x ' + (i % 2 ? 'fc' : 'fb'), x: f(X(i) - cw / 2), y: f(y0 - tc / 2), width: cw, height: tc, rx: 2 }, svg); });
    svgEl('path', { class: 'wp-ou-side come', d: run(xE, W - 6), 'stroke-width': th }, svg); svgEl('path', { class: 'wp-ou-side gap', d: run(xE, W - 6), 'stroke-width': th - 2.4 }, svg);
    svgEl('path', { class: 'wp-ou-side edge', d: run(1, xE), 'stroke-width': th + 3 }, svg); svgEl('path', { class: 'wp-ou-side', d: run(1, xE), 'stroke-width': th }, svg);
    svgEl('path', { class: 'wp-chart-zero', d: 'M' + f(X(1)) + ' ' + f(yP + (narrow ? 27 : 36)) + 'V' + f(y0 - amp - th / 2 - 4) }, svg);
    var yN = y0 + amp + th / 2 + 17; own.text(svg, 'wp-own-t', 1, yN, 'woven'); own.text(svg, 'wp-own-t strong', X(1), yN, 'this knot', 'middle'); own.text(svg, 'wp-own-t', W - 6, yN, 'still to come', 'end');
    var H = yN + 6; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('height', H);
  };
  own.start('overunder', function () {
    own('overunder', {
      cls: 'wp-ou', max: 560, sketch: true, draw: draw, open: 'over',
      states: [
        { name: 'over', up: true, note: 'Over: the lath in hand lies on top. Its colour and its arrow run on across the knot.' },
        { name: 'under', up: false, note: 'Under: the crossing lath lies on top. The lath in hand and its arrow pass beneath it.' },
      ],
      lead: 'The lath that covers the other in the picture covers it on the table.', caption: 'Over and under alternate from knot to knot.'
    });
  });
})();
