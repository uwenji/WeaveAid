// A trial on one address: the app of this folder and the link together, so that nothing published has to change.
//   node trial.mjs            makes mcp/online/trial/ (the app, without tests and tools)
//   npx wrangler deploy -c wrangler.trial.jsonc
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { dirname, join, relative } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..'), to = join(here, 'trial'), OUT = /^(\.git|tools|serve\.py|README\.md|mcp)(\/|$)|(^|\/)\.(?!nojekyll)/;
rmSync(to, { recursive: true, force: true });
for (const d of ['agent', 'assemble', 'examples', 'icons', 'model', 'shared', 'shell', 'simulate', 'workspaces', 'index.html', 'connect.html', 'readme.html', 'coi-sw.js', 'sources.json']) cpSync(join(root, d), join(to, d), { recursive: true, filter: (f) => !OUT.test(relative(root, f)) });
const list = join(to, 'agent', 'commands.json'), d = JSON.parse(readFileSync(list, 'utf8')); d.app.relay = 'here'; writeFileSync(list, JSON.stringify(d, null, 2));
cpSync(join(root, 'connect.html'), join(to, 'start.html'));                                         // the same guide, at the address that the trial has shown until now
writeFileSync(join(to, '_headers'), '/*\n  Access-Control-Allow-Origin: *\n  X-Robots-Tag: noindex\n');       // as GitHub Pages does: the page inside a conversation fetches its files from here
