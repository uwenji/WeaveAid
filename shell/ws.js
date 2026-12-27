// The handle through which the modules of a workspace reach the page.
//
// Each of the three apps is mounted in a shadow root of its own (shell.js · mount), so their pages, ids and style
// sheets cannot collide. tools/import_apps.py rewrites the few places where a module reaches out of that box to go
// through `WS` instead (see its header for the list). `WS` is one object per workspace, made here; the shell fills in
// host / root / body before it imports the workspace's app.js.
//
// This file is also loaded inside the apps' workers (their modules import ../ws.js): nothing here may touch the
// page when it is imported.

const G = (globalThis.__weave ??= { ws: {}, dark: false, darkListeners: new Set(), onHash: null });

/** the theme, as the apps ask for it: a stand-in for matchMedia('(prefers-color-scheme: dark)'). The apps stay on
 *  "follow the system", and the system they follow is the shell's light / dark switch (shell.js · setTheme). */
const darkQuery = {
  get matches() { return G.dark; },
  media: '(prefers-color-scheme: dark)',
  addEventListener(type, fn) { if (type === 'change') G.darkListeners.add(fn); },
  removeEventListener(type, fn) { G.darkListeners.delete(fn); },
  addListener(fn) { G.darkListeners.add(fn); },
  removeListener(fn) { G.darkListeners.delete(fn); },
};

/** an event as a listener on window or document should see it: inside a shadow root the browser reports the host as
 *  the target; the apps test e.target ("is this a text field?"), so they get the element the event started on */
const real = (e) => {
  if (typeof e.composedPath !== 'function') return e;
  const path = e.composedPath(); if (!path.length || path[0] === e.target) return e;
  return new Proxy(e, { get(t, k) { if (k === 'target' || k === 'srcElement') return path[0]; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
};
const ALWAYS = new Set(['resize', 'pageshow', 'pagehide', 'beforeunload']);      // not tied to the workspace in front
/** events that name a second element (where the pointer or the focus came from, or went to): when both elements are
 *  inside the same shadow root the browser never lets the event out of it, so a listener on document misses it. An
 *  app that asks for one of these on document is given its own root instead (Simulate's info marks: shown on hover,
 *  gone when the pointer leaves) */
const INSIDE = new Set(['pointerover', 'pointerout', 'mouseover', 'mouseout', 'focusin', 'focusout']);

function make(name) {
  const inPage = typeof document !== 'undefined', waiting = new Set();
  let active = false;
  const ws = {
    name,
    host: null, root: null, body: null,                                         // set by the shell before app.js is imported
    app: null,                                                                  // set by the last line of the imported app.js
    get active() { return active; },
    set active(v) {                                                             // coming to the front: the waiting frames run now, not a second later
      v = !!v; if (v === active) return; active = v;
      if (v) { const now = [...waiting]; waiting.clear(); for (const w of now) { clearTimeout(w.t); requestAnimationFrame(w.cb); } }
    },
    docEl: inPage ? document.createElement('div') : null,                       // where an app's own data-theme goes: nowhere
    base: new URL(`../${name}/`, import.meta.url).href,
    remap: null,                                                                // set by a workspace definition: a file of the app that lives elsewhere (the examples folder)
    url(rel) { return (ws.remap && ws.remap(rel)) || new URL(rel, ws.base).href; },
    // ---- the address: the page is weave/#<workspace>:<the workspace's own hash>
    sub: '', hashListeners: [],
    get hash() { return ws.sub ? '#' + ws.sub : ''; },
    setHash(h) { ws.sub = String(h || '').replace(/^#/, ''); G.onHash?.(ws); },
    get search() { return globalThis.location ? location.search : ''; },
    get href() { return ws.base; },
    set href(_) { location.reload(); },                                         // "reset all settings" reloads the page
    get pathname() { return location.pathname; },
    // ---- settings kept in the browser: the combined app has its own copy, apart from the three single apps
    storage: {
      getItem: (k) => localStorage.getItem('weave:' + k),
      setItem: (k, v) => localStorage.setItem('weave:' + k, v),
      removeItem: (k) => localStorage.removeItem('weave:' + k),
    },
    darkQuery,
    // ---- listeners on window / document: only while this workspace is in front
    onWindow(type, fn, opts) { listen(window, type, fn, opts); },
    onDocument(type, fn, opts) { listen(document, type, fn, opts); },
    // ---- the frame loop: at the screen's rate in front. Behind, the frames wait, so a hidden view costs the one in
    //      front nothing; only while the workspace says it is running (runsBehind, set by the shell: a formation or a
    //      solve going on) one frame a second gets through, and the run goes on slowly
    runsBehind: null,
    frame(cb) {
      if (active) { requestAnimationFrame(cb); return; }
      const w = { cb, t: 0 }; waiting.add(w);
      const arm = () => { w.t = setTimeout(() => { let run = false; try { run = !!ws.runsBehind?.(); } catch (e) { /* not ready */ } if (run) { waiting.delete(w); cb(performance.now()); } else arm(); }, 1000); };
      arm();
    },
    noop() {},
    /** what was read from a file, without the sign that would make its names HTML (quotes: without " as well, for attributes) */
    plain: function plain(x, quotes = false) {
      if (typeof x === 'string') { const t = x.replace(/</g, '‹'); return quotes ? t.replace(/"/g, '″') : t; }
      if (Array.isArray(x)) return x.map((v) => plain(v, quotes));
      return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [plain(k, quotes), plain(v, quotes)])) : x;
    },
  };
  function listen(target, type, fn, opts) {
    if (type === 'hashchange') { ws.hashListeners.push(fn); return; }
    if (target === document && INSIDE.has(type) && ws.root) target = ws.root;
    target.addEventListener(type, (e) => { if (ws.active || ALWAYS.has(type)) fn.call(target, real(e)); }, opts);
  }
  return ws;
}

export function workspace(name) { return (G.ws[name] ??= make(name)); }
export const weave = G;
