// What the tests share: the app served from its folder, a browser, and Claude's side of the server (an MCP client).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..', '..'), NAME = ROOT.split('/').filter(Boolean).pop(), SERVER = join(here, '..', 'dist', 'server.mjs');
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** the app at http://localhost:<port>/<folder>/ */
export async function serve(port = 8090) {
  const url = `http://localhost:${port}/${NAME}/`, up = () => fetch(url).then((r) => r.ok).catch(() => false); if (await up()) return { url, stop() {} };
  const p = spawn('python3', [join(ROOT, 'serve.py'), '--port', String(port)], { stdio: 'ignore' }); for (let i = 0; i < 50 && !(await up()); i++) await nap(100); return { url, stop: () => p.kill() };
}
/** one Claude window: a server of its own and a client on it. call(name, args) → { data, text, pictures, error } */
export async function claude({ port = 8791, home = mkdtempSync(join(tmpdir(), 'weave-mcp-')), exports: ex = join(home, 'exports'), name = 'test', server = SERVER, quiet = true, legacy = false } = {}) {
  const t = new StdioClientTransport({ command: process.execPath, args: [server], env: { ...process.env, WEAVE_PORT: String(port), WEAVE_HOME: home, WEAVE_EXPORTS: ex }, stderr: quiet ? 'pipe' : 'inherit' });
  const c = new Client({ name, version: '1' }, legacy ? { versionNegotiation: { mode: 'legacy' } } : {}); let err = ''; if (quiet) t.stderr?.on('data', (d) => { err += d; }); await c.connect(t);
  const call = async (cmd, args = {}, opts = {}) => {
    const t0 = Date.now(), r = await c.callTool({ name: `weaveaid_${cmd}`, arguments: args }, { timeout: 230e3, ...opts }), text = r.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
    let data = null; try { data = JSON.parse(text); } catch { /* a sentence */ } return { data, text, pictures: r.content.filter((x) => x.type === 'image'), error: !!r.isError, s: (Date.now() - t0) / 1000 };
  };
  return { c, call, home, exports: ex, get err() { return err; }, pid: t.pid, close: () => c.close() };
}
export function playwright() { const need = createRequire(import.meta.url); for (const p of [process.env.PW, 'playwright', '/opt/node-tools/node_modules/playwright'].filter(Boolean)) try { return need(p); } catch { /* the next */ } throw new Error('Playwright is not installed: npm i playwright, or set PW to its folder'); }
export async function browser({ port = 8791, headless = true, args = [] } = {}) {
  const b = await playwright().chromium.launch({ headless, args: ['--enable-unsafe-swiftshader', ...args] }), x = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await x.addInitScript((p) => { try { if (location.protocol.startsWith('http')) localStorage.setItem('weave:claude:port', p); } catch { /* */ } }, String(port)); return { b, x };
}
/** opens the app, presses Connect and types the code Claude was given */
export async function connect(page, url, C) {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (!page.url().startsWith(url)) await page.goto(url); await page.waitForFunction(() => window.weave?.M?.model?.ready, null, { timeout: 60e3 });
  const code = /code (\d{3} \d{3})/.exec((await C.call('look')).text)?.[1];
  await page.click('#wv-more'); await page.click('.wv-menu button:has-text("Connect to Claude")'); const go = page.locator('.wv-conn [data-c=go]'); if (await go.count()) await go.click();
  if (code) { await page.waitForSelector('.wv-conn input', { timeout: 10e3 }); await page.fill('.wv-conn input', code); await page.keyboard.press('Enter'); }
  await page.waitForSelector('.wv-claude .wv-dot', { timeout: 10e3 }); await page.keyboard.press('Escape'); return errors;
}
export const picture = (r, file) => { for (const [i, p] of r.pictures.entries()) writeFileSync(i ? file.replace(/(\.\w+)$/, `_${i}$1`) : file, Buffer.from(p.data, 'base64')); };
