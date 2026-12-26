// Connect to Claude: the one new item of the More menu. Until it is pressed this file does nothing but add that item.
//
// Pressed, the page opens a line to the WeaveAid server on this computer (mcp/), shows that it may (a code, the first
// time, then a key kept in this browser), and carries out the commands of commands.json that come in. The person sees
// a chip in the top bar for as long as the line is open, with what is being done; the panel under it ends it.
import * as awake from './awake.js';

const PORT = +(localStorage.getItem('weave:claude:port') || 8791), V = 1, APP = 'weaveaid';
const KEY = 'weave:claude:key', ON = 'weave:claude:on';                 // the key stays in this browser; "on" only in this tab, so that a reload comes back
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = (s, k, v) => { try { if (v === undefined) return s.getItem(k); if (v === null) s.removeItem(k); else s.setItem(k, v); } catch { /* private mode */ } return null; };
// off · looking · none (no server) · code (it wants the code) · on · back (the line broke, looking again)
const S = { at: 'off', note: '', ws: null, doing: null, log: [], tries: 0, timer: 0, stops: new Map(), waiting: false };
let titles = {}, box = null, chip = null;

function set(at, note = '') { S.at = at; S.note = note; draw(); }
function close(note = '', at = 'off') { clearTimeout(S.timer); const w = S.ws; S.ws = null; for (const s of S.stops.values()) s.gone = true; S.stops.clear(); S.doing = null; try { w?.close(1000); } catch { /* closed */ } awake.stop(); set(at, note); }
function disconnect() { store(sessionStorage, ON, null); close(); }

function open(again = false) {
  clearTimeout(S.timer); if (S.ws) return; if (!again) { S.tries = 0; set('looking'); }
  let ws; try { ws = new WebSocket(`ws://127.0.0.1:${PORT}/page`); } catch { return close('', 'none'); }
  S.ws = ws; const say = (d) => { if (ws.readyState === 1) ws.send(JSON.stringify(d)); }; let opened = false;
  const slow = setTimeout(() => { if (!opened) ws.close(); }, 60e3);                                  // the browser may be asking the person for permission
  ws.onopen = () => { opened = true; clearTimeout(slow); say({ t: 'hello', v: V, app: APP, ...(store(localStorage, KEY) ? { key: store(localStorage, KEY) } : {}) }); };
  ws.onmessage = ({ data }) => {
    let d; try { d = JSON.parse(data); } catch { return; } if (S.ws !== ws) return;
    if (d.t === 'on') { if (d.key) store(localStorage, KEY, d.key); store(sessionStorage, ON, '1'); S.tries = 0; awake.start(); if (!again && box?.isConnected && S.at === 'code') { set('on'); } else set('on'); return; }
    if (d.t === 'code?') { S.waiting = d.waiting; return set('code'); }
    if (d.t === 'wrong') return set('code', { code: 'This is not the code.', new: 'This is not the code. Ask Claude for a new one.', none: 'Ask Claude for a code first.', locked: 'Too many tries. Wait ten minutes.' }[d.why] || 'This is not the code.');
    if (d.t === 'version') { store(sessionStorage, ON, null); return close('This page and the server are of different versions. Install the WeaveAid server that came with this page.', 'none'); }
    if (d.t === 'replaced') { store(sessionStorage, ON, null); return close('Another WeaveAid window took over.'); }
    if (d.t === 'stop') { const s = S.stops.get(d.id); if (s) s.gone = true; return; }
    if (d.t === 'do' && S.at === 'on') doit(d, say);
  };
  ws.onclose = () => {
    clearTimeout(slow); if (S.ws !== ws) return; S.ws = null; for (const s of S.stops.values()) s.gone = true; S.stops.clear(); S.doing = null;
    if (store(sessionStorage, ON) && S.tries < 40) { set('back'); S.timer = setTimeout(() => open(true), Math.min(5000, 300 * 1.6 ** S.tries++)); }   // the Claude window with the hub was closed: another one takes over
    else { awake.stop(); store(sessionStorage, ON, null); set(S.at === 'back' ? 'off' : 'none'); }
  };
}

async function doit({ id, cmd, args }, say) {
  const me = { gone: false }; S.stops.set(id, me);
  const row = { time: new Date().toTimeString().slice(0, 5), title: titles[cmd] || cmd, said: '' };
  const ctx = { gone: () => me.gone, far: (text) => say({ t: 'far', id, text }), begin: () => { if (cmd !== 'look') { S.doing = row.title; draw(); } } };
  try {
    const R = await import('./run.js'), r = await R.run(cmd, args, ctx); say({ t: 'done', id, ok: r.out }); row.said = r.said;
  } catch (e) { if (!(e instanceof Error) || /^(Type|Reference|Range)Error$/.test(e.name)) console.error(e); say({ t: 'done', id, error: e?.message || String(e) }); row.said = 'not done'; }
  S.stops.delete(id); if (cmd !== 'look') { S.doing = null; S.log = [...S.log, row].slice(-5); draw(); }
}
awake.watch(() => !!S.doing || Object.values(window.weave.M).some((m) => { try { return m.id === 'model' ? m.WS.app.S.solver.steps < m.WS.app.S.target && !m.WS.app.S.frozen : m.def.running?.(m); } catch { return false; } }));

// ------------------------------------------------------------------ what the person sees
function draw() {
  const live = S.at === 'on' || S.at === 'back';
  if (live && !chip) { chip = document.createElement('button'); chip.type = 'button'; chip.className = 'wv-chip wv-claude'; chip.addEventListener('click', () => panel(chip)); document.getElementById('wv-theme').before(chip); }
  if (chip) {
    chip.hidden = !live; chip.classList.toggle('busy', !!S.doing);
    const h = `<span class="wv-dot${S.at === 'back' ? ' stale' : ''}"></span><span class="n">Claude</span>${S.doing || S.at === 'back' ? `<span class="d">${esc(S.doing || 'connecting')}</span>` : ''}`;
    if (chip.dataset.h !== h) { chip.dataset.h = h; chip.innerHTML = h; } chip.title = live ? 'Claude can work in this page. Click to see what it did, or to disconnect' : '';
  }
  if (box?.isConnected) fill();
}
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), TOUCH = /iPad|iPhone|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), SAFARI = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
function fill() {
  const b = (id, label, main) => `<button type="button" class="wv-btn${main ? ' primary' : ''}" data-c="${id}">${label}</button>`, note = S.note ? `<p class="warn" role="alert">${esc(S.note)}</p>` : '';
  const h = TOUCH ? '<p>This works on the computer that Claude runs on, not on a phone or tablet.</p>' : {
    off: `${note}<p>Claude can grow, plan and calculate in this page. You see every step.</p>${b('go', 'Connect', true)}`,
    looking: '<p class="dim">Looking for the WeaveAid server on this computer…</p>',
    none: `${note || (SAFARI && !LOCAL ? '<p>Safari does not allow this from the web address. Open WeaveAid on your Mac (localhost), or use Chrome.</p>' : '<p>There is no WeaveAid server on this computer. Open Claude with WeaveAid installed, then try again.</p>')}${b('go', 'Try again', true)} ${b('help', 'How to install')}`,
    code: `${note}<p>${S.waiting ? 'Type the code Claude gave you.' : 'Ask Claude to connect to WeaveAid, and type the code it gives you.'}</p><form><input name="code" inputmode="numeric" autocomplete="off" maxlength="9" aria-label="code" placeholder="000 000"><button class="wv-btn primary">Connect</button></form>`,
    on: `<p>Connected. Claude can work in this page.</p>${S.log.length ? `<table>${S.log.map((r) => `<tr><td>${r.time}</td><td>${esc(r.title)}${r.said ? ` <small>${esc(r.said)}</small>` : ''}</td></tr>`).join('')}</table>` : ''}${b('off', 'Disconnect')}`,
    back: `<p class="dim">The line to Claude broke. Looking for it…</p>${b('off', 'Disconnect')}`,
  }[S.at];
  if (box.dataset.h === h) return; const typed = box.querySelector('input')?.value; box.dataset.h = h; box.innerHTML = h;
  const f = box.querySelector('form'); if (f) { if (typed && !S.note) f.code.value = typed; f.code.focus({ preventScroll: true }); f.addEventListener('submit', (e) => { e.preventDefault(); const code = f.code.value.replace(/\D/g, ''); if (code.length !== 6) return set('code', 'The code has six digits.'); if (S.ws?.readyState === 1) S.ws.send(JSON.stringify({ t: 'code', code })); }); }
}
function panel(anchor) {
  const menu = window.weave.openMenu(anchor, [{ head: 'Claude' }, { html: '<div class="wv-conn"></div>' }], { width: 300 }); if (!menu) return;
  box = menu.querySelector('.wv-conn');
  box.addEventListener('click', (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c === 'go') open(); else if (c === 'off') { disconnect(); window.weave.closeMenu(); } else if (c === 'help') window.open('mcp/readme.html', '_blank', 'noopener'); });
  if (S.at === 'none') S.at = 'off'; if (S.at === 'off' && store(localStorage, KEY) && !S.note && !TOUCH) open(); fill();
}

const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('connect.css', import.meta.url).href; document.head.append(css);
window.weave.more.push(() => ({ icon: 'connect', label: S.at === 'on' ? 'Claude is connected' : 'Connect to Claude', cur: S.at === 'on', run: () => panel(document.getElementById('wv-more')) }));
fetch(new URL('commands.json', import.meta.url)).then((r) => r.json()).then((d) => { titles = Object.fromEntries(d.commands.map((c) => [c.name, c.title])); }).catch(() => {});
if (store(sessionStorage, ON) && store(localStorage, KEY)) open(true);
