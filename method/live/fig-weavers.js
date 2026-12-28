/* Assemble, Plan: two and three weavers on the canopy tree of Examples, as Assemble plans them. Host: fig-weavers.
   Needs figures.js, figures-live.js, figures-live.css, data/canopy-crew.js. After "Diagram — watch a plan" (planning_stocktake.html, November 2026):
   the tree turns under the pointer, a knot takes the colour of the weaver who makes it, and every weaver has a track over the steps. */
(function () {
  'use strict';
  var WP = window.WeavePages, htmlEl = WP.htmlEl, svgEl = WP.svgEl, own = WP.own, D = window.WeavePagesData || {}, NAME = 'ABC', LATE = 14, BANDS = 6, cam = { yaw: 0.62, pitch: -0.4 }, T = null, view = null, tones = null;

  /** the laths of the tree as half pieces, each from a knot to the middle of the way to the next; at a rim the half takes the state of the knot beside it */
  function tree() {
    if (T) return T; var Q = D.canopyCrew, X = Q.mid, N = Q.nrm, hw = 0.1 * Q.a, H = [], lines = [];
    Q.strands.forEach(function (s) {
      var K = s[0], n = K.length, pt = K.map(function (e) { return [X[3 * e], X[3 * e + 1], X[3 * e + 2]]; }), at = function (j) { return s[1] ? (j + n) % n : Math.max(0, Math.min(n - 1, j)); };
      var side = K.map(function (e, j) { var a = pt[at(j - 1)], b = pt[at(j + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = [N[3 * e], N[3 * e + 1], N[3 * e + 2]], c = [m[1] * t[2] - m[2] * t[1], m[2] * t[0] - m[0] * t[2], m[0] * t[1] - m[1] * t[0]], l = Math.hypot(c[0], c[1], c[2]) || 1; return c.map(function (v) { return v / l * hw; }); });
      for (var j = 0; j < (s[1] ? n : n - 1); j++) {
        var k = at(j + 1), p = pt[j], q = pt[k], u = side[j], v = side[k], f = u[0] * v[0] + u[1] * v[1] + u[2] * v[2] < 0 ? -1 : 1, mp = [0, 1, 2].map(function (i) { return (p[i] + q[i]) / 2; }), ms = [0, 1, 2].map(function (i) { return (u[i] + f * v[i]) / 2; });
        H.push({ e: K[j], by: K[k], over: s[2][j] === '1', p: p, u: u, q: mp, v: ms }, { e: K[k], by: K[j], over: s[2][k] === '1', p: q, u: v, q: mp, v: ms.map(function (x) { return f * x; }) }); lines.push([p, q]);
      }
    });
    return (T = { halves: H, lines: lines, Q: Q });
  }
  /** the tree on the paper, far to near; made again when it is turned or its size changes */
  function look(W, H) {
    var key = [W, H, cam.yaw.toFixed(3), cam.pitch.toFixed(3)].join(); if (view && view.key === key) return view;
    var t = tree(), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), as = Math.abs(sp), top = 160 * cp + 250 * as, foot = Math.min(160 * cp - 250 * as, -160 * cp - 30 * as), S = Math.min((W - 24) / 506, (H - 30) / (top - foot)), mid = (top + foot) / 2;
    var pr = function (p) { var x = p[0] * cy - p[1] * sy, y = p[0] * sy + p[1] * cy; return [W / 2 + S * x, H / 2 - S * (p[2] * cp + y * sp - mid), p[2] * sp - y * cp]; }, dir = function (p) { var x = p[0] * cy - p[1] * sy, y = p[0] * sy + p[1] * cy; return [S * x, -S * (p[2] * cp + y * sp)]; }, N = t.Q.nrm;
    var F = t.halves.map(function (h) {
      var a = pr(h.p), b = pr(h.q), u = dir(h.u), v = dir(h.v), face = N[3 * h.e + 2] * sp - (N[3 * h.e] * sy + N[3 * h.e + 1] * cy) * cp > 0;
      return { h: h, z: a[2] + (h.over === face ? 0.01 : -0.01), band: Math.max(0, Math.min(BANDS - 1, Math.floor((a[2] + 262) / 524 * BANDS))), c: [a[0] + u[0], a[1] + u[1], b[0] + v[0], b[1] + v[1], b[0] - v[0], b[1] - v[1], a[0] - u[0], a[1] - u[1]] };
    }).sort(function (a, b) { return a.z - b.z; });
    return (view = { key: key, S: S, faces: F, lines: t.lines.map(function (l) { return [pr(l[0]), pr(l[1])]; }), pr: pr });
  }
  var mix = function (a, b, f) { return a.map(function (v, i) { return v + (b[i] - v) * f; }); }, css = function (c) { return 'rgb(' + c.map(Math.round).join(',') + ')'; }, rgb = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); };

  function paint(ctx, W, H, plan, k) {
    var V = look(W, H), c = own.colour, ground = c('--panel'), dark = ground[0] < 128, i, last = [-1, -1, -1], late = {};
    if (!tones || tones.dark !== dark) { tones = D.canopyCrew.colours.map(function (h) { h = rgb(h); return [mix(h, dark ? ground : [255, 255, 255], dark ? 0.3 : 0.42), dark ? mix(h, [255, 255, 255], 0.16) : h].map(function (t) { return Array.from({ length: BANDS }, function (_, b) { return css(mix(t, ground, 0.42 * (1 - b / (BANDS - 1)))); }); }); }); tones.dark = dark; }
    for (i = k - 1; i >= 0; i--) { var w = NAME.indexOf(plan.who[i]); if (last[w] < 0) last[w] = i; if ((late[w] = (late[w] || 0) + 1) <= LATE) late['s' + i] = 1; }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.beginPath(); V.lines.forEach(function (l) { ctx.moveTo(l[0][0], l[0][1]); ctx.lineTo(l[1][0], l[1][1]); }); ctx.strokeStyle = css(mix(c('--fam-x'), ground, 0.55)); ctx.lineWidth = 0.8; ctx.stroke();
    var edge = dark ? 'rgba(0,0,0,.6)' : 'rgba(0,0,0,.42)'; ctx.lineWidth = Math.max(0.5, Math.min(0.9, V.S * 0.7));
    V.faces.forEach(function (f) {
      var s = plan.knot[f.h.e]; if (s < 0) s = plan.knot[f.h.by]; if (s < 0 || s >= k) return; var q = f.c;
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath(); ctx.fillStyle = tones[NAME.indexOf(plan.who[s])][late['s' + s] && k < plan.who.length ? 1 : 0][f.band]; ctx.fill();
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.moveTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.strokeStyle = edge; ctx.stroke();
    });
    return { pr: V.pr, last: last };
  }

  own.start('weavers', function () {
    var Q = D.canopyCrew; if (!Q) throw new Error('data/canopy-crew.js');
    var plan = function (now) { return Q.plans[now.state && now.state.name.indexOf('Three') === 0 ? 3 : 2]; }, last = function (now) { return plan(now).who.length; }, X = Q.sites, cv = document.createElement('canvas'), Hv = 0;
    [2, 3].forEach(function (K) {   // what is made up to each step, by weaver
      var p = Q.plans[K], n = p.who.length, per = []; p.knot.forEach(function (s) { if (s >= 0) per[s] = (per[s] || 0) + 1; }); p.made = [];
      for (var w = 0; w < K; w++) { var c = 0, m = [0]; for (var i = 0; i < n; i++) { if (p.who[i] === NAME[w]) c += per[i] || 0; m.push(c); } p.made.push(m); }
      p.from = p.starts.map(function (_, w) { return p.who.indexOf(NAME[w]); }); p.to = p.starts.map(function (_, w) { return p.who.lastIndexOf(NAME[w]); });
    });
    var api = own('weavers', {
      cls: 'wp-cw', max: 680, canvas: true, open: 'Two weavers',
      states: [
        { name: 'Two weavers', note: 'A starts at the foot of the tree, B at the site farthest from A, on the rim of the canopy. A weaves the trunk and part of the canopy and is done after step 321, B after step 386.' },
        { name: 'Three weavers', note: 'A starts at the foot, B and C on the rim of the canopy. A weaves the trunk and is done after step 257. B and C share the canopy, to step 380.' }
      ],
      enter: function (st, api) { api.stop(); api.set(api.now.value); api.draw(); },
      slider: { label: 'step', min: 1, max: 386, step: 1, value: 130, maxOf: last, play: function (now) { return 14000 / last(now); }, text: function (v, now) { return v + ' of ' + last(now); } },
      draw: function (stage, W, now) {
        var p = plan(now), K = p.starts.length, n = p.who.length, k = Math.min(now.value, n), wide = W >= 520, d = Math.min(3, window.devicePixelRatio || 1); Hv = Math.round(W * (wide ? 0.62 : 0.8));
        var wrap = htmlEl('div', 'wp-cw-in', stage); wrap.style.width = W + 'px'; wrap.appendChild(cv); cv.width = Math.round(W * d); cv.height = Math.round(Hv * d); cv.style.width = W + 'px'; cv.style.height = Hv + 'px';
        var ctx = cv.getContext('2d'); ctx.scale(d, d); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The canopy tree woven by ' + (K === 2 ? 'two' : 'three') + ' weavers, after step ' + k + ' of ' + n + '.');
        var at = paint(ctx, W, Hv, p, k), svg = own.svg(wrap, W, Hv), spot = function (v) { return at.pr([X[3 * v], X[3 * v + 1], X[3 * v + 2]]); }, knot = function (e) { return at.pr([Q.mid[3 * e], Q.mid[3 * e + 1], Q.mid[3 * e + 2]]); };
        p.jumps.forEach(function (j) { if (j[0] < k && k - j[0] <= 12 && k < n) { var a = knot(j[2]), b = knot(j[3]); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 12) own.arrow(svg, 'wp-cw-jump', a, b, 8); } });
        p.starts.forEach(function (v, w) { var q = spot(v); svgEl('circle', { class: 'wp-cw-start w' + NAME[w], cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: 5.5 }, svg); });
        p.starts.forEach(function (v, w) { var q = at.last[w] < 0 ? null : spot(p.site[at.last[w]]); if (!q) return; var g = svgEl('g', { class: 'wp-cw-at w' + NAME[w] + (k > p.to[w] ? ' done' : '') }, svg); svgEl('circle', { cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: 10.5 }, g); own.text(g, '', q[0], q[1] + 4.4, NAME[w], 'middle'); });
        // the tracks: every weaver over the steps
        var row = wide ? 27 : 41, Ht = K * row + 22, tr = own.svg(wrap, W, Ht), x0 = 32, x1 = W - (wide ? 190 : 4), x = function (s) { return x0 + (x1 - x0) * s / n; }; tr.setAttribute('class', 'wp-cw-tracks');
        for (var w = 0; w < K; w++) {
          var y = w * row + (wide ? 4 : 20), c = 'w' + NAME[w], js = p.jumps.filter(function (j) { return j[1] === w; }), jn = js.filter(function (j) { return j[0] < k; }).length;
          var chip = svgEl('g', { class: 'wp-cw-chip ' + c }, tr), cy = wide ? y - 2 : y - 9; svgEl('rect', { x: 1, y: cy, width: 21, height: 21, rx: 5 }, chip); own.text(chip, '', 11.5, cy + 15, NAME[w], 'middle');
          svgEl('rect', { class: 'wp-cw-track', x: x0, y: y, width: (x1 - x0).toFixed(1), height: 17, rx: 3 }, tr);
          svgEl('rect', { class: 'wp-cw-span ' + c, x: x(p.from[w]).toFixed(1), y: y, width: (x(p.to[w] + 1) - x(p.from[w])).toFixed(1), height: 17, rx: 3 }, tr);
          if (k > p.from[w]) svgEl('rect', { class: 'wp-cw-made ' + c, x: x(p.from[w]).toFixed(1), y: y, width: Math.max(2, x(Math.min(k, p.to[w] + 1)) - x(p.from[w])).toFixed(1), height: 17, rx: 3 }, tr);
          js.forEach(function (j) { svgEl('path', { class: 'wp-cw-tick', d: 'M' + x(j[0] + 0.5).toFixed(1) + ' ' + (y + 6) + 'v11' }, tr); });
          var tx = own.text(tr, 'wp-cw-num', wide ? x1 + 14 : x0, wide ? y + 13 : y - 6, ''); svgEl('tspan', { class: 'v' }, tx).textContent = String(p.made[w][k]); svgEl('tspan', null, tx).textContent = ' of ' + p.share[w] + ' knots' + (js.length ? ' \u00b7 ' : ''); if (js.length) { svgEl('tspan', { class: 'v' }, tx).textContent = String(jn); svgEl('tspan', null, tx).textContent = jn === 1 ? ' jump' : ' jumps'; }
        }
        svgEl('path', { class: 'wp-cw-now', d: wide ? 'M' + x(k).toFixed(1) + ' 0V' + (K * row - 2) : p.starts.map(function (_, w) { return 'M' + x(k).toFixed(1) + ' ' + (w * row + 17) + 'v23'; }).join('') }, tr);
        own.text(tr, 'wp-own-t', x0, Ht - 5, '1'); own.text(tr, 'wp-own-t', x1, Ht - 5, n + ' steps', 'end');
      },
      read: function (now) { var p = plan(now); return ['<b>' + p.pieces + '</b> pieces', '<b>' + p.joints + '</b> joints', 'with one weaver <b>' + Q.plans[1].pieces + '</b> and <b>' + Q.plans[1].joints + '</b>']; },
      lead: 'Every site goes to the nearest start.', caption: 'The canopy tree of Examples, 419 sites, with the start on auto, the profile balanced and Tune pressed once, from laths of 100 cm. Strong: the last steps of a weaver. Pale: woven. A ring marks a start, a letter where the weaver is, red a jump. Drag the tree to turn it.'
    });
    // the tree turns with the pointer; on a touch screen a finger that moves up or down still scrolls the page
    var st = document.querySelector('#fig-weavers .wp-chart-stage'), down = null, wait = 0; if (!api || !st) return;
    st.addEventListener('pointerdown', function (e) { if (e.clientY - st.getBoundingClientRect().top > Hv) return; if (e.pointerType === 'mouse') e.preventDefault(); down = [e.clientX, e.clientY, cam.yaw, cam.pitch]; st.setPointerCapture(e.pointerId); });
    st.addEventListener('pointermove', function (e) { if (!down) return; cam.yaw = down[2] + (e.clientX - down[0]) * 0.008; cam.pitch = Math.max(-1.45, Math.min(1.45, down[3] + (e.clientY - down[1]) * 0.006)); if (!wait) wait = requestAnimationFrame(function () { wait = 0; api.draw(); }); });
    ['pointerup', 'pointercancel'].forEach(function (t) { st.addEventListener(t, function () { down = null; }); });
  });
})();
