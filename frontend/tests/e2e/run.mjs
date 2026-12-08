// Runs the browser tests one after another: `npm run test:e2e [-- renderer order ...]`.
// Frontend-only: shell, renderer, components, order (stop the backend for order). With backend: edit, chat, pages, proposal.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ALL = ['shell', 'renderer', 'components', 'order', 'edit', 'chat', 'look', 'pages', 'proposal', 'platform', 'realestate'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
let failed = 0;
for (const name of names) {
  if (!ALL.includes(name)) { console.error(`unknown test ${name}; choose from ${ALL.join(', ')}`); process.exit(2); }
  const r = spawnSync(process.execPath, [fileURLToPath(new URL(`./${name}.e2e.mjs`, import.meta.url))], {stdio: 'inherit'});
  if (r.status !== 0) failed++;
}
console.log(failed ? `${failed} e2e file(s) failed` : `all ${names.length} e2e file(s) passed`);
process.exit(failed ? 1 : 0);
