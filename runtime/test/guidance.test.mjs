import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { guidanceDrift, renderGuidance, substitute, writeGuidance } from '../src/guidance.mjs';

const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/ticketkit');

function workspace(settings = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-guidance-')));
  const file = path.join(root, 'ticketkit.json');
  fs.writeFileSync(file, JSON.stringify({ repos: [{ name: 'app', source: '.' }], ...settings }));
  return { root, file, config: () => loadConfig({ configPath: file, env: {} }).config };
}

const fields = { a: 'A', empty: '' };
const lookup = (name, where) => {
  if (!(name in fields)) throw new Error(`${where}: unknown field {{${name}}}`);
  return fields[name];
};

test('substitutes fields and removes empty ones with their space or line', () => {
  assert.equal(substitute('x {{a}} y', lookup, 't'), 'x A y');
  assert.equal(substitute('Rule one. {{empty}}\nnext', lookup, 't'), 'Rule one.\nnext');
  assert.equal(substitute('before\n\n{{empty}}\n\n## After\n', lookup, 't'), 'before\n\n## After\n');
  assert.throws(() => substitute('{{missing}}', lookup, 'flow/x.md'), /flow\/x\.md: unknown field \{\{missing\}\}/);
});

test('renders the default guidance with no placeholders left', () => {
  const { root, config } = workspace();
  const files = renderGuidance(config());
  const byTarget = new Map(files.map((file) => [path.relative(root, file.target), file.content]));
  assert.equal(byTarget.get('AGENTS.md'), byTarget.get('CLAUDE.md'));
  assert.ok(byTarget.has('.agents/skills/ticket-runtime/SKILL.md'));
  assert.ok(!files.some((file) => file.output === 'manager-skill'), 'the manager skill renders only when its folder is set');
  for (const file of files) assert.doesNotMatch(file.content, /\{\{[a-z_]+\}\}/, file.target);
  assert.match(byTarget.get('AGENTS.md'), /^# Project ticket worker guidance\n/);
  assert.doesNotMatch(byTarget.get('AGENTS.md'), /## Production context/);
});

test('project blocks and fields replace the defaults; unknown blocks and reserved fields are refused', () => {
  const { root, file, config } = workspace();
  const blocks = path.join(root, 'blocks');
  fs.mkdirSync(blocks);
  fs.writeFileSync(path.join(blocks, 'project_context.md'), '## Production context\n\nAbout 50 users.\n');
  const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...settings, guidance: { blocks_dir: 'blocks', manager_skill_dir: 'manager', fields: { project_name: 'Demo' } } }));
  const files = renderGuidance(config());
  const agents = files.find((item) => item.relative === 'AGENTS.md').content;
  assert.match(agents, /^# Demo ticket worker guidance\n/);
  assert.match(agents, /\n## Production context\n\nAbout 50 users\.\n\n## Scope and authority\n/);
  assert.match(files.find((item) => item.output === 'manager-skill' && item.relative === 'SKILL.md').target, /\/manager\/SKILL\.md$/);

  fs.writeFileSync(path.join(blocks, 'project_contxt.md'), 'typo\n');
  assert.throws(() => renderGuidance(config()), /project_contxt\.md is not a block that the templates use/);
  fs.rmSync(path.join(blocks, 'project_contxt.md'));
  fs.writeFileSync(file, JSON.stringify({ ...settings, guidance: { fields: { base_ref: 'main' } } }));
  assert.throws(() => renderGuidance(config()), /guidance\.fields\.base_ref is set by ticketkit/);
});

test('render --check passes after a render and fails after a setting changes', () => {
  const { root, file, config } = workspace();
  const run = (...args) => spawnSync(process.execPath, [cli, 'render', ...args, '--config', file], { encoding: 'utf8' });
  assert.equal(run('--check').status, 1);
  assert.equal(run().status, 0);
  assert.equal(run('--check').status, 0);
  assert.deepEqual(writeGuidance(renderGuidance(config())), [], 'an unchanged render writes nothing');

  const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...settings, workspace: { base_ref: 'develop' } }));
  const result = run('--check');
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`changed ${path.join(root, 'guidance/phase-4-deliver.md')}`));
  assert.match(result.stderr, /guidance-drift/);
  assert.deepEqual(guidanceDrift(renderGuidance(config())).map((item) => item.status).sort().at(0), 'changed');
});

test('render --template fills one file and refuses an unknown field', () => {
  const { root } = workspace();
  fs.writeFileSync(path.join(root, 'prompt.md'), 'Ticket {{ticket_id}}\n');
  fs.writeFileSync(path.join(root, 'fields.json'), JSON.stringify({ ticket_id: 'DEMO-1' }));
  const run = (template) => spawnSync(process.execPath, [cli, 'render', '--template', path.join(root, template), '--fields', path.join(root, 'fields.json')], { encoding: 'utf8' });
  assert.equal(run('prompt.md').stdout, 'Ticket DEMO-1\n');
  fs.writeFileSync(path.join(root, 'bad.md'), 'Ticket {{ticket}}\n');
  const bad = run('bad.md');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown field \{\{ticket\}\}/);
});
