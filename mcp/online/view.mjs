// WeaveAid inside the conversation (MCP Apps): Claude shows this page in the chat, on a phone as a full screen with the
// chat line over it. The page is index.html as it is, with every address made whole, because it is served from the
// app's own place on the web and not from Claude's. The commands come over the same link as for a page in a browser,
// with a code that the tool's answer brings along: nobody types anything.
import page from '../../index.html';

/** runs before everything else, inside the frame */
function start(home) {
  // a worker may not come from another address: a small one of our own fetches it
  const W = window.Worker; window.Worker = class extends W { constructor(u, o) { const s = String(u); super(s.startsWith('blob:') || s.startsWith('data:') ? s : URL.createObjectURL(new Blob([o?.type === 'module' ? `import ${JSON.stringify(s)};` : `importScripts(${JSON.stringify(s)});`], { type: 'text/javascript' })), o); } };
  // a frame without a place of its own: what the app keeps lasts as long as the frame; and its address cannot change
  for (const k of ['localStorage', 'sessionStorage']) try { window[k].length; } catch { const m = new Map(); Object.defineProperty(window, k, { value: { getItem: (n) => m.get(n) ?? null, setItem: (n, v) => { m.set(n, String(v)); }, removeItem: (n) => { m.delete(n); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } }); }
  for (const k of ['replaceState', 'pushState']) { const f = history[k].bind(history); history[k] = (...a) => { try { f(...a); } catch { /* the address stays */ } }; }
  // Claude's side of the frame: hello, then the answer of the tool that opened it
  let n = 0, can = {}; const ask = new Map(), say = (m) => parent.postMessage({ jsonrpc: '2.0', ...m }, '*'), call = (method, params) => new Promise((ok, no) => { const id = ++n; ask.set(id, { ok, no }); say({ id, method, params }); });
  window.weaveLink = new Promise((ok) => addEventListener('message', ({ source, data: d }) => {
    if (source !== parent || d?.jsonrpc !== '2.0') return;
    if (d.id != null && !d.method) { const a = ask.get(d.id); ask.delete(d.id); return d.error ? a?.no(d.error) : a?.ok(d.result); }
    if (d.method === 'ui/notifications/tool-result') { const r = d.params?.structuredContent; if (r?.page && r?.link) ok({ code: r.page, link: r.link }); }
    else if (d.method === 'ui/notifications/host-context-changed') fit(d.params || {});
    else if (d.id != null) say({ id: d.id, result: {} });
  }));
  call('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'WeaveAid', version: '1' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } }).then((r) => {
    can = r?.hostCapabilities || {}; say({ method: 'ui/notifications/initialized' }); fit(r?.hostContext || {});
  });
  // files and other pages go through Claude: a frame may not save or open a window by itself
  const blobs = new Map(), make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = make(b); if (b instanceof Blob) blobs.set(u, b); return u; }; URL.revokeObjectURL = (u) => { blobs.delete(u); drop(u); };
  const visit = (u) => { call('ui/open-link', { url: new URL(u, home).href }).catch(() => {}); return null; };
  window.open = visit;
  window.weaveHost = { async save(name, type, data) {
    if (!can.downloadFile) return false; try { return !(await call('ui/download-file', { contents: [{ type: 'resource', resource: { uri: `file:///${encodeURIComponent(name)}`, mimeType: type || 'application/octet-stream', blob: data } }] }))?.isError; } catch { return false; } } };
  function give(a) {                                                             // → true: this was a file, or another page
    if (a.hasAttribute('download')) { const b = blobs.get(a.href), name = a.download || 'weaveaid'; if (!b) return false; const r = new FileReader(); r.onload = async () => { if (!(await window.weaveHost.save(name, b.type, r.result.split(',')[1] || ''))) note('Claude does not take files from here. Open WeaveAid in the browser to save them.'); }; r.readAsDataURL(b); return true; }
    if (/^https?:/.test(a.href) && (a.target === '_blank' || new URL(a.href).origin !== location.origin)) { visit(a.href); return true; } return false;
  }
  const press = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!give(this)) press.call(this); };
  addEventListener('click', (e) => { const a = e.composedPath().find((x) => x instanceof HTMLAnchorElement); if (a && give(a)) e.preventDefault(); }, true);
  const note = (t) => { const p = document.createElement('div'); p.setAttribute('role', 'alert'); p.textContent = t; p.style.cssText = 'position:fixed;z-index:120;left:12px;right:12px;top:60px;margin:auto;max-width:360px;font:14px/1.4 "IBM Plex Sans",sans-serif;color:var(--fg,#212324);background:var(--panel,#fbfbfa);border:1px solid var(--border,#dcdcd9);border-radius:8px;padding:10px 14px;box-shadow:0 4px 14px #0004'; document.body.append(p); setTimeout(() => p.remove(), 6000); };
  // light and dark as Claude has it, where the app asks for the system
  const media = window.matchMedia.bind(window), asks = new Set(); let dark = null;
  window.matchMedia = (q) => { const m = media(q); if (!/prefers-color-scheme/.test(q)) return m; const want = /dark/.test(q), is = () => (dark == null ? m.matches : dark === want), wake = new Map(), add = (f) => { const g = () => f({ matches: is(), media: q }); wake.set(f, g); asks.add(g); m.addEventListener('change', g); }, off = (f) => { asks.delete(wake.get(f)); m.removeEventListener('change', wake.get(f)); };
    return { media: q, get matches() { return is(); }, addEventListener: (_, f) => add(f), removeEventListener: (_, f) => off(f), addListener: add, removeListener: off }; };
  // small in the conversation: one button makes it large (Claude wants the person to press it). Large: room for the chat line over it
  const at = {}, big = document.createElement('button'); big.type = 'button'; big.textContent = 'Open large'; big.style.cssText = 'position:fixed;z-index:99;left:50%;top:64px;transform:translateX(-50%);font:600 15px "IBM Plex Sans",sans-serif;color:#fff;background:#2973c7;border:0;border-radius:22px;padding:11px 20px;box-shadow:0 4px 14px #0004';
  big.addEventListener('click', () => call('ui/request-display-mode', { mode: 'fullscreen' }).then((r) => fit({ displayMode: r?.mode }), () => {}));
  let high = 0; function fit(c) {
    Object.assign(at, c); const box = at.containerDimensions || {}, h = Math.min(620, box.maxHeight || box.height || 620); if (h !== high && at.displayMode !== 'fullscreen') { high = h; say({ method: 'ui/notifications/size-changed', params: { height: h } }); }
    if (at.theme && (at.theme === 'dark') !== dark) { dark = at.theme === 'dark'; for (const g of [...asks]) g(); }
    const wv = document.getElementById('wv'), s = at.safeAreaInsets; if (!wv) return addEventListener('DOMContentLoaded', () => fit({}), { once: true });
    if (s) { wv.style.inset = `${s.top || 0}px ${s.right || 0}px ${s.bottom || 0}px ${s.left || 0}px`; dispatchEvent(new Event('resize')); }
    if (at.displayMode === 'inline' && (at.availableDisplayModes || []).includes('fullscreen')) document.body.append(big); else big.remove();
  }
}
export const uri = 'ui://weaveaid/page', mime = 'text/html;profile=mcp-app';
export function html(app) {
  // __name: the packer of the link writes it into functions
  return page.replace(/<script src="coi-sw\.js"><\/script>.*\n/, () => `<script>var __name=(f)=>f;(${start})(${JSON.stringify(app)});</script>\n`)
    .replace(/(src|href)="(?!https?:|data:|#)([^"]+)"/g, (_, a, u) => `${a}="${new URL(u, app)}"`).replace(/": "\.\/([^"]+)"/g, (_, u) => `": "${new URL(u, app)}"`)
    .replace(/<script type="module" src/g, '<script type="module" crossorigin src').replace(/<link rel="stylesheet" href/g, '<link rel="stylesheet" crossorigin href');
}
export const csp = (app, link) => { const o = new URL(app).origin; return { connectDomains: [o, link, link.replace(/^http/, 'ws')], resourceDomains: [o, 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'] }; };
