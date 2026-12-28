/* S14, Simulate, Contact (Method): handing the push back to the points. Host: fig-shares. Needs figures.js, figures-live.js, figures-live.css.
   simulate/js/solver_cpu.js, PolylineContact.apply: the push at t of a rod segment goes to its two ends as 1 − t and t. The push is that of
   the v5 dome's hardest knot, 651 N. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, F = 651;
  var draw = function (stage, W, now) {
    var t = now.value / 100, small = W < 440, y = 122, H = 216, a = [W * 0.2, y], b = [W * 0.8, y], th = 20, x = a[0] + t * (b[0] - a[0]), len = function (f) { return 14 + f / F * 62; };
    var svg = own.svg(stage, W, H, 'A push on a rod segment, and its shares at the two ends.');
    [[0, a[0]], [b[0], W]].forEach(function (s) { svgEl('rect', { class: 'wp-sh-rest', x: s[0].toFixed(1), y: y - th / 2, width: (s[1] - s[0]).toFixed(1), height: th }, svg); });
    svgEl('rect', { class: 'wp-gp-a', x: a[0].toFixed(1), y: y - th / 2, width: (b[0] - a[0]).toFixed(1), height: th }, svg); svgEl('path', { class: 'wp-gp-axis', d: 'M' + a[0].toFixed(1) + ' ' + y + 'H' + b[0].toFixed(1) }, svg);
    var s = 15; svgEl('rect', { class: 'wp-gp-b', x: (x - s).toFixed(1), y: y - th / 2 - 14, width: 2 * s, height: 14 }, svg);
    own.arrow(svg, 'wp-tr-push', [x, y - th / 2 - 14 - len(F)], [x, y - th / 2 - 16], 12); own.text(svg, 'wp-own-t strong', x + 10, y - th / 2 - 14 - len(F) + 12, F + ' N');
    [[a, 1 - t, 'point 1'], [b, t, 'point 2']].forEach(function (e, i) {
      var f = F * e[1]; if (f > 1) own.arrow(svg, 'wp-sh-part', [e[0][0], y + th / 2 + 4], [e[0][0], y + th / 2 + 4 + len(f)], 11);
      own.text(svg, 'wp-own-t strong', e[0][0] + (i ? -10 : 10), y + th / 2 + 26, Math.round(f) + ' N', i ? 'end' : 'start'); own.text(svg, 'wp-own-t', e[0][0] + (i ? 14 : -14), y - th / 2 - 10, small ? String(i + 1) : e[2], i ? 'start' : 'end'); svgEl('circle', { class: 'wp-bk-node', cx: e[0][0].toFixed(1), cy: y, r: 5 }, svg);
    });
  };
  own.start('shares', function () {
    own('shares', {
      cls: 'wp-sh', max: 560, draw: draw,
      slider: { label: 'place <i>t</i>', min: 0, max: 100, step: 1, value: 36, play: 45, text: function (v) { return (v / 100).toFixed(2); }, ticks: [[0, 'at point 1'], [50, 'half way'], [100, 'at point 2']] },
      lead: 'The push goes to the points.', caption: 'One rod segment of lath A and the knot on it, with the push of the dome’s hardest knot. The nearer point takes the larger share. When the knot slides on to the next rod segment, the shares pass on without a jump.'
    });
  });
})();
