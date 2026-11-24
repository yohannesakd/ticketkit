import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { syncTicketRepositories } from '../src/git-sync.mjs';

const execFileAsync = promisify(execFile);

async function git(cwd, args) {
  return execFileAsync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'aceticket test',
      GIT_AUTHOR_EMAIL: 'aceticket@example.test',
      GIT_COMMITTER_NAME: 'aceticket test',
      GIT_COMMITTER_EMAIL: 'aceticket@example.test',
    },
  });
}

async function createGitFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aceticket-git-sync-'));
  const remote = path.join(root, 'remote.git');
  const seed = path.join(root, 'seed');
  await fs.mkdir(seed, { recursive: true });
  await git(root, ['init', '--bare', remote]);
  await git(seed, ['init', '-b', 'staging']);
  await fs.writeFile(path.join(seed, 'state.txt'), 'base\n');
  await git(seed, ['add', 'state.txt']);
  await git(seed, ['commit', '-m', 'base']);
  await git(seed, ['remote', 'add', 'origin', remote]);
  await git(seed, ['push', 'origin', 'staging']);

  const api = path.join(root, 'api');
  const frontend = path.join(root, 'frontend');
  await git(root, ['clone', '--branch', 'staging', remote, api]);
  await git(root, ['clone', '--branch', 'staging', remote, frontend]);
  await git(api, ['checkout', '-b', 'ticket/api']);
  await git(frontend, ['checkout', '-b', 'ticket/frontend']);

  return {
    root,
    remote,
    seed,
    api,
    frontend,
    config: {
      remote: 'origin',
      baseRef: 'staging',
      workspaceBaseRef: 'staging',
      roles: [
        { role: 'api', root: api, branch: 'ticket/api' },
        { role: 'frontend', root: frontend, branch: 'ticket/frontend' },
      ],
    },
  };
}

async function commitStaging(fixture, value) {
  await fs.writeFile(path.join(fixture.seed, 'state.txt'), `${value}\n`);
  await git(fixture.seed, ['add', 'state.txt']);
  await git(fixture.seed, ['commit', '-m', value]);
  await git(fixture.seed, ['push', 'origin', 'staging']);
}

test('syncs remote staging into declared branches and becomes up to date on repeat', async () => {
  const fixture = await createGitFixture();
  try {
    await commitStaging(fixture, 'staging-change');
    const first = await syncTicketRepositories({ ticket: 'FIXTURE', config: fixture.config });
    assert.equal(first.status, 'merged');
    assert.deepEqual(first.roles.map((role) => role.status), ['merged', 'merged']);
    assert.equal((await git(fixture.api, ['show', 'HEAD:state.txt'])).stdout, 'staging-change\n');
    assert.equal((await git(fixture.frontend, ['show', 'HEAD:state.txt'])).stdout, 'staging-change\n');

    const second = await syncTicketRepositories({ ticket: 'FIXTURE', config: fixture.config });
    assert.equal(second.status, 'up-to-date');
    assert.deepEqual(second.roles.map((role) => role.status), ['up-to-date', 'up-to-date']);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('stops on a merge conflict and leaves the worktree for explicit resolution', async () => {
  const fixture = await createGitFixture();
  try {
    await fs.writeFile(path.join(fixture.api, 'state.txt'), 'ticket-change\n');
    await git(fixture.api, ['add', 'state.txt']);
    await git(fixture.api, ['commit', '-m', 'ticket change']);
    await commitStaging(fixture, 'staging-change');

    await assert.rejects(
      syncTicketRepositories({ ticket: 'FIXTURE', config: { ...fixture.config, roles: [fixture.config.roles[0]] } }),
      (error) => {
        assert.equal(error.code, 'sync-staging-conflict');
        assert.equal(error.details.sync.roles[0].status, 'conflict');
        assert.deepEqual(error.details.sync.roles[0].conflictFiles, ['state.txt']);
        return true;
      },
    );
    assert.match((await git(fixture.api, ['status', '--porcelain'])).stdout, /UU state\.txt/);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});
