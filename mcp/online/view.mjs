// WeaveAid inside the conversation (MCP Apps): Claude shows this page in the chat, on a phone as a full screen with the
// chat line over it. The page is index.html as it is, with every address made whole, because it is served from the
// app's own place on the web and not from Claude's. The commands come over the same link as for a page in a browser,
// with a code that the tool's answer brings along: nobody types anything.
import page from '../../index.html';

/** runs before everything else, inside the frame */
function start() {
  // a worker may not come from another address: a small one of our own fetches it
  const W = window.Worker; window.Worker = class extends W { constructor(u, o) { const s = String(u); super(s.startsWith('blob:') || s.startsWith('data:') ? s : URL.createObjectURL(new Blob([o?.type === 'module' ? `import ${JSON.stringify(s)};` : `importScripts(${JSON.stringify(s)});`], { type: 'text/javascript' })), o); } };
  // Claude's side of the frame: hello, then the answer of the tool that opened it
  let n = 0; const ask = new Map(), say = (m) => parent.postMessage({ jsonrpc: '2.0', ...m }, '*'), call = (method, params) => new Promise((ok, no) => { const id = ++n; ask.set(id, { ok, no }); say({ id, method, params }); });
  window.weaveLink = new Promise((ok) => addEventListener('message', ({ source, data: d }) => {
    if (source !== parent || d?.jsonrpc !== '2.0') return;
    if (d.id != null && !d.method) { const a = ask.get(d.id); ask.delete(d.id); return d.error ? a?.no(d.error) : a?.ok(d.result); }
    if (d.method === 'ui/notifications/tool-result') { const r = d.params?.structuredContent; if (r?.page && r?.link) ok({ code: r.page, link: r.link, key: d.params._meta?.['weaveaid/key'] }); }
    else if (d.method === 'ui/notifications/host-context-changed') fit(d.params || {});
    else if (d.id != null) say({ id: d.id, result: {} });
  }));
  call('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'WeaveAid', version: '1' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } }).then((r) => {
    say({ method: 'ui/notifications/initialized' }); say({ method: 'ui/notifications/size-changed', params: { height: 620 } }); fit(r?.hostContext || {});
  });
  // small in the conversation: one button makes it large (Claude wants the person to press it). Large: room for the chat line over it
  const at = {}, big = document.createElement('button'); big.type = 'button'; big.textContent = 'Open large'; big.style.cssText = 'position:fixed;z-index:99;left:50%;top:64px;transform:translateX(-50%);font:600 15px "IBM Plex Sans",sans-serif;color:#fff;background:#2973c7;border:0;border-radius:22px;padding:11px 20px;box-shadow:0 4px 14px #0004';
  big.addEventListener('click', () => call('ui/request-display-mode', { mode: 'fullscreen' }).then((r) => fit({ displayMode: r?.mode }), () => {}));
  function fit(c) {
    Object.assign(at, c); const wv = document.getElementById('wv'), s = at.safeAreaInsets; if (!wv) return addEventListener('DOMContentLoaded', () => fit({}), { once: true });
    if (s) { wv.style.inset = `${s.top || 0}px ${s.right || 0}px ${s.bottom || 0}px ${s.left || 0}px`; dispatchEvent(new Event('resize')); }
    if (at.displayMode === 'inline' && (at.availableDisplayModes || []).includes('fullscreen')) document.body.append(big); else big.remove();
  }
}
export const uri = 'ui://weaveaid/page', mime = 'text/html;profile=mcp-app';
export function html(app) {
  // __name: the packer of the link writes it into functions
  return page.replace(/<script src="coi-sw\.js"><\/script>.*\n/, `<script>var __name=(f)=>f;(${start})();</script>\n`)
    .replace(/(src|href)="(?!https?:|data:|#)([^"]+)"/g, (_, a, u) => `${a}="${new URL(u, app)}"`).replace(/": "\.\/([^"]+)"/g, (_, u) => `": "${new URL(u, app)}"`)
    .replace(/<script type="module" src/g, '<script type="module" crossorigin src').replace(/<link rel="stylesheet" href/g, '<link rel="stylesheet" crossorigin href');
}
export const csp = (app, link) => { const o = new URL(app).origin; return { connectDomains: [o, link, link.replace(/^http/, 'ws')], resourceDomains: [o, 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'] }; };
