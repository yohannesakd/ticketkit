import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadFactoryMap, parseFactoryMap } from '../src/factory-map.mjs';

const checkedInMap = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../flow/factory-map.json');

const base = () => ({
  lanes: ['You', 'Worker'],
  rows: [
    { stage: 'workspace', tiles: [{ id: 'linear', lane: 'You', title: 'Linear ticket' }] },
    { stage: 'build', tiles: [{ id: 'build', lane: 'Worker', title: 'Build', count: 'parts' }], links: [['You', 'Worker']] },
    { stage: 'ship', tiles: [{ id: 'audit', lane: 'Worker', title: 'Audit', detail: 'doc', match: 'security-audit' }] },
  ],
  spines: [{ lane: 'Worker', from: 'build', to: 'audit' }],
  callouts: [{ id: 'shift', lane: 'You', from: 'build', to: 'audit', title: 'Shift change' }],
});

test('the checked-in factory map is valid', async () => {
  const map = parseFactoryMap(JSON.parse(await fs.readFile(checkedInMap, 'utf8')));
  assert.ok(map.rows.length > 0);
});

test('resolves lane names and tile ids to positions', () => {
  const map = parseFactoryMap(base());
  assert.deepEqual(map.rows[1], { stage: 'build', tiles: [{ id: 'build', lane: 1, title: 'Build', note: '', count: 'parts' }], links: [[0, 1]] });
  assert.deepEqual(map.rows[2].tiles[0], { id: 'audit', lane: 1, title: 'Audit', note: '', detail: 'doc', match: 'security-audit' });
  assert.deepEqual(map.spines, [{ lane: 1, first: 1, last: 2 }]);
  assert.deepEqual(map.callouts, [{ id: 'shift', lane: 0, first: 1, last: 2, title: 'Shift change', note: '' }]);
});

test('names the field of each invalid entry', () => {
  const cases = [
    [(map) => { map.rows[0].tiles[0].lane = 'Workr'; }, /rows\[0\]\.tiles\[0\]\.lane: names unknown lane "Workr"/],
    [(map) => { map.rows[2].stage = 'workspace'; }, /rows\[2\]\.stage: must not come before/],
    [(map) => { map.rows[1].stage = 'deploy'; }, /rows\[1\]\.stage: must be one of/],
    [(map) => { delete map.rows[2].tiles[0].match; }, /rows\[2\]\.tiles\[0\]\.match: is required for the doc detail/],
    [(map) => { map.rows[2].tiles[0].id = 'build'; }, /repeats id "build"/],
    [(map) => { map.rows[1].tiles.push({ id: 'other', lane: 'Worker', title: 'Other' }); }, /already has a tile in this row/],
    [(map) => { map.spines[0].to = 'missing'; }, /spines\[0\]\.to: names unknown tile "missing"/],
    [(map) => { map.callouts[0].from = 'audit'; map.callouts[0].to = 'linear'; }, /callouts\[0\]: must not end above/],
  ];
  for (const [change, message] of cases) {
    const map = base();
    change(map);
    assert.throws(() => parseFactoryMap(map), (error) => error.code === 'factory-map-invalid' && message.test(error.message));
  }
});

test('reports a missing file and invalid JSON by code', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'factory-map-'));
  await assert.rejects(loadFactoryMap(root), { code: 'factory-map-missing' });
  await fs.mkdir(path.join(root, 'acelab-worktrees'));
  await fs.writeFile(path.join(root, 'acelab-worktrees', 'factory-map.json'), '{');
  await assert.rejects(loadFactoryMap(root), { code: 'factory-map-invalid' });
});
