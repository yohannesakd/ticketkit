// Guards against irreversible harm: signalling a process that ticketkit does not own,
// removing a workspace it cannot verify, and resolving a sync conflict without the user.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { promisify } from 'node:util';
import { test, afterEach } from 'node:test';
import { syncTicketRepositories } from '../src/git-sync.mjs';
import { RuntimeError } from '../src/common.mjs';
import { DeployJobs, loadDeployer } from '../src/deploy.mjs';
import { sleep } from '../src/common.mjs';
import { RuntimeManager } from '../src/daemon.mjs';
import { allocatePort, httpProbe, processGroupId, processGroupPids, processInfo, processMatches, signalOwnedGroup, waitForGroupExit } from '../src/process-utils.mjs';
import { loadWorkspace } from '../src/config.mjs';
import { FIXTURE_SERVICES, writeWorkspace } from './workspace-fixture.mjs';

// Each fixture keeps its workspace (ticket folders and ticketkit.json) in <root>/workspace.
const configOf = (root) => path.join(root, 'workspace', 'ticketkit.json');
const workspaceOf = (root) => loadWorkspace({ configPath: configOf(root), env: {} });

const fixture = new URL('../fixtures/fixture-server.mjs', import.meta.url).pathname;
const cli = path.resolve('bin/ticketkit');
const execFileAsync = promisify(execFile);
const managers = [];

// Role temp paths must stay short, so the fixture's configured temp root sits in /tmp, not in its own folder.
function fixtureTempBase(root) {
  return path.join(process.platform === 'darwin' ? '/tmp' : os.tmpdir(), `tk-${path.basename(root)}`);
}
const externalProcesses = [];

// Preferred ports differ from the default service ports, so tests do not take a live ticket's port.
const [FIXTURE_API, FIXTURE_FRONTEND] = FIXTURE_SERVICES;
const RUNTIME_SERVICES = [
  { ...FIXTURE_API, port: { ...FIXTURE_API.port, preferred: 6200 } },
  { ...FIXTURE_FRONTEND, port: { ...FIXTURE_FRONTEND.port, preferred: 4200 } },
];

async function makeFixture({ extraEnv = {}, maxRetries = 2, createManager = true, includeFrontend = true, services = RUNTIME_SERVICES, extraRepos = [], prepare = {}, dependencies, install = {}, runtime } = {}) {
  // The runtime reports canonical paths, and the macOS temp folder is a symlink.
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-runtime-fixture-')));
  writeWorkspace(path.join(root, 'workspace'), { install: { temp_root: fixtureTempBase(root), ...install }, services, dependencies, runtime, repos: ['frontend', 'backend', ...extraRepos].map((name) => ({ name, source: '.', ...(prepare[name] ? { prepare: prepare[name] } : {}) })) });
  const worktree = path.join(root, 'workspace', 'FIXTURE');
  const backend = path.join(worktree, 'backend');
  const frontend = path.join(worktree, 'frontend');
  await fs.mkdir(backend, { recursive: true });
  if (includeFrontend) {
    await fs.mkdir(frontend, { recursive: true });
    await fs.writeFile(path.join(frontend, 'package.json'), '{"scripts":{"dev":"fixture"}}\n');
  }
  const repos = [{ name: 'backend', target: 'backend' }];
  if (includeFrontend) repos.push({ name: 'frontend', target: 'frontend' });
  for (const name of extraRepos) {
    await fs.mkdir(path.join(worktree, name), { recursive: true });
    repos.push({ name, target: name });
  }
  await fs.writeFile(path.join(worktree, '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'FIXTURE', title: 'Fixture', folder: worktree, repos }));
  const stateDir = path.join(root, 'state');
  if (!createManager) {
    managers.push({ manager: null, root, stateDir });
    return { root, stateDir, worktree };
  }
  const manager = await new RuntimeManager({
    stateDir,
    workspace: workspaceOf(root),
    config: {
      extraEnv,
      dependencyCheck: async () => ({ok: true}),
      retryInitialMs: 50,
      retryMaxMs: 100,
      maxRetries,
      startupDeadlineMs: 2_000,
      applicationProbeTimeoutMs: 600,
      startupPollIntervalMs: 50,
      reconcileIntervalMs: 100,
      portReleaseGraceMs: 1_000,
      latePortReleaseStableMs: 250,
    },
  }).init();
  managers.push({ manager, root, stateDir });
  return { manager, root, stateDir, worktree };
}

async function stopManager(manager) {
  if (!manager) return;
  for (const record of Object.values(manager.state?.tickets || {})) {
    for (const role of [...manager.roleOrder].reverse()) {
      try { await manager.stopRole(record, role); } catch { /* fixture teardown */ }
    }
  }
}

// Finds daemons by command line, not daemon.json, so a daemon that has not
// written its metadata yet is still stopped. Matches this checkout's CLI path,
// whatever the checkout folder is named.
function fixtureDaemonPids(stateDir) {
  const { stdout } = spawnSync('ps', ['-axo', 'pid=,command=', '-ww'], { encoding: 'utf8' });
  return stdout.split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(.*)$/))
    .filter((match) => match && match[2].includes(`${cli} daemon`) && match[2].includes(`--state-dir ${stateDir}`))
    .map((match) => Number(match[1]));
}

// Returns the PIDs that survived SIGKILL.
async function stopFixtureDaemon(stateDir) {
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const pids = fixtureDaemonPids(stateDir);
    if (!pids.length) return [];
    for (const pid of pids) {
      try { process.kill(pid, signal); } catch { /* already exited */ }
    }
    for (let attempt = 0; attempt < 200 && fixtureDaemonPids(stateDir).length; attempt += 1) await sleep(25);
  }
  return fixtureDaemonPids(stateDir);
}

async function waitForFixture(url, { jsonArray = false } = {}) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await httpProbe(url, { timeoutMs: 200, jsonArray })).ok) return;
    await sleep(20);
  }
  throw new Error(`Fixture did not become ready: ${url}`);
}

async function spawnExternal(cwd, [command, ...args], env = {}) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: 'ignore' });
  await once(child, 'spawn');
  child.unref();
  externalProcesses.push({ child, pgid: processGroupId(child.pid) });
  return child;
}

function spawnExternalFixture(worktree, role, port) {
  return spawnExternal(worktree, [process.execPath, fixture, role], { PORT: String(port) });
}

async function stopExternalProcess(item) {
  const pgid = item.pgid || processGroupId(item.child.pid);
  if (!pgid || !processGroupPids(pgid).length) return;
  const members = processGroupPids(pgid).map(processInfo).filter(Boolean);
  const group = { pgid, members };
  try {
    signalOwnedGroup(group, 'SIGTERM');
    if (!await waitForGroupExit(group, 1_500) && processGroupPids(pgid).length) {
      signalOwnedGroup(group, 'SIGKILL');
      await waitForGroupExit(group, 2_000);
    }
  } catch {
    // Fixture teardown must not mask the assertion that failed the test.
  }
}

afterEach(async () => {
  const survivors = [];
  for (const item of externalProcesses.splice(0)) await stopExternalProcess(item);
  for (const item of managers.splice(0)) {
    await stopManager(item.manager);
    survivors.push(...await stopFixtureDaemon(item.stateDir));
    // Services outlive their daemon, so stop what a CLI test started through it.
    if (!item.manager) await stopManager(await new RuntimeManager({ stateDir: item.stateDir, workspace: workspaceOf(item.root) }).init().catch(() => null));
    await fs.rm(item.root, { recursive: true, force: true });
    await fs.rm(fixtureTempBase(item.root), { recursive: true, force: true });
  }
  assert.deepEqual(survivors, [], 'fixture daemons must exit during cleanup');
});

test('does not stop an external group when the reviewed adoption snapshot changed', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  const apiPort = await allocatePort({ preferred: 5850, min: 5850, max: 5899 });
  const external = await spawnExternalFixture(path.join(worktree, 'backend'), 'api', apiPort);
  await waitForFixture(`http://127.0.0.1:${apiPort}/api/health`, { jsonArray: true });

  await assert.rejects(manager.adoptTicket('FIXTURE', {
    confirmed: true,
    expectedProcesses: [],
    timeoutMs: 5_000,
  }), (error) => {
    assert.equal(error.code, 'adoption-changed');
    return true;
  });
  assert.ok(processInfo(external.pid), 'the external group must remain available after a changed review');
});

test('does not stop a reviewed frontend when its canonical port is occupied', async () => {
  const { manager, worktree } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  await manager.stopTicket('FIXTURE', 'frontend');
  const externalPort = await allocatePort({ preferred: 3900, min: 3900, max: 3999, reserved: new Set([started.ports.api, started.ports.frontend]) });
  const external = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', externalPort);
  await waitForFixture(`http://127.0.0.1:${externalPort}/`);
  const blocker = http.createServer((_request, response) => response.end('blocker'));
  await new Promise((resolve) => blocker.listen(started.ports.frontend, '127.0.0.1', resolve));
  try {
    await assert.rejects(manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 }), (error) => {
      assert.equal(error.code, 'adoption-port-busy');
      assert.equal(error.details.port, started.ports.frontend);
      return true;
    });
    assert.ok(processInfo(external.pid), 'the reviewed external group must remain available');
    assert.ok(processMatches(manager.state.tickets.FIXTURE.roles.api.process));
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
    await manager.stopTicket('FIXTURE');
  }
});

test('reports a loopback port conflict without signalling its owner', async () => {
  const { manager } = await makeFixture();
  const blocker = await new Promise((resolve) => {
    const server = http.createServer((_request, response) => response.end('blocker'));
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
  const port = blocker.address().port;
  await assert.rejects(manager.startTicket('FIXTURE', { ports: { api: port }, timeoutMs: 500 }), (error) => error.code === 'port-conflict');
  assert.ok(processInfo(process.pid));
  await new Promise((resolve) => blocker.close(resolve));
});

test('does not stop or relaunch managed roles when the process snapshot fails', async () => {
  const { manager } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const apiPid = started.roles.api.process.pid;
  const wrapperDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-runtime-ps-'));
  const originalPath = process.env.PATH;
  await fs.writeFile(path.join(wrapperDir, 'ps'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  process.env.PATH = `${wrapperDir}${path.delimiter}${originalPath || ''}`;
  try {
    await manager.withMutation(() => manager.reconcile());
    assert.equal(manager.state.tickets.FIXTURE.roles.api.process.pid, apiPid);
    assert.equal(manager.state.tickets.FIXTURE.roles.api.desired, 'running');
  } finally {
    process.env.PATH = originalPath;
    await fs.rm(wrapperDir, { recursive: true, force: true });
  }
  await manager.withMutation(() => manager.reconcile());
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.api.state, 'ready');
  await manager.stopTicket('FIXTURE');
});

test('start waits without launching while a shared dependency is down, and reconcile launches after it opens', async () => {
  const { manager } = await makeFixture();
  let dependencyUp = false;
  manager.dependencyCheck = async () => ({ ok: dependencyUp });
  manager.dependencies = null;
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.roles.api.state, 'dependency-unavailable');
  assert.equal(started.roles.api.process, null);
  assert.equal(manager.state.tickets.FIXTURE.roles.api.desired, 'running');
  dependencyUp = true;
  manager.dependencies = null;
  await manager.withMutation(() => manager.reconcile());
  const apiPid = manager.state.tickets.FIXTURE.roles.api.process?.pid;
  assert.ok(apiPid);
  // Restart refuses before it stops anything.
  dependencyUp = false;
  manager.dependencies = null;
  await assert.rejects(manager.restartTicket('FIXTURE', 'api'), (error) => error.code === 'dependency-unavailable');
  assert.equal(manager.state.tickets.FIXTURE.roles.api.process?.pid, apiPid);
  await manager.stopTicket('FIXTURE');
});

test('CLI cleanup --yes leaves a workspace it cannot verify in place', async () => {
  const { root, stateDir, worktree } = await makeFixture({ createManager: false });
  // Run from inside the ticket folder, which selects that ticket.
  const { stdout } = await execFileAsync(process.execPath, [cli, 'cleanup', '--yes', '--state-dir', stateDir, '--config', configOf(root), '--json'], {
    cwd: path.join(worktree, 'backend'), env: process.env, timeout: 30_000, maxBuffer: 128 * 1024,
  });
  const [row] = JSON.parse(stdout).workspaces;
  assert.equal(row.ticket, 'FIXTURE');
  assert.equal(row.verdict, 'blocked');
  assert.ok(row.reasons.length);
  assert.equal(row.closed, undefined);
  await fs.access(worktree);
  const daemon = JSON.parse(await fs.readFile(path.join(stateDir, 'daemon.json'), 'utf8'));
  process.kill(daemon.pid, 'SIGTERM');
  await sleep(250);
});

async function git(cwd, args) {
  return execFileAsync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'ticketkit test',
      GIT_AUTHOR_EMAIL: 'ticketkit@example.test',
      GIT_COMMITTER_NAME: 'ticketkit test',
      GIT_COMMITTER_EMAIL: 'ticketkit@example.test',
    },
  });
}

async function createGitFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-git-sync-'));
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
      repositories: [
        { repo: 'backend', root: api, branch: 'ticket/api' },
        { repo: 'frontend', root: frontend, branch: 'ticket/frontend' },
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

test('stops on a merge conflict and leaves the worktree for explicit resolution', async () => {
  const fixture = await createGitFixture();
  try {
    await fs.writeFile(path.join(fixture.api, 'state.txt'), 'ticket-change\n');
    await git(fixture.api, ['add', 'state.txt']);
    await git(fixture.api, ['commit', '-m', 'ticket change']);
    await commitStaging(fixture, 'staging-change');

    await assert.rejects(
      syncTicketRepositories({ ticket: 'FIXTURE', config: { ...fixture.config, repositories: [fixture.config.repositories[0]] } }),
      (error) => {
        assert.equal(error.code, 'sync-conflict');
        assert.equal(error.details.sync.repos[0].status, 'conflict');
        assert.deepEqual(error.details.sync.repos[0].conflictFiles, ['state.txt']);
        return true;
      },
    );
    assert.match((await git(fixture.api, ['status', '--porcelain'])).stdout, /UU state\.txt/);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('a deploy module that cannot load or lacks the interface is reported, not run', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-deploy-')));
  try {
    const workspace = writeWorkspace(root, { deploy: null });
    const load = (file) => loadDeployer({ ...workspace, deployModule: file }, path.join(root, 'state'));
    await assert.rejects(load(path.join(root, 'missing.mjs')), { code: 'deploy-module-failed' });
    const partial = path.join(root, 'partial.mjs');
    await fs.writeFile(partial, "export function createDeployer() { return { label: 'Partial', removableRoles: [], plan() {} }; }\n");
    await assert.rejects(load(partial), (error) => {
      assert.ok(error instanceof RuntimeError);
      assert.equal(error.code, 'deploy-module-invalid');
      assert.deepEqual(error.details.missing, ['normalizeRoles', 'confirmation', 'run', 'undeploy', 'describe']);
      return true;
    });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('refuses a second deploy job for a ticket while one runs', async () => {
  const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-jobs-'));
  try {
    const spawned = [];
    const spawnFn = () => {
      const child = new EventEmitter();
      child.pid = 4242;
      child.unref = () => {};
      spawned.push(child);
      return child;
    };
    const jobs = new DeployJobs({ stateDir, configFile: '/repo/ticketkit.json', cliPath: '/cli/ticketkit', spawnFn });
    jobs.start('DEMO-1', 'deploy');
    assert.throws(() => jobs.start('DEMO-1', 'undeploy'), { code: 'deploy-in-progress' });
    assert.equal(spawned.length, 1);
  } finally {
    await fs.rm(stateDir, { recursive: true, force: true });
  }
});
