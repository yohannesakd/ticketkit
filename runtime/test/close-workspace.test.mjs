import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { closeReady, reviewWorkspaces, ticketsForFolder } from '../src/cleanup.mjs';
import { closeWorkspace, previewClose } from '../src/close-workspace.mjs';
import { writeWorkspace } from './workspace-fixture.mjs';

const WORKSPACE = { configFile: '/repo/ticketkit.json', root: '/repo', baseRef: 'staging', remote: 'origin', archiveDir: 'archive' };
const ROOT = '/repo/T-1';
const PROCESS_MESSAGE = 'archive-ticket-workspace: ticket-owned processes still have a working directory inside the workspace; stop them before cleanup:';

function ticket() {
  return {
    id: 'T-1',
    root: ROOT,
    baseRef: 'staging',
    roles: { api: { process: null }, frontend: { process: { pid: 500, groupId: 500 } } },
  };
}

// Fake commands. `holders` are processes whose working directory is inside the
// ticket folder: [pid, pgid, command].
function harness({ pulls = [], head = 'head-1', ahead = '2', holders = [], dryRunError = null, branchTip = head } = {}) {
  const calls = [];
  const state = { holders: [...holders] };
  const exec = async (file, args) => {
    calls.push([file, ...args].join(' '));
    if (file === 'ps') {
      return { stdout: state.holders.map(([pid, pgid, command]) => `${pid} ${pgid} /usr/bin/${command}`).join('\n') };
    }
    if (args.includes('--dry-run')) {
      if (dryRunError) throw Object.assign(new Error('exit 1'), { stderr: dryRunError });
      if (state.holders.length) {
        const error = new Error('exit 1');
        error.stderr = `${PROCESS_MESSAGE}\n${state.holders.map(([pid]) => `${pid}\t${ROOT}/frontend`).join('\n')}`;
        throw error;
      }
      return { stdout: `Would archive tracked files and local Git history to ${WORKSPACE.root}/archive/T-1-x\n` };
    }
    return { stdout: `Archived T-1 to ${WORKSPACE.root}/archive/T-1-x and removed the live ticket root.\nApplication branches and remote refs were not deleted. Handle them through the verified merged-branch cleanup workflow.\n` };
  };
  const git = async (cwd, args) => {
    calls.push(`git ${cwd} ${args.join(' ')}`);
    if (args[0] === 'rev-parse' && args.includes('--verify')) return branchTip;
    if (args[0] === 'rev-parse') return head;
    if (args[0] === 'branch' && args[1] === '-D') return '';
    if (args[0] === 'remote') return 'git@github.com:example-org/web-app.git';
    if (args[0] === 'rev-list') return ahead;
    throw new Error(`unexpected git ${args.join(' ')}`);
  };
  const gh = async () => JSON.stringify(pulls);
  const readFile = async () => JSON.stringify({ remote: 'origin', base_ref: 'staging', repos: [{ name: 'backend', source: '/src/be', target: 'backend', branch: 'dev/t-1-be' }] });
  const manager = {
    stateDir: '/state',
    async show() { return { ticket: ticket() }; },
    async stopTicket(id) {
      calls.push(`stop ${id}`);
      state.holders = state.holders.filter(([, pgid]) => pgid !== 500);
    },
  };
  const removeDir = async (target) => { calls.push(`rm ${target}`); };
  return { calls, exec, git, gh, readFile, manager, removeDir, sleep: async () => {} };
}

const MERGED = [{ number: 12, state: 'MERGED', url: 'https://github.com/x/y/pull/12', headRefOid: 'head-1' }];

test('close preview treats only the merged branch head as merged', async () => {
  const merged = harness({ pulls: MERGED });
  const exact = await previewClose({ ticket: ticket(), workspace: WORKSPACE, ...merged });
  assert.deepEqual([exact.branches[0].repo, exact.branches[0].status], ['backend', 'merged']);
  assert.equal(exact.needsAbandon, false);
  assert.deepEqual(exact.blockers, []);

  const later = harness({ pulls: MERGED, head: 'head-2', ahead: '1' });
  const changed = await previewClose({ ticket: ticket(), workspace: WORKSPACE, ...later });
  assert.equal(changed.branches[0].status, 'changed-after-merge');
  assert.equal(changed.needsAbandon, true);
});

test('close preview reports an unreadable workspace state as unknown', async () => {
  const h = harness({ pulls: MERGED });
  const preview = await previewClose({ ticket: ticket(), workspace: WORKSPACE, ...h, readFile: async () => { throw new Error('ENOENT'); } });
  assert.deepEqual([preview.branches[0].repo, preview.branches[0].status], [null, 'unknown']);
  assert.equal(preview.needsAbandon, true);
});

test('close refuses unmerged work without the abandon confirmation', async () => {
  const h = harness();
  await assert.rejects(
    closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...h }),
    (error) => error.code === 'unmerged-work',
  );
  assert.equal(h.calls.some((call) => call.startsWith('stop') || / --confirm-delete \/repo/.test(call) && !call.includes('--dry-run')), false);
});

test('close is blocked by a process that is not a ticket service', async () => {
  const h = harness({ pulls: MERGED, holders: [[500, 500, 'node'], [777, 777, 'zsh']] });
  await assert.rejects(
    closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...h }),
    (error) => error.code === 'close-blocked' && error.message.includes('zsh (PID 777)'),
  );
  assert.equal(h.calls.some((call) => call.startsWith('stop')), false);
});

test('close stops the ticket services before the script deletes the workspace', async () => {
  const h = harness({ pulls: MERGED, holders: [[500, 500, 'node'], [501, 500, 'node']] });
  const result = await closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...h });
  assert.equal(result.archivePath, `${WORKSPACE.root}/archive/T-1-x`);
  const stop = h.calls.indexOf('stop T-1');
  const remove = h.calls.findIndex((call) => call.endsWith(`--confirm-delete ${ROOT}`) && !call.includes('--dry-run'));
  assert.ok(stop >= 0 && remove > stop, h.calls.join('\n'));
});

const DELETE = 'git /src/be branch -D dev/t-1-be';

test('close deletes a merged local branch and the ticket logs after the archive', async () => {
  const h = harness({ pulls: MERGED });
  const result = await closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...h });
  const archive = h.calls.findIndex((call) => call.endsWith(`--confirm-delete ${ROOT}`) && !call.includes('--dry-run'));
  const remove = h.calls.indexOf(DELETE);
  assert.ok(archive >= 0 && remove > archive, h.calls.join('\n'));
  assert.deepEqual(result.branches.deleted, [{ branch: 'dev/t-1-be', source: '/src/be', tip: 'head-1' }]);
  assert.match(result.output, /^Deleted 1 merged or unchanged local branch; kept 0\. Remote branches were not deleted\.$/m);
  assert.doesNotMatch(result.output, /Application branches/);
  assert.ok(h.calls.includes('rm /state/logs/T-1'));
});

test('close keeps an abandoned branch and a branch that moved after the preview', async () => {
  const abandoned = harness();
  const kept = await closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, abandonUnmerged: true, ...abandoned });
  assert.equal(abandoned.calls.includes(DELETE), false);
  assert.deepEqual(kept.branches.kept, [{ branch: 'dev/t-1-be', reason: 'unmerged' }]);

  const moved = harness({ pulls: MERGED, branchTip: 'head-9' });
  const result = await closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...moved });
  assert.equal(moved.calls.includes(DELETE), false);
  assert.deepEqual(result.branches.kept, [{ branch: 'dev/t-1-be', reason: 'moved-since-preview' }]);
});

test('close runs the archive script with the daemon config from any working folder', async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-close-')));
  const workspace = writeWorkspace(path.join(root, 'workspace'));
  await fs.mkdir(path.join(workspace.root, 'T-1'));
  const previousCwd = process.cwd();
  const previousConfig = process.env.TICKETKIT_CONFIG;
  // launchd starts the daemon in /, where no ticketkit.json can be found.
  process.chdir('/');
  delete process.env.TICKETKIT_CONFIG;
  t.after(async () => {
    process.chdir(previousCwd);
    if (previousConfig !== undefined) process.env.TICKETKIT_CONFIG = previousConfig;
    await fs.rm(root, { recursive: true, force: true });
  });
  const preview = await previewClose({
    ticket: { id: 'T-1', root: path.join(workspace.root, 'T-1'), roles: {} },
    workspace,
    readFile: async () => { throw new Error('ENOENT'); },
  });
  // The script found the workspace and reached its own ticket checks.
  assert.match(preview.blockers.join('\n'), /missing .ticket-workspace.json/);
  assert.equal(preview.archiveDir, path.join(workspace.root, 'archive'));
});

// Cleanup reviews each workspace with the real close preview and fake commands.
async function review(options) {
  const h = harness(options);
  const result = await reviewWorkspaces({ tickets: [ticket()], workspace: WORKSPACE, preview: (input) => previewClose({ ...input, ...h }) });
  return result.workspaces[0];
}

test('cleanup is ready only for merged work in a clean workspace', async () => {
  assert.equal((await review({ pulls: MERGED })).verdict, 'ready');

  // Just provisioned: no commits beyond the base.
  const fresh = await review({ ahead: '0' });
  assert.equal(fresh.verdict, 'no-work');

  // Local commits that no pull request merged.
  const local = await review({ ahead: '2' });
  assert.equal(local.verdict, 'blocked');
  assert.match(local.reasons.join('\n'), /backend dev\/t-1-be: 2 unmerged commit/);

  // The archive dry run refuses uncommitted changes.
  const dirty = await review({ pulls: MERGED, dryRunError: 'archive-ticket-workspace: backend has uncommitted changes' });
  assert.equal(dirty.verdict, 'blocked');
  assert.match(dirty.reasons.join('\n'), /uncommitted changes/);
});

test('cleanup blocks a workspace whose preview fails and reviews the rest', async () => {
  const h = harness({ pulls: MERGED });
  const tickets = [{ ...ticket(), id: 'T-0' }, ticket()];
  const preview = (input) => (input.ticket.id === 'T-0' ? Promise.reject(new Error('gh is not signed in')) : previewClose({ ...input, ...h }));
  const result = await reviewWorkspaces({ tickets, workspace: WORKSPACE, preview });
  assert.deepEqual(result.workspaces.map((row) => [row.ticket, row.verdict]), [['T-0', 'blocked'], ['T-1', 'ready']]);
  assert.deepEqual(result.workspaces[0].reasons, ['gh is not signed in']);
});

test('cleanup closes only the ready workspaces and continues after a failed close', async () => {
  const value = { workspaces: [
    { ticket: 'A', verdict: 'ready' },
    { ticket: 'B', verdict: 'no-work' },
    { ticket: 'C', verdict: 'blocked' },
    { ticket: 'D', verdict: 'ready' },
  ] };
  const closed = [];
  const failed = await closeReady(value, async (id) => {
    closed.push(id);
    if (id === 'A') throw Object.assign(new Error('unmerged work'), { code: 'unmerged-work' });
    return { archivePath: `/archive/${id}` };
  });
  assert.equal(failed, true);
  assert.deepEqual(closed, ['A', 'D']);
  assert.deepEqual(value.workspaces[0].closeError, { code: 'unmerged-work', message: 'unmerged work' });
  assert.deepEqual(value.workspaces[3].closed, { archivePath: '/archive/D' });
});

test('cleanup without a ticket covers the ticket folder it runs from, else every ticket', () => {
  const tickets = [{ id: 'A', root: '/work/A' }, { id: 'AB', root: '/work/AB' }];
  assert.deepEqual(ticketsForFolder(tickets, '/work/A/backend/src').map((ticket) => ticket.id), ['A']);
  assert.deepEqual(ticketsForFolder(tickets, '/work/AB').map((ticket) => ticket.id), ['AB']);
  assert.deepEqual(ticketsForFolder(tickets, '/work').map((ticket) => ticket.id), ['A', 'AB']);
});

test('close is blocked while a registered worker turn is still working', async () => {
  const h = harness({ pulls: MERGED });
  const busy = { ...ticket(), factory: { workers: [
    { threadId: 'thread-idle', name: 'Reviewer', t3: { state: 'found', latestTurn: { working: false } } },
    { threadId: 'thread-busy', name: 'T-1 worker', t3: { state: 'found', latestTurn: { working: true } } },
  ] } };
  const preview = await previewClose({ ticket: busy, workspace: WORKSPACE, ...h });
  assert.deepEqual(preview.blockers, ['The worker T-1 worker (thread-busy) is still working. Wait until its turn ends, then close.']);
  h.manager.show = async () => ({ ticket: busy });
  await assert.rejects(closeWorkspace({ ticketId: 'T-1', workspace: WORKSPACE, ...h }), (error) => error.code === 'close-blocked');
  assert.equal(h.calls.some((call) => call.startsWith('stop') || (call.includes('--confirm-delete') && !call.includes('--dry-run'))), false);
});
