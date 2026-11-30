// Verifies the committed plugin bundles exist and match package/plugin versions.
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const plugin = JSON.parse(fs.readFileSync('.claude-plugin/plugin.json', 'utf8'));
const problems = [];
for (const f of ['dist/cli.mjs', 'dist/hook.mjs', 'dist/dashboard/index.html']) if (!fs.existsSync(f)) problems.push(`missing ${f}`);
if (pkg.version !== plugin.version) problems.push(`version mismatch: package.json ${pkg.version} vs plugin.json ${plugin.version}`);
if (fs.existsSync('dist/cli.mjs') && !fs.readFileSync('dist/cli.mjs', 'utf8').includes(`"${pkg.version}"`)) problems.push('dist/cli.mjs was built for a different version');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`dist OK (v${pkg.version})`);
