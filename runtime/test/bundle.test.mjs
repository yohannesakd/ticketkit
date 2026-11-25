import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { linkDrift, skillsDir, writeLinks } from '../src/guidance.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bundle = path.join(kit, 'bundle', 'skills');

function workspace() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-bundle-')));
  const file = path.join(root, 'ticketkit.json');
  fs.writeFileSync(file, JSON.stringify({ repos: [{ name: 'app', source: '.' }] }));
  return { root, config: () => loadConfig({ configPath: file, env: {} }).config };
}

test('render links the bundled skills, removes stale links, and keeps a real folder', () => {
  const { root, config } = workspace();
  const resolved = config();
  writeLinks(resolved);
  assert.deepEqual(linkDrift(resolved), []);
  assert.equal(fs.readlinkSync(path.join(root, '.agents/skills/poteto-mode')), path.join(bundle, 'poteto-mode'));
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/poteto-mode/SKILL.md')));

  const stale = path.join(skillsDir(resolved), 'removed-skill');
  fs.symlinkSync(path.join(bundle, 'removed-skill'), stale);
  assert.deepEqual(linkDrift(resolved).map((item) => item.status), ['stale']);
  writeLinks(resolved);
  assert.throws(() => fs.lstatSync(stale), { code: 'ENOENT' });
  assert.deepEqual(linkDrift(resolved), []);

  const own = path.join(skillsDir(resolved), 'tdd');
  fs.unlinkSync(own);
  fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'SKILL.md'), 'project skill\n');
  assert.throws(() => writeLinks(resolved), /will not replace it: .*\/tdd/);
  assert.equal(fs.readFileSync(path.join(own, 'SKILL.md'), 'utf8'), 'project skill\n');
});
