// Makes the server one file, and the file to install it from:
//
//     cd mcp && npm install && npm run build         (node build.mjs --check only says whether it is needed)
//
//     dist/server.mjs        the server with everything it needs, for "claude mcp add" and for tests
//     dist/weaveaid.mcpb     the same as an extension for the Claude desktop app: open it to install
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, 'dist'), box = join(out, 'bundle');
const list = JSON.parse(readFileSync(join(here, '..', 'agent', 'commands.json'), 'utf8')), pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const how = { entryPoints: [join(here, 'server.mjs')], outfile: join(out, 'server.mjs'), bundle: true, platform: 'node', target: 'node20', format: 'esm', minify: false, legalComments: 'inline', logLevel: 'warning',
  external: ['bufferutil', 'utf-8-validate'], define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' },   // two extras of ws that are not in the file: never look for them in the folders above
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } };
if (process.argv.includes('--check')) {                                    // is what is installed made from the files as they are?
  const r = await build({ ...how, write: false }), same = r.outputFiles[0].text === readFileSync(how.outfile, 'utf8'); console.log(same ? 'dist is up to date' : 'dist is older than the files: npm run build'); process.exit(same ? 0 : 1);
}
rmSync(box, { recursive: true, force: true }); mkdirSync(join(box, 'server'), { recursive: true });
await build(how);
cpSync(join(out, 'server.mjs'), join(box, 'server', 'server.mjs'));
cpSync(join(here, 'icon.png'), join(box, 'icon.png'));
writeFileSync(join(box, 'manifest.json'), JSON.stringify({
  manifest_version: '0.3', name: 'weaveaid', display_name: 'WeaveAid', version: pkg.version,
  description: 'Claude works in the WeaveAid page you have open: grow a lattice, plan the weaving, calculate how it bends.',
  author: { name: 'WeaveAid' }, homepage: 'https://uwenji.github.io/WeaveAid/', icon: 'icon.png',
  server: { type: 'node', entry_point: 'server/server.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server/server.mjs'], env: { WEAVE_EXPORTS: '${user_config.exports}' } } },
  tools: list.commands.map((c) => ({ name: `${list.app.id}_${c.name}`, description: c.title })),
  user_config: { exports: { type: 'directory', title: 'Exports folder', description: 'Where files that Claude exports from WeaveAid are saved. Nothing is overwritten.', required: false, default: '${DOWNLOADS}/WeaveAid' } },
  compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=20.0.0' } },
}, null, 2) + '\n');
execFileSync(process.execPath, [join(here, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js'), 'pack', box, join(out, 'weaveaid.mcpb')], { stdio: ['ignore', 'inherit', 'inherit'] });
