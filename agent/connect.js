// Connect to Claude: the one new item of the More menu. Until it is pressed this file does nothing but add that item.
//
// Pressed, the page opens a line to the WeaveAid server on this computer (mcp/), shows that it may (a code, the first
// time, then a key kept in this browser), and carries out the commands of commands.json that come in. The person sees
// a chip in the top bar for as long as the line is open, with what is being done; the panel under it ends it.
import * as awake from './awake.js';
import { icon } from '../shell/icons.js';

const PORT = +(localStorage.getItem('weave:claude:port') || 8791), V = 1, APP = 'weaveaid';
const KEY = 'weave:claude:key', ON = 'weave:claude:on';                 // the key stays in this browser; "on" only in this tab, so that a reload comes back
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = (s, k, v) => { try { if (v === undefined) return s.getItem(k); if (v === null) s.removeItem(k); else s.setItem(k, v); } catch { /* private mode */ } return null; };
// The key is sent once, by the server, for the right code. Later both sides sign two fresh numbers with it, so that a
// program that only sits on the port gets no key and is not obeyed. (Not proof against a program made for this that stands
// between a real server and the page: whoever can run one on this computer can do more than that.)
const text = (s) => new TextEncoder().encode(s), b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function signs(key, mine, theirs) {
  const print = b64(await crypto.subtle.digest('SHA-256', text(key))), k = await crypto.subtle.importKey('raw', text(print), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Promise.all(['page', 'hub'].map(async (who) => b64(await crypto.subtle.sign('HMAC', k, text(`${who}|${mine}|${theirs}`)))));
}
// off · looking · none (no server) · code (it wants the code) · on · back (the line broke, looking again)
const S = { at: 'off', note: '', ws: null, log: [], tries: 0, timer: 0, stops: new Map(), waiting: false, get doing() { return [...this.stops.values()].filter((s) => s.title).pop()?.title || null; } };   // stops: the commands that are at work
let titles = {}, box = null, chip = null;

function set(at, note = '') { S.at = at; S.note = note; draw(); }
function close(note = '', at = 'off') { clearTimeout(S.timer); const w = S.ws; S.ws = null; for (const s of S.stops.values()) s.gone = true; S.stops.clear(); try { w?.close(1000); } catch { /* closed */ } awake.stop(); out.clear(); set(at, note); }
function disconnect() { if (online()) { if (S.ws?.readyState === 1 && S.at === 'on') S.ws.send('{"t":"bye"}'); else bye(mine()); } store(sessionStorage, ON, null); store(sessionStorage, PAGE, null); S.met = false; close(); }

function open(again = false) {
  if (online()) return far(again);
  clearTimeout(S.timer); if (S.ws) return; if (!again) { S.tries = 0; set('looking'); }
  let ws; try { ws = new WebSocket(`ws://127.0.0.1:${PORT}/page`); } catch { return close('', 'none'); }
  S.ws = ws; const say = (d) => { if (ws.readyState === 1) ws.send(JSON.stringify(d)); }, key = store(localStorage, KEY), salt = key ? b64(crypto.getRandomValues(new Uint8Array(24))) : null; let opened = false, want = null, quiet = 0; S.code = false;
  const slow = setTimeout(() => { if (!opened) ws.close(); }, 60e3);                                  // the browser may be asking the person for permission
  ws.onopen = () => { opened = true; clearTimeout(slow); quiet = setTimeout(() => ws.close(), 6e3); say({ t: 'hello', v: V, app: APP, ...(salt ? { salt } : {}) }); };
  ws.onmessage = ({ data }) => {
    let d; try { d = JSON.parse(data); } catch { return; } if (S.ws !== ws) return; if (d.t !== 'key?') clearTimeout(quiet);
    if (d.t === 'key?' && salt && typeof d.salt === 'string') { signs(key, salt, d.salt).then(([mine, theirs]) => { want = theirs; say({ t: 'proof', mac: mine }); }, () => ws.close()); return; }
    if (d.t === 'on') {
      const fresh = S.code && typeof d.key === 'string'; if (!fresh && !(want && d.mac === want)) { store(sessionStorage, ON, null); return close('Another program answers in place of the WeaveAid server.', 'none'); }
      if (fresh) store(localStorage, KEY, d.key); store(sessionStorage, ON, '1'); S.tries = 0; awake.start(); return set('on');
    }
    if (d.t === 'code?') { S.waiting = d.waiting; return set('code'); }
    if (d.t === 'wrong') { if (box) box.dataset.h = ''; return set('code', { code: 'This is not the code.', new: 'This is not the code. Ask Claude for a new one.', none: 'Ask Claude for a code first.', locked: 'Too many tries. Wait ten minutes.' }[d.why] || 'This is not the code.'); }
    if (d.t === 'version') { store(sessionStorage, ON, null); return close('This page and the server are of different versions. Install the WeaveAid server that came with this page.', 'none'); }
    if (d.t === 'replaced') { store(sessionStorage, ON, null); return close('Another WeaveAid window took over.'); }
    if (d.t === 'stop') { const s = S.stops.get(d.id); if (s) s.gone = true; return; }
    if (d.t === 'do' && S.at === 'on') doit(d, say);
  };
  ws.onclose = () => {
    clearTimeout(slow); clearTimeout(quiet); if (S.ws !== ws) return; S.ws = null; for (const s of S.stops.values()) s.gone = true; S.stops.clear();
    if (store(sessionStorage, ON) && S.tries < 40) { set('back'); S.timer = setTimeout(() => open(true), Math.min(5000, 300 * 1.6 ** S.tries++)); }   // the Claude window with the hub was closed: another one takes over
    else { awake.stop(); store(sessionStorage, ON, null); set(S.at === 'back' ? 'off' : 'none'); }
  };
}

// ------------------------------------------------------------------ over the internet
// The same commands, through the small link server (mcp/online), for a page that is not on Claude's own computer: on an
// iPad, an iPhone, or the published page anywhere. The page makes a code and shows it; who has the code can work here,
// until Disconnect. The server gets a fingerprint of the code as the address, and the page's own secret (token), so that
// after a sleep or a reload only this page comes back to it.
const PAGE = 'weave:claude:page', ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let relay = '', HERE = false, known = false; const at = () => given?.link || (LOCAL && store(localStorage, 'weave:claude:relay')) || relay, online = () => !!at() && (!!given || !LOCAL || HERE || !!store(localStorage, 'weave:claude:relay'));
const hex = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', text(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
let own = null, given = null;                                                           // { code, token } of this page, also when the browser keeps nothing
function mine() {
  if (given) return given;
  if (!store(sessionStorage, PAGE) && !S.ws && S.at !== 'back') own = null; try { own ||= JSON.parse(store(sessionStorage, PAGE)); } catch { /* none */ }
  own ||= { code: [...crypto.getRandomValues(new Uint8Array(10))].map((b) => ABC[b & 31]).join(''), token: b64(crypto.getRandomValues(new Uint8Array(32))) }; store(sessionStorage, PAGE, JSON.stringify(own)); return own;
}
const spoken = () => { const c = mine().code; return `${c.slice(0, 5)}-${c.slice(5)}`; };
// A phone cuts the line without a word. So an answer is kept in "out" until the link has confirmed it, and a command that
// comes a second time (the link was not sure that it arrived) is known by its number and not done twice.
const out = new Map(), seen = new Set(); let pulse = 0, anew = true;                     // anew: the page was loaded since the link last saw it
async function far(again) {
  clearTimeout(S.timer); if (S.ws) return; if (!again) { S.tries = 0; set('looking'); } const me = mine(), url = `${at()}/page/${await hex(`${APP} ${me.code}`)}`; if (S.ws || (given || own) !== me) return;
  let ws; try { ws = new WebSocket(url); } catch { return close('', 'none'); } S.ws = ws; const slow = setTimeout(() => { if (S.at !== 'on') ws.close(); }, 12e3);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: V, app: APP, token: me.token, ...(anew ? { anew } : {}) })); const beat = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 40e3);   // a quiet line is closed on the way
  ws.onmessage = ({ data }) => {
    let d; try { d = JSON.parse(data); } catch { return; } if (S.ws !== ws) return; clearTimeout(pulse);
    if (d.t === 'on') { clearTimeout(slow); store(sessionStorage, ON, '1'); S.tries = 0; anew = false; if (d.met) S.met = true; awake.start(); for (const m of out.values()) ws.send(m); if (document.hidden && TOUCH) ws.send('{"t":"away"}'); return set('on'); }
    if (d.t === 'ok') { if (d.id != null) out.delete(d.id); else for (const m of out.values()) ws.send(m); return; }
    if (d.t === 'version') { store(sessionStorage, ON, null); return close('This page is older than the link. Reload it.', 'none'); }
    if (d.t === 'replaced') { store(sessionStorage, ON, null); store(sessionStorage, PAGE, null); own = null; return close('A copy of this page took over.'); }
    if (d.t === 'stop') { seen.add(d.id); const s = S.stops.get(d.id); if (s) s.gone = true; return; }             // the person stopped it in Claude
    if (d.t === 'do' && S.at === 'on') {
      S.met = true; ws.send(JSON.stringify({ t: 'got', id: d.id })); if (seen.has(d.id)) return; seen.add(d.id); if (seen.size > 60) seen.delete(seen.values().next().value);
      if (d.again) return tell({ t: 'done', id: d.id, error: 'WeaveAid was loaded again while this was at work, so it was not finished. Look before you go on.' }); doit(d, tell);
    }
  };
  ws.onclose = (e) => { clearTimeout(slow); clearTimeout(pulse); clearInterval(beat); if (S.ws !== ws) return; S.ws = null;
    if (e?.code === 4003) { store(sessionStorage, ON, null); store(sessionStorage, PAGE, null); own = null; awake.stop(); return set('none', given ? 'This page has ended. Ask Claude to show WeaveAid again.' : 'This code is used up. Try again for a new one.'); }
    if (store(sessionStorage, ON) || S.at === 'on') { set('back'); S.timer = setTimeout(() => far(true), Math.min(15e3, 300 * 1.6 ** S.tries++)); } else { awake.stop(); set('none'); } };
}
const tell = (d) => { let m = JSON.stringify(d); if (d.t === 'done') { if (m.length > 850e3) m = JSON.stringify({ t: 'done', id: d.id, ok: { data: { ...(JSON.stringify(d.ok?.data ?? {}).length < 90e3 ? d.ok?.data : {}), note: 'The picture or the answer was too big to send.' } } }); out.set(d.id, m); } if (S.ws?.readyState === 1 && S.at === 'on') S.ws.send(m); };
/** Disconnect while the line is broken: the link hears of it as soon as it can be reached */
async function bye(me, n = 0) {
  let ws, done = false; try { ws = new WebSocket(`${at()}/page/${await hex(`${APP} ${me.code}`)}`); } catch { return; } const slow = setTimeout(() => ws.close(), 12e3);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: V, app: APP, token: me.token })); ws.onmessage = ({ data }) => { if (data.includes('"on"')) { done = true; ws.send('{"t":"bye"}'); } };
  ws.onclose = (e) => { clearTimeout(slow); if (!done && e.code !== 4003 && n < 6) setTimeout(() => bye(me, n + 1), 3e3 * 2 ** n); };
}
function wake() {
  if (!online() || !store(sessionStorage, ON) || document.hidden) return; const w = S.ws;
  if (w?.readyState === 1) { w.send('{"t":"here"}'); clearTimeout(pulse); pulse = setTimeout(() => { if (S.ws === w) { w.onclose(); w.close(); } }, 4000); return; }
  S.ws = null; w?.close(); clearTimeout(S.timer); S.tries = 0; far(true);   // one that still hangs from before is not waited for
}
document.addEventListener('visibilitychange', () => { if (TOUCH && online() && store(sessionStorage, ON)) document.hidden ? tell({ t: 'away' }) : wake(); });   // a phone stops a page that is not in front; a computer does not
addEventListener('online', wake);

async function doit({ id, cmd, args }, say) {
  const me = { gone: false }; S.stops.set(id, me);
  const row = { time: new Date().toTimeString().slice(0, 5), title: titles[cmd] || cmd, said: '' };
  const ctx = { gone: () => me.gone, far: (text) => say({ t: 'far', id, text }), begin: () => { if (cmd !== 'look') { me.title = row.title; draw(); } if (cmd !== 'look' && cmd !== 'picture') window.weave.guide?.aside(); } };
  try {
    const R = await import('./run.js'), r = await R.run(cmd, args, ctx); if (online() && r.out?.files?.length) { S.files = r.out.files; r.out = { ...r.out, files: undefined, data: { ...r.out.data, to_save: r.out.files.map((f) => f.name) } }; panel(chip); } say({ t: 'done', id, ok: r.out }); row.said = r.said;
  } catch (e) { if (!(e instanceof Error) || /^(Type|Reference|Range)Error$/.test(e.name)) console.error(e); say({ t: 'done', id, error: e?.message || String(e) }); row.said = 'not done'; }
  if (S.stops.get(id) === me) S.stops.delete(id); if (cmd !== 'look') { S.log = [...S.log, row].slice(-5); draw(); }
}
awake.watch(() => !!S.doing || Object.values(window.weave.M).some((m) => { try { return m.id === 'model' ? m.WS.app.S.solver.steps < m.WS.app.S.target && !m.WS.app.S.frozen : m.def.running?.(m); } catch { return false; } }));

// ------------------------------------------------------------------ what the person sees
function draw() {
  const live = S.at === 'on' || S.at === 'back';
  if (live && !chip) { chip = document.createElement('button'); chip.type = 'button'; chip.className = 'wv-chip wv-claude'; chip.addEventListener('click', () => panel(chip)); document.getElementById('wv-theme').before(chip); }
  if (chip) {
    if ((S.doing || S.at === 'back') && !chip.querySelector('.d')) chip.classList.toggle('tight', document.getElementById('wv-slot').offsetWidth < 450);   // a narrow bar: the dot alone, so that nothing beside it moves
    chip.hidden = !live; chip.classList.toggle('busy', !!S.doing);
    const h = `<span class="wv-dot${S.at === 'back' ? ' stale' : ''}"></span>${icon('connect', 'sm')}<span class="n">Claude</span>${S.doing || S.at === 'back' ? `<span class="d">${esc(S.doing || 'connecting')}</span>` : ''}`;
    if (chip.dataset.h !== h) { chip.dataset.h = h; chip.innerHTML = h; } chip.setAttribute('aria-label', `Claude${S.doing ? `: ${S.doing}` : ''}`); chip.title = live ? 'Claude can work in this page. Click to see what it did, or to disconnect' : '';
  }
  if (box?.isConnected) fill();
}
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), TOUCH = /iPad|iPhone|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), SAFARI = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
const SIX = 'The code has six digits.';
function fill() {
  const b = (id, label, main) => `<button type="button" class="wv-btn${main ? ' primary' : ''}" data-c="${id}">${label}</button>`, note = S.note ? `<p class="warn" role="alert">${esc(S.note)}</p>` : '';
  const h = known && !online() && TOUCH ? '<p>This works on the computer that Claude runs on, not on a phone or tablet.</p>' : {
    off: `${note}<p>Claude can grow, plan and calculate in this page. You see every step.</p>${b('go', 'Connect', true)}`,
    looking: `<p class="dim">${online() || !known ? 'Connecting…' : 'Looking for the WeaveAid server on this computer…'}</p>`,
    none: `${note || (online() || !known ? '<p>The link to Claude cannot be reached. Is this device online? The link is free, and can be used up for the day.</p>' : SAFARI && !LOCAL ? '<p>Safari does not allow this from the web address. Open WeaveAid on your Mac (localhost), or use Chrome.</p>' : '<p>There is no WeaveAid server on this computer. Open Claude with WeaveAid installed, then try again.</p>')}${b('go', 'Try again', true)}${known ? ` ${b('help', 'How to connect')}` : ''}`,
    code: `${note}<p>${S.waiting ? 'Type the code Claude gave you.' : 'Ask Claude to connect to WeaveAid, and type the code it gives you.'}</p><form><input name="code" inputmode="numeric" autocomplete="off" maxlength="9" aria-label="code" placeholder="000 000"><button class="wv-btn primary">Connect</button></form>`,
    on: `${online() && !S.met ? `<p>Give Claude this code. It can then work in this page.</p><p class="code">${spoken()}</p>${b('copy', S.copied ? 'Copied' : 'Copy for Claude', true)} ${b('help', 'First time?')} ` : '<p>Connected. Claude can work in this page.</p>'}${S.files ? S.files.map((f, i) => b(`save ${i}`, `Save ${esc(f.name)}`, true)).join(' ') : ''}${S.files && S.kept ? '<p class="warn" role="alert">Claude does not take files from here. Open WeaveAid in the browser to save them.</p>' : ''}${S.doing ? `<p class="dim">Now: ${esc(S.doing)}</p>` : ''}${S.log.length ? `<table>${S.log.map((r) => `<tr><td>${r.time}</td><td>${esc(r.title)}${r.said ? ` <small>${esc(r.said)}</small>` : ''}</td></tr>`).join('')}</table>` : ''}${b('off', 'Disconnect')}`,
    back: `<p class="dim">The line to Claude broke. Looking for it…</p>${b('off', 'Disconnect')}`,
  }[S.at];
  if (box.dataset.h === h) return; const typed = box.querySelector('input')?.value; box.dataset.h = h; box.innerHTML = h;
  const f = box.querySelector('form'); if (f) { if (typed && (!S.note || S.note === SIX)) f.code.value = typed; f.code.focus({ preventScroll: true }); f.addEventListener('submit', (e) => { e.preventDefault(); const code = f.code.value.replace(/\D/g, ''); if (code.length !== 6) return set('code', SIX); if (S.ws?.readyState === 1) { S.code = true; S.ws.send(JSON.stringify({ t: 'code', code })); } }); }
}
async function save(f) {
  if (window.weaveHost) { S.kept = !(await window.weaveHost.save(f.name, f.type, f.data)); if (S.kept) return draw(); }   // inside a conversation Claude hands the file over
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))])); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30e3); }
  S.files = S.files.filter((x) => x !== f); if (!S.files.length) S.files = null; draw();
}
const guide = () => window.open(new URL('../connect.html', import.meta.url).href, '_blank', 'noopener');
function panel(anchor) {
  const menu = window.weave.openMenu(anchor, [{ head: 'Claude' }, { html: '<div class="wv-conn"></div>' }], { width: 300 }); if (!menu) return;
  box = menu.querySelector('.wv-conn');
  box.addEventListener('click', (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c === 'go') go(true); else if (c === 'off') { disconnect(); window.weave.closeMenu(); } else if (c === 'copy') { navigator.clipboard?.writeText(`Connect to WeaveAid. The code of my page is ${spoken()}.`).then(() => { S.copied = true; draw(); setTimeout(() => { S.copied = false; draw(); }, 2500); }, () => {}); } else if (c?.startsWith('save ')) save(S.files[+c.slice(5)]); else if (c === 'help') guide(); });
  if (S.at === 'none') S.at = 'off'; if (S.at === 'off' && !S.note) go(); fill();
}
/** Connect; before the list of commands is read, this page does not know yet which way it goes */
function go(pressed) {
  if (!known) { set('looking'); return learn().then(() => { if (S.at === 'looking') { set('off'); go(pressed); } }, () => set('none')); }
  if (pressed || online() || (store(localStorage, KEY) && !TOUCH)) open();
}

const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('connect.css', import.meta.url).href; document.head.append(css);
window.weave.more.push(() => ({ icon: 'connect', label: S.at === 'on' ? 'Claude is connected' : 'Connect to Claude', cur: S.at === 'on', run: () => panel(document.getElementById('wv-more')) }));
window.weave.more.push(() => ({ icon: 'info', label: 'How to connect MCP', sub: 'WeaveAid with your Claude, step by step', run: guide }));
const how = performance.getEntriesByType('navigation')[0]?.type, back = store(sessionStorage, ON) && store(sessionStorage, PAGE) && (how === 'reload' || (TOUCH && how === 'back_forward'));
// a reload comes back by itself; a copy of the tab does not, or it would take the line from the first one. (A phone that
// threw the page away to save memory loads it again as a step in the history.)
if (store(sessionStorage, ON) && store(localStorage, KEY) && performance.getEntriesByType('navigation')[0]?.type === 'reload' && !online()) open(true); else if (!back) store(sessionStorage, ON, null);
let reading = null; const learn = () => reading ||= fetch(new URL('commands.json', import.meta.url)).then((r) => r.json()).then((d) => { titles = Object.fromEntries(d.commands.map((c) => [c.name, c.title])); HERE = d.app.relay === 'here'; relay = HERE ? location.origin.replace(/^http/, 'ws') : d.app.relay || '';   known = true; }).catch((e) => { reading = null; throw e; });   // here: the page and the link come from one address (the trial)
learn().then(() => { if (back && online()) open(true); }, () => {});
// inside a conversation of Claude the code comes with the page (mcp/online/view.mjs)
// its key is made from the code: Claude loads the frame again when the conversation is opened again, and the same page must be let in
window.weaveLink?.then(async ({ code, link }) => { code = code.replace(/[^0-9A-Z]/g, ''); await learn().catch(() => {}); given = { code, token: await hex(`weaveaid page ${code}`), link }; S.met = true; open(); });
