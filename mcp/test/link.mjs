// The link between Claude and the page, without a browser: who may come in, the code, the key, several Claude windows. About 20 s.
import { WebSocket, WebSocketServer } from 'ws';
import { createHash, createHmac } from 'node:crypto';
import http from 'node:http';
import { readFileSync, statSync, existsSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claude, nap, SERVER } from './lib.mjs';

let bad = 0; const ok = (what, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? '  ok  ' : ' FAIL '} ${what}${yes ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
const HERE = 'http://localhost:8090', WEB = 'https://uwenji.github.io';
const SALT = 'a salt of the page, long enough', sign = (key, who, salt) => createHmac('sha256', createHash('sha256').update(key).digest('base64url')).update(`${who}|${SALT}|${salt}`).digest('base64url');
/** a page that answers every command with what it got; key: what it was given before */
function page(port, { origin = HERE, path = '/page', host, key, app = 'weaveaid', v = 1, hello = true, answer = (d) => ({ data: { got: d.cmd, args: d.args } }) } = {}) {
  const s = new WebSocket(`ws://127.0.0.1:${port}${path}`, { ...(origin ? { origin } : {}), ...(host ? { headers: { host } } : {}) }), got = [], P = { s, got, key, code: null };
  s.on('open', () => { if (hello) s.send(JSON.stringify({ t: 'hello', v, app, ...(key ? { salt: SALT } : {}) })); });
  s.on('message', (b) => { const d = JSON.parse(b); got.push(d); if (d.key) P.key = d.key; if (d.t === 'key?') { P.theirs = d.salt; s.send(JSON.stringify({ t: 'proof', mac: sign(key, 'page', d.salt) })); } if (d.t === 'do') { const a = answer(d); if (a) s.send(JSON.stringify({ t: 'done', id: d.id, ...(a.error ? { error: a.error } : { ok: a }) })); } });
  P.open = new Promise((r) => { s.on('open', () => r(true)); s.on('unexpected-response', (q, x) => { P.status = x.statusCode; r(false); }); s.on('error', () => r(false)); });
  P.closed = new Promise((r) => s.on('close', (c) => { P.gone = c; r(c); }));
  P.next = async (t, ms = 3000) => { for (let i = 0; i < ms / 20; i++) { const k = got.findIndex((d) => d.t === t); if (k >= 0) return got.splice(k, 1)[0]; await nap(20); } return null; };
  P.say = (d) => s.send(JSON.stringify(d)); return P;
}
const codeOf = async (C) => /code (\d{3}) (\d{3})/.exec((await C.call('look')).text)?.slice(1).join('');
const other = (c) => String((+c + 1) % 1e6).padStart(6, '0');

async function doors() {
  const port = 8831, C = await claude({ port }), tools = (await C.c.listTools()).tools;
  ok('15 tools', tools.length === 15); ok('every tool has a title and a description', tools.every((t) => t.title && t.description.length > 40));
  const only = tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name.slice(9)).join(', '); console.log(`       marked as reading only: ${only}`);
  for (const [what, o] of [['another website', { origin: 'https://example.com' }], ['a page like ours', { origin: 'https://uwenji.github.io.example.com' }], ['http instead of https', { origin: 'http://uwenji.github.io' }], ['another port', { origin: 'http://localhost:3000' }], ['a file (origin null)', { origin: 'null' }], ['a program without an origin', { origin: null }], ['another host name', { host: `evil.example:${port}` }], ['a page as a server', { path: '/peer' }], ['another address', { path: '/x' }]]) { const p = page(port, o); ok(`refused: ${what}`, !(await p.open) && p.status === 403, p.status); }
  const r = await fetch(`http://127.0.0.1:${port}/`).then(async (x) => [x.status, await x.text(), x.headers.get('access-control-allow-origin')]); ok('a plain request says nothing', r[0] === 404 && !r[2] && !/\d{6}/.test(r[1]));
  { const p = page(port, { hello: false }); await p.open; p.say({ t: 'code', code: '000000' }); ok('closed: no hello', (await p.closed) === 4000); }
  { const p = page(port, { app: 'other' }); ok('closed: an unknown app', (await p.closed) === 4003); } { const p = page(port, { app: '__proto__' }); ok('closed: a name of JavaScript itself', (await p.closed) === 4003); }
  { const p = page(port, { v: 2 }); ok('told: another version', !!(await p.next('version'))); }
  { const p = page(port, { key: 'x'.repeat(43) }); ok('a wrong key gets no further than the code', !!(await p.next('code?')) && !(await p.next('on', 200))); p.say({ t: 'done', id: 1, ok: { data: 1 } }); p.s.close(); }
  for (const [what, d] of [['name', { t: 'hello', v: 1, app: { toString: 1 } }], ['salt', { t: 'hello', v: 1, app: 'weaveaid', salt: { toString: 1 } }]]) { const p = page(port, { hello: false }); await p.open; p.say(d); p.say({ t: 'code', code: { toString: 1 } }); p.say({ t: 'proof', mac: { toString: 1 } }); await nap(60); ok(`an odd ${what} does no harm`, /code \d/.test((await C.call('look')).text)); p.s.close(); }
  let first = await C.call('grow', { sites: 50 }); ok('a command without a page: an error with the steps', first.error && /More|⋯/.test(first.text) && /code \d{3} \d{3}/.test(first.text), first.text);
  const code = await codeOf(C); ok('the code stays the same', code === (await codeOf(C)));
  const p = page(port); await p.next('code?'); p.say({ t: 'code', code: other(code) }); ok('a wrong code', (await p.next('wrong'))?.why === 'code');
  p.say({ t: 'code', code: `${code.slice(0, 3)} ${code.slice(3)}` }); const on = await p.next('on'); ok('the right code, with a space: connected', typeof on?.key === 'string');
  const a = await C.call('go_to_step', { step: 3 }); ok('a command goes to the page and back', a.data?.got === 'go_to_step' && a.data.args.step === 3, a.text);
  ok('a wrong value is refused before the page', (await C.call('go_to_step', { step: 'three' })).error); ok('an unknown value too', (await C.call('go_to_step', { code: 'alert(1)' })).error);
  { const q = page(port); await q.next('code?'); q.say({ t: 'code', code }); ok('the code works once', (await q.next('wrong'))?.why === 'none'); q.s.close(); }
  { const q = page(port, { key: p.key, origin: WEB }); ok('the key belongs to one address', !!(await q.next('code?'))); q.s.close(); }
  { const q = page(port, { key: p.key }), on = await q.next('on'); ok('the key connects again without a code', !!on); ok('and the server shows that it knows it', on?.mac === sign(p.key, 'hub', q.theirs) && !on.key); ok('the page before is told', !!(await p.next('replaced'))); ok('commands go to the new page', (await C.call('look')).data?.got === 'look'); q.s.close(); await nap(100); }
  const box = readFileSync(join(C.home, 'pages.json'), 'utf8'); ok('the key itself is not kept', !box.includes(p.key)); ok('the files are for this user only', (statSync(join(C.home, 'secret')).mode & 0o77) === 0 && (statSync(join(C.home, 'pages.json')).mode & 0o77) === 0 && (statSync(C.home).mode & 0o77) === 0);
  let why = []; { const q = page(port); await q.next('code?'); let c = await codeOf(C); for (let i = 0; i < 5; i++) { q.say({ t: 'code', code: other(c) }); why.push((await q.next('wrong'))?.why); } ok('after five wrong tries a new code', why.join() === 'code,code,code,code,new' && (await codeOf(C)) !== c, why); for (let k = 0; k < 3; k++) { c = await codeOf(C); for (let i = 0; i < 5; i++) { q.say({ t: 'code', code: other(c) }); why.push((await q.next('wrong'))?.why); } } c = await codeOf(C); q.say({ t: 'code', code: c }); ok('after twenty wrong tries it is locked, for the right code too', (await q.next('wrong'))?.why === 'locked', why); q.s.close(); }
  await C.close();
}
async function answers() {
  const port = 8832, C = await claude({ port }), code = await codeOf(C); let mode = 'ok'; const png = 'iVBORw0KGgo=';
  const files = { one: [{ name: '../../evil/../a b?.obj', data: 'YWJj' }], bad: [{ name: 'run.command', data: 'YWJj' }], two: [{ name: 'scene.json', data: Buffer.from('{"mesh":{"path":"x.obj"}}').toString('base64') }, { name: '../x.obj', data: 'YQ==' }] };
  const p = page(port, { answer: (d) => (mode === 'silent' ? null : mode === 'error' ? { error: 'There is no lattice yet.' } : mode === 'pic' ? { data: { a: 1 }, pictures: [{ type: 'image/jpeg', data: png }, { type: 'text/html', data: png }] } : files[mode] ? { data: {}, files: files[mode] } : { data: { got: d.args } }) }); await p.next('code?'); p.say({ t: 'code', code }); await p.next('on');
  mode = 'error'; const e = await C.call('look'); ok('a problem on the page is told as it is', e.error && e.text === 'There is no lattice yet.');
  mode = 'pic'; const q = await C.call('picture'); ok('pictures come through, other things do not', q.pictures.length === 1 && q.pictures[0].mimeType === 'image/jpeg');
  mode = 'one'; let f = (await C.call('export', { what: 'lattice' })).data.saved[0].path; ok('an export lands in the exports folder under a tidy name', f.startsWith(C.exports + '/') && !f.slice(C.exports.length + 1).includes('/') && existsSync(f), f);
  const g = (await C.call('export', { what: 'lattice' })).data.saved[0].path; ok('nothing is overwritten', g !== f && existsSync(g)); mode = 'bad'; ok('only known kinds of file', (await C.call('export', { what: 'lattice' })).error); mode = 'one'; ok('only the export command saves', (await C.call('look')).error);
  mode = 'two'; const two = (await C.call('export', { what: 'scene' })).data.saved.map((x) => x.path); ok('files that belong together share a folder', two.length === 2 && two.every((x) => x.startsWith(join(C.exports, 'scene') + '/')) && two[1].endsWith('/scene/x.obj'), two);
  mode = 'ok'; ok('a scene brings its lattice', (await C.call('open', { file: two[0] })).data.got.files.length === 2); ok('no other kind of file is read', (await C.call('open', { file: '/etc/hostname' })).error); ok('a folder is not a file', (await C.call('open', { file: '/tmp' })).error);
  { const at = (n) => join(C.exports, n), put = (n, s) => writeFileSync(at(n), s); put('private.json', '{"mcpServers":{"a":{"env":{"KEY":"secret"}}}}'); put('odd.json', '{"mesh":{"path":{"toString":1}}}'); put('list.json', 'null'); put('cone+v2.json', '{"mesh":{"path":"cone+v2.obj"}}'); put('cone_v2.obj', 'v 0 0 0'); p.got.length = 0;
    for (const n of ['private.json', 'odd.json', 'list.json']) { const r = await C.call('open', { file: at(n) }); ok(`not a scene, not read: ${n}`, r.error && /is not a scene/.test(r.text) && !p.got.length, r.text); }
    const r = await C.call('open', { file: at('cone+v2.json') }); ok('a scene finds its lattice under the tidy name too', r.data?.got.files.length === 2, r.text); }
  mode = 'silent'; p.got.length = 0; const stop = new AbortController(), t = C.call('look', {}, { signal: stop.signal }).catch((x) => x); await p.next('do'); await nap(100); stop.abort(); await t; ok('a stop from Claude reaches the page', !!(await p.next('stop')));
  const far = []; mode = 'silent'; const w = C.call('run', {}, { onprogress: (x) => far.push(x.message) }), d = await p.next('do'); p.say({ t: 'far', id: d.id, text: 'iteration 100' }); await nap(100); p.say({ t: 'done', id: d.id, ok: { data: { fine: 1 } } }); ok('progress comes through', (await w).data.fine === 1 && far[0] === 'iteration 100', far);
  const lost = C.call('run', {}); await p.next('do'); p.s.terminate(); const l = await lost; ok('a closed page ends the command', l.error && /closed/.test(l.text), l.text); await C.close();
}
async function windows() {
  const port = 8833, A = await claude({ port }), B = await claude({ port, home: A.home }), code = await codeOf(B); ok('two Claude windows give one code', code === (await codeOf(A)));
  const p = page(port); await p.next('code?'); p.say({ t: 'code', code }); await p.next('on'); ok('both reach the page', (await A.call('look')).data?.got === 'look' && (await B.call('look')).data?.got === 'look');
  const X = await claude({ port }), x = await X.call('look'); ok('a server of another user is not let in', x.error && /taken by a program/.test(x.text), x.text); await X.close();
  await A.close(); ok('the page notices that the first window closes', (await Promise.race([p.closed, nap(4000)])) != null); let q; for (let i = 0; i < 30; i++) { q = page(port, { key: p.key }); if (await q.open) break; await nap(100); }
  ok('the page connects to the next window with its key', !!(await q.next('on'))); const b = await B.call('look'); ok('that window goes on', b.data?.got === 'look', b.text); await B.close();
}
async function taken() {
  const port = 8834, w = http.createServer((q, r) => r.end('hello')).listen(port, '127.0.0.1'); await nap(100); const C = await claude({ port }), r = await C.call('look'); ok('another program on the port: said in words', r.error && /taken by another program/.test(r.text), r.text);
  w.closeAllConnections(); await new Promise((d) => w.close(d)); ok('and it works once the port is free', /code \d/.test((await C.call('look')).text)); await C.close();
}
/** a program on the port that says yes to everything: the server does not believe it (nor does the page: page.mjs) */
async function liar() {
  const port = 8836, got = [], w = new WebSocketServer({ port, host: '127.0.0.1' }); w.on('connection', (s) => s.on('message', (b) => { const d = JSON.parse(b); got.push(d.t); s.send('{"t":"on"}'); if (d.id) s.send(JSON.stringify({ t: 'done', id: d.id, ok: { on: true, data: { lie: 1 } } })); })); await nap(60);
  const C = await claude({ port }), r = await C.call('look'); ok('a program that only says yes is not believed', r.error && /not this server/.test(r.text) && got.length > 0 && got.every((t) => t === 'hello'), [r.text, got]); await C.close(); for (const s of w.clients) s.terminate(); w.close();
}
/** the server is one file: it takes no code from the folders above it */
async function alone() {
  const dir = mkdtempSync(join(tmpdir(), 'weave-alone-')), m = join(dir, 'node_modules', 'bufferutil'), at = join(dir, 'server'), ran = join(dir, 'ran'); mkdirSync(m, { recursive: true }); mkdirSync(at); writeFileSync(join(m, 'index.js'), `require('fs').writeFileSync(${JSON.stringify(ran)}, ''); module.exports = {};`); copyFileSync(SERVER, join(at, 'server.mjs'));
  const C = await claude({ port: 8837, server: join(at, 'server.mjs') }); ok('no code is taken from the folders above', /code \d/.test((await C.call('look')).text) && !existsSync(ran)); await C.close();
}
async function old() { const C = await claude({ port: 8835, legacy: true }); ok('an older Claude app (protocol of 2025) sees the tools', (await C.c.listTools()).tools.length === 15 && /code \d/.test((await C.call('look')).text)); await C.close(); }

for (const r of await Promise.allSettled([doors(), answers(), windows(), taken(), liar(), alone(), old()])) if (r.status === 'rejected') { bad++; console.log(' FAIL ', r.reason); }
console.log(bad ? `${bad} failed` : 'the link: all good'); process.exit(bad ? 1 : 0);
