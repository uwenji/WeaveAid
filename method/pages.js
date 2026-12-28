/* Weave, the method pages: the frame the three pages share (Model, Assemble, Simulate).

   What a page gets from here, the same on all three:
     · the app's light or dark: the page reads the app's own setting and follows it
     · the top bar: back to the app, the three pages, Guide | Method, light / dark
     · the rail of the page: the workspace's own rail groups (pages/data/app.js) as the map of the page
     · Guide | Method: one switch for the depth, opening in Guide, remembered
     · the word list (one list for the three pages) and the part "How the three fit together"

   A page says which workspace it is with <body data-page="model">, and marks its sections:
     <section id="density" data-group="density">     a rail group of the app: name and icon come from the app
     <section id="display" data-nav="Display" data-icon="display">   a section of the page's own
   This file is loaded in the <head>, so the theme is set before anything is drawn. Plain script, no fetch. */
(function () {
  'use strict';
  const WP = (window.WeavePages = window.WeavePages || {});
  const root = document.documentElement;
  const el = (name, cls, parent, text) => { const e = document.createElement(name); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const store = {
    get(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };

  // ------------------------------------------------------------------ light and dark: the app's own setting
  const THEME = 'weave:shell:theme', DEPTH = 'weave:pages:depth';              // the first is the key shell/shell.js writes
  const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  const theme = () => { const t = store.get(THEME); return t === 'dark' || t === 'light' ? t : dark.matches ? 'dark' : 'light'; };
  const setTheme = (t, keep) => { root.dataset.theme = t; if (keep) store.set(THEME, t); const b = document.querySelector('.wp-theme'); if (b) b.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false'); };
  setTheme(theme());
  if (dark.addEventListener) dark.addEventListener('change', () => setTheme(theme()));          // follows the system until the switch is used, as the app does
  window.addEventListener('storage', (e) => { if (e.key === THEME || e.key === null) setTheme(theme()); if (e.key === DEPTH || e.key === null) setDepth(depth()); });   // key null: the storage was cleared
  const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  // ------------------------------------------------------------------ Guide | Method
  const depth = () => (store.get(DEPTH) === 'method' ? 'method' : 'guide');
  function setDepth(d, keep) {
    const anchor = keep ? firstInView() : null, y0 = anchor ? anchor.getBoundingClientRect().top : 0;
    root.dataset.depth = d; if (keep) store.set(DEPTH, d);
    document.querySelectorAll('.wp-depth button').forEach(b => { const on = b.dataset.depth === d; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - y0);                    // the place being read stays where it is
  }
  /** the first thing being read that stays when the depth changes: what the switch shows or hides cannot hold the place */
  function firstInView() {
    for (const s of document.querySelectorAll('main h1, main h2, main h3, main p, main li, main dt, main figure')) {
      if (s.closest('.wp-method, .wp-guide-only')) continue;
      const r = s.getBoundingClientRect(); if (r.height && r.top >= 44 && r.top < window.innerHeight) return s;
    }
    return null;
  }
  root.dataset.depth = depth();
  WP.setDepth = (d) => setDepth(d, true);

  // ------------------------------------------------------------------ the pages and the app
  const PAGES = [
    { id: 'model', name: 'Model', file: 'model.html', blurb: 'grow the lattice on a surface, edit it' },
    { id: 'assemble', name: 'Assemble', file: 'assemble.html', blurb: 'the weaving plan, step by step' },
    { id: 'simulate', name: 'Simulate', file: 'simulate.html', blurb: 'the woven structure under load' },
  ];
  const data = () => window.WeavePagesData || {};
  /** an icon of the app, by its name in icons/ */
  WP.icon = function (name, cls) { const s = el('span', 'wp-ic' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); const svg = data().app && data().app.icons[name]; if (svg) s.innerHTML = svg; return s; };

  // ------------------------------------------------------------------ the words: one list for the three pages
  WP.words = [
    ['surface', 'the shape a lattice is grown on'],
    ['lattice', 'the net of triangles grown on the surface, edge to edge; the three workspaces share it'],
    ['site', 'a corner of the lattice'],
    ['edge a', 'the length of a lattice edge, as you set it; the edges of a grown lattice come close to it'],
    ['valence', 'the number of neighbours of a site'],
    ['singular site', 'a site inside the lattice, not on its rim, with other than six neighbours: most often a 5 or a 7, now and then a 3, a 4, an 8 or a 9'],
    ['pair', 'two singular sites taken together: a 5 and a 7 side by side in Heal pairs, the two ends of a row of edges in Move pair'],
    ['rim', 'the open border of a lattice'],
    ['knot', 'where two laths cross, one over and one under; there is one at the middle of every lattice edge'],
    ['strand', 'one line of the weave through its knots, before it is cut; Model draws each strand as one lath'],
    ['family', 'one of three colours of strands, blue, yellow and red; Model tries to give two strands that cross different ones. On a lattice without singular sites the families are its three directions'],
    ['lath', 'the strip you weave with; the lath length is the length it comes in'],
    ['piece', 'a part of a strand, cut to length'],
    ['joint', 'where two pieces of one strand overlap; the overlap is counted in knots or given as a length'],
    ['discretisation', 'cutting the strands into pieces with joints'],
    ['pattern', 'the pattern of spots Model lets form on the surface; each spot becomes a site'],
    ['step', 'one step of that forming; Model counts them in the play bar'],
    ['freeze', 'Post Edit takes the lattice out of the forming pattern, so that its sites and edges can be edited; Unfreeze puts it back and drops the edits'],
    ['segment', 'the stretch of a lath from one knot to the next'],
    ['twist', 'how far a lath turns about its own length along one segment, in degrees; Model shows the turn that only 1 segment in 20 exceeds'],
    ['winding', 'the share of knots where a strand crosses itself, in percent'],
    ['Model option', 'the model\u2019s own settings, in the File menu: scale and size in all three, the top of the model in Model and Assemble, the units in Simulate'],
    ['play bar', 'the bar at the foot of the view that runs what plays over time: the growth in Model, the run in Simulate'],
    ['History bar', 'Assemble\u2019s play bar: the steps of the plan, to play or to go through one by one'],
    ['Setup, Display, Monitor', 'the three kinds of panel: what you set, headed by the rail group in front; what the view draws; what a run reports'],
  ];

  // ------------------------------------------------------------------ the part all three pages share
  /** who makes what, and who is offered it. dot: sets it · ring: is offered it · the line and its arrow: the way it goes */
  const FIT = [
    { name: 'the lattice', cells: ['dot r up', 'ring l in over', 'ring down'],                // Model hands it to each of the two: one line to Assemble, one over it to Simulate
      text: 'Model hands its lattice on when you leave Model. Assemble and Simulate take it the first time they open. After that they ask: <b>Update</b> or <b>Keep this one</b>. The scale travels with the lattice; each workspace sets it in File, Model option.',
      more: 'The picture shows the usual way. A lattice opened from a file or from Examples in Assemble or Simulate, or given a new scale there, is shared in the same way. Model cannot edit an opened lattice yet: once Assemble or Simulate has opened one, what you grow in Model stays in Model until you choose <b>Share Model\u2019s lattice</b>, on the notice or in the File menu. Simulate asks first when the laths of its scene are too wide for the lattice.' },
    { name: 'lath length and joints', cells: ['', 'dot r in', 'dot l in'],
      text: 'Assemble and Simulate both set them, in the same panel: Discretise in Assemble, Joints in Simulate. The other one says <b>Needs update</b>: <b>Update</b> or <b>Keep current</b>.' },
    { name: 'the relaxed shape', cells: ['', 'ring r in', 'dot l'],
      text: 'When a run in Simulate has converged, Assemble is offered the shape (hexagonal weave only): <b>Show relaxed shape</b> or <b>Keep designed shape</b>. A switch in Assemble\u2019s Display turns it on and off. The plan stays as it is.' },
  ];
  function buildFit(host, page) {
    host.classList.add('wp-fit');
    const grid = el('div', 'wp-fit-grid', host), head = el('div', 'wp-fit-row head', grid);
    el('div', 'wp-fit-name', head);
    for (const p of PAGES) { const c = el('div', 'wp-fit-ws' + (p.id === page ? ' here' : ''), head); c.appendChild(WP.icon(p.id)); el('b', null, c, p.name); el('span', null, c, p.id === page ? 'this page' : p.blurb); }
    el('div', 'wp-fit-text', head);
    for (const r of FIT) {
      const row = el('div', 'wp-fit-row', grid); el('div', 'wp-fit-name', row, r.name);
      r.cells.forEach((c, i) => { const cell = el('div', 'wp-fit-cell ' + c + (PAGES[i].id === page ? ' here' : ''), row); if (c) el('i', null, cell); if (/\b(up|over|down)\b/.test(c)) { el('s', 'o1', cell); el('s', 'o2', cell); } });
      const t = el('div', 'wp-fit-text', row); el('p', null, t).innerHTML = r.text; if (r.more) el('p', 'more', t).innerHTML = r.more;
    }
    const key = el('p', 'wp-fit-key', host);
    key.innerHTML = '<span class="k dot"><i></i></span> sets it <span class="k ring"><i></i></span> is offered it <span class="k arrow"></span> the way it goes';
  }
  function buildWords(host) {
    const dl = el('dl', 'wp-words', host);
    for (const [w, means] of WP.words) { const d = el('div', null, dl); el('dt', null, d, w); el('dd', null, d, means); }
  }

  // ------------------------------------------------------------------ build the frame
  const ready = []; WP.ready = (fn) => { if (ready.done) fn(); else ready.push(fn); };
  function build() {
    const body = document.body, page = body.dataset.page, cur = PAGES.find(p => p.id === page);
    // where the app is: beside the pages; a page opened from a folder cannot start the app there, so it points to the published one
    const app = (location.protocol === 'file:' && body.dataset.appPublic) || body.dataset.app || '../';
    const rail = (data().app && data().app.rail[page]) || [];

    // the top bar
    const top = el('header', 'wp-top'); body.insertBefore(top, body.firstChild);
    const back = el('a', 'wp-back', top); back.href = app + (cur ? '#' + cur.id : ''); back.title = cur ? 'Open ' + cur.name + ' in the app' : 'Open the app';
    el('span', 'arr', back, '\u2039'); el('span', 'brand', back, 'Weave'); if (cur) { el('span', 'app', back, '\u00b7'); el('span', 'ws', back, cur.name); }
    const seg = el('nav', 'wp-seg wp-pages', top); seg.setAttribute('aria-label', 'The three method pages');
    for (const p of PAGES) { const a = el('a', p.id === page ? 'on' : '', seg); a.href = p.file; a.appendChild(WP.icon(p.id, 'sm')); el('span', null, a, p.name); a.title = p.name + ': ' + p.blurb; if (p.id === page) a.setAttribute('aria-current', 'page'); }
    el('span', 'grow', top);
    const main = document.querySelector('main'), row = el('div', 'wp-pages-row'); row.appendChild(seg.cloneNode(true)); if (main) main.insertBefore(row, main.firstChild);   // on a phone the three pages stand under the bar
    const dp = el('div', 'wp-seg wp-depth', cur ? top : null);                                  // the notes page has one depth
     dp.setAttribute('role', 'group'); dp.setAttribute('aria-label', 'How deep the page goes');
    for (const [d, label, tip] of [['guide', 'Guide', 'what each tool does and when to use it'], ['method', 'Method', 'the guide, with the method and its equations beneath']]) { const b = el('button', null, dp, label); b.type = 'button'; b.dataset.depth = d; b.title = tip; b.addEventListener('click', () => setDepth(d, true)); }
    const tb = el('button', 'wp-theme', top); tb.type = 'button'; tb.title = 'light / dark: the same choice as in the app'; tb.setAttribute('aria-label', 'dark theme'); tb.setAttribute('aria-pressed', root.dataset.theme === 'dark' ? 'true' : 'false');
    const ti = WP.icon('theme', 'sm'); if (ti.firstChild) tb.appendChild(ti); else tb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor"/></svg>';
    tb.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
    setDepth(root.dataset.depth);
    const go = (t) => t.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
    // a link in the text that sets the depth; to Method it also goes to the first thing Method adds
    document.querySelectorAll('.wp-tl dt[data-ic]').forEach(dt => { const i = WP.icon(dt.dataset.ic, 'sm'); if (i.firstChild) dt.insertBefore(i, dt.firstChild); });   // a tool in a list of controls shows the app's own icon
    document.querySelectorAll('[data-set-depth]').forEach(b => b.addEventListener('click', () => { const d = b.dataset.setDepth; setDepth(d, true); const t = d === 'method' && document.querySelector('main .wp-method'); if (t) go(t); }));

    // the sections: a rail group of the app gets its name and its icon from the app
    const sections = [...document.querySelectorAll('main section[id]')].filter(s => s.dataset.group || s.dataset.nav);
    const nav = el('nav', 'wp-rail'); nav.setAttribute('aria-label', 'On this page'); body.insertBefore(nav, top.nextSibling);
    const links = new Map(); let lastWasGroup = null;
    for (const s of sections) {
      const g = s.dataset.group ? rail.find(r => r.id === s.dataset.group) : null;
      if (s.dataset.group && !g) console.warn('pages: the app has no rail group "' + s.dataset.group + '" (pages/data/app.js)');
      const h2 = s.querySelector(':scope > h2'), name = g ? g.name : s.dataset.nav || (h2 && h2.textContent) || s.id, icon = g ? g.icon : s.dataset.icon, isGroup = !!g || !!s.dataset.group;   // without the app's data the page still has its own names
      const tools = s.querySelector(':scope > ul.wp-tools[data-from-app]');                     // the tools of a rail group, as the app names them
      if (tools && g && g.tools.length) { tools.textContent = ''; for (const t of g.tools) el('li', null, tools, t.label); }
      if (lastWasGroup !== null && lastWasGroup !== isGroup) el('hr', null, nav);            // a rule between the app's rail groups and the page's own parts
      lastWasGroup = isGroup;
      const a = el('a', isGroup ? '' : 'more', nav); a.href = '#' + s.id; a.appendChild(WP.icon(icon)); el('span', null, a, name); links.set(s, a);
      s.dataset.name = name;
      // the head of a section: icon, name, and where it is in the app
      const h = s.querySelector(':scope > h2');
      if (h && !s.classList.contains('wp-hero')) {
        const head = el('header', 'wp-sec-head'); s.insertBefore(head, h); head.appendChild(WP.icon(icon)); head.appendChild(h);
        const where = s.dataset.where || (g ? 'rail \u00b7 ' + g.name : ''); if (where) el('span', 'wp-where', head, where);
      }
    }
    // the map on the first screen: the same list, with one line each
    const map = document.querySelector('[data-part="map"]');
    if (map) for (const s of sections) {
      if (!s.dataset.sum) continue;
      const a = el('a', 'wp-map-item' + (links.get(s).classList.contains('more') ? ' more' : ''), map); a.href = '#' + s.id;
      a.appendChild(links.get(s).querySelector('.wp-ic').cloneNode(true)); const t = el('span', 't', a); el('b', null, t, s.dataset.name); el('span', null, t, s.dataset.sum);
    }
    // which section is being read: the last one whose head has reached the place a link lands on.
    // At the foot of the page a short last part never gets there: then the part asked for by a link, or else the last one in view.
    let want = null; links.forEach((a, s) => a.addEventListener('click', () => { want = s; }));
    const mark = () => {
      if (!sections.length) return;
      let curS = sections[0]; const line = top.offsetHeight + 14 + 4, doc = document.documentElement;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) curS = s;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
        const w = want && sections.indexOf(want) > sections.indexOf(curS) ? want : sections[sections.length - 1];
        if (w.getBoundingClientRect().top < window.innerHeight) curS = w;
      } else want = null;
      links.forEach((a, s) => {
        const on = s === curS; if (a.classList.contains('on') === on) return;
        a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
        if (on && (nav.scrollWidth > nav.clientWidth || nav.scrollHeight > nav.clientHeight))      // a rail longer than the screen keeps the current part in sight
          nav.scrollTo({ left: a.offsetLeft - nav.clientWidth / 2 + a.offsetWidth / 2, top: a.offsetTop - nav.clientHeight / 2 + a.offsetHeight / 2, behavior: calm.matches ? 'auto' : 'smooth' });
      });
    };
    let tick = 0; window.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; mark(); }); }, { passive: true }); window.addEventListener('resize', mark); mark();

    // a link to something that only Method shows opens Method. A second click on the same link changes no address, so clicks are heard too.
    const byHash = (h) => { if (!h || h.length < 2 || h[0] !== '#') return null; let id = h.slice(1); try { id = decodeURIComponent(id); } catch (e) { /* a broken escape: taken as written */ } return document.getElementById(id); };
    const reveal = (t) => { if (t && t.closest('.wp-method') && root.dataset.depth !== 'method') { setDepth('method'); store.set(DEPTH, 'method'); t.scrollIntoView(); } };
    window.addEventListener('hashchange', () => reveal(byHash(location.hash))); reveal(byHash(location.hash));
    document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (a) reveal(byHash(a.getAttribute('href'))); });

    // a link into the app, or to a page of the app, is written from where the app is
    document.querySelectorAll('a[data-app-href]').forEach(a => { a.href = app + a.dataset.appHref; });
    // the shared parts
    document.querySelectorAll('[data-part="fit"]').forEach(h => buildFit(h, page));
    document.querySelectorAll('[data-part="words"]').forEach(buildWords);
    // equations, where the page has any: KaTeX, the copy the app already carries
    if (window.katex) document.querySelectorAll('.wp-tex').forEach(t => { try { setTex(t); } catch (e) { /* the source stays readable */ } });

    ready.done = true; ready.splice(0).forEach(fn => fn());
  }
  /** An equation of several parts, written with \qquad between them, is set part by part: on a narrow screen the parts stand
   *  under each other instead of running out of the box. The whole source stays in data-tex, for the copy button. */
  function setTex(t) {
    const tex = t.textContent.trim(), block = t.classList.contains('block'), parts = ['']; let depth = 0;
    for (const w of tex.split(/(\\begin|\\end|\\left(?![a-z])|\\right(?![a-z])|\\qquad(?![a-z])|\\.|[{}])/)) {
      if (w === '{' || w === '\\begin' || w === '\\left') depth++; else if (w === '}' || w === '\\end' || w === '\\right') depth--;
      if (w === '\\qquad' && depth === 0) parts.push(''); else parts[parts.length - 1] += w;
    }
    t.dataset.tex = tex;
    if (!block || parts.length < 2) { window.katex.render(tex, t, { displayMode: block, throwOnError: false }); return; }
    t.textContent = ''; t.classList.add('parts');
    parts.forEach(x => { const p = document.createElement('span'); p.className = 'wp-tex-part'; t.appendChild(p); window.katex.render(x.trim(), p, { displayMode: true, throwOnError: false }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
