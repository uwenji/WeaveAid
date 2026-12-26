// The WeaveAid server: Claude starts it and talks to it over stdin and stdout (Model Context Protocol), and it passes
// every command on to the open page (hub.mjs). It knows nothing about lattices: what an app can do stands in the
// app's own commands.json, so another app joins by its list alone.
//
//   WEAVE_EXPORTS   the folder that exports are saved in (default: Downloads/WeaveAid)
//   WEAVE_PORT      the port on this computer (default 8791; the page has to use the same)
//   WEAVE_HOME      where the keys are kept (default ~/.weave-mcp)
import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { homedir } from 'node:os';
import { join, extname, basename, dirname, resolve, isAbsolute } from 'node:path';
import { mkdir, open, readFile, stat } from 'node:fs/promises';
import { Hub, Box, Told } from './hub.mjs';
import weaveaid from '../agent/commands.json';

const APPS = [weaveaid], VERSION = '0.1.0';
const env = (k, d) => { const v = process.env[k]; return v && !v.includes('${') ? v : d; };
const home = (p) => (p === '~' || p.startsWith('~/') || p.startsWith('~\\') ? join(homedir(), p.slice(1)) : p);
const PORT = +env('WEAVE_PORT', 8791), HOME = home(env('WEAVE_HOME', '~/.weave-mcp')), EXPORTS = resolve(home(env('WEAVE_EXPORTS', '~/Downloads/WeaveAid')));
const log = (...a) => console.error('[weave-mcp]', ...a);
const hub = new Hub({ port: PORT, box: new Box(HOME), apps: Object.fromEntries(APPS.map((a) => [a.app.id, { name: a.app.name, origins: a.app.origins }])), log });

// ------------------------------------------------------------------ files
const BIG = 100 * 1024 * 1024;
/** reads the file a command names, and the ones that belong to it, for the page: only the kinds of file it opens */
async function read(rule, given) {
  const path = home(given.trim().replace(/^(['"])(.*)\1$/, '$2')); if (!isAbsolute(path)) throw new Told('Give the full path of the file, from / or ~.');
  const end = extname(path).toLowerCase(); if (!rule.ends.includes(end)) throw new Told(`${basename(path)} is not a file this command opens (${rule.ends.join(' ')}).`);
  const one = async (p) => {
    let s; try { s = await stat(p); } catch { throw new Told(`There is no file ${p}, or it may not be read.`); }
    if (!s.isFile()) throw new Told(`${p} is not a file.`); if (s.size > BIG) throw new Told(`${basename(p)} is too large (more than 100 MB).`);
    try { return { name: basename(p), data: (await readFile(p)).toString('base64') }; } catch { throw new Told(`${basename(p)} could not be read.`); }
  };
  const files = [await one(path)], kin = rule.beside?.[end];
  if (kin) {                                                             // a scene names its lattice: the file beside it
    let named = ''; try { const m = JSON.parse(Buffer.from(files[0].data, 'base64').toString('utf8'))?.mesh; if (typeof m?.path === 'string') named = basename(m.path.replace(/\\/g, '/')); } catch { throw new Told(`${basename(path)} is not a file this command can read.`); }
    if (!kin.includes(extname(named).toLowerCase())) throw new Told(`${basename(path)} is not a scene: it names no lattice file (${kin.join(' ')}).`);   // any other .json of the person stays where it is
    for (const p of [dirname(path), join(dirname(path), 'meshes')].flatMap((dir) => [named, tidy(named).join('')].map((n) => join(dir, n)))) { try { files.push(await one(p)); break; } catch { /* the next place */ } }
  }
  return files;
}
const ENDS = new Set(['.obj', '.json', '.csv', '.3dm', '.png', '.jpg', '.svg', '.txt', '.stl']);
const tidy = (name) => { const end = extname(String(name || '')).toLowerCase(); if (!ENDS.has(end)) throw new Told('WeaveAid sent a kind of file that is not saved.'); return [basename(String(name), extname(String(name))).normalize('NFC').replace(/[^\p{L}\p{N} ._()-]+/gu, '_').replace(/^[. ]+/, '').slice(0, 100) || 'export', end]; };
/** saves what the page sent under a new name in the exports folder; files that belong together get a folder of their own */
async function save(files) {
  const list = files.slice(0, 8).map((f) => ({ name: tidy(f.name), data: Buffer.from(String(f.data || ''), 'base64') })), out = [];
  const free = async (stem, end, make) => {
    for (let i = 1; i < 1000; i++) { const path = join(EXPORTS, `${stem}${i > 1 ? ` ${i}` : ''}${end}`); try { return await make(path); } catch (e) { if (e.code !== 'EEXIST') throw new Told(`The exports folder ${EXPORTS} cannot be written to.`); } }
    throw new Told('The exports folder is full of files with this name.');
  };
  const write = async (path, data) => { const f = await open(path, 'wx'); try { await f.writeFile(data); } finally { await f.close(); } out.push({ path, kB: +(data.length / 1024).toFixed(1) }); };
  try { await mkdir(EXPORTS, { recursive: true }); } catch { throw new Told(`The exports folder ${EXPORTS} cannot be made.`); }
  if (list.length === 1) await free(...list[0].name, (path) => write(path, list[0].data));
  else { const dir = await free(list[0].name[0], '', async (path) => { await mkdir(path); return path; }); for (const f of list) await write(join(dir, f.name.join('')), f.data); }
  return out;
}

// ------------------------------------------------------------------ the commands
const text = (t) => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });
/** what Claude reads when no page is connected: the steps for the person, with the code */
async function invite(app) {
  const s = await hub.state(app.id); if (s.on) return null;
  return [`${app.name} is not connected. Tell the person, in your own words:`,
    `1. Open ${app.name}: ${app.open.join(' or ')}`,
    `2. Open ${app.connect}.`,
    `3. ${s.known ? 'If it asks for a code, type' : 'Type'} the code ${s.code.slice(0, 3)} ${s.code.slice(3)}`,
    'The code works once and for 15 minutes. Then look again.'].join('\n');
}
async function run(list, c, args, ctx) {
  const app = list.app;
  try {
    const why = await invite(app); if (why) return { content: [text(why)], isError: c.name !== 'look' };
    const send = { ...args };
    if (c.reads && typeof args[c.reads.field] === 'string') { send.files = await read(c.reads, args[c.reads.field]); send[c.reads.field] = send.files[0].name; }
    const token = ctx?.mcpReq?._meta?.progressToken; let n = 0;
    const far = token == null ? undefined : (message) => { ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken: token, progress: ++n, message } }).catch(() => {}); };
    const r = await hub.call(app.id, c.name, send, { signal: ctx?.mcpReq?.signal, far });
    const data = r?.data ?? {}, content = [];
    if (Array.isArray(r?.files) && r.files.length) { if (!c.saves) throw new Told('WeaveAid sent a file for a command that saves none.'); data.saved = await save(r.files); }
    content.push(text(data));
    for (const p of (r?.pictures || []).slice(0, 4)) if (/^image\/(jpeg|png)$/.test(p.type)) content.push({ type: 'image', data: p.data, mimeType: p.type });
    return { content };
  } catch (e) {
    if (e instanceof Told && e.message === 'not connected') { const why = await invite(app).catch(() => null); if (why) return { content: [text(why)], isError: true }; }
    if (!(e instanceof Told)) log(c.name, e);
    return { content: [text(e.message || String(e))], isError: true };
  }
}
const build = () => {
  const srv = new McpServer({ name: 'weaveaid', title: 'WeaveAid', version: VERSION }, { instructions: APPS.map((a) => a.app.instructions).join('\n\n') });
  for (const list of APPS) for (const c of list.commands) srv.registerTool(`${list.app.id}_${c.name}`, {
    title: `${list.app.name}: ${c.title}`, description: c.description,
    inputSchema: fromJsonSchema({ type: 'object', properties: c.input, ...(c.required ? { required: c.required } : {}), additionalProperties: false }),
    annotations: { title: c.title, readOnlyHint: !!c.read, destructiveHint: false, idempotentHint: !!c.read, openWorldHint: false },
  }, (args, ctx) => run(list, c, args || {}, ctx));
  return srv;
};

hub.start().catch((e) => log(e.message));
serveStdio(build, { onerror: (e) => log(e.message) });
const bye = () => { hub.stop(); process.exit(0); };
process.stdin.on('end', bye); process.stdin.on('close', bye); process.on('SIGINT', bye); process.on('SIGTERM', bye); process.stdout.on('error', bye);
