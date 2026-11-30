// Bundles the CLI and hook entry points into dependency-free ESM files in dist/.
// dist/ is committed so that plugin installs need no `npm install`.
import { build } from 'esbuild';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  legalComments: 'none',
  define: { __TOKENSTOCK_VERSION__: JSON.stringify(pkg.version) },
  logLevel: 'warning',
};

await build({ ...common, entryPoints: ['src/cli/entry.ts'], outfile: 'dist/cli.mjs', banner: { js: '#!/usr/bin/env node' } });
await build({ ...common, entryPoints: ['src/hooks/main.ts'], outfile: 'dist/hook.mjs' });
for (const f of ['dist/cli.mjs', 'dist/hook.mjs']) {
  console.log(`${f}  ${(fs.statSync(f).size / 1024).toFixed(1)} KB`);
}
