/* A2, Assemble, Start (Method): what the weave becomes when Assemble plans on it: openings are sites, knots are edges, small openings are triangles. Host: fig-graph.
   Needs figures.js (WP.figure), own-kit.js (WP.own.start), data/snowman.js: a window on the snowman round one of its 5s. */
(function () {
  'use strict';
  var WP = window.WeavePages, L = WP.layers, D = window.WeavePagesData || {};
  WP.own.start('graph', function () {
    var S = D.snowman; if (!S) throw new Error('data/snowman.js');
    var five = 141, six = 109, edge = 245, tri = [108, 109, 141], sc = WP.scene(S, 'front');           // site 141 is a 5; edge 245 leaves it upwards; the triangle lies to its right
    if (S.val[five] !== 5 || (S.E[2 * edge] !== five && S.E[2 * edge + 1] !== five)) throw new Error('site ' + five + ' or edge ' + edge + ' of the snowman has changed');
    var mid = [0, 1].map(function (k) { return tri.reduce(function (a, i) { return a + sc.site(i)[k]; }, 0) / 3; }), f = S.facts, pale = function (scene, g) { return L.laths(scene, g, { run: function () { return 'wv'; } }); };
    WP.figure(document.getElementById('fig-graph'), {
      data: S, view: 'front', box: { site: five, w: 4.3, h: 3.2, dx: 0.45, dy: 0.1 }, maxHeight: 380, labelPx: 150, labelPxNarrow: 66, open: 'both',
      alt: 'A window on the snowman: the weave, then the weave pale with the lattice over it, then the lattice alone. Every opening is a site, every knot an edge, every small opening a triangle.',
      layers: { surface: L.surface, laths: L.laths, pale: pale, lattice: L.lattice, singular: L.singular },
      states: [
        { name: 'the weave', show: ['surface', 'laths'], note: 'What you hold: openings, knots, and small openings between three laths.' },
        { name: 'both', show: ['surface', 'pale', 'lattice', 'singular'], note: 'A site in every opening, and an edge through every knot to the next opening.' },
        { name: 'the graph', show: ['surface', 'lattice', 'singular'], note: 'What Assemble plans on. A plan takes the edges one after another, each once.' },
      ],
      labels: [
        { text: 'opening', at: { site: six }, side: 'right', y: 0.36, show: ['the weave'] }, { text: 'site', sub: 'an opening', at: { site: six }, side: 'right', y: 0.36, show: ['both', 'the graph'] },
        { text: 'knot', at: { knot: edge }, side: 'left', y: 0.3, show: ['the weave'] }, { text: 'edge', sub: 'a knot', at: { knot: edge }, side: 'left', y: 0.3, show: ['both', 'the graph'] },
        { text: 'small opening', short: 'small one', at: { point: mid }, side: 'right', y: 0.72, show: ['the weave'] }, { text: 'triangle', sub: 'a small opening', at: { point: mid }, side: 'right', y: 0.72, show: ['both', 'the graph'] },
        { text: 'five sides', at: { site: five }, side: 'left', y: 0.62, show: ['the weave'] }, { text: 'a 5', sub: 'five edges', at: { site: five }, side: 'left', y: 0.62, show: ['both', 'the graph'] },
      ],
      caption: '**The weave is a graph.** The whole snowman has ' + f.sites + ' sites, ' + f.knots + ' edges and ' + f.triangles + ' triangles: ' + f.sites + ' \u2212 ' + f.knots + ' + ' + f.triangles + ' = 2, as on every shape closed like a ball.'
    });
  });
})();
