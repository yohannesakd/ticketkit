import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { loadFactoryMap } from '../src/factory-map.mjs';
import { factoryMapSource, linkDrift, renderGuidance, skillsDir, writeLinks } from '../src/guidance.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bundle = path.join(kit, 'bundle', 'skills');

function workspace(settings = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-bundle-')));
  const file = path.join(root, 'ticketkit.json');
  const write = (value) => fs.writeFileSync(file, JSON.stringify({ repos: [{ name: 'app', source: '.' }], ...value }));
  write(settings);
  return { root, write, config: () => loadConfig({ configPath: file, env: {} }).config };
}

function writeFiles(root, files) {
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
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

test('a flow folder replaces kit guidance, blocks, map, and skills file by file', async () => {
  const { root, config } = workspace({ guidance: { flow_dir: 'my-flow', fields: { cli: 'tk', scope_skill: 'scope-it' } } });
  writeFiles(path.join(root, 'my-flow'), {
    'worker/review-workflow.md': '# Our review\n\nUse {{slice_review_skill}}. {{review_note}}\n',
    'blocks/review_note.md': 'Ask a second person.',
    'blocks/ticket_intake.md': 'Read the ticket from the issue tracker.',
    'skills/tdd/SKILL.md': 'our tdd\n',
    'skills/our-skill/SKILL.md': 'ours\n',
  });
  const resolved = config();
  const files = new Map(renderGuidance(resolved).map((file) => [path.relative(root, file.target), file.content]));
  assert.equal(files.get('review-workflow.md'), '# Our review\n\nUse full-stack-code-review. Ask a second person.\n');
  assert.match(files.get('security-audit.md'), /^# /, 'the kit supplies the files the flow does not have');
  assert.match(files.get('guidance/phase-1-2-scope.md'), /`scope-it`/);

  writeLinks(resolved);
  assert.equal(fs.readlinkSync(path.join(skillsDir(resolved), 'tdd')), path.join(root, 'my-flow/skills/tdd'));
  assert.equal(fs.readlinkSync(path.join(skillsDir(resolved), 'our-skill')), path.join(root, 'my-flow/skills/our-skill'));
  assert.equal(fs.readlinkSync(path.join(skillsDir(resolved), 'humanizer')), path.join(bundle, 'humanizer'));

  // The map is the kit map until the flow has one, and it names the configured skills and command.
  const map = await loadFactoryMap(factoryMapSource(resolved));
  const tiles = map.rows.flatMap((row) => row.tiles);
  assert.equal(tiles.find((tile) => tile.id === 'start').title, 'tk start');
  assert.equal(tiles.find((tile) => tile.id === 'product').note, 'scope-it');
  writeFiles(path.join(root, 'my-flow'), { 'factory-map.json': JSON.stringify({ lanes: ['Team'], rows: [{ stage: 'build', tiles: [{ id: 'b', lane: 'Team', title: 'Build with {{cli}}' }] }] }) });
  assert.equal((await loadFactoryMap(factoryMapSource(resolved))).rows[0].tiles[0].title, 'Build with tk');
});

test('excluded bundled skills lose only their bundle links, and guidance cannot use them', () => {
  const { root, write, config } = workspace({ guidance: { skills: { exclude: ['tdd', 'ketchup'] } } });
  const resolved = config();
  const dir = skillsDir(resolved);
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(path.join(bundle, 'tdd'), path.join(dir, 'tdd'));
  const elsewhere = path.join(root, 'elsewhere-ketchup');
  writeFiles(elsewhere, { 'SKILL.md': 'mine\n' });
  fs.symlinkSync(elsewhere, path.join(dir, 'ketchup'));
  writeLinks(resolved);
  assert.throws(() => fs.lstatSync(path.join(dir, 'tdd')), { code: 'ENOENT' });
  assert.equal(fs.readlinkSync(path.join(dir, 'ketchup')), elsewhere);
  assert.deepEqual(linkDrift(resolved), []);

  write({ guidance: { skills: { exclude: ['no-such-skill'] } } });
  assert.throws(() => writeLinks(config()), /no-such-skill is not a bundled skill/);
  write({ guidance: { skills: { exclude: ['poteto-mode'] } } });
  assert.throws(() => renderGuidance(config()), /AGENTS\.md uses the poteto-mode skill/);
});

test('the worker defaults reach bootstrap guidance', () => {
  const { root, config } = workspace({
    worker: { harness: 'codex', profiles: { codex: { model: 'gpt-x', effort: 'medium' } } },
    guidance: { manager_skill_dir: 'manager' },
  });
  const provision = renderGuidance(config()).find((file) => file.target === path.join(root, 'manager/references/provision.md')).content;
  assert.match(provision, /harness: codex`, model `gpt-x` and effort `medium`/);
});
