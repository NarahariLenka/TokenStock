import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, tempDir } from './helpers';
import { ALIASES, installAliases, removeAliases, aliasesStatus, ALIAS_MARKER } from '../src/cli/shim';

const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SKILLS = ['stock', 'unstock', 'balance', 'stock-status', 'stock-auto', 'stock-history', 'stock-report', 'stock-budget', 'stock-dashboard', 'stock-reset', 'stock-export', 'stock-doctor', 'stock-help'];

describe('plugin structure', () => {
  it('has a valid manifest and marketplace', () => {
    const m = JSON.parse(read('.claude-plugin/plugin.json'));
    expect(m.name).toBe('tokenstock');
    expect(m.version).toBe(JSON.parse(read('package.json')).version);
    const mk = JSON.parse(read('.claude-plugin/marketplace.json'));
    expect(mk.plugins[0]).toMatchObject({ name: 'tokenstock', source: './' });
  });

  it('wires every hook to the bundled hook entry point', () => {
    const h = JSON.parse(read('hooks/hooks.json'));
    expect(Object.keys(h.hooks).sort()).toEqual(['PostToolUse', 'PreCompact', 'PreToolUse', 'SessionEnd', 'SessionStart', 'Stop', 'SubagentStop', 'UserPromptSubmit']);
    for (const [event, groups] of Object.entries<any>(h.hooks)) {
      const cmd = groups[0].hooks[0].command as string;
      expect(cmd).toBe(`node "\${CLAUDE_PLUGIN_ROOT}/dist/hook.mjs" ${event}`);
    }
    expect(fs.existsSync(path.join(ROOT, 'dist', 'hook.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'dist', 'cli.mjs'))).toBe(true);
  });

  it('ships a skill for every command, with matching frontmatter', () => {
    for (const s of SKILLS) {
      const text = read(`skills/${s}/SKILL.md`);
      expect(text).toMatch(new RegExp(`^---\\nname: ${s}\\n`));
      expect(text).toMatch(/\ndescription: .+\n/);
      expect(text).toContain('${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs');
    }
    expect(fs.readdirSync(path.join(ROOT, 'skills')).sort()).toEqual([...SKILLS].sort());
    expect(ALIASES.map((a) => a.name).sort()).toEqual([...SKILLS].sort());
  });

  it('never passes user arguments into shell-injected (!) commands', () => {
    for (const s of SKILLS) {
      const text = read(`skills/${s}/SKILL.md`);
      for (const line of text.split('\n').filter((l) => l.startsWith('!`'))) expect(line).not.toContain('$ARGUMENTS');
    }
  });

  const claude = spawnSync('claude --version', { encoding: 'utf8', shell: true });
  it.skipIf(claude.status !== 0)('passes `claude plugin validate`', () => {
    const r = spawnSync(`claude plugin validate "${ROOT}"`, { encoding: 'utf8', shell: true, timeout: 60000 });
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });
});

describe('short aliases install / uninstall', () => {
  beforeEach(() => {
    process.env.CLAUDE_CONFIG_DIR = tempDir();
    process.env.TOKENSTOCK_HOME = tempDir();
  });

  it('installs alias skills, never overwrites foreign skills, and removes only its own', () => {
    const skills = path.join(process.env.CLAUDE_CONFIG_DIR!, 'skills');
    fs.mkdirSync(path.join(skills, 'balance'), { recursive: true });
    fs.writeFileSync(path.join(skills, 'balance', 'SKILL.md'), '---\nname: balance\n---\nmy own skill');
    const r = installAliases();
    expect(r.skipped).toEqual(['balance']);
    expect(r.installed).toContain('stock');
    expect(fs.readFileSync(path.join(skills, 'stock', 'SKILL.md'), 'utf8')).toContain(ALIAS_MARKER);
    expect(aliasesStatus().find((a) => a.name === 'balance')!.state).toBe('foreign');
    const removed = removeAliases();
    expect(removed).toContain('stock');
    expect(fs.existsSync(path.join(skills, 'stock'))).toBe(false);
    expect(fs.readFileSync(path.join(skills, 'balance', 'SKILL.md'), 'utf8')).toContain('my own skill');
  });
});
