/* M3, Model, Singular (Method): the start pattern as the mean of three waves, and what the sum of their phases, Φ, does to it. Host: fig-seed. Needs figures.js, own-kit.js, own-kit.css.
   u = (cos φ0 + cos φ1 + cos φ2) / 3 with φ0 − φ1 + φ2 = Φ. All three waves are at the same height c = cos(Φ/3) at one set of peaks and at cos((360° − Φ)/3) at a second one;
   a set is a peak while its height is above 0. The app looks at the sum of u³ over the surface (it goes as cos Φ): below 0 it changes the sign of u, which adds 180° to Φ (model/js/stripes.js, u0FromPsi). */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, htmlEl = WP.htmlEl, own = WP.own, PI = Math.PI, R3 = Math.sqrt(3), Q = 4 * PI / R3;
  var N = [0, 1, 2].map(function (k) { return [Math.cos(k * PI / 3 + PI / 2), Math.sin(k * PI / 3 + PI / 2)]; });
  var mix = function (a, b, t) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * t; }); };
  /** a tile w × h px, u px to one edge; f(x, y) gives the colour. Computed at half the size: the pattern is smooth */
  var tile = function (into, x, y, w, h, u, f) {
    var c = htmlEl('canvas', 'wp-sd-tile', into), k = 2, W = Math.round(w / k), H = Math.round(h / k); c.width = W; c.height = H; c.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
    var g = c.getContext('2d'), im = g.createImageData(W, H), p = 0;
    for (var j = 0; j < H; j++) for (var i = 0; i < W; i++) { var q = f(((i + 0.5) * k - w / 2) / u, (h / 2 - (j + 0.5) * k) / u); im.data[p++] = q[0]; im.data[p++] = q[1]; im.data[p++] = q[2]; im.data[p++] = 255; }
    g.putImageData(im, 0, 0);
  };
  var near = function (v) { var d = ((v + 180) % 360 + 360) % 360 - 180; return Math.abs(d); };           // how far Φ is from a whole turn, 0 … 180
  var draw = function (stage, W, now) {
    var F = now.value * PI / 180, narrow = W < 460, box = htmlEl('div', 'wp-sd', stage), gap = 20;
    var ground = own.colour('--panel'), high = own.colour('--accent'), fam = ['--fam-a', '--fam-b', '--fam-c'].map(own.colour);
    var sw = narrow ? (W - 2 * gap) / 3 : 150, sh = narrow ? 62 : 84, bx = narrow ? 0 : sw + 46, by = narrow ? sh + 28 : 0, bw = W - bx, bh = narrow ? 210 : 3 * sh + 2 * gap, H = by + bh, u = narrow ? 40 : 46;
    box.style.width = W + 'px'; box.style.height = H + 'px';
    var ph = function (k, x, y) { return Q * (N[k][0] * x + N[k][1] * y) + (k === 2 ? F : 0); };
    var at = function (k) { return narrow ? [k * (sw + gap), 0] : [0, k * (sh + gap)]; };
    [0, 1, 2].forEach(function (k) { var p = at(k); tile(box, p[0], p[1], Math.round(sw), sh, u * 0.72, function (x, y) { return mix(ground, fam[k], 0.75 * Math.pow(0.5 + 0.5 * Math.cos(ph(k, x, y)), 1.5)); }); });
    tile(box, bx, by, bw, bh, u, function (x, y) { var s = (Math.cos(ph(0, x, y)) + Math.cos(ph(1, x, y)) + Math.cos(ph(2, x, y))) / 3; return own.pattern((s + 0.5) / 1.5); });
    // the peaks and the signs between the tiles, over the tiles
    var svg = own.svg(box, W, H, 'Three waves and their mean. At the phase ' + now.value + ' degrees the peaks of the mean lie ' + (near(now.value) < 90 ? 'on the sites of a lattice.' : 'on a honeycomb.'));
    [F / 3, (F - 2 * PI) / 3].forEach(function (c) {
      var top = Math.cos(c); if (top < 0.02) return;
      for (var i = -14; i <= 14; i++) for (var j = -14; j <= 14; j++) {              // φ0 = c + 2πi, φ1 = −c + 2πj
        var A = (c + 2 * PI * i) / Q, B = (-c + 2 * PI * j) / Q, det = N[0][0] * N[1][1] - N[0][1] * N[1][0], x = (A * N[1][1] - B * N[0][1]) / det, y = (N[0][0] * B - N[1][0] * A) / det;
        var X = bx + bw / 2 + x * u, Y = by + bh / 2 - y * u; if (X < bx + 3 || X > bx + bw - 3 || Y < by + 3 || Y > by + bh - 3) continue;
        svgEl('circle', { class: 'wp-sd-peak', cx: X.toFixed(1), cy: Y.toFixed(1), r: (1.2 + 2.8 * top).toFixed(1) }, svg);
      }
    });
    var sign = function (x, y, t) { own.text(svg, 'wp-sd-sign', x, y + 6, t, 'middle'); };
    [0, 1].forEach(function (k) { var p = at(k); if (narrow) sign(p[0] + sw + gap / 2, sh / 2, '+'); else sign(sw / 2, p[1] + sh + gap / 2, '+'); });
    if (narrow) sign(W / 2, sh + 14, '='); else sign(sw + 23, H / 2, '=');
  };
  own.start('seed', function () {
    own('seed', {
      cls: 'wp-sdf', max: 640, sketch: true, canvas: true, draw: draw,
      slider: { label: 'phase <span class="m">Φ</span>', min: 0, max: 360, step: 5, value: 0, text: function (v) { return v + '°'; },
        ticks: [[0, 'lattice, 0°'], [180, 'honeycomb, 180°'], [function (v) { return v > 180 ? v - 180 : v + 180; }, 'change the sign']] },
      read: function (now) { var d = near(now.value), h = Math.cos(d * PI / 540); return [d < 90 ? 'one peak at every site' : d === 90 ? 'at the turning point' : d === 180 ? 'two equal peaks in place of one' : 'two peaks in place of one', 'highest <b>' + h.toFixed(2) + '</b>']; },
      lead: 'The three waves have to agree.', caption: 'Φ moves the third wave. At 0° all three crests meet at every site; at 180° they meet nowhere, and the start is a honeycomb. The app then changes its sign, which adds 180° to Φ.'
    });
  });
})();
