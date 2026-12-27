// The meeting point between Claude and the pages: a WebSocket on this computer only (127.0.0.1).
//
//   page  ──ws──►  hub  ◄──ws──  peers (the servers of the other Claude windows)
//
// Every Claude window starts a server of its own, but the page can reach one address only. So the first server that
// takes the port is the hub; the others hand their calls to it (peers) and one of them takes the port when it goes.
//
// Who may come in
//   page   the address of the page has to be in the list of its app (commands.json · origins), and the page needs a key.
//          It gets the key once, for the code that Claude tells the person and the person types into the page. After that
//          the key is never sent again: page and server show each other that they hold it.
//   peer   no page can be one (a browser always names its origin), and both sides prove that they can read a secret in
//          the folder of this user, without sending it.
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, linkSync, unlinkSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

export const PROTOCOL = 1;
const MAX = 160 * 1024 * 1024;                                         // one message: a large Rhino file, in base64
const CODE_MS = 15 * 60e3, TRIES = 5, LOCK_MS = 10 * 60e3, KEY_MS = 90 * 864e5;
const sha = (s) => createHash('sha256').update(String(s)).digest();
const same = (a, b) => { const x = sha(a), y = sha(b); return timingSafeEqual(x, y); };
const mac = (secret, text) => createHmac('sha256', secret).update(text).digest('base64url');
const parse = (b) => { try { const d = JSON.parse(b.toString()); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/** a problem that is told as it is, without the word "error" of the code */
export class Told extends Error {}

/** the folder of this user: the secret of the servers, and which pages hold a key (its fingerprint, which both sides sign with) */
export class Box {
  constructor(dir) { this.dir = dir; mkdirSync(dir, { recursive: true, mode: 0o700 }); try { chmodSync(dir, 0o700); } catch { /* Windows */ } }
  secret() {
    const file = join(this.dir, 'secret');
    for (let i = 0; i < 3; i++) {
      try { const s = readFileSync(file, 'utf8').trim(); if (s.length >= 32) return s; } catch { /* not there yet */ }
      const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}`;
      writeFileSync(tmp, randomBytes(32).toString('base64url'), { mode: 0o600 });
      try { linkSync(tmp, file); } catch { /* another server was first: its secret counts */ }
      unlinkSync(tmp);
    }
    return readFileSync(file, 'utf8').trim();
  }
  keys() { try { const L = JSON.parse(readFileSync(join(this.dir, 'pages.json'), 'utf8')); return (Array.isArray(L) ? L : []).filter((k) => k && Date.now() - k.used < KEY_MS); } catch { return []; } }
  save(L) { const file = join(this.dir, 'pages.json'), tmp = `${file}.${process.pid}`; writeFileSync(tmp, JSON.stringify(L.slice(-40), null, 1), { mode: 0o600 }); renameSync(tmp, file); }
  newKey(app, origin) { const key = randomBytes(32).toString('base64url'); this.save([...this.keys(), { app, origin, print: sha(key).toString('base64url'), made: Date.now(), used: Date.now() }]); return key; }
  /** which key signed this? its fingerprint, or null */
  signed(app, origin, text, sign) {
    const L = this.keys(), k = L.find((x) => x.app === app && x.origin === origin && typeof x.print === 'string' && same(mac(x.print, text), sign)); if (!k) return null;
    if (Date.now() - k.used > 36e5) { k.used = Date.now(); try { this.save(L); } catch { /* read only */ } } return k.print;
  }
}

export class Hub {
  /** apps: { id: { name, origins } } */
  constructor({ port = 8791, box, apps, log = () => {} }) {
    Object.assign(this, { port, box, apps, log, role: 'off', pages: new Map(), codes: new Map(), wait: new Map(), n: 0, bad: new Map(), why: '', stopped: false });
    this.secret = box.secret(); this.starting = null;
  }
  start() { return (this.starting ??= this.#join().finally(() => { this.starting = null; })); }
  async #join() {
    for (let i = 0; i < 12 && !this.stopped; i++) {
      if (await this.#listen()) return;
      const r = await this.#peer(); if (r === true) return;
      if (r === 'foreign') { this.role = 'blocked'; return; }
      await nap(40 + randomInt(160));                                    // the hub went away in between: try again
    }
    if (!this.stopped) { this.role = 'blocked'; this.why ||= `the port ${this.port} on this computer could not be used`; }
  }

  // ------------------------------------------------------------------ the hub
  #listen() {
    return new Promise((done) => {
      const web = http.createServer((q, r) => { r.writeHead(404, { 'content-type': 'text/plain', 'x-content-type-options': 'nosniff' }); r.end('The WeaveAid link. Open WeaveAid itself instead.\n'); });
      web.once('error', () => done(false));
      web.listen({ host: '127.0.0.1', port: this.port, exclusive: true }, () => {
        web.removeAllListeners('error'); web.on('error', (e) => this.log('server', e.message));
        const wss = new WebSocketServer({ noServer: true, maxPayload: MAX, perMessageDeflate: false });
        web.on('upgrade', (q, sock, head) => {
          const no = (why) => { this.log('refused', why); sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); };
          sock.on('error', () => {});
          const host = String(q.headers.host || ''), origin = q.headers.origin;
          if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) return no('host');
          if (q.url === '/page') {
            if (!origin || !Object.values(this.apps).some((a) => a.origins.includes(origin))) return no(`page from ${origin || 'nowhere'}`);
            wss.handleUpgrade(q, sock, head, (s) => this.#page(s, origin));
          } else if (q.url === '/peer') {
            if (origin) return no('a page as a server');
            wss.handleUpgrade(q, sock, head, (s) => this.#member(s));
          } else no('address');
        });
        this.web = web; this.wss = wss; this.role = 'hub'; this.why = '';
        this.beat = setInterval(() => { for (const s of wss.clients) { if (s.quiet > 2) { s.terminate(); continue; } s.quiet = (s.quiet || 0) + 1; try { s.ping(); } catch { /* closing */ } } }, 10e3); this.beat.unref();
        this.log('hub on', this.port); done(true);
      });
    });
  }
  #page(s, origin) {
    let app = null, page = null, theirs = ''; const mine = randomBytes(24).toString('base64url'), say = (d) => { if (s.readyState === 1) s.send(JSON.stringify(d)); };
    s.on('pong', () => { s.quiet = 0; }); s.on('error', () => {});
    const late = setTimeout(() => s.close(4000, 'no hello'), 10e3); late.unref();
    const accept = (more) => {
      const old = this.pages.get(app); page = { s, app, origin, since: Date.now(), say };
      this.pages.set(app, page); if (old && old.s !== s) { old.say({ t: 'replaced' }); old.s.close(4001, 'replaced'); this.#drop(old, 'WeaveAid was connected from another window'); }
      this.codes.delete(app); say({ t: 'on', ...more }); this.log('page on', app, origin);
    };
    s.on('message', (b) => {
      const d = parse(b); s.quiet = 0;
      if (!app) {
        if (d.t !== 'hello' || typeof d.app !== 'string') return s.close(4000, 'no hello');
        clearTimeout(late); const A = Object.hasOwn(this.apps, d.app) ? this.apps[d.app] : null;
        if (!A || !A.origins.includes(origin)) return s.close(4003, 'not this app');
        if (d.v !== PROTOCOL) { say({ t: 'version', want: PROTOCOL }); return s.close(4002, 'version'); }
        app = d.app;
        if (typeof d.salt === 'string' && d.salt.length >= 16 && d.salt.length < 200) { theirs = d.salt; return say({ t: 'key?', salt: mine }); }   // the page has a key: it shows it by signing both salts
        return say({ t: 'code?', waiting: !!this.#live(app) });
      }
      if (!page) {
        if (d.t === 'proof' && theirs && typeof d.mac === 'string') {
          const salts = `${theirs}|${mine}`, print = this.box.signed(app, origin, `page|${salts}`, d.mac); theirs = '';
          return print ? accept({ mac: mac(print, `hub|${salts}`) }) : say({ t: 'code?', waiting: !!this.#live(app) });
        }
        if (d.t === 'code' && typeof d.code === 'string') this.#try(app, origin, d.code, say, (key) => accept({ key })); return;
      }
      const w = typeof d.id === 'number' ? this.wait.get(d.id) : null; if (!w || w.page !== page) return;
      if (d.t === 'far') { if (typeof d.text === 'string') w.far?.(d.text.slice(0, 300)); }
      else if (d.t === 'done') { this.wait.delete(d.id); d.error != null ? w.no(new Told(typeof d.error === 'string' ? d.error.slice(0, 4000) : 'WeaveAid could not do this.')) : w.ok(d.ok); }
    });
    s.on('close', () => { clearTimeout(late); if (page && this.pages.get(app) === page) { this.pages.delete(app); this.log('page off', app); } if (page) this.#drop(page, 'the WeaveAid page was closed or disconnected while it worked'); });
  }
  #drop(page, why) { for (const [id, w] of this.wait) if (w.page === page) { this.wait.delete(id); w.no(new Told(`${why}. Look again before going on.`)); } }
  #live(app) { const c = this.codes.get(app); return c && Date.now() - c.made < CODE_MS ? c : null; }
  /** the code the person types: six digits, five tries, a quarter of an hour, once */
  #code(app) { let c = this.#live(app); if (!c) { c = { code: String(randomInt(1e6)).padStart(6, '0'), made: Date.now(), tries: 0 }; this.codes.set(app, c); } return c.code; }
  #try(app, origin, code, say, accept) {
    const bad = this.bad.get(app) || { n: 0, until: 0 }; this.bad.set(app, bad);
    if (Date.now() < bad.until) return say({ t: 'wrong', why: 'locked' });
    const c = this.#live(app); if (!c) return say({ t: 'wrong', why: 'none' });
    if (same(code.replace(/\D/g, ''), c.code)) { bad.n = 0; return accept(this.box.newKey(app, origin)); }
    c.tries++; bad.n++;
    if (c.tries >= TRIES) this.codes.delete(app);
    if (bad.n >= 4 * TRIES) { bad.n = 0; bad.until = Date.now() + LOCK_MS; }
    say({ t: 'wrong', why: c.tries >= TRIES ? 'new' : 'code' });
  }
  /** another server of this user */
  #member(s) {
    const say = (d) => { if (s.readyState === 1) s.send(JSON.stringify(d)); }, mine = randomBytes(24).toString('base64url'), open = new Map(); let ok = false, theirs = '';
    s.on('pong', () => { s.quiet = 0; }); s.on('error', () => {});
    const late = setTimeout(() => { if (!ok) s.close(4000, 'no hello'); }, 5e3); late.unref();
    s.on('message', async (b) => {
      const d = parse(b); s.quiet = 0;
      if (!ok) {
        if (d.t === 'hello' && !theirs && typeof d.salt === 'string' && d.salt.length >= 16) { theirs = d.salt; return say({ t: 'proof', v: PROTOCOL, salt: mine, mac: mac(this.secret, `hub|${theirs}|${mine}`) }); }
        if (d.t === 'proof' && theirs && typeof d.mac === 'string' && same(d.mac, mac(this.secret, `peer|${mine}|${theirs}`))) { ok = true; return say({ t: 'on' }); }
        return s.close(4003, 'no proof');
      }
      if (d.t === 'state') return say({ t: 'done', id: d.id, ok: this.#state(d.app, d.code) });
      if (d.t === 'stop') return open.get(d.id)?.abort();
      if (d.t !== 'call') return;
      const stop = new AbortController(); open.set(d.id, stop);
      try { say({ t: 'done', id: d.id, ok: await this.#ask(d.app, d.cmd, d.args, { signal: stop.signal, far: (text) => say({ t: 'far', id: d.id, text }), ms: d.ms }) }); }
      catch (e) { say({ t: 'done', id: d.id, error: e.message }); }
      finally { open.delete(d.id); }
    });
    s.on('close', () => { clearTimeout(late); for (const c of open.values()) c.abort(); });
  }
  #state(app, code) {
    const p = this.pages.get(app);
    return p ? { on: true, origin: p.origin, since: p.since } : { on: false, ...(code ? { code: this.#code(app) } : {}), known: this.box.keys().some((k) => k.app === app) };
  }
  #ask(app, cmd, args, { signal, far, ms = 200e3 } = {}) {
    const page = this.pages.get(app); if (!page) return Promise.reject(new Told('not connected'));
    return new Promise((ok, no) => {
      const id = ++this.n, end = () => { clearTimeout(t); signal?.removeEventListener('abort', off); };
      const off = () => { this.wait.delete(id); end(); page.say({ t: 'stop', id }); no(new Told('stopped')); };
      const t = setTimeout(() => { this.wait.delete(id); end(); no(new Told(`WeaveAid has not answered for ${Math.round(ms / 1000)} seconds. It may still be working: look again in a moment. If that does not help, the person can bring the WeaveAid window to the front or reload it.`)); }, ms);
      this.wait.set(id, { page, far, ok: (v) => { end(); ok(v); }, no: (e) => { end(); no(e); } });
      if (signal?.aborted) return off(); signal?.addEventListener('abort', off);
      page.say({ t: 'do', id, cmd, args });
    });
  }

  // ------------------------------------------------------------------ a peer
  #peer() {
    return new Promise((done) => {
      let s, over = false, proved = false; const salt = randomBytes(24).toString('base64url'), end = (r) => { if (over) return; over = true; clearTimeout(t); if (r !== true) { try { s.terminate(); } catch { /* */ } } done(r); };
      const foreign = (why) => { this.why = why; end('foreign'); };
      const t = setTimeout(() => foreign(`the port ${this.port} on this computer is taken by another program`), 4e3);
      try { s = new WebSocket(`ws://127.0.0.1:${this.port}/peer`, { maxPayload: MAX, perMessageDeflate: false, handshakeTimeout: 3500 }); } catch { return end(false); }
      s.on('error', (e) => (/ECONNREFUSED|ECONNRESET|socket hang up/.test(`${e.code} ${e.message}`) ? end(false) : foreign(`the port ${this.port} on this computer is taken by another program`)));
      s.on('open', () => s.send(JSON.stringify({ t: 'hello', salt })));
      s.on('message', (b) => {
        const d = parse(b);
        if (d.t === 'proof' && !over) {
          if (d.v !== PROTOCOL) return foreign('another Claude window still runs an older WeaveAid server: quit Claude and open it again');
          if (typeof d.salt !== 'string' || typeof d.mac !== 'string' || !same(d.mac, mac(this.secret, `hub|${salt}|${d.salt}`))) return foreign(`the port ${this.port} on this computer is taken by a program that is not this server`);
          proved = true; s.send(JSON.stringify({ t: 'proof', mac: mac(this.secret, `peer|${d.salt}|${salt}`) })); return;
        }
        if (!proved) { if (!over) foreign(`the port ${this.port} on this computer is taken by a program that is not this server`); return; }   // whatever it says before it showed the secret
        if (d.t === 'on' && !over) { this.up = s; this.role = 'peer'; this.why = ''; this.log('peer'); return end(true); }
        const w = this.wait.get(d.id); if (!w) return;
        if (d.t === 'far') w.far?.(d.text); else if (d.t === 'done') { this.wait.delete(d.id); d.error != null ? w.no(new Told(String(d.error))) : w.ok(d.ok); }
      });
      s.on('close', () => {
        if (!over) return end(false); if (this.up !== s) return;
        this.up = null; this.role = 'off'; for (const [id, w] of this.wait) { this.wait.delete(id); w.no(new Told('the link was interrupted: another Claude window was closed. Look again in a moment.')); }
        if (!this.stopped) nap(randomInt(200)).then(() => this.start());
      });
    });
  }
  #send(d, { signal, far, ms = 200e3 } = {}) {
    return new Promise((ok, no) => {
      const id = ++this.n, end = () => { clearTimeout(t); signal?.removeEventListener('abort', off); };
      const off = () => { this.wait.delete(id); end(); try { this.up?.send(JSON.stringify({ t: 'stop', id })); } catch { /* */ } no(new Told('stopped')); };
      const t = setTimeout(() => { this.wait.delete(id); end(); no(new Told('WeaveAid has not answered. Look again in a moment.')); }, ms + 5e3);
      this.wait.set(id, { far, ok: (v) => { end(); ok(v); }, no: (e) => { end(); no(e); } });
      if (signal?.aborted) return off(); signal?.addEventListener('abort', off);
      this.up.send(JSON.stringify({ ...d, id, ms }));
    });
  }

  // ------------------------------------------------------------------ what the server uses, whichever it is
  async #ready() { for (let i = 0; i < 2 && this.role !== 'hub' && this.role !== 'peer'; i++) await this.start(); if (this.role !== 'hub' && this.role !== 'peer') throw new Told(`WeaveAid cannot be reached: ${this.why || 'the link did not start'}.`); }
  /** is a page of this app connected? if not: the code that connects one */
  async state(app, code = true) { await this.#ready(); return this.role === 'hub' ? this.#state(app, code) : this.#send({ t: 'state', app, code }, { ms: 5e3 }); }
  async call(app, cmd, args, opts) { await this.#ready(); return this.role === 'hub' ? this.#ask(app, cmd, args, opts) : this.#send({ t: 'call', app, cmd, args }, opts); }
  stop() { this.stopped = true; clearInterval(this.beat); try { this.up?.terminate(); } catch { /* */ } for (const c of this.wss?.clients || []) c.terminate(); this.web?.close(); this.web?.closeAllConnections?.(); this.role = 'off'; }
}
