/* A3, Assemble, Profile (Method): loose ends that lie in the way of the lath being threaded. Host: fig-loose. Needs figures.js, own-kit.js, own-kit.css.
   The rule is the app's (assemble/js/shape.js, SWEEP and inTheWay), in the plane: the lath in hand sweeps half an edge a to either side near its knot and a quarter of the distance further out;
   a loose end with any point in that sweep is in the way. The score at one knot is 1 / (1 + n / 2). Every end can be dragged by its tip. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, PI = Math.PI, RAD = PI / 180, CLEAR = 0.5, SPREAD = 0.25, LW = 0.2, VIEW = { x0: -1.8, x1: 6.7, cy: 0.05, h: 5.3 };
  var ends = function (m, o) { return { m: { root: [0.95, 0.15], ang: m[0] * RAD, len: m[1] }, others: [[1, 0.72], [0.55, 1.12], [0.9, -0.78], [0.2, -1.25], [-0.25, 1.3]].map(function (r, i) { return { root: r, ang: o[i][0] * RAD, len: o[i][1] }; }) }; };
  var SETS = { 'long ends': function () { return ends([4, 5], [[9, 4.6], [27, 3.1], [3, 4.7], [-58, 1.35], [78, 1.1]]); }, 'short ends': function () { return ends([4, 5], [[24, 1.0], [47, 1.1], [-34, 1.1], [-64, 0.9], [84, 0.8]]); } };
  var tip = function (o) { return [o.root[0] + Math.cos(o.ang) * o.len, o.root[1] + Math.sin(o.ang) * o.len]; };
  var inWay = function (m, o) {
    var tx = Math.cos(m.ang), ty = Math.sin(m.ang), rx = o.root[0] - m.root[0], ry = o.root[1] - m.root[1], dx = Math.cos(o.ang) * o.len, dy = Math.sin(o.ang) * o.len, n = Math.max(1, Math.min(32, Math.ceil(o.len / 0.25)));
    for (var q = 0; q <= n; q++) { var x = rx + q / n * dx, y = ry + q / n * dy, s = x * tx + y * ty; if (s < 0 || s > m.len) continue; if (Math.hypot(x - s * tx, y - s * ty) <= Math.max(CLEAR, s * SPREAD)) return true; } return false;
  };
  own.start('loose', function () {
    var st = null, of = null, api = null, drag = null;
    var count = function () { return st.others.filter(function (o) { return inWay(st.m, o); }).length; };
    var draw = function (stage, W, now) {
      if (of !== now.state) { of = now.state; st = SETS[of.name](); }
      var k = W / (VIEW.x1 - VIEW.x0), H = Math.round(VIEW.h * k), S = function (p) { return [(p[0] - VIEW.x0) * k, H / 2 - (p[1] - VIEW.cy) * k]; }, narrow = W < 460;
      var svg = own.svg(stage, W, H, 'A woven patch with loose ends. ' + count() + ' of them lie in the sweep of the lath in hand.');
      var line = function (cls, a, b, into) { return svgEl('path', { class: cls, d: own.path([S(a), S(b)]), 'stroke-width': (LW * k).toFixed(1) }, into || svg); };
      // the woven part
      var c = [-0.15, 0.05], C = S(c), r = 1.42; svgEl('circle', { cx: C[0], cy: C[1], r: r * k }, svgEl('clipPath', { id: 'wp-lo-clip' }, svgEl('defs', null, svg)));
      var g = svgEl('g', { 'clip-path': 'url(#wp-lo-clip)' }, svg);
      ['fb', 'fc', 'fa'].forEach(function (cls, f) { var a = [60, 120, 0][f] * RAD, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]]; for (var j = -2; j <= 2; j++) { var o = [c[0] + n[0] * (j * 0.866 + 0.43), c[1] + n[1] * (j * 0.866 + 0.43)]; line('wp-lo-woven ' + cls, [o[0] - 3 * d[0], o[1] - 3 * d[1]], [o[0] + 3 * d[0], o[1] + 3 * d[1]], g); } });
      svgEl('circle', { class: 'wp-lo-patch', cx: C[0].toFixed(1), cy: C[1].toFixed(1), r: (r * k).toFixed(1) }, svg);
      own.text(svg, 'wp-own-t', C[0], C[1] + r * k + 16, 'woven', 'middle');
      // the sweep
      var m = st.m, t = [Math.cos(m.ang), Math.sin(m.ang)], nn = [-t[1], t[0]], at = function (s, o) { return [m.root[0] + t[0] * s + nn[0] * o, m.root[1] + t[1] * s + nn[1] * o]; }, hw = function (s) { return Math.max(CLEAR, s * SPREAD); }, s2 = Math.min(m.len, CLEAR / SPREAD);
      svgEl('path', { class: 'wp-lo-sweep', d: own.path([at(0, hw(0)), at(s2, hw(s2)), at(m.len, hw(m.len)), at(m.len, -hw(m.len)), at(s2, -hw(s2)), at(0, -hw(0))].map(S), true) }, svg);
      st.others.forEach(function (o) { line('wp-lo-end' + (inWay(m, o) ? ' hit' : ''), o.root, tip(o)); });
      line('wp-lo-hand edge', m.root, tip(m)); line('wp-lo-hand', m.root, tip(m)).setAttribute('stroke-width', Math.max(2, LW * k - 2.4).toFixed(1));
      own.arrow(svg, 'wp-ou-arrow', S(at(0.2, 0)), S(at(m.len - 0.35, 0)), narrow ? 7 : 11);
      if (!narrow) { var p = S(at(m.len, -hw(m.len))); own.text(svg, 'wp-own-t', Math.min(W - 2, p[0]), Math.min(H - 6, p[1] + 17), 'the sweep of the lath in hand', 'end'); }
      // the tips
      [m].concat(st.others).forEach(function (o, i) {
        var q = S(tip(o)); svgEl('circle', { class: 'wp-lo-tip' + (i ? inWay(m, o) ? ' hit' : '' : ' hand'), cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: i ? 5 : 6.5 }, svg);
        svgEl('circle', { class: 'wp-lo-grip', cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: 18 }, svg).addEventListener('pointerdown', function (e) { e.preventDefault(); drag = o; });
      });
      svg._at = function (e) { var b = svg.getBoundingClientRect(); return [(e.clientX - b.left) / k + VIEW.x0, (H / 2 - (e.clientY - b.top)) / k + VIEW.cy]; };
    };
    window.addEventListener('pointermove', function (e) {
      if (!drag) return; var svg = document.querySelector('#fig-loose svg[viewBox][role=img]'), p = svg && svg._at ? svg._at(e) : null; if (!p) return;
      p = [Math.max(VIEW.x0 + 0.2, Math.min(VIEW.x1 - 0.2, p[0])), Math.max(VIEW.cy - VIEW.h / 2 + 0.2, Math.min(VIEW.cy + VIEW.h / 2 - 0.2, p[1]))];                // the tip stays on the drawing
      var dx = p[0] - drag.root[0], dy = p[1] - drag.root[1]; drag.ang = Math.atan2(dy, dx); drag.len = Math.max(drag === st.m ? 1.5 : 0.5, Math.min(5.8, Math.hypot(dx, dy))); api.draw();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { drag = null; }); });
    api = own('loose', {
      cls: 'wp-lo', max: 620, sketch: true, draw: draw, open: 'long ends',
      states: [
        { name: 'long ends', note: 'Laths begun early hang from the edge of the work with much of their length still to weave. The one you thread now has to pass them.' },
        { name: 'short ends', note: 'Little is left of the laths beside it, and the one in hand goes through freely.' },
      ],
      read: function () { var n = count(); return ['<b>' + n + '</b> in the way', 'score 1 / (1 + ' + n + ' / 2) = <b>' + (1 / (1 + n / 2)).toFixed(2) + '</b>']; },
      lead: 'Loose ends cost time.', caption: 'Threading, the lath in hand sweeps half an edge a to either side at its knot, and more further out: a quarter of the distance. Drag the tip of any end.'
    });
  });
})();
