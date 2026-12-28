/* Weave, the method pages: figures-live.js, an addition to the figure kit for the figures that draw themselves in screen pixels
   and answer a slider or a choice. Needs figures.js (WP.svgEl, WP.htmlEl, WP.player, WP.ramp) and figures-live.css. Plain script, no data of its own.
     WP.own(id, spec)   sets up the host fig-<id>: a stage that is drawn again when its width changes, then what steers it, then the caption
       spec.cls         a class for the host
       spec.max         the widest the drawing gets, in px (640)
       spec.draw(stage, W, now)   draws afresh; now = what stands at the controls: {state, value, choice}
       spec.states      the kit's row of states: [{name, note, …}], spec.open names the first one shown
       spec.badge(st)   what stands in the round of a state's button instead of its number: {text, cls}
       spec.slider      {label, min, max, step, value, text(v, now), ticks: [[v or function (value now), 'name'], …],
                        play: ms per step, for a round play button before it; maxOf(now): the largest value of the state shown, where that changes}
       spec.choice      {label, options: [[key, 'name'], …], value, pick(now): the slider's value for what is chosen}: buttons over the drawing; now.choice
       spec.enter(st, api)  what happens when a state is picked, where the slider then moves by itself; spec.halt() ends that when the slider is taken in hand
       spec.read(now)   what is read under the drawing: a list of short pieces, as HTML
       spec.canvas      true: drawn again when the theme changes (own.colour reads a token as [r, g, b])
       spec.sketch      true: the caption says "sketch"
       spec.lead, spec.caption, spec.alt
     WP.own.svg(stage, W, H, alt)  an svg of W × H px;  WP.own.text(svg, cls, x, y, text, anchor) */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, htmlEl = WP.htmlEl;
  WP.own = function (id, spec) {
    var el = document.getElementById('fig-' + id); if (!el) return null;
    el.classList.add('wp-fig', 'wp-chart', 'wp-own'); if (spec.cls) el.classList.add(spec.cls); el.textContent = '';
    var pick = spec.choice ? htmlEl('div', 'wp-own-choice', el) : null, stage = htmlEl('div', 'wp-chart-stage', el), read = spec.read ? htmlEl('p', 'wp-own-read', el) : null;
    var now = { state: null, value: spec.slider ? spec.slider.value : null, choice: spec.choice ? spec.choice.value : null }, lastW = -1;
    var draw = function (force) {
      var W = Math.min(stage.clientWidth, spec.max || 640); if (!W || (force !== true && W === lastW)) return; lastW = W;
      stage.textContent = ''; spec.draw(stage, W, now); if (read) read.innerHTML = spec.read(now).map(function (s) { return '<span>' + s + '</span>'; }).join(' ');
    };
    var api = { now: now, draw: function () { draw(true); } }, input = null, out = null;
    if (spec.slider) {
      var s = spec.slider, row = htmlEl('div', 'wp-own-slider', el), run = null, btn = null, top = function () { return s.maxOf && (now.state || !spec.states) ? s.maxOf(now) : s.max; };
      var stop = function () { if (spec.halt) spec.halt(); if (run) clearInterval(run); run = null; if (btn) { btn.classList.remove('on'); btn.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z"/></svg>'; btn.setAttribute('aria-label', 'Play'); } };
      if (s.play) {
        btn = htmlEl('button', 'wp-fig-play', row); btn.type = 'button'; stop();
        btn.addEventListener('click', function () { if (run) return stop(); if (now.value >= top()) set(+s.min); btn.classList.add('on'); btn.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 1h3v10h-3zM7.5 1h3v10h-3z"/></svg>'; btn.setAttribute('aria-label', 'Pause'); run = setInterval(function () { if (now.value >= top()) return stop(); set(now.value + (+s.step)); }, typeof s.play === 'function' ? s.play(now) : s.play); });
      }
      var lab = htmlEl('label', 'wp-own-name', row); lab.innerHTML = s.label;
      input = htmlEl('input', null, row); input.type = 'range'; input.min = s.min; input.max = s.max; input.step = s.step; input.value = s.value; input.id = 'wp-slider-' + id; lab.htmlFor = input.id;
      out = htmlEl('output', 'wp-own-val', row);
      var set = function (v) { var hi = top(); v = Math.min(v, hi); now.value = v; input.max = hi; input.value = v; input.setAttribute('aria-valuetext', s.text(v, now)); out.textContent = s.text(v, now); input.style.setProperty('--at', (100 * (v - s.min) / (hi - s.min)).toFixed(1) + '%'); if (lastW > 0) draw(true); };
      input.addEventListener('input', function () { stop(); set(+input.value); });
      if (s.ticks) { var tk = htmlEl('div', 'wp-own-ticks', el); s.ticks.forEach(function (t) { var b = htmlEl('button', 'wp-own-tick', tk, t[1]); b.type = 'button'; b.addEventListener('click', function () { stop(); set(typeof t[0] === 'function' ? t[0](now.value) : t[0]); }); }); }
      api.set = set; api.stop = stop; if (!spec.states) set(s.value);
    }
    if (spec.states) {
      WP.player(el, spec.states, function (st) { now.state = st; if (spec.enter) return spec.enter(st, api); if (api.stop) { api.stop(); api.set(spec.slider.maxOf ? spec.slider.maxOf(now) : now.value); } if (lastW > 0) draw(true); }, null, spec.open);
      if (spec.badge) el.querySelectorAll('.wp-fig-step').forEach(function (b, i) { var g = spec.badge(spec.states[i]), n = b.querySelector('.n'); n.textContent = g.text; if (g.cls) n.className = 'n ' + g.cls; if (g.only) { b.querySelector('.t').className = 'wp-sr'; b.classList.add('only'); } });
    }
    if (pick) {
      if (spec.choice.label) htmlEl('span', 'wp-own-name', pick, spec.choice.label);
      var bs = spec.choice.options.map(function (o) { var b = htmlEl('button', 'wp-own-tick', pick, o[1]); b.type = 'button'; b.addEventListener('click', function () { now.choice = o[0]; mark(); if (api.stop) { api.stop(); api.set(spec.choice.pick ? spec.choice.pick(now) : spec.slider.maxOf ? spec.slider.maxOf(now) : now.value); } draw(true); }); return b; });
      var mark = function () { bs.forEach(function (b, i) { var on = spec.choice.options[i][0] === now.choice; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }; mark();
    }
    if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(stage); window.addEventListener('resize', function () { draw(); }); draw();
    if (spec.canvas && window.MutationObserver) new MutationObserver(function () { draw(true); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });   // a canvas holds colours, not tokens: drawn again when light and dark change
    if (spec.lead) {
      var cap = htmlEl('p', 'wp-fig-cap', el); if (spec.sketch) htmlEl('span', 'wp-sketch', cap, 'sketch');
      htmlEl('b', 'wp-fig-lead', cap, spec.lead); if (spec.caption) cap.appendChild(document.createTextNode(' ' + spec.caption));
    }
    return api;
  };
  WP.own.svg = function (stage, W, H, alt) { var s = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H }, stage); if (alt) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', alt); } else s.setAttribute('aria-hidden', 'true'); return s; };
  /* a short label that holds a number is set as the page sets numbers, in Plex Mono */
  WP.own.text = function (svg, cls, x, y, t, anchor) { if (/^wp-own-t\b/.test(cls) && /\d/.test(String(t)) && String(t).length <= 12) cls += ' num'; var e = svgEl('text', { class: cls, x: x.toFixed(1), y: y.toFixed(1) }, svg); if (anchor) e.setAttribute('text-anchor', anchor); e.textContent = t; return e; };
  WP.own.path = function (P, close) { return 'M' + P.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('L') + (close ? 'Z' : ''); };
  /** a colour token as [r, g, b], as it stands in the theme of the moment */
  WP.own.colour = function (name) {
    var c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.canvas.width = c.canvas.height = 1; c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); c.fillRect(0, 0, 1, 1); var d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
  };
  /** the growth pattern u in the colours the app shows it in (the key of the page's growth figure): t from 0, low, to 1, high, as [r, g, b] */
  var STOPS = ['#7f0e8c', '#8168a5', '#778aaf', '#68a1b1', '#5ab3b0', '#66c2a9', '#93ce95', '#c1d76d', '#e5dc5f'].map(function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); });
  WP.own.pattern = function (t) { var x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i; return [0, 1, 2].map(function (k) { return STOPS[i][k] + (STOPS[i + 1][k] - STOPS[i][k]) * f; }); };
  WP.own.patternStops = ['#7f0e8c', '#8168a5', '#778aaf', '#68a1b1', '#5ab3b0', '#66c2a9', '#93ce95', '#c1d76d', '#e5dc5f'];
  /** one arrow from p to q, its head h px long */
  WP.own.arrow = function (svg, cls, p, q, h) {
    var a = Math.atan2(q[1] - p[1], q[0] - p[0]), g = svgEl('g', { class: cls }, svg), b = [q[0] - h * 0.8 * Math.cos(a), q[1] - h * 0.8 * Math.sin(a)];
    svgEl('path', { d: WP.own.path([p, b]), fill: 'none' }, g);
    svgEl('path', { class: 'head', d: WP.own.path([q, [q[0] - h * Math.cos(a - 0.42), q[1] - h * Math.sin(a - 0.42)], [q[0] - h * Math.cos(a + 0.42), q[1] - h * Math.sin(a + 0.42)]], true) }, g); return g;
  };
  /** the figure's functions run when the page is read; what fails says so in its place */
  WP.own.start = function (id, fn) {
    var run = function () { var h = document.getElementById('fig-' + id); if (!h) return; try { fn(); } catch (err) { console.error('figure ' + id + ':', err); h.textContent = 'not drawn: ' + (err && err.message || err); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  };
})();
