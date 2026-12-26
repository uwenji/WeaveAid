// npm test: the link, the button and, with a screen, WeaveAid behind another tab. One after the other: they all want the processor.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)); let bad = 0;
if (spawnSync(process.execPath, [join(here, '..', 'build.mjs'), '--check'], { stdio: ['ignore', 'inherit', 'inherit'] }).status) bad++;
for (const f of ['link.mjs', 'commands.mjs', 'edges.mjs', 'page.mjs', 'hidden.mjs']) { console.log(`\n${f}`); if (spawnSync(process.execPath, [join(here, f)], { stdio: ['ignore', 'inherit', 'inherit'] }).status) bad++; }
process.exit(bad ? 1 : 0);
