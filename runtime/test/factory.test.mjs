import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { discussionFields, deriveFactory, FactoryReader, planParts, lockDay, derivePipeline, phaseOf, phaseBoundaries, phaseActivity } from '../src/factory.mjs';
import { PhaseHistory } from '../src/phase-history.mjs';
import { T3Threads } from '../src/t3-threads.mjs';
import { RuntimeManager } from '../src/daemon.mjs';
import { startUiServer } from '../src/ui-server.mjs';
import { writeWorkspace } from './workspace-fixture.mjs';

const fields = (value) => ({ ...discussionFields(''), ...value });
const worker = (value) => [{ t3: { state: 'found', archivedAt: null, deletedAt: null, openRequests: [], latestTurn: null, ...value } }];

for (const [value, station, rule] of [
  [{}, 'workspace', 'workspace-record'],
  [{ status: 'prepared for investigation' }, 'current-state', 'current-state'],
  [{ status: 'prepared for investigation', product: 'draft' }, 'current-state', 'current-state'],
  [{ product: 'draft | locked' }, 'unknown', 'unmatched'],
  [{ product: 'draft' }, 'product', 'product-draft'],
  [{ product: 'locked (user approved 2026-10-26)' }, 'technical-plan', 'product-settled'],
  [{ product: 'settled (agent, under delegation)' }, 'technical-plan', 'product-settled'],
  [{ implementationPlan: 'locked; implemented and verified' }, 'build', 'plan-locked'],
  [{ status: 'PR open: https://github.com/example-org/api-service/pull/101' }, 'delivery', 'status-delivered'],
  [{ status: 'Phase 4 delivered. PRs to `staging` opened' }, 'delivery', 'status-delivered'],
  [{ status: 'delivered for user review' }, 'delivery', 'status-delivered'],
  [{ status: 'Phase 4 complete. PR open: https://github.com/example-org/web-app/pull/102' }, 'delivery', 'status-delivered'],
  [{ status: 'merged into `staging` on 2026-10-26' }, 'delivery', 'status-merged'],
  [{ status: 'delivered. Merged to staging by the team on 2026-10-24' }, 'delivery', 'status-merged'],
  [{ status: 'done' }, 'delivery', 'status-delivered'],
  [{ status: 'workspace closed' }, 'close', 'workspace-closed'],
  [{ status: 'not merged; waiting for checks' }, 'unknown', 'unmatched'],
]) {
  test(`derives ${rule} from ${JSON.stringify(value)}`, () => {
    const result = deriveFactory(fields(value), [], { workspace: true });
    assert.equal(result.station, station);
    assert.equal(result.rule, rule);
  });
}

test('derives tones with explicit signal precedence', () => {
  assert.equal(deriveFactory(fields({ waitingOn: 'User approval', status: 'merged' }), worker({ latestTurn: { working: true } })).tone, 'gate');
  assert.equal(deriveFactory(fields({ waitingOn: 'none' }), worker({ openRequests: [{ kind: 'command' }] })).tone, 'gate');
  assert.equal(deriveFactory(fields({}), worker({ latestTurn: { working: true } })).tone, 'run');
  assert.equal(deriveFactory(fields({ status: 'blocked on a dependency' }), []).tone, 'stop');
  assert.equal(deriveFactory(fields({ status: 'Phase 4 blocked on a dependency' }), []).tone, 'stop');
  assert.equal(deriveFactory(fields({}), [...worker({ latestTurn: { status: 'failed', working: false, startedAt: '2026-10-27' } }), ...worker({ latestTurn: { status: 'completed', working: false, startedAt: '2026-10-28' } })]).tone, 'idle');
  assert.equal(deriveFactory(fields({}), worker({ latestTurn: { working: false, status: 'failed' } })).tone, 'stop');
  assert.equal(deriveFactory(fields({ status: 'merged into staging' }), []).tone, 'ready');
  assert.equal(deriveFactory(fields({ status: 'delivered for review' }), []).tone, 'idle');
  assert.equal(deriveFactory(fields({ status: 'delivered for user review' }), []).toneRule, 'names-user');
  assert.equal(deriveFactory(fields({ status: 'PR open', next: 'team review and merge by the user' }), []).tone, 'gate');
  assert.equal(deriveFactory(fields({ status: 'merged into staging', next: 'the manager closes the workspace' }), []).tone, 'ready');
  assert.equal(deriveFactory(fields({ status: 'delivered. Merged to staging by the user' }), []).tone, 'ready');
  assert.equal(deriveFactory(fields({ status: 'delivered for user review' }), worker({ latestTurn: { working: true } })).tone, 'run');
  assert.equal(deriveFactory(fields({}), worker({ archivedAt: 'today', openRequests: [{}], latestTurn: { working: true } })).tone, 'idle');
  assert.equal(deriveFactory(fields({}), worker({ deletedAt: 'today', openRequests: [{}] })).tone, 'idle');
  assert.equal(deriveFactory(fields({}), [], { archived: true }).station, 'close');
});

test('reads only top-level fields in the correct sections and keeps original values', () => {
  const result = discussionFields(`## Context\n- Product state: settled (agent, under delegation)\n- Implementation plan: locked\n- Plan review: passed\n## Current progress\n  - Status: nested mistake\n- Status (2026-10-26): delivered. Merged to staging\n- Status: later mistake\n- Verified: first\n- Verified (2026-10-28): second\n- Waiting on: none\n- Next: manager checks disposition\n\`\`\`md\n- Next: code example\n\`\`\`\n## Old history\n- Waiting on: stale review`);
  assert.deepEqual(result, { product: 'settled (agent, under delegation)', implementationPlan: 'locked', planReview: 'passed', status: 'delivered. Merged to staging', verified: ['first', 'second'], waitingOn: 'none', next: 'manager checks disposition' });
});

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-factory-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
function database(file) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, title TEXT, archived_at TEXT, deleted_at TEXT);
CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
CREATE INDEX requests_by_thread ON orchestration_v2_projection_runtime_requests (thread_id, created_at);
CREATE TABLE orchestration_v2_projection_provider_turns (thread_id TEXT, status TEXT, started_at TEXT, completed_at TEXT);
CREATE INDEX turns_by_thread ON orchestration_v2_projection_provider_turns (thread_id, started_at);
CREATE TABLE orchestration_v2_projection_turn_items (thread_id TEXT, type TEXT, status TEXT, updated_at TEXT, payload_json TEXT);
CREATE TABLE orchestration_v2_projection_subagents (thread_id TEXT, origin TEXT, status TEXT, started_at TEXT, completed_at TEXT, payload_json TEXT);
CREATE TABLE projection_thread_pull_requests (thread_id TEXT, repository TEXT, number INTEGER, linked_at TEXT);`);
  return db;
}

test('T3 reads pending requests and latest turns without changing the database', async (t) => {
  const root = await temporary(t), file = path.join(root, 'state.sqlite');
  const db = database(file);
  db.exec(`INSERT INTO orchestration_v2_projection_threads VALUES ('active', 'Active', NULL, NULL), ('old', 'Old', 'archived', 'deleted');
INSERT INTO orchestration_v2_projection_runtime_requests VALUES ('active', 'command', 'pending', '2026-10-28T10:00:00Z', NULL), ('active', 'user_input', 'pending', '2026-10-28T11:00:00Z', NULL), ('active', 'file-read', 'resolved', '2026-10-28T12:00:00Z', 'done');
INSERT INTO orchestration_v2_projection_provider_turns VALUES ('active', 'failed', '2026-10-27', '2026-10-27'), ('active', 'running', '2026-10-28', NULL), ('old', 'completed', '2026-10-28', '2026-10-28');`);
  db.close();
  await fs.writeFile(path.join(root, 'environment-id'), 'test-environment\n');
  const before = await fs.readFile(file);
  const reader = new T3Threads({ database: file, ttlMs: 0 });
  const result = await reader.read(['active', 'old', 'missing']);
  assert.equal(result.environmentId, 'test-environment');
  assert.deepEqual(result.threads.missing, { state: 'not-found' });
  assert.deepEqual(result.threads.active.openRequests.map((request) => request.kind), ['user_input', 'command']);
  assert.equal(result.threads.active.latestTurn.working, true);
  assert.equal(result.threads.old.latestTurn.working, false);
  assert.equal(result.threads.old.archivedAt, 'archived');
  assert.equal(result.threads.old.deletedAt, 'deleted');
  assert.deepEqual(await fs.readFile(file), before);
});

test('T3 distinguishes missing databases, invalid schema, locks, and absent threads', async (t) => {
  const root = await temporary(t), missing = path.join(root, 'missing.sqlite');
  const result = await new T3Threads({ database: missing }).read(['id']);
  assert.equal(result.database.state, 'unavailable');
  assert.ok(result.database.reason);
  await assert.rejects(fs.stat(missing), { code: 'ENOENT' });
  const file = path.join(root, 'state.sqlite'), db = new DatabaseSync(file);
  assert.match((await new T3Threads({ database: file }).read(['id'])).database.reason, /no such table/);
  db.close();
  await fs.rm(file);
  const valid = database(file);
  valid.exec('BEGIN EXCLUSIVE');
  const locked = await new T3Threads({ database: file }).read(['id']);
  assert.equal(locked.database.state, 'unavailable');
  assert.match(locked.database.reason, /locked/);
  valid.exec('ROLLBACK');
  valid.close();
});

async function ticket(root, id, content = '## Current progress\n- Status: delivered for user review') {
  const folder = path.join(root, 'workspace', id);
  await fs.mkdir(path.join(folder, 'docs/evidence/nested'), { recursive: true });
  await fs.writeFile(path.join(folder, '.ticket-workspace.json'), JSON.stringify({ schema: 2, ticket_id: id, title: id, repos: [], worker: { sessions: [{ ref: { thread_id: 'registered' }, display_name: 'Worker', model: 'test-model' }] } }));
  await fs.writeFile(path.join(folder, 'docs/discussion.md'), content);
  await fs.writeFile(path.join(folder, 'docs/implementation-plan.md'), 'do not expose document contents');
  await fs.writeFile(path.join(folder, 'docs/evidence/nested/one.png'), 'do not read evidence');
  await fs.writeFile(path.join(folder, 'ticket.md'), '- Issue: https://tracker.example/issue/' + id);
  return { id, root: folder };
}

test('factory bounds reads, updates its cache, confines links, and keeps damaged records absent', async (t) => {
  const root = await temporary(t), record = await ticket(root, 'TEST');
  const dbFile = path.join(root, 'state.sqlite');
  database(dbFile).close();
  const reader = new FactoryReader({ t3: new T3Threads({ database: dbFile }), sourceLabel: 'Issue' });
  let [value] = await reader.readAll([record]);
  assert.equal(value.links.source, 'https://tracker.example/issue/TEST');
  assert.equal(value.evidence.count, 1);
  assert.equal(value.station, 'delivery');
  assert.equal(value.workers[0].t3.state, 'not-found');
  assert.equal(value.links.docs.length, 2);
  assert.ok(!JSON.stringify(value).includes('do not expose'));
  await fs.writeFile(path.join(record.root, 'docs/discussion.md'), '## Current progress\n- Status: PR open: https://github.com/example-org/api-service/pull/101\n- Next: exact next text');
  [value] = await reader.readAll([record]);
  assert.equal(value.fields.next, 'exact next text');
  assert.deepEqual(value.links.prs, ['https://github.com/example-org/api-service/pull/101']);
  await fs.writeFile(path.join(record.root, '.ticket-workspace.json'), '{broken');
  await fs.writeFile(path.join(record.root, 'docs/discussion.md'), 'x'.repeat(1024 * 1024 + 1));
  await fs.symlink(path.join(root, 'outside.md'), path.join(record.root, 'docs/outside.md'));
  await fs.writeFile(path.join(root, 'outside.md'), 'outside');
  [value] = await reader.readAll([record]);
  assert.equal(value.sources.workspace.state, 'unavailable');
  assert.equal(value.sources.discussion.state, 'unavailable');
  assert.equal(value.fields.status, null);
  assert.equal(value.station, 'unknown');
  assert.ok(value.links.docs.every((link) => !link.label.includes('outside')));
  await fs.rm(path.join(record.root, 'docs/discussion.md'));
  [value] = await reader.readAll([record]);
  assert.equal(value.sources.discussion.state, 'missing');
});

test('status and show retain factory data when a sibling has damaged records', async (t) => {
  const root = await temporary(t), good = await ticket(root, 'GOOD'), bad = await ticket(root, 'BAD');
  await fs.writeFile(path.join(bad.root, 'docs/discussion.md'), 'x'.repeat(1024 * 1024 + 1));
  const dbFile = path.join(root, 'state.sqlite');
  database(dbFile).close();
  const manager = await new RuntimeManager({ stateDir: path.join(root, 'runtime-state'), workspace: writeWorkspace(path.join(root, 'workspace')), config: { dependencyCheck: async () => ({ ok: true }), t3StateDb: dbFile } }).init();
  const status = await manager.status();
  assert.equal(status.schemaVersion, '1');
  assert.equal(status.tickets.length, 2);
  assert.equal(status.tickets.find((entry) => entry.id === good.id).factory.station, 'delivery');
  assert.equal(status.tickets.find((entry) => entry.id === bad.id).factory.fields.status, null);
  assert.equal((await manager.show(good.id)).ticket.factory.station, 'delivery');
  await fs.writeFile(path.join(bad.root, '.ticket-workspace.json'), '{broken');
  const damaged = await manager.status();
  assert.equal(damaged.tickets.find((entry) => entry.id === bad.id).factory.sources.workspace.state, 'unavailable');
  assert.equal(damaged.tickets.find((entry) => entry.id === good.id).factory.station, 'delivery');
  const ui = await startUiServer({ manager, workspace: manager.workspace, stateDir: manager.stateDir, preferredPort: 0 });
  t.after(() => ui.close());
  const apiStatus = await (await fetch(`${ui.url}/api/status`)).json();
  assert.equal(apiStatus.schemaVersion, '1');
  assert.equal(apiStatus.tickets.find((entry) => entry.id === good.id).factory.station, 'delivery');
  const apiShow = await (await fetch(`${ui.url}/api/show?ticket=${good.id}`)).json();
  assert.equal(apiShow.ticket.factory.station, 'delivery');
});

test('reads build parts, lock days, and the pipeline position', () => {
  const plan = '# Discussion\n## Technical plan\n### Approach\n#### Phase 1: Schema and API\n#### 2. Picker UI\n```md\n#### Not a part\n```\n## Notes\n#### Outside the plan';
  assert.deepEqual(planParts(plan), ['Schema and API', 'Picker UI']);
  assert.equal(lockDay('locked (user approved 2026-10-27)'), '2026-10-27');
  assert.equal(lockDay('draft 2026-10-27'), null);
  const pipeline = (station, prs = [], rule = 'x') => derivePipeline({ station, rule }, prs, []);
  assert.equal(pipeline('product').step, 1);
  assert.equal(phaseOf({ station: 'product' }, pipeline('product')), 'product');
  assert.equal(phaseOf({ station: 'build' }, pipeline('build')), 'build');
  assert.equal(pipeline('delivery', ['pr']).pr, 'open');
  assert.equal(phaseOf({ station: 'delivery' }, pipeline('delivery', ['pr'])), 'ship');
  assert.equal(phaseOf({ station: 'delivery' }, pipeline('delivery', ['pr'], 'status-merged')), 'done');
});

test('places phase boundaries from observed history before approximations and splits activity by them', () => {
  const pipeline = { step: 3, parts: [], pr: 'open' };
  const fields = { implementationPlan: 'locked (approved 2026-10-27)' };
  const runs = [
    { title: 'plan review round 1', startedAt: '2026-10-27T10:00:00.000Z', completedAt: '2026-10-27T11:00:00.000Z' },
    { title: 'slice review', startedAt: '2026-10-28T10:00:00.000Z', completedAt: '2026-10-28T11:00:00.000Z' },
  ];
  const prLinks = [{ linkedAt: '2026-10-29T09:00:00.000Z' }];
  const approximate = phaseBoundaries({ pipeline, fields, runs, prLinks });
  assert.deepEqual(approximate.build, { at: '2026-10-27T11:00:00.000Z', approximate: true, source: 'plan-review' });
  assert.deepEqual(approximate.ship, { at: '2026-10-29T09:00:00.000Z', approximate: true, source: 'pr-link' });
  assert.equal(phaseBoundaries({ pipeline, fields, prLinks: [] }).build.source, 'lock-date');
  // A first sighting is not a change, so only later entries set exact boundaries.
  const history = [{ phase: 'technical-plan', at: '2026-10-27T09:00:00.000Z', first: true }, { phase: 'build', at: '2026-10-27T12:00:00.000Z' }, { phase: 'ship', at: '2026-10-29T08:00:00.000Z' }];
  const observed = phaseBoundaries({ pipeline, fields, history, runs, prLinks });
  assert.deepEqual(observed.build, { at: '2026-10-27T12:00:00.000Z', approximate: false, source: 'observed' });
  assert.equal(observed.ship.source, 'observed');
  assert.equal(phaseBoundaries({ pipeline, fields, history: [{ phase: 'build', at: '2026-10-30T00:00:00.000Z', first: true }], runs: [], prLinks: [] }).build.source, 'lock-date');

  const items = [
    { type: 'command_execution', minute: '2026-10-27T11:30', count: 4 },
    { type: 'file_change', minute: '2026-10-28T09:00', count: 2 },
    { type: 'user_message', minute: '2026-10-29T10:00', count: 1 },
  ];
  const turns = [{ startedAt: '2026-10-27T11:00:00.000Z', completedAt: '2026-10-27T13:00:00.000Z', working: false }];
  const phases = phaseActivity({ pipeline, boundaries: observed, items, turns, runs, now: '2026-10-30T00:00:00.000Z' });
  assert.equal(phases.plan.state, 'done');
  assert.equal(phases.plan.counts.commands, 4);
  assert.equal(phases.plan.workingMs, 3_600_000);
  assert.equal(phases.build.counts.edits, 2);
  assert.equal(phases.build.workingMs, 3_600_000);
  assert.deepEqual(phases.build.runs.map((run) => run.title), ['slice review']);
  assert.equal(phases.ship.state, 'active');
  assert.equal(phases.ship.counts.you, 1);
  // Without a known boundary, all activity stays in Build and the other phases are not recorded.
  const unsplit = phaseActivity({ pipeline, boundaries: { build: null, ship: null }, items, turns, runs });
  assert.equal(unsplit.build.whole, true);
  assert.equal(unsplit.build.counts.commands, 4);
  assert.equal(unsplit.plan.recorded, false);
});

test('phase history records changes once, survives restarts, and ignores damaged files', async (t) => {
  const root = await temporary(t), file = path.join(root, 'state', 'phase-history.json');
  let clock = 0;
  const history = new PhaseHistory(file, { now: () => new Date(Date.UTC(2026, 9, 27, clock++)).toISOString() });
  await history.ready();
  history.observe('A', 'product');
  history.observe('A', 'product');
  history.observe('A', 'technical-plan');
  await history.saving;
  assert.deepEqual(history.entries('A').map(({ phase, first }) => [phase, Boolean(first)]), [['product', true], ['technical-plan', false]]);
  const reloaded = new PhaseHistory(file);
  await reloaded.ready();
  assert.deepEqual(reloaded.entries('A'), history.entries('A'));
  await fs.writeFile(file, '{broken');
  const damaged = new PhaseHistory(file);
  await damaged.ready();
  assert.deepEqual(damaged.entries('A'), []);
  assert.match(damaged.error, /Could not read/);
});

test('T3 activity counts engineer messages, keeps runs, and the API splits them by phase', async (t) => {
  const root = await temporary(t), record = await ticket(root, 'ACT', '## Context\n- Implementation plan: locked (approved 2026-10-27)\n## Current progress\n- Status: building');
  const dbFile = path.join(root, 'state.sqlite'), db = database(dbFile);
  db.exec(`INSERT INTO orchestration_v2_projection_turn_items VALUES
  ('registered', 'command_execution', 'completed', '2026-10-27T10:00:01.000Z', '{}'),
  ('registered', 'command_execution', 'completed', '2026-10-27T10:00:30.000Z', '{}'),
  ('registered', 'user_message', 'completed', '2026-10-28T10:00:00.000Z', '{"createdBy":"user"}'),
  ('registered', 'user_message', 'completed', '2026-10-28T10:01:00.000Z', '{"createdBy":"agent"}'),
  ('registered', 'reasoning', 'completed', '2026-10-28T10:02:00.000Z', '{}'),
  ('other', 'command_execution', 'completed', '2026-10-28T10:00:00.000Z', '{}');
INSERT INTO orchestration_v2_projection_subagents VALUES
  ('registered', 'app_owned', 'completed', '2026-10-27T11:00:00.000Z', '2026-10-27T12:00:00.000Z', '{"title":"ACT plan review round 1","model":"test-model"}'),
  ('registered', 'provider_native', 'completed', '2026-10-28T11:00:00.000Z', '2026-10-28T12:00:00.000Z', '{}');`);
  db.close();
  const before = await fs.readFile(dbFile);
  const facts = await new T3Threads({ database: dbFile }).activity(['registered']);
  assert.deepEqual(facts.items, [{ type: 'command_execution', minute: '2026-10-27T10:00', count: 2 }, { type: 'user_message', minute: '2026-10-28T10:00', count: 1 }]);
  assert.deepEqual(facts.runs.map((run) => run.title), ['ACT plan review round 1', null]);
  assert.deepEqual(await fs.readFile(dbFile), before);

  const manager = await new RuntimeManager({ stateDir: path.join(root, 'runtime-state'), workspace: writeWorkspace(path.join(root, 'workspace')), config: { dependencyCheck: async () => ({ ok: true }), t3StateDb: dbFile } }).init();
  const status = await manager.status();
  const pipeline = status.tickets.find((entry) => entry.id === record.id).factory.pipeline;
  assert.equal(pipeline.step, 3);
  assert.deepEqual(pipeline.history.map((entry) => entry.phase), ['build']);
  const ui = await startUiServer({ manager, workspace: manager.workspace, stateDir: manager.stateDir, preferredPort: 0 });
  t.after(() => ui.close());
  const activity = await (await fetch(`${ui.url}/api/activity?ticket=${record.id}`)).json();
  assert.equal(activity.ticket, record.id);
  assert.equal(activity.boundaries.build.source, 'plan-review');
  assert.equal(activity.phases.plan.counts.commands, 2);
  assert.equal(activity.phases.build.counts.you, 1);
  assert.equal(activity.phases.build.runs.length, 1);
});
