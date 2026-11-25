import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { test, afterEach } from 'node:test';
import { runtimeTempRoot, sleep } from '../src/common.mjs';
import { RuntimeManager } from '../src/daemon.mjs';
import { requestSocket } from '../src/client.mjs';
import { discoverTickets, StateStore } from '../src/registry.mjs';
import { RuntimeLogger } from '../src/logger.mjs';
import { allocatePort, classifyConsoleFailure, classifyFailure, compileServicePatterns, execFileBounded, httpProbe, processGroupId, processGroupPids, processInspectionAsync, processMatches, processInfo, signalOwnedGroup, waitForGroupExit } from '../src/process-utils.mjs';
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
// A third service in the backend repository that starts after the API and reads no other port.
const FIXTURE_TOOL = { name: 'tool', repo: 'tools', after: ['api'], run: [process.execPath, fixture, 'tool'], ready: { status: 'below-500' }, port: { preferred: 7300, min: 7300, max: 7399 }, env: { PORT: '{port}', API_URL: '{url:api}' } };
const FIXTURE_WORKER = { name: 'worker', repo: 'backend', after: ['api'], run: [process.execPath, fixture, 'worker'], ready: { status: 'below-500' }, port: { preferred: 7200, min: 7200, max: 7299 }, env: { PORT: '{port}' } };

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

test('bounds inspection commands and kills a timed-out child', async () => {
  const startedAt = Date.now();
  await assert.rejects(
    execFileBounded(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeout: 100, maxBuffer: 16 * 1024 }),
    (error) => {
      assert.equal(error.code, 'ETIMEDOUT');
      assert.equal(error.killed, true);
      return true;
    },
  );
  assert.ok(Date.now() - startedAt < 1_000);
});

test('process ownership inspection distinguishes stopped from indeterminate', async () => {
  const running = await processInspectionAsync(process.pid);
  assert.equal(running.state, 'running');
  assert.equal(running.info.pid, process.pid);

  const stopped = await processInspectionAsync(2_000_000_000);
  assert.equal(stopped.state, 'stopped');
  assert.equal(stopped.info, null);
});

test('discovers the ticket source, notes, and docs links from ticket metadata', async () => {
  const { root, worktree } = await makeFixture({ createManager: false });
  const docs = path.join(worktree, 'docs');
  await fs.mkdir(docs, { recursive: true });
  await fs.writeFile(path.join(worktree, 'ticket.md'), [
    '# Fixture',
    '',
    '- Tracker: https://tracker.example/other',
    '- Issue: https://tracker.example/issue/FIXTURE',
    '- Docs: docs',
  ].join('\n'));
  const links = {
    ticket: pathToFileURL(path.join(worktree, 'ticket.md')).href,
    docs: pathToFileURL(docs).href,
  };

  assert.deepEqual((await discoverTickets(workspaceOf(root)))[0].links, links, 'the default label is Source');
  const workspace = writeWorkspace(path.join(root, 'workspace'), {
    repos: [{ name: 'frontend', source: '.' }, { name: 'backend', source: '.' }],
    records: { ticket_source: { field: 'issue_url', label: 'Issue' } },
  });
  assert.deepEqual((await discoverTickets(workspace))[0].links, { source: 'https://tracker.example/issue/FIXTURE', ...links });
});

test('starts API before frontend, reuses concurrent starts, and preserves stable ports', async () => {
  const { manager } = await makeFixture();
  const [first, second] = await Promise.all([
    manager.startTicket('FIXTURE', { timeoutMs: 5_000 }),
    manager.startTicket('Fixture', { timeoutMs: 5_000 }),
  ]);
  assert.equal(first.ports.api, second.ports.api);
  assert.equal(first.ports.frontend, second.ports.frontend);
  assert.equal(first.roles.api.state, 'ready');
  assert.equal(first.roles.frontend.state, 'ready');
  const apiProcess = first.roles.api.process;
  const frontendProcess = first.roles.frontend.process;
  const reused = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(reused.roles.api.process.pid, apiProcess.pid);
  assert.equal(reused.roles.frontend.process.pid, frontendProcess.pid);
  await manager.stopTicket('FIXTURE');
  assert.equal((await manager.status({ ticket: 'FIXTURE' })).tickets[0].roles.api.state, 'stopped');
  assert.equal(processMatches(apiProcess), null);
});

test('starts services in the order their after lists give, not config order', async () => {
  const { manager, stateDir } = await makeFixture({ services: [FIXTURE_FRONTEND, { ...FIXTURE_API, after: [] }] });
  await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const events = (await fs.readFile(path.join(stateDir, 'runtime.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(events.filter((event) => event.event === 'role.spawned').map((event) => event.role), ['api', 'frontend']);
  await manager.stopTicket('FIXTURE');
});

for (const [label, options] of [
  ['one service', { includeFrontend: false, services: [{ ...FIXTURE_WORKER, after: [] }] }],
  ['three services', { extraRepos: ['tools'], services: [...RUNTIME_SERVICES, FIXTURE_TOOL] }],
]) {
  test(`starts, probes, restarts, and stops a ticket with ${label}`, async () => {
    const { manager } = await makeFixture(options);
    const names = options.services.map((service) => service.name);
    const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
    assert.deepEqual(Object.keys(started.roles), names);
    assert.deepEqual(names.map((name) => started.roles[name].state), names.map(() => 'ready'));
    for (const name of names) {
      const response = await fetch(started.urls[name]);
      assert.ok(response.status < 500, `${name} answers`);
    }
    const restarted = await manager.restartTicket('FIXTURE', null, { timeoutMs: 5_000 });
    assert.deepEqual(names.map((name) => restarted.roles[name].state), names.map(() => 'ready'));
    for (const name of names) assert.notEqual(restarted.roles[name].process.pid, started.roles[name].process.pid, `${name} restarted`);
    const stopped = await manager.stopTicket('FIXTURE');
    assert.deepEqual(names.map((name) => stopped.roles[name].state), names.map(() => 'stopped'));
    for (const name of names) await assert.rejects(fetch(restarted.urls[name]), `${name} port is closed`);
  });
}

test('a port change restarts that service and the services that read its port, and no others', async () => {
  const { manager, root } = await makeFixture({ services: [{ ...RUNTIME_SERVICES[0], env: { ...FIXTURE_API.env, FIXTURE_ECHO: '{url:frontend}' } }, RUNTIME_SERVICES[1], FIXTURE_WORKER] });
  const envFile = path.join(root, 'fixture-env.json');
  manager.config.extraEnv.FIXTURE_ENV_FILE = envFile;
  const before = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const probe = await new Promise((resolve) => { const server = http.createServer(); server.listen(0, '127.0.0.1', () => resolve(server)); });
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const after = await manager.startTicket('FIXTURE', { ports: { frontend: port }, timeoutMs: 5_000 });
  assert.equal(after.ports.frontend, port);
  // The API reads the frontend URL, so it restarts with the new port. The worker reads neither.
  assert.notEqual(after.roles.frontend.process.pid, before.roles.frontend.process.pid);
  assert.notEqual(after.roles.api.process.pid, before.roles.api.process.pid);
  assert.equal(after.roles.worker.process.pid, before.roles.worker.process.pid);
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).FIXTURE_ECHO, `http://localhost:${port}`);
  await manager.stopTicket('FIXTURE');
});

test('the background loop starts a service only while the services in its after list are ready', async () => {
  const { manager, stateDir } = await makeFixture({ includeFrontend: false, services: [{ ...RUNTIME_SERVICES[0], env: { PORT: '{port}' } }, FIXTURE_WORKER] });
  const spawned = async () => (await fs.readFile(path.join(stateDir, 'runtime.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line)).filter((event) => event.event === 'role.spawned').map((event) => event.role);
  await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const record = manager.state.tickets.FIXTURE;
  const reconcileUntil = async (done, attempts = 10) => {
    for (let attempt = 0; attempt < attempts && !done(); attempt += 1) {
      await sleep(100);
      await manager.withMutation(() => manager.reconcile());
    }
  };
  // With a ready API, the loop brings a stopped worker back.
  await manager.stopRole(record, 'worker', { persistDesired: false });
  await reconcileUntil(() => record.roles.worker.process);
  assert.ok(record.roles.worker.process, 'worker relaunched');

  // An API that runs but fails its readiness check holds the worker back.
  manager.config.extraEnv.FIXTURE_API_OBJECT = '1';
  await manager.stopRole(record, 'worker', { persistDesired: false });
  await manager.stopRole(record, 'api', { persistDesired: false });
  const earlier = (await spawned()).length;
  await reconcileUntil(() => false, 4);
  assert.deepEqual([...new Set((await spawned()).slice(earlier))], ['api']);
  await manager.stopTicket('FIXTURE');
});

test('assigns each service a port from its own range and refuses a port for a service the ticket lacks', async () => {
  const ranges = { api: { min: 6340, max: 6349 }, frontend: { min: 4340, max: 4349 } };
  const { manager } = await makeFixture({ services: [
    { ...FIXTURE_API, port: { preferred: 6340, ...ranges.api } },
    { ...FIXTURE_FRONTEND, port: { preferred: 4340, ...ranges.frontend } },
  ] });
  // The preferred API port is busy, so the API takes another port in its range.
  const blocker = http.createServer();
  await new Promise((resolve) => blocker.listen(6340, '127.0.0.1', resolve));
  try {
    const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
    for (const role of ['api', 'frontend']) {
      assert.ok(started.ports[role] >= ranges[role].min && started.ports[role] <= ranges[role].max, `${role} port ${started.ports[role]}`);
    }
    assert.notEqual(started.ports.api, 6340);
    // worker is not a configured service.
    await assert.rejects(manager.startTicket('FIXTURE', { ports: { worker: 7000 }, timeoutMs: 500 }), { code: 'invalid-role' });
    await manager.stopTicket('FIXTURE');
  } finally {
    blocker.close();
  }
});

test('renders run and env templates, resolves a relative command from the config folder, and keeps runtime variables', async () => {
  const { manager, root, stateDir, worktree } = await makeFixture({
    includeFrontend: false,
    services: [
      { ...FIXTURE_API, run: ['./launch.sh', fixture, 'api', '{ticket}', '{repo_root}'], env: { ...FIXTURE_API.env, FIXTURE_ECHO: '{url:frontend} {port:frontend}', TMPDIR: '/not-the-runtime-temp' } },
      FIXTURE_FRONTEND,
    ],
  });
  await fs.writeFile(path.join(root, 'workspace', 'launch.sh'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
  const envFile = path.join(root, 'fixture-env.json');
  manager.config.extraEnv.FIXTURE_ENV_FILE = envFile;
  await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const observed = JSON.parse(await fs.readFile(envFile, 'utf8'));
  assert.deepEqual(observed.argv, ['FIXTURE', path.join(worktree, 'backend')]);
  // The ticket has no frontend, so the frontend reference gets its preferred port.
  assert.equal(observed.FIXTURE_ECHO, `http://localhost:${FIXTURE_FRONTEND.port.preferred} ${FIXTURE_FRONTEND.port.preferred}`);
  assert.ok(observed.TMPDIR.endsWith(path.join('FIXTURE', 'api')), observed.TMPDIR);
  assert.equal(observed.DIAGNOSTICS_DIR, path.join(stateDir, 'logs', 'FIXTURE', 'api-diagnostics'));
  await manager.stopTicket('FIXTURE');
});

test('refuses to start a service whose command is not on the PATH', async () => {
  const { manager } = await makeFixture({ includeFrontend: false, services: [{ ...FIXTURE_API, run: ['ticketkit-no-such-command'] }, FIXTURE_FRONTEND] });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 500 }), { code: 'dependency-unavailable' });
});

test('reads a ticket but refuses to start it when the config declares no services', async () => {
  const { manager } = await makeFixture({ services: [] });
  const shown = await manager.status({ ticket: 'FIXTURE' });
  assert.deepEqual(shown.tickets[0].roles, {});
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 500 }), { code: 'no-services' });
});

test('refuses to start a service whose after service has no worktree in the ticket', async () => {
  const { manager, worktree } = await makeFixture();
  await fs.writeFile(path.join(worktree, '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'FIXTURE', title: 'Fixture', folder: worktree, repos: [{ name: 'frontend', target: 'frontend' }] }));
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 500 }), (error) => {
    assert.equal(error.code, 'missing-worktree');
    assert.deepEqual([error.details.role, error.details.requires], ['frontend', 'api']);
    return true;
  });
});

test('keeps an intentional secondary listener as a warning without demoting the managed role', async () => {
  const { manager, worktree } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const extraPort = await allocatePort({ preferred: 3900, min: 3900, max: 3999, reserved: new Set([started.ports.api, started.ports.frontend]) });
  const external = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', extraPort);
  await waitForFixture(`http://127.0.0.1:${extraPort}/`);

  const reused = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(reused.roles.frontend.state, 'ready');
  assert.equal(reused.roles.frontend.observedUrl, `http://localhost:${started.ports.frontend}`);
  assert.equal(reused.unmanaged.length, 1);
  assert.equal(reused.unmanaged[0].port, extraPort);
  assert.equal(reused.roles.frontend.process.pid, started.roles.frontend.process.pid);
  assert.ok(processInfo(external.pid));
  // Adoption cannot replace a service that already runs under the manager.
  await assert.rejects(manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 }), { code: 'adoption-ambiguous' });
  assert.ok(processInfo(external.pid));
  assert.ok(processMatches(manager.state.tickets.FIXTURE.roles.frontend.process));
  await manager.stopTicket('FIXTURE');
});

test('finds an external service by its folder and port range, whatever its stack', async () => {
  const { manager, worktree } = await makeFixture();
  const inRange = await allocatePort({ preferred: 3700, min: 3700, max: 3799 });
  const outOfRange = await allocatePort({ preferred: 60500, min: 60500, max: 60599 });
  const serve = (port) => ['python3', '-m', 'http.server', String(port), '--bind', '127.0.0.1'];
  // Python is not the fixture's stack, so a filter on process names misses it.
  await spawnExternal(path.join(worktree, 'frontend'), serve(inRange));
  // A listener outside the service's port range, such as a debugger, is not the service.
  await spawnExternal(path.join(worktree, 'backend'), serve(outOfRange));
  await waitForFixture(`http://127.0.0.1:${inRange}/`);
  await waitForFixture(`http://127.0.0.1:${outOfRange}/`);

  const observed = (await manager.status({ ticket: 'FIXTURE' })).tickets[0];
  assert.deepEqual(observed.unmanaged.map(({ role, port }) => ({ role, port })), [{ role: 'frontend', port: inRange }]);
  assert.equal(observed.roles.frontend.state, 'unmanaged');
  assert.notEqual(observed.roles.api.state, 'unmanaged');
});

test('adopts verified external API and frontend groups onto their existing ports', async () => {
  const { manager, root, worktree } = await makeFixture();
  const envFile = path.join(root, 'fixture-env.json');
  manager.config.extraEnv.FIXTURE_ENV_FILE = envFile;
  const apiPort = await allocatePort({ preferred: 5800, min: 5800, max: 5899 });
  const frontendPort = await allocatePort({ preferred: 3800, min: 3800, max: 3899, reserved: new Set([apiPort]) });
  const apiExternal = await spawnExternalFixture(path.join(worktree, 'backend'), 'api', apiPort);
  const frontendExternal = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', frontendPort);
  await waitForFixture(`http://127.0.0.1:${apiPort}/api/health`, { jsonArray: true });
  await waitForFixture(`http://127.0.0.1:${frontendPort}/`);

  const observed = (await manager.status({ ticket: 'FIXTURE' })).tickets[0];
  assert.equal(observed.roles.api.state, 'unmanaged');
  assert.equal(observed.roles.frontend.state, 'unmanaged');
  assert.equal(observed.ports.api, null);
  assert.equal(observed.ports.frontend, null);

  manager.state.tickets.FIXTURE.roles.api.launchMode = 'build';
  const adopted = await manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 });
  assert.equal(adopted.ports.api, apiPort);
  assert.equal(adopted.ports.frontend, frontendPort);
  assert.equal(adopted.roles.api.state, 'ready');
  assert.equal(adopted.roles.frontend.state, 'ready');
  assert.notEqual(adopted.roles.api.process.pid, apiExternal.pid);
  assert.notEqual(adopted.roles.frontend.process.pid, frontendExternal.pid);
  assert.deepEqual(processGroupPids(processGroupId(apiExternal.pid) || apiExternal.pid), []);
  assert.deepEqual(processGroupPids(processGroupId(frontendExternal.pid) || frontendExternal.pid), []);
  assert.deepEqual(adopted.unmanaged, []);
  // The external API already built its worktree, so the managed API starts warm.
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).BUILD_MODE, 'warm');

  await manager.stopTicket('FIXTURE');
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

test('adopts an external frontend while preserving a manager-owned API', async () => {
  const { manager, worktree } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const apiPid = started.roles.api.process.pid;
  const frontendPort = started.ports.frontend;
  await manager.stopTicket('FIXTURE', 'frontend');
  const external = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', frontendPort);
  await waitForFixture(`http://127.0.0.1:${frontendPort}/`);

  const adopted = await manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 });
  assert.equal(adopted.ports.api, started.ports.api);
  assert.equal(adopted.ports.frontend, frontendPort);
  assert.equal(adopted.roles.api.process.pid, apiPid);
  assert.equal(adopted.roles.api.state, 'ready');
  assert.equal(adopted.roles.frontend.state, 'ready');
  assert.notEqual(adopted.roles.frontend.process.pid, external.pid);
  assert.deepEqual(adopted.unmanaged, []);
  await manager.stopTicket('FIXTURE');
});

test('relocates a partial external frontend to the manager API origin', async () => {
  const { manager, worktree } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  await manager.stopTicket('FIXTURE', 'frontend');
  const frontendPort = await allocatePort({ preferred: 3900, min: 3900, max: 3999, reserved: new Set([started.ports.api]) });
  const external = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', frontendPort);
  await waitForFixture(`http://127.0.0.1:${frontendPort}/`);

  const adopted = await manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 });
  assert.equal(adopted.ports.api, started.ports.api);
  assert.equal(adopted.ports.frontend, started.ports.frontend);
  assert.equal(adopted.roles.api.process.pid, started.roles.api.process.pid);
  assert.equal(adopted.roles.frontend.state, 'ready');
  assert.notEqual(adopted.roles.frontend.process.pid, external.pid);
  await manager.stopTicket('FIXTURE');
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

test('refuses to adopt a service without the service in its after list', async () => {
  const { manager, worktree } = await makeFixture();
  const port = await allocatePort({ preferred: 3950, min: 3950, max: 3999 });
  const external = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', port);
  await waitForFixture(`http://127.0.0.1:${port}/`);
  await assert.rejects(manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 }), (error) => {
    assert.equal(error.code, 'adoption-incomplete');
    return true;
  });
  assert.ok(processInfo(external.pid), 'the external group must remain available');
});

test('refuses to adopt a process that two services in one worktree could own', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false, services: [{ ...RUNTIME_SERVICES[0], env: { PORT: '{port}' } }, FIXTURE_WORKER] });
  // The port is in both services' ranges, so neither range settles the owner.
  const port = await allocatePort({ preferred: 7250, min: 7250, max: 7299 });
  const external = await spawnExternalFixture(path.join(worktree, 'backend'), 'api', port);
  await waitForFixture(`http://127.0.0.1:${port}/api/health`, { jsonArray: true });
  await assert.rejects(manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 }), (error) => {
    assert.equal(error.code, 'adoption-ambiguous');
    return true;
  });
  assert.ok(processInfo(external.pid), 'the external group must remain available');
});

test('adoption keeps the recorded port of a service it does not adopt', async () => {
  const { manager, worktree } = await makeFixture({ extraRepos: ['tools'], services: [...RUNTIME_SERVICES, FIXTURE_TOOL] });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  await manager.stopTicket('FIXTURE', 'frontend');
  await manager.stopTicket('FIXTURE', 'tool');
  const port = await allocatePort({ preferred: 7350, min: 7350, max: 7399 });
  await spawnExternalFixture(path.join(worktree, 'tools'), 'tool', port);
  await waitForFixture(`http://127.0.0.1:${port}/`).catch(() => {});
  // No running service reads the tool port, so the preview shows no move.
  assert.deepEqual((await manager.show('FIXTURE')).ticket.unmanaged.map((item) => [item.role, item.port, item.movesTo]), [['tool', port, undefined]]);
  const adopted = await manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 });
  // The API reads the frontend port, so a new frontend port would restart it.
  assert.equal(adopted.ports.frontend, started.ports.frontend);
  assert.equal(adopted.roles.api.process.pid, started.roles.api.process.pid);
  assert.equal(adopted.ports.tool, port);
  assert.equal(adopted.roles.tool.state, 'ready');
  await manager.stopTicket('FIXTURE');
});

test('adoption moves an external API that a running service reads to the port that service started with', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false, extraRepos: ['tools'], services: [{ ...RUNTIME_SERVICES[0], env: { PORT: '{port}' } }, RUNTIME_SERVICES[1], FIXTURE_TOOL] });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  await manager.stopTicket('FIXTURE', 'api');
  const port = await allocatePort({ preferred: 5870, min: 5870, max: 5899, reserved: new Set([started.ports.api]) });
  await spawnExternalFixture(path.join(worktree, 'backend'), 'api', port);
  await waitForFixture(`http://127.0.0.1:${port}/api/health`, { jsonArray: true });
  // show previews the port that adoption then uses.
  assert.equal((await manager.show('FIXTURE')).ticket.unmanaged.find((item) => item.role === 'api').movesTo, started.ports.api);
  const adopted = await manager.adoptTicket('FIXTURE', { confirmed: true, timeoutMs: 5_000 });
  assert.equal(adopted.ports.api, started.ports.api);
  assert.equal(adopted.roles.api.state, 'ready');
  assert.equal(adopted.roles.tool.process.pid, started.roles.tool.process.pid);
  await manager.stopTicket('FIXTURE');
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

test('waits through a late listener bind instead of declaring a port released', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const port = await allocatePort({ preferred: 62_100, min: 62_100, max: 62_110 });
  const late = http.createServer((_request, response) => response.end('late'));
  const timer = setTimeout(() => late.listen(port, '127.0.0.1'), 250);
  try {
    assert.equal(await manager.waitForPortFree(port, { timeoutMs: 1_000, stableMs: 500 }), false);
    assert.equal(late.listening, true);
  } finally {
    clearTimeout(timer);
    if (late.listening) await new Promise((resolve) => late.close(resolve));
  }
});

test('allocates upward from the preferred port before wrapping to the range start', async () => {
  const preferred = await allocatePort({ preferred: 62_000, min: 62_000, max: 62_010 });
  const blocker = http.createServer((_request, response) => response.end('blocker'));
  await new Promise((resolve) => blocker.listen(preferred, '127.0.0.1', resolve));
  try {
    assert.equal(await allocatePort({ preferred, min: preferred, max: preferred + 2 }), preferred + 1);
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('automatically retries a port conflict after its owner exits', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const port = started.ports.api;
  await manager.stopTicket('FIXTURE');

  const blocker = await new Promise((resolve) => {
    const server = http.createServer((_request, response) => response.end('blocker'));
    server.listen(port, '127.0.0.1', () => resolve(server));
  });

  await assert.rejects(manager.startTicket('FIXTURE', { ports: { api: port }, timeoutMs: 500 }), (error) => {
    assert.equal(error.code, 'port-conflict');
    assert.equal(error.details.role, 'api');
    assert.equal(error.details.next, 'poll');
    assert.ok(error.details.owners.length > 0);
    return true;
  });
  assert.equal(manager.state.tickets.FIXTURE.roles.api.lastFailure.kind, 'port-conflict');
  assert.equal(manager.state.tickets.FIXTURE.roles.api.retryCount, 0);

  await new Promise((resolve) => blocker.close(resolve));
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await manager.withMutation(() => manager.reconcile());
    if ((await httpProbe(`http://127.0.0.1:${port}/api/health`, { timeoutMs: 200, jsonArray: true })).ok) {
      ready = true;
      break;
    }
    await sleep(50);
  }

  assert.equal(ready, true, 'the background reconcile should recover once the port is free');
  assert.equal(manager.state.tickets.FIXTURE.roles.api.lastFailure, null);
  assert.equal(manager.state.tickets.FIXTURE.roles.api.retryCount, 0);
  assert.equal(manager.deriveRoleState(manager.state.tickets.FIXTURE, 'api'), 'ready');
});

test('does not orphan a stopped role when a foreign listener wins its port', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  const blocker = http.createServer((_request, response) => response.end('blocker'));
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const port = blocker.address().port;
  record.ports.api = port;
  record.roles.api.desired = 'running';
  record.roles.api.everReady = true;
  record.roles.api.process = {
    pid: 999_991,
    identity: 'ticketkit-runtime:FIXTURE:api:stale',
    group: { pgid: 999_992, members: [] },
  };

  try {
    await manager.stopRole(record, 'api');
    assert.equal(record.roles.api.process, null);
    assert.equal(record.roles.api.orphaned, null);
    assert.equal(record.roles.api.lastFailure.kind, 'port-conflict');
    assert.equal(record.roles.api.desired, 'stopped');
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('classifies startup output with the built-in checks first, then the service patterns in order', () => {
  const failures = compileServicePatterns({ failures: [
    { kind: 'build-failed', pattern: 'error BLD\\d{3}' },
    { kind: 'startup-failed', pattern: 'pkg failed' },
  ] }).failures;
  assert.equal(classifyFailure('Error BLD123: compile', failures), 'build-failed');
  assert.equal(classifyFailure('error BLD123: compile', []), 'process-exit');
  assert.equal(classifyConsoleFailure('pkg failed\nerror BLD123', failures), 'build-failed');
  assert.equal(classifyConsoleFailure('pkg failed\nlisten EADDRINUSE', failures), 'port-conflict');
  assert.equal(classifyFailure('sh: tool: command not found'), 'dependency-unavailable');
  assert.equal(classifyFailure('Bundle not found'), 'process-exit');
  assert.equal(classifyFailure('Project Not Found'), 'process-exit');
  assert.equal(classifyConsoleFailure('Unhandled exception occurred | Method: GET | Path: /api/users/info'), null);
  assert.equal(classifyConsoleFailure('uncaught exception while processing a request'), null);
  assert.equal(classifyConsoleFailure('Project Not Found'), null);
  assert.equal(classifyConsoleFailure('Hangfire job failed: foreign key violation'), null);
  assert.equal(classifyConsoleFailure('Fatal startup error: bind'), 'startup-failed');
});

test('quarantines corrupt state so the daemon can boot with a recoverable record', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.writeFile(path.join(stateDir, 'state.json'), '{not valid json');
  const store = new StateStore(stateDir);
  const state = await store.load();
  assert.deepEqual(state.tickets, {});
  assert.ok(store.lastQuarantinedFile);
  assert.match(store.lastQuarantinedFile, /state\.json\.corrupt-/);
  assert.equal((await fs.readFile(store.lastQuarantinedFile, 'utf8')), '{not valid json');
  void root;
});

test('removes derived unmanaged observations from persisted state on load', async () => {
  const { stateDir } = await makeFixture({ createManager: false });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.writeFile(path.join(stateDir, 'state.json'), JSON.stringify({
    schemaVersion: '1',
    updatedAt: new Date().toISOString(),
    tickets: { FIXTURE: { id: 'FIXTURE', unmanaged: [{ role: 'api', pid: 1234 }] } },
  }));
  const store = new StateStore(stateDir);
  const state = await store.load();
  assert.equal(state.tickets.FIXTURE.unmanaged, undefined);
  assert.equal(store.lastDerivedStateRemoved, true);
});

test('normalizes legacy startup deadlines to the current defaults on manager boot', async () => {
  const { manager, root, stateDir } = await makeFixture();
  const record = manager.state.tickets.FIXTURE;
  record.roles.api.startupDeadlineMs = 60_000;
  record.roles.frontend.startupDeadlineMs = 60_000;
  await manager.persist();

  const reloaded = await new RuntimeManager({
    stateDir,
    workspace: workspaceOf(root),
    config: {
      dependencyCheck: async () => ({ ok: true }),
      startupDeadlineMs: 2_000,
      startupPollIntervalMs: 50,
    },
  }).init();
  assert.equal(reloaded.state.tickets.FIXTURE.roles.api.startupDeadlineMs, 2_000);
  assert.equal(reloaded.state.tickets.FIXTURE.roles.frontend.startupDeadlineMs, 2_000);
  await stopManager(reloaded);
});

test('preserves an explicit startup deadline across manager boot', async () => {
  const { manager, root, stateDir } = await makeFixture();
  const record = manager.state.tickets.FIXTURE;
  record.roles.api.startupDeadlineMs = 9_000;
  record.roles.api.startupDeadlineExplicit = true;
  await manager.persist();

  const reloaded = await new RuntimeManager({
    stateDir,
    workspace: workspaceOf(root),
    config: {
      dependencyCheck: async () => ({ ok: true }),
      startupDeadlineMs: 2_000,
      startupPollIntervalMs: 50,
    },
  }).init();
  assert.equal(reloaded.state.tickets.FIXTURE.roles.api.startupDeadlineMs, 9_000);
  assert.equal(reloaded.state.tickets.FIXTURE.roles.api.startupDeadlineExplicit, true);
  await stopManager(reloaded);
});

test('does not restart a ready frontend when listener inspection is unavailable', async () => {
  const { manager } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const frontend = manager.state.tickets.FIXTURE.roles.frontend;
  const frontendPid = frontend.process.pid;
  const wrapperDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-runtime-lsof-'));
  const originalPath = process.env.PATH;
  await fs.writeFile(path.join(wrapperDir, 'lsof'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  process.env.PATH = `${wrapperDir}${path.delimiter}${originalPath || ''}`;
  try {
    await manager.withMutation(() => manager.reconcile());
    assert.equal(frontend.process.pid, frontendPid);
    assert.equal(manager.observation.value.indeterminate, true);
    assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.frontend.state, 'ready');
    const uncertain = manager.serializeRecord(manager.state.tickets.FIXTURE, {
      processSnapshot: null,
      observation: { state: 'indeterminate', reason: 'listener-inspection-failed' },
    });
    assert.equal(uncertain.roles.frontend.state, 'ready');
    assert.equal(uncertain.roles.frontend.observed, 'unknown');
    assert.equal(uncertain.roles.frontend.process.alive, null);
  } finally {
    process.env.PATH = originalPath;
    await fs.rm(wrapperDir, { recursive: true, force: true });
  }
  await manager.withMutation(() => manager.reconcile());
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.frontend.state, 'ready');
  await manager.stopTicket('FIXTURE');
  void started;
});

test('refuses a new launch when process inspection is indeterminate', async () => {
  const { manager } = await makeFixture();
  const wrapperDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-runtime-lsof-new-'));
  const originalPath = process.env.PATH;
  await fs.writeFile(path.join(wrapperDir, 'lsof'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  process.env.PATH = `${wrapperDir}${path.delimiter}${originalPath || ''}`;
  try {
    await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 5_000 }), (error) => {
      assert.equal(error.code, 'process-inspection-indeterminate');
      assert.equal(error.details.next, 'start');
      return true;
    });
    assert.equal(manager.state.tickets.FIXTURE.roles.api.process, null);
    assert.equal(manager.state.tickets.FIXTURE.roles.frontend.process, null);
  } finally {
    process.env.PATH = originalPath;
    await fs.rm(wrapperDir, { recursive: true, force: true });
  }
});

test('keeps the empty listener response shape when lsof reports no listeners', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const wrapperDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-runtime-lsof-empty-'));
  const originalPath = process.env.PATH;
  await fs.writeFile(path.join(wrapperDir, 'lsof'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  process.env.PATH = `${wrapperDir}${path.delimiter}${originalPath || ''}`;
  try {
    const inspected = await manager.inspectListeners({ includeProcessSnapshot: true });
    assert.deepEqual(inspected.listeners, []);
    assert.ok(inspected.processSnapshot instanceof Map);
    assert.ok(inspected.portOwners instanceof Map);
    assert.deepEqual(await manager.findUnmanaged(manager.state.tickets.FIXTURE), []);
  } finally {
    process.env.PATH = originalPath;
    await fs.rm(wrapperDir, { recursive: true, force: true });
  }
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

test('reports a missing worktree before attempting to spawn its launcher', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  await fs.rm(path.join(worktree, 'backend'), { recursive: true, force: true });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 500 }), (error) => {
    assert.equal(error.code, 'missing-worktree');
    assert.equal(error.details.path, path.join(worktree, 'backend'));
    return true;
  });
});

test('supports a backend-only ticket without inventing a frontend worktree', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.roles.api.state, 'ready');
  assert.equal(started.roles.frontend.state, 'unavailable');
  assert.equal(started.ports.frontend, null);
  await manager.stopTicket('FIXTURE');
});

test('waits for the application readiness contract and accepts a frontend redirect', async () => {
  const { manager } = await makeFixture({ extraEnv: { FIXTURE_FRONTEND_REDIRECT: '1' } });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.roles.frontend.state, 'ready');
  assert.equal(started.roles.frontend.probe.status, 302);
  assert.equal(started.roles.frontend.probe.detail, 'http-ready');
  assert.equal(started.roles.frontend.probe.console, 'healthy');
  assert.equal(started.roles.api.probe.status, 200);
  assert.equal(started.roles.api.probe.detail, 'http-ready');
  await manager.stopTicket('FIXTURE');
});

test('waits for a slow frontend response without restarting its listener', async () => {
  const { manager } = await makeFixture({ extraEnv: { FIXTURE_FRONTEND_RESPONSE_DELAY_MS: '500' } });
  const startedAt = Date.now();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.roles.frontend.state, 'ready');
  assert.equal(started.roles.frontend.probe.status, 200);
  assert.equal(started.roles.frontend.probe.detail, 'http-ready');
  assert.ok(Date.now() - startedAt >= 450);
  assert.equal(manager.state.tickets.FIXTURE.roles.frontend.restartCount, 0);
  await manager.stopTicket('FIXTURE');
});

test('does not report a frontend ready when its startup route is unresponsive', async () => {
  const { manager } = await makeFixture({
    maxRetries: 0,
    extraEnv: { FIXTURE_FRONTEND_HANG: '1' },
  });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 5_000 }), (error) => {
    assert.equal(error.code, 'start-failed');
    assert.equal(error.details.role, 'frontend');
    assert.equal(error.details.probe.detail, 'timeout');
    return true;
  });
  assert.equal(manager.state.tickets.FIXTURE.roles.frontend.process, null);
});

test('does not report a service ready when its readiness body is not the configured JSON array', async () => {
  const { manager } = await makeFixture({ maxRetries: 0, includeFrontend: false, extraEnv: { FIXTURE_API_OBJECT: '1' } });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 1_500 }), (error) => {
    assert.equal(error.code, 'start-failed');
    assert.equal(error.details.role, 'api');
    return true;
  });
});

test('a 2xx readiness check refuses a client error that below-500 accepts', async () => {
  const notFound = { path: '/not-found', status: '2xx', json_array: false };
  const { manager } = await makeFixture({ maxRetries: 0, includeFrontend: false, services: [{ ...RUNTIME_SERVICES[0], ready: notFound }, RUNTIME_SERVICES[1]] });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 1_500 }), (error) => error.code === 'start-failed' && error.details.probe.status === 404);
  const accepting = await makeFixture({ includeFrontend: false, services: [{ ...RUNTIME_SERVICES[0], ready: { ...notFound, status: 'below-500' } }, RUNTIME_SERVICES[1]] });
  assert.equal((await accepting.manager.startTicket('FIXTURE', { timeoutMs: 5_000 })).roles.api.state, 'ready');
  await accepting.manager.stopTicket('FIXTURE');
});

test('does not report a service ready while its output shows a build in progress', async () => {
  const { manager } = await makeFixture({ maxRetries: 0, extraEnv: { FIXTURE_BUILDING: '1' } });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 1_500 }), (error) => {
    assert.equal(error.code, 'start-failed');
    assert.equal(error.details.role, 'frontend');
    assert.equal(error.details.probe.detail, 'application-starting');
    return true;
  });
});

test('restart reuses the API build and supports an explicit rebuild', async () => {
  const { manager, root } = await makeFixture();
  const envFile = path.join(root, 'fixture-build-mode.json');
  manager.config.extraEnv.FIXTURE_ENV_FILE = envFile;
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).BUILD_MODE, 'warm');
  await manager.stopTicket('FIXTURE');
  const startedAgain = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(startedAgain.roles.api.state, 'ready');
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).BUILD_MODE, 'warm');
  const restarted = await manager.restartTicket('FIXTURE', null, { timeoutMs: 5_000 });
  assert.equal(restarted.roles.api.state, 'ready');
  assert.equal(restarted.roles.frontend.state, 'ready');
  assert.equal(manager.state.tickets.FIXTURE.roles.api.startupDeadlineMs, 5_000);
  assert.equal(manager.state.tickets.FIXTURE.roles.api.startupDeadlineExplicit, true);
  assert.equal(manager.state.tickets.FIXTURE.roles.frontend.startupDeadlineMs, 5_000);
  assert.notEqual(restarted.roles.api.process.pid, started.roles.api.process.pid);
  assert.notEqual(restarted.roles.frontend.process.pid, started.roles.frontend.process.pid);
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).BUILD_MODE, 'warm');
  await manager.restartTicket('FIXTURE', 'api', { timeoutMs: 5_000, rebuild: true });
  assert.equal(JSON.parse(await fs.readFile(envFile, 'utf8')).BUILD_MODE, 'build');
  await manager.stopTicket('FIXTURE');
});

test('final readiness verification returns healthy instead of killing the process', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const record = manager.state.tickets.FIXTURE;
  const result = await manager.waitForReady(record, 'api', 0, record.lifecycleGeneration);
  assert.equal(result.ready, true);
  assert.equal(result.probe.ok, true);
  assert.equal(manager.state.tickets.FIXTURE.roles.api.process.pid, started.roles.api.process.pid);
  await manager.stopTicket('FIXTURE');
});

test('gives each managed role an isolated temp directory and API build diagnostics path', async () => {
  const { manager, stateDir, root } = await makeFixture({ includeFrontend: false });
  const envFile = path.join(root, 'fixture-env.json');
  manager.config.extraEnv.FIXTURE_ENV_FILE = envFile;
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const observed = JSON.parse(await fs.readFile(envFile, 'utf8'));
  const tempDir = observed.TMPDIR;
  const runtimeRoot = runtimeTempRoot(fixtureTempBase(root), stateDir);
  const diagnosticsDir = path.join(stateDir, 'logs', 'FIXTURE', 'api-diagnostics');
  assert.equal(observed.TMPDIR, tempDir);
  assert.equal(observed.TMP, tempDir);
  assert.equal(observed.TEMP, tempDir);
  assert.equal(observed.TEMPDIR, tempDir);
  // Documented service variables.
  assert.deepEqual([observed.TICKETKIT_TMPDIR, observed.TICKETKIT_TICKET, observed.TICKETKIT_SERVICE], [tempDir, 'FIXTURE', 'api']);
  assert.equal(tempDir.startsWith(stateDir), false);
  assert.ok(tempDir.endsWith(path.join('FIXTURE', 'api')));
  assert.ok(Buffer.byteLength(tempDir, 'utf8') < 80);
  assert.equal(observed.DIAGNOSTICS_DIR, diagnosticsDir);
  assert.equal((await fs.stat(tempDir)).isDirectory(), true);
  const eventFile = manager.state.tickets.FIXTURE.roles.api.process.eventFile;
  assert.equal((await fs.stat(diagnosticsDir)).isDirectory(), true);
  assert.equal((await fs.stat(runtimeRoot)).isDirectory(), true);
  await manager.stopTicket('FIXTURE');
  await assert.rejects(fs.stat(tempDir), { code: 'ENOENT' });
  await assert.rejects(fs.stat(eventFile), { code: 'ENOENT' });
  await assert.rejects(fs.stat(runtimeRoot), { code: 'ENOENT' });
  void started;
});

test('keeps the current build cause when an older attempt left dependency text in the log', async () => {
  const { manager, stateDir } = await makeFixture({ extraEnv: { FIXTURE_BUILD_FAILURE: '1' } });
  const apiLog = path.join(stateDir, 'logs', 'FIXTURE', 'api.log');
  await fs.mkdir(path.dirname(apiLog), { recursive: true });
  await fs.writeFile(apiLog, 'Required seeded local container does not exist: old-attempt\n');
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 250 }), (error) => {
    assert.equal(error.code, 'start-failed');
    assert.equal(error.details.next, 'start');
    assert.equal(error.details.maxRetries, 2);
    return true;
  });
  const failure = manager.state.tickets.FIXTURE.roles.api.lastFailure;
  assert.equal(failure.kind, 'build-failed');
  assert.match(failure.message, /build failure/);
  assert.match(failure.log, /FIXTURE\/api\.log$/);
});

test('records bounded retry exhaustion after an API crash', async () => {
  const { manager } = await makeFixture({ extraEnv: { FIXTURE_CRASH: '1' }, maxRetries: 2 });
  await assert.rejects(manager.startTicket('FIXTURE', { timeoutMs: 900 }), (error) => {
    assert.equal(error.code, 'start-failed');
    assert.equal(error.details.maxRetries, 2);
    assert.equal(error.details.next, 'start');
    assert.equal(error.details.failureKind, 'process-exit');
    return true;
  });
  for (let i=0; i<15 && manager.state.tickets.FIXTURE.roles.api.retryCount<=2; i++) {
    await sleep(100);
    await manager.withMutation(() => manager.reconcile());
  }
  const ticket = (await manager.status({ ticket: 'FIXTURE' })).tickets[0];
  assert.equal(ticket.roles.api.state, 'failed');
  assert.equal(ticket.roles.api.retryCount, 3);
  assert.equal(ticket.roles.api.restartCount, 2);
  assert.equal(ticket.roles.api.nextRetryAt, null);
  await sleep(200);
  await manager.withMutation(() => manager.reconcile());
  assert.equal(manager.state.tickets.FIXTURE.roles.api.process, null);
  assert.equal(manager.state.tickets.FIXTURE.roles.api.restartCount, 2);
});

test('stop escalates the owned process group when descendants ignore SIGTERM', async () => {
  const { manager } = await makeFixture({ extraEnv: { FIXTURE_IGNORE_TERM: '1' } });
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const process = manager.state.tickets.FIXTURE.roles.api.process;
  const groupId = process.group?.pgid;
  assert.ok(groupId);
  await manager.stopTicket('FIXTURE', 'api');
  assert.deepEqual(processGroupPids(groupId), []);
  assert.equal(processMatches(process), null);
  // A role-scoped stop preserves the other server.
  assert.equal((await manager.status({ ticket: 'FIXTURE' })).tickets[0].roles.frontend.state, 'ready');
  await manager.stopTicket('FIXTURE');
  void started;
});

test('keeps the manager alive when a stale group cannot be verified', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  const groupId = processGroupId(process.pid);
  assert.ok(groupId);
  record.roles.api.process = {
    pid: process.pid,
    identity: 'stale-runtime-wrapper',
    group: {
      pgid: groupId,
      members: [{ pid: process.pid, startedAt: 'stale-start-time', command: 'stale-command' }],
    },
  };

  await assert.rejects(manager.stopRole(record, 'api'), (error) => {
    assert.equal(error.code, 'process-ownership-uncertain');
    return true;
  });

  assert.equal(record.roles.api.process, null);
  assert.ok(processInfo(process.pid));
  const status = (await manager.status({ ticket: 'FIXTURE' })).tickets[0];
  assert.equal(status.roles.api.state, 'orphaned');
  assert.equal(status.roles.api.next, 'inspect');
  assert.equal(status.roles.api.orphaned.reason, 'process-ownership-uncertain');
});

test('clears a gone orphan marker during the next start', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  record.roles.api.desired = 'running';
  record.roles.api.process = null;
  record.roles.api.orphaned = { groupId: 2_000_000_000, reason: 'stop-timeout', at: new Date().toISOString() };

  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.roles.api.state, 'ready');
  assert.equal(manager.state.tickets.FIXTURE.roles.api.orphaned, null);
  await manager.stopTicket('FIXTURE');
});

test('retries after an exited wrapper when its surviving group cannot be verified', async () => {
  const { manager } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  record.roles.api.desired = 'running';
  record.roles.api.process = {
    pid: process.pid,
    identity: 'exited-wrapper-runtime',
    logFile: path.join(manager.stateDir, 'logs', 'FIXTURE', 'api.log'),
    group: {
      pgid: processGroupId(process.pid),
      members: [{ pid: process.pid, startedAt: 'stale-start-time', command: 'stale-command' }],
    },
  };

  await manager.handleChildExit('FIXTURE', 'api', process.pid, 1, null);

  const state = record.roles.api;
  assert.equal(state.process, null);
  assert.equal(state.orphaned, null);
  assert.equal(state.retryCount, 1);
  assert.equal(state.lastFailure.kind, 'process-exit');
  assert.ok(state.nextRetryAt);
  assert.ok(processInfo(process.pid));
});

test('merges HMR listeners from one external process group into one adoption candidate', async () => {
  const { manager, worktree } = await makeFixture();
  const frontendRoot = path.join(worktree, 'frontend');
  const processSnapshot = new Map([
    [90101, { pid: 90101, groupId: 90100, startedAt: 'start', stat: 'S', command: 'npm run dev -- --port 3006' }],
    [90102, { pid: 90102, groupId: 90100, startedAt: 'start', stat: 'S', command: 'node .output/server/index.mjs --port 24679' }],
  ]);
  const unmanaged = await manager.findUnmanaged(manager.state.tickets.FIXTURE, [
    { pid: 90101, groupId: 90100, addresses: ['127.0.0.1:24679'], info: processSnapshot.get(90101), cwd: frontendRoot },
    { pid: 90102, groupId: 90100, addresses: ['*:3006'], info: processSnapshot.get(90102), cwd: frontendRoot },
  ], processSnapshot);

  assert.equal(unmanaged.length, 1);
  assert.equal(unmanaged[0].role, 'frontend');
  assert.equal(unmanaged[0].groupId, 90100);
  assert.equal(unmanaged[0].port, 3006);
  assert.deepEqual(unmanaged[0].addresses, ['127.0.0.1:24679', '*:3006']);
  const reversed = await manager.findUnmanaged(manager.state.tickets.FIXTURE, [
    { pid: 90102, groupId: 90100, addresses: ['*:3006'], info: processSnapshot.get(90102), cwd: frontendRoot },
    { pid: 90101, groupId: 90100, addresses: ['127.0.0.1:24679'], info: processSnapshot.get(90101), cwd: frontendRoot },
  ], processSnapshot);
  assert.equal(reversed[0].port, 3006);
});

test('previews and prunes missing worktree runtime records', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  record.ports.api = 5400;
  await fs.rm(worktree, { recursive: true, force: true });

  const stale = manager.serializeRecord(record);
  assert.equal(stale.roles.api.state, 'stale');
  assert.equal(stale.roles.api.next, 'prune');

  const preview = await manager.prune();
  assert.equal(preview.dryRun, true);
  assert.deepEqual(preview.candidates.map((item) => item.id), ['FIXTURE']);
  assert.ok(manager.state.tickets.FIXTURE);

  const removed = await manager.prune(null, { confirmed: true });
  assert.equal(removed.dryRun, false);
  assert.deepEqual(removed.removed.map((item) => item.id), ['FIXTURE']);
  assert.equal(manager.state.tickets.FIXTURE, undefined);
  assert.equal(manager.reservedPorts().has(5400), false);
});

test('does not prune a missing-worktree record with an active orphan group', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  const record = manager.state.tickets.FIXTURE;
  const groupId = processGroupId(process.pid);
  assert.ok(groupId);
  record.roles.api.desired = 'running';
  record.roles.api.process = null;
  record.roles.api.orphaned = { groupId, reason: 'stop-timeout', at: new Date().toISOString() };
  await fs.rm(worktree, { recursive: true, force: true });

  const status = manager.serializeRecord(record);
  assert.equal(status.roles.api.state, 'orphaned');
  assert.equal(status.roles.api.next, 'inspect');

  const preview = await manager.prune('FIXTURE');
  assert.deepEqual(preview.candidates, []);
  assert.ok(manager.state.tickets.FIXTURE);
});

test('archives, lists, restores, and removes runtime records without deleting worktrees', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  manager.inspectListeners = async () => ({ listeners: [], processSnapshot: new Map(), portOwners: new Map() });

  const archived = await manager.archiveTicket('FIXTURE', { confirmed: true });
  assert.equal(archived.archived, true);
  assert.equal(manager.state.tickets.FIXTURE, undefined);
  assert.ok(manager.state.archivedTickets.FIXTURE);
  assert.equal(await fs.stat(worktree).then(() => true), true);

  const listed = await manager.archived();
  assert.deepEqual(listed.tickets.map((ticket) => ticket.id), ['FIXTURE']);
  assert.equal(listed.tickets[0].archived, true);

  const restored = await manager.restoreTicket('FIXTURE');
  assert.equal(restored.archived, undefined);
  assert.ok(manager.state.tickets.FIXTURE);
  assert.equal(manager.state.archivedTickets.FIXTURE, undefined);

  const removed = await manager.removeTicket('FIXTURE', { confirmed: true });
  assert.equal(removed.id, 'FIXTURE');
  assert.equal(manager.state.tickets.FIXTURE, undefined);
  assert.equal(await fs.stat(worktree).then(() => true), true);
});

test('removes a workspace from discovery until an explicit start reactivates it', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  manager.inspectListeners = async () => ({ listeners: [], processSnapshot: new Map(), portOwners: new Map() });

  const removed = await manager.removeTicket('FIXTURE', { confirmed: true });
  assert.equal(removed.removed, true);
  assert.equal(removed.dismissed, true);
  assert.equal(manager.state.tickets.FIXTURE, undefined);
  assert.equal(manager.state.dismissedTickets.FIXTURE.root, worktree);
  assert.deepEqual((await manager.status()).tickets, []);

  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(started.id, 'FIXTURE');
  assert.equal(manager.state.dismissedTickets.FIXTURE, undefined);
  assert.ok(manager.state.tickets.FIXTURE);
});

test('automatically removes an inactive record after its worktree disappears', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  manager.inspectListeners = async () => ({ listeners: [], processSnapshot: new Map(), portOwners: new Map() });
  await fs.rm(worktree, { recursive: true, force: true });

  const status = await manager.status();
  assert.deepEqual(status.tickets, []);
  assert.equal(manager.state.tickets.FIXTURE, undefined);
});

test('automatically removes an archived record after its worktree disappears', async () => {
  const { manager, worktree } = await makeFixture({ includeFrontend: false });
  manager.inspectListeners = async () => ({ listeners: [], processSnapshot: new Map(), portOwners: new Map() });
  await manager.archiveTicket('FIXTURE', { confirmed: true });
  await fs.rm(worktree, { recursive: true, force: true });

  await manager.status();
  assert.equal(manager.state.archivedTickets.FIXTURE, undefined);
});

test('CLI daemon serves JSON status and stop through an isolated state directory', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const env = {
    ...process.env,
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 });
  const started = await run(['start', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--timeout', '5', '--json']);
  const startedJson = JSON.parse(started.stdout);
  assert.equal(startedJson.ready, true);
  assert.match(startedJson.urls.api, /^http:\/\//);
  assert.match(startedJson.urls.frontend, /^http:\/\//);
  // The fixture config declares no dependencies.
  assert.equal(startedJson.dependencies, undefined);
  assert.ok(Buffer.byteLength(started.stdout, 'utf8') < 8 * 1024);
  assert.equal(startedJson.roles.api.state, 'ready');
  assert.equal(startedJson.roles.api.next, 'none');
  assert.equal(startedJson.roles.api.maxRetries, 3);
  assert.equal(startedJson.roles.api.log, undefined);
  assert.equal(startedJson.root, undefined);
  assert.equal(startedJson.roles.api.process.identity, undefined);
  const frontendLogs = JSON.parse((await run(['logs', 'FIXTURE', 'fe', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(frontendLogs.role, 'frontend');
  const status = await run(['status', '--state-dir', stateDir, '--config', configOf(root), '--json']);
  const statusJson = JSON.parse(status.stdout);
  assert.equal(statusJson.tickets[0].roles.frontend.state, 'ready');
  assert.equal(statusJson.tickets[0].root, undefined);
  assert.equal(statusJson.tickets[0].factory.station, 'workspace');
  assert.equal(statusJson.tickets[0].factory.sources.workspace.state, 'available');
  const ticketStatus = JSON.parse((await run(['status', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(ticketStatus.tickets.length, 1);
  assert.equal(ticketStatus.tickets[0].id, 'FIXTURE');
  const shown = JSON.parse((await run(['show', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(shown.ticket.worktrees.backend, path.join(root, 'workspace', 'FIXTURE', 'backend'));
  assert.equal(shown.ticket.metadata, undefined);
  assert.equal(shown.ticket.factory.station, 'workspace');
  const verboseShown = JSON.parse((await run(['show', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json', '--verbose'])).stdout);
  assert.ok(verboseShown.ticket.metadata);
  assert.ok(verboseShown.ticket.roles.api.process.identity);
  await run(['stop', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json']);
  const daemon = JSON.parse(await fs.readFile(path.join(stateDir, 'daemon.json'), 'utf8'));
  process.kill(daemon.pid, 'SIGTERM');
  await sleep(250);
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

test('CLI rejects unknown options with a usage exit code', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const env = { ...process.env };
  await assert.rejects(
    execFileAsync(process.execPath, [cli, 'status', '--nope', '--state-dir', stateDir, '--config', configOf(root), '--json'], {
      cwd: path.dirname(cli),
      env,
      timeout: 5_000,
      maxBuffer: 32 * 1024,
    }),
    (error) => {
      assert.equal(error.code, 2);
      const response = JSON.parse(error.stdout);
      assert.equal(response.error.code, 'unknown-option');
      return true;
    },
  );
});

test('CLI refuses a daemon that serves another workspace config', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const other = writeWorkspace(path.join(root, 'other'));
  const run = (config) => execFileAsync(process.execPath, [cli, 'status', '--state-dir', stateDir, '--config', config, '--json'], {
    cwd: path.dirname(cli),
    env: { ...process.env },
    timeout: 15_000,
    maxBuffer: 64 * 1024,
  });
  assert.equal(JSON.parse((await run(configOf(root))).stdout).tickets[0].id, 'FIXTURE');
  await assert.rejects(run(other.configFile), (error) => {
    assert.equal(JSON.parse(error.stdout).error.code, 'daemon-config-mismatch');
    return true;
  });
});

test('CLI runs the daemon in the state directory that the workspace config names', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  writeWorkspace(path.join(root, 'workspace'), { install: { state_dir: stateDir, temp_root: fixtureTempBase(root) } });
  const { stdout } = await execFileAsync(process.execPath, [cli, 'status', '--config', configOf(root), '--json'], {
    cwd: path.dirname(cli),
    env: { ...process.env },
    timeout: 15_000,
    maxBuffer: 64 * 1024,
  });
  assert.equal(JSON.parse(stdout).tickets[0].id, 'FIXTURE');
  const daemon = JSON.parse(await fs.readFile(path.join(stateDir, 'daemon.json'), 'utf8'));
  assert.equal(daemon.configFile, configOf(root));
});

test('CLI start JSON includes one bounded actionable startup diagnostic', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false, includeFrontend: false, runtime: { max_retries: 0 } });
  const env = {
    ...process.env,
    FIXTURE_BUILD_FAILURE: '1',
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 });

  await assert.rejects(
    run(['start', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--timeout', '1', '--json']),
    (error) => {
      const response = JSON.parse(error.stdout);
      const details = response.error.details;
      assert.equal(response.error.code, 'start-failed');
      assert.equal(details.role, 'api');
      assert.equal(details.maxRetries, 0);
      assert.equal(details.next, 'start');
      assert.equal(details.diagnostic.role, 'api');
      assert.equal(details.diagnostic.kind, 'build-failed');
      assert.match(details.diagnostic.excerpt, /BUILD4166/);
      assert.ok(Buffer.byteLength(details.diagnostic.excerpt, 'utf8') <= 4 * 1024);
      return true;
    },
  );
  const shown = JSON.parse((await run(['show', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(shown.diagnostic.role, 'api');
  assert.equal(shown.diagnostic.kind, 'build-failed');
  assert.match(shown.diagnostic.excerpt, /BUILD4166/);
  assert.ok(Buffer.byteLength(shown.diagnostic.excerpt, 'utf8') <= 2 * 1024);
});

test('CLI adopt JSON includes the startup diagnostic without a log follow-up', async () => {
  const { root, stateDir, worktree } = await makeFixture({ createManager: false, includeFrontend: false, runtime: { max_retries: 0 } });
  const env = {
    ...process.env,
    FIXTURE_BUILD_FAILURE: '1',
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 });
  const apiPort = await allocatePort({ preferred: 6100, min: 6100, max: 6199 });
  const external = await spawnExternalFixture(path.join(worktree, 'backend'), 'api', apiPort);
  await waitForFixture(`http://127.0.0.1:${apiPort}/api/health`, { jsonArray: true });

  await assert.rejects(
    run(['adopt', 'FIXTURE', '--yes', '--timeout', '1', '--state-dir', stateDir, '--config', configOf(root), '--json']),
    (error) => {
      const response = JSON.parse(error.stdout);
      const details = response.error.details;
      assert.equal(response.error.code, 'start-failed');
      assert.equal(details.role, 'api');
      assert.equal(details.diagnostic.role, 'api');
      assert.equal(details.diagnostic.kind, 'build-failed');
      assert.match(details.diagnostic.excerpt, /BUILD4166/);
      assert.ok(Buffer.byteLength(details.diagnostic.excerpt, 'utf8') <= 4 * 1024);
      return true;
    },
  );
  assert.deepEqual(processGroupPids(processGroupId(external.pid) || external.pid), []);
});

test('CLI archives, lists, restores, and removes a ticket record', async () => {
  const { root, stateDir, worktree } = await makeFixture({ createManager: false, includeFrontend: false });
  const env = {
    ...process.env,
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], {
    cwd: path.dirname(cli),
    env,
    timeout: 15_000,
    maxBuffer: 128 * 1024,
  });
  const common = ['--state-dir', stateDir, '--config', configOf(root), '--json'];

  const archived = JSON.parse((await run(['archive', 'FIXTURE', '--yes', ...common])).stdout);
  assert.equal(archived.id, 'FIXTURE');
  assert.equal(archived.archived, true);
  assert.equal(archived.roles.api.state, 'stopped');
  assert.equal(await fs.access(worktree).then(() => true, () => false), true);

  await stopFixtureDaemon(stateDir);
  const listed = JSON.parse((await run(['archived', ...common])).stdout);
  assert.deepEqual(listed.tickets.map((ticket) => ticket.id), ['FIXTURE']);
  assert.equal(listed.tickets[0].archived, true);

  const restored = JSON.parse((await run(['restore', 'FIXTURE', ...common])).stdout);
  assert.equal(restored.id, 'FIXTURE');
  assert.equal(restored.archived, undefined);

  const removed = JSON.parse((await run(['remove', 'FIXTURE', '--yes', ...common])).stdout);
  assert.equal(removed.id, 'FIXTURE');
  assert.equal(removed.removed, true);
  assert.equal(removed.dismissed, true);
  const emptyArchive = JSON.parse((await run(['archived', ...common])).stdout);
  assert.deepEqual(emptyArchive.tickets, []);
  const activeAfterRemove = JSON.parse((await run(['status', ...common])).stdout);
  assert.deepEqual(activeAfterRemove.tickets, []);
  assert.equal(await fs.access(worktree).then(() => true, () => false), true);
});

test('records structured lifecycle events and exposes the runtime log through the CLI', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const env = {
    ...process.env,
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 256 * 1024 });
  const common = ['--state-dir', stateDir, '--config', configOf(root), '--json'];
  await run(['start', 'FIXTURE', '--timeout', '5', ...common]);
  await run(['stop', 'FIXTURE', ...common]);
  await run(['status', 'FIXTURE', ...common]);
  const runtime = JSON.parse((await run(['logs', 'runtime', '--verbose', ...common])).stdout);
  const events = runtime.content.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  assert.ok(events.every((event) => event.schemaVersion === '1' && event.timestamp && event.pid && event.component && event.level && event.event));
  assert.ok(events.some((event) => event.event === 'cli.command.started' && event.command === 'start'));
  assert.ok(events.some((event) => event.event === 'daemon.request.succeeded' && event.command === 'start'));
  assert.ok(events.some((event) => event.event === 'role.spawned' && event.ticket === 'FIXTURE'));
  assert.ok(events.some((event) => event.event === 'ticket.stop.succeeded' && event.ticketInput === 'FIXTURE'));
  assert.equal(events.some((event) => event.command === 'status' && /(?:command|request)\.(?:started|received|succeeded)$/.test(event.event)), false);
  assert.equal(runtime.scope, 'runtime');

  const logger = new RuntimeLogger(stateDir, { component: 'test' });
  await logger.info('test.redaction', { password: 'do-not-write', nested: { token: 'do-not-write-either' }, visible: 'kept' });
  const finalEvent = JSON.parse((await fs.readFile(path.join(stateDir, 'runtime.jsonl'), 'utf8')).trim().split('\n').at(-1));
  assert.equal(finalEvent.password, '[redacted]');
  assert.equal(finalEvent.nested.token, '[redacted]');
  assert.equal(finalEvent.visible, 'kept');

  const boundedLogger = new RuntimeLogger(null, { component: 'retention-test', logFile: path.join(stateDir, 'retention.jsonl'), maxBytes: 2_000, keepBytes: 1_200 });
  for (let index = 0; index < 20; index += 1) await boundedLogger.info('test.retention', { index, payload: 'x'.repeat(240) });
  const retained = (await fs.readFile(path.join(stateDir, 'retention.jsonl'), 'utf8')).trim().split('\n').filter(Boolean);
  assert.ok(retained.length > 0);
  assert.ok(retained.every((line) => JSON.parse(line).schemaVersion === '1'));
  assert.ok(Buffer.byteLength(retained.join('\n') + '\n') <= 1_200);

  const noisyLogger = new RuntimeLogger(stateDir, { component: 'context-test' });
  for (let index = 0; index < 100; index += 1) await noisyLogger.info('test.context-size', { index, payload: 'x'.repeat(500) });
  const compactRuntime = JSON.parse((await run(['logs', 'runtime', ...common])).stdout);
  const verboseRuntime = JSON.parse((await run(['logs', 'runtime', '--verbose', ...common])).stdout);
  assert.ok(Buffer.byteLength(compactRuntime.content) <= 16 * 1024);
  assert.equal(compactRuntime.truncated, true);
  assert.ok(Buffer.byteLength(verboseRuntime.content) > Buffer.byteLength(compactRuntime.content));

  await noisyLogger.info('test.oversized-record', { payload: Array.from({ length: 100 }, () => 'x'.repeat(4_000)) });
  await noisyLogger.info('test.after-oversized-record', { ok: true });
  const boundedOversized = JSON.parse((await run(['logs', 'runtime', '--bytes', '1024', ...common])).stdout);
  assert.ok(Buffer.byteLength(boundedOversized.content) <= 1024);
  assert.ok(boundedOversized.content.split('\n').filter(Boolean).every((line) => JSON.parse(line).schemaVersion === '1'));
});

test('treats a closed stdout pipe as a successful non-following read', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const logger = new RuntimeLogger(stateDir, { component: 'pipe-test' });
  for (let index = 0; index < 400; index += 1) await logger.info('test.pipe-output', { index, payload: 'x'.repeat(3_500) });
  await logger.flush();
  const producer = spawn(process.execPath, [cli, 'logs', 'runtime', '--bytes', '1048576', '--state-dir', stateDir, '--config', configOf(root), '--json'], {
    cwd: path.dirname(cli),
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  producer.stderr.on('data', (chunk) => { stderr += chunk; });
  await once(producer.stdout, 'data');
  producer.stdout.destroy();
  const [code, signal] = await once(producer, 'close');
  assert.equal(code, 0, stderr);
  assert.equal(signal, null);
});

test('logs follow emits only new role output', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false });
  const env = {
    ...process.env,
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 });
  const common = ['--state-dir', stateDir, '--config', configOf(root), '--json'];
  await run(['start', 'FIXTURE', '--timeout', '5', ...common]);
  const roleLog = path.join(stateDir, 'logs', 'FIXTURE', 'api.log');
  await fs.appendFile(roleLog, 'initial fixture output\n');

  const follow = spawn(process.execPath, [cli, 'logs', 'FIXTURE', 'api', '--state-dir', stateDir, '--config', configOf(root), '--json', '--bytes', '1024', '--follow'], {
    cwd: path.dirname(cli),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  follow.stdout.setEncoding('utf8');
  follow.stderr.setEncoding('utf8');
  let output = '';
  let errorOutput = '';
  follow.stdout.on('data', (chunk) => { output += chunk; });
  follow.stderr.on('data', (chunk) => { errorOutput += chunk; });
  const lineCount = () => output.trim().split('\n').filter(Boolean).length;
  const waitForLines = async (count) => {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      if (lineCount() >= count) return;
      await sleep(50);
    }
    throw new Error(`Expected ${count} follow output lines, received ${lineCount()} (pid: ${follow.pid}, exit: ${follow.exitCode}, stderr: ${errorOutput})`);
  };

  try {
    await waitForLines(1);
    const initialLines = lineCount();
    await sleep(1_100);
    assert.equal(lineCount(), initialLines);

    await fs.appendFile(path.join(stateDir, 'logs', 'FIXTURE', 'api.log'), 'follow fixture output\n');
    await waitForLines(initialLines + 1);
    const afterAppendLines = lineCount();
    await sleep(1_100);
    assert.equal(lineCount(), afterAppendLines);

  } finally {
    const closed = once(follow, 'close');
    follow.kill('SIGINT');
    await Promise.race([
      closed,
      sleep(3_000).then(() => {
        follow.kill('SIGKILL');
        return once(follow, 'close');
      }),
    ]);
    try { await run(['stop', 'FIXTURE', ...common]); } catch {}
  }
});

test('CLI adopts verified external services through the daemon handoff', async () => {
  // The API's own startup deadline reaches the client through ping; the frontend keeps the default.
  const { root, stateDir, worktree } = await makeFixture({ createManager: false, services: [{ ...RUNTIME_SERVICES[0], startup_deadline_ms: 7_000 }, RUNTIME_SERVICES[1]] });
  const env = {
    ...process.env,
  };
  const run = (args) => execFileAsync(process.execPath, [cli, ...args], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 });
  const apiPort = await allocatePort({ preferred: 5900, min: 5900, max: 5999 });
  const frontendPort = await allocatePort({ preferred: 3900, min: 3900, max: 3999, reserved: new Set([apiPort]) });
  const apiExternal = await spawnExternalFixture(path.join(worktree, 'backend'), 'api', apiPort);
  const frontendExternal = await spawnExternalFixture(path.join(worktree, 'frontend'), 'frontend', frontendPort);
  await waitForFixture(`http://127.0.0.1:${apiPort}/api/health`, { jsonArray: true });
  await waitForFixture(`http://127.0.0.1:${frontendPort}/`);

  const observedJson = JSON.parse((await run(['status', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(observedJson.tickets[0].roles.api.observedUrl, `http://localhost:${apiPort}`);
  assert.equal(observedJson.tickets[0].roles.api.port, undefined);
  assert.equal(observedJson.tickets[0].roles.api.url, undefined);

  const adopted = JSON.parse((await run(['adopt', 'FIXTURE', '--yes', '--timeout', '5', '--state-dir', stateDir, '--config', configOf(root), '--json'])).stdout);
  assert.equal(adopted.ports.api, apiPort);
  assert.equal(adopted.ports.frontend, frontendPort);
  assert.equal(adopted.roles.api.state, 'ready');
  assert.equal(adopted.roles.frontend.state, 'ready');
  assert.notEqual(adopted.roles.api.process.pid, apiExternal.pid);
  assert.notEqual(adopted.roles.frontend.process.pid, frontendExternal.pid);
  const ping = await requestSocket(path.join(stateDir, 'daemon.sock'), { command: 'ping' }, 5_000);
  assert.deepEqual(ping.result.startupDeadlinesMs, { api: 7_000, frontend: 180_000 });
  await run(['stop', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--json']);
});

test('transient health failure and shared dependency outage leave existing servers running', async () => {
  const { manager, root } = await makeFixture();
  const healthFile = path.join(root, 'unhealthy');
  manager.config.extraEnv.FIXTURE_HEALTH_FILE = healthFile;
  manager.config.unhealthyGraceMs = 300;
  let dependencyUp = true;
  manager.dependencyCheck = async () => ({ok: dependencyUp});
  const started = await manager.startTicket('FIXTURE', {timeoutMs: 5000});
  const api = manager.state.tickets.FIXTURE.roles.api;
  const pid = api.process.pid;
  api.process.startedAtMs = Date.now() - 120000;
  await fs.writeFile(healthFile, '503');
  await manager.withMutation(() => manager.reconcile());
  assert.equal(api.process.pid, pid, 'one failed probe on a mature process must not restart it');
  dependencyUp = false;
  manager.dependencies = null;
  await sleep(350);
  await manager.withMutation(() => manager.reconcile());
  assert.equal(api.process.pid, pid, 'DB outage must not kill the API');
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.api.state, 'dependency-unavailable');
  dependencyUp = true;
  manager.dependencies = null;
  await fs.unlink(healthFile);
  await manager.withMutation(() => manager.reconcile());
  assert.equal(api.process.pid, pid);
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.api.state, 'ready');
  assert.equal(api.restartCount, 0);
  assert.equal(started.ports.api, manager.state.tickets.FIXTURE.ports.api);
});

test('keeps a ready frontend managed when application responses are unhealthy', async () => {
  const { manager, root } = await makeFixture();
  const healthFile = path.join(root, 'frontend-temporarily-busy');
  manager.config.extraEnv.FIXTURE_HEALTH_FILE = healthFile;
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const frontend = manager.state.tickets.FIXTURE.roles.frontend;
  const pid = frontend.process.pid;

  // The fixture returns 503 while this file exists. Lifecycle health is based
  // on the verified process group, listener, and console, not that response.
  await fs.writeFile(healthFile, 'busy');
  await manager.withMutation(() => manager.reconcile());
  assert.equal(frontend.process.pid, pid);
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.frontend.state, 'ready');

  await fs.unlink(healthFile);
  await manager.withMutation(() => manager.reconcile());
  assert.equal(frontend.process.pid, pid);
  await manager.stopTicket('FIXTURE');
  void started;
});

test('repairs a managed role when its current startup log reports a fatal error', async () => {
  const { manager } = await makeFixture();
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  const previousApiPid = started.roles.api.process.pid;
  const previousFrontendPid = started.roles.frontend.process.pid;

  await fs.appendFile(manager.state.tickets.FIXTURE.roles.api.process.logFile, 'Unhandled exception occurred | Method: GET | Path: /api/users/info\n');
  const requestError = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  assert.equal(requestError.roles.api.process.pid, previousApiPid);
  assert.equal(requestError.roles.frontend.process.pid, previousFrontendPid);

  await fs.appendFile(manager.state.tickets.FIXTURE.roles.frontend.process.logFile, 'FIXTURE_FATAL: route compiler failed\n');
  const repaired = await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });

  assert.equal(repaired.roles.api.state, 'ready');
  assert.equal(repaired.roles.frontend.state, 'ready');
  assert.equal(repaired.roles.api.process.pid, previousApiPid);
  assert.notEqual(repaired.roles.frontend.process.pid, previousFrontendPid);
  await manager.stopTicket('FIXTURE');
});

test('persistent unhealthy startup exhausts retries and stops relaunching', async () => {
  const { manager } = await makeFixture({ maxRetries: 1, extraEnv: { FIXTURE_CONSOLE_FAILURE: '1' } });
  manager.config.startupDeadlineMs = 150;
  await assert.rejects(manager.startTicket('FIXTURE', {timeoutMs: 250}), error => error.code === 'start-failed');
  const api = manager.state.tickets.FIXTURE.roles.api;
  for (let i=0; i<12 && api.retryCount<=1; i++) {
    await sleep(100);
    await manager.withMutation(() => manager.reconcile());
  }
  assert.equal(api.retryCount, 2, JSON.stringify(api));
  assert.equal(api.restartCount, 1);
  assert.equal(api.nextRetryAt, null);
  assert.equal(api.process, null);
  assert.equal(manager.serializeRecord(manager.state.tickets.FIXTURE).roles.api.state, 'failed');
  await sleep(250);
  await manager.withMutation(() => manager.reconcile());
  assert.equal(api.restartCount, 1);
  assert.equal(api.process, null);
});

test('follows a scheduled startup retry until a transient failure recovers', async () => {
  const { manager, root } = await makeFixture({ includeFrontend: false, maxRetries: 1 });
  const failureMarker = path.join(root, 'transient-startup-failure');
  await fs.writeFile(failureMarker, 'crash once');
  manager.config.extraEnv.FIXTURE_CRASH_ONCE_FILE = failureMarker;
  const started = await manager.startTicket('FIXTURE', { timeoutMs: 2_000 });
  assert.equal(started.roles.api.state, 'ready');
  assert.equal(started.roles.api.process !== null, true);
  assert.equal(started.roles.api.retryCount, 1);
  await manager.stopTicket('FIXTURE');
});

test('stop during startup cancels the pending request and never starts frontend', async () => {
  const { manager } = await makeFixture({extraEnv: {FIXTURE_READY_DELAY_MS:'2000'}});
  const pending = manager.startTicket('FIXTURE', {timeoutMs:5000});
  const rejection = assert.rejects(pending, error => error.code === 'start-cancelled');
  await sleep(300);
  await manager.stopTicket('FIXTURE');
  await rejection;
  await manager.withMutation(() => manager.reconcile());
  const record = manager.state.tickets.FIXTURE;
  assert.equal(record.roles.api.desired,'stopped');
  assert.equal(record.roles.frontend.desired,'stopped');
  assert.equal(record.roles.frontend.process,null);
});

test('start reports an API launched from an older backend HEAD', async () => {
  const { root, stateDir, worktree } = await makeFixture({ createManager: false, includeFrontend: false });
  const backend = path.join(worktree, 'backend');
  const git = (...args) => execFileAsync('git', ['-C', backend, '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', ...args]);
  await git('init', '-q');
  await git('commit', '-q', '--allow-empty', '-m', 'launched');
  const env = {
    ...process.env,
  };
  const start = async () => JSON.parse((await execFileAsync(process.execPath, [cli, 'start', 'FIXTURE', '--state-dir', stateDir, '--config', configOf(root), '--timeout', '5', '--json'], { cwd: path.dirname(cli), env, timeout: 15_000, maxBuffer: 128 * 1024 })).stdout);

  assert.equal((await start()).roles.api.sourceChanged, undefined);

  await git('commit', '-q', '--allow-empty', '-m', 'later');
  const { stdout } = await git('rev-parse', 'HEAD');
  const reused = await start();
  assert.equal(reused.ready, true);
  assert.equal(reused.roles.api.sourceChanged.currentHead, stdout.trim());
  assert.notEqual(reused.roles.api.sourceChanged.launchedHead, stdout.trim());
  assert.equal(reused.roles.api.sourceChanged.next, 'restart');
});

test('reports a source change for each rebuild service from its own repository', async () => {
  const { manager, worktree } = await makeFixture({ extraRepos: ['tools'], services: [...RUNTIME_SERVICES, { ...FIXTURE_TOOL, rebuild: true }] });
  const commit = async (name, message) => {
    const git = (...args) => execFileAsync('git', ['-C', path.join(worktree, name), '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', ...args]);
    if (message === 'launched') await git('init', '-q');
    await git('commit', '-q', '--allow-empty', '-m', message);
  };
  for (const name of ['backend', 'frontend', 'tools']) await commit(name, 'launched');
  await manager.startTicket('FIXTURE', { timeoutMs: 5_000 });
  await commit('tools', 'later');
  await commit('frontend', 'later');
  // No docker on the PATH, so doctor reaches no real container.
  manager.state.environmentPath = path.dirname(process.execPath);

  const { ticket } = await manager.show('FIXTURE');
  assert.equal(ticket.roles.tool.sourceChanged.next, 'restart');
  assert.equal(ticket.roles.api.sourceChanged, undefined);
  // The frontend has no rebuild, so it records no launch HEAD.
  assert.equal(ticket.roles.frontend.sourceChanged, undefined);
  assert.equal(manager.state.tickets.FIXTURE.roles.frontend.process.sourceHead, undefined);
  const heads = (await manager.doctor('FIXTURE')).checks.filter((check) => check.name.endsWith(' HEAD'));
  assert.deepEqual(heads.map((check) => [check.name, check.ok]), [['api runs the current backend HEAD', true], ['tool runs the current tools HEAD', false]]);
});

test('CLI reports every configured service and takes a port option for each name or alias', async () => {
  const { root, stateDir } = await makeFixture({ createManager: false, extraRepos: ['tools'], services: [...RUNTIME_SERVICES, FIXTURE_TOOL] });
  const run = async (...args) => {
    try {
      return { code: 0, json: JSON.parse((await execFileAsync(process.execPath, [cli, ...args, '--state-dir', stateDir, '--config', configOf(root), '--json'], { cwd: path.dirname(cli), timeout: 30_000, maxBuffer: 256 * 1024 })).stdout) };
    } catch (error) {
      return { code: error.code, json: JSON.parse(error.stdout) };
    }
  };
  const toolPort = await allocatePort({ preferred: 7380, min: 7380, max: 7399 });
  const frontendPort = await allocatePort({ preferred: 4380, min: 4380, max: 4399 });
  const started = await run('start', 'FIXTURE', '--tool-port', String(toolPort), '--fe-port', String(frontendPort), '--timeout', '10');
  assert.equal(started.code, 0);
  assert.equal(started.json.ready, true);
  assert.deepEqual(Object.keys(started.json.roles), ['api', 'frontend', 'tool']);
  assert.equal(started.json.ports.tool, toolPort);
  assert.equal(started.json.ports.frontend, frontendPort);

  // logs without a service reads the first service in start order.
  assert.equal((await run('logs', 'FIXTURE')).json.role, 'api');

  // A stopped third service makes the ticket not ready.
  assert.equal((await run('stop', 'FIXTURE', 'tool')).code, 0);
  const status = await run('status', 'FIXTURE');
  assert.equal(status.json.tickets[0].roles.tool.state, 'stopped');
  assert.equal(status.json.tickets[0].ready, false);

  const unknown = await run('start', 'FIXTURE', '--nope-port', '7000');
  // A mistyped service name stays a usage error.
  assert.equal(unknown.code, 2);
  assert.equal(unknown.json.error.code, 'invalid-role');
  const twice = await run('start', 'FIXTURE', '--fe-port', '4390', '--frontend-port', '4391');
  assert.equal(twice.json.error.code, 'invalid-port');
});

test('doctor checks each service repository and command, and the prepare commands of the ticket repositories', async () => {
  const { manager, root } = await makeFixture({
    includeFrontend: false,
    extraRepos: ['notes'],
    prepare: { backend: { commands: ['tool-on-path'], steps: [['true']] }, frontend: { commands: ['frontend-only'], steps: [['true']] } },
    services: [{ ...RUNTIME_SERVICES[0], run: ['./bin/missing-launcher'] }, RUNTIME_SERVICES[1]],
  });
  // A PATH with one prepare command and no docker, so no check reaches real containers.
  const bin = path.join(root, 'bin');
  await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'tool-on-path'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  manager.state.environmentPath = bin;
  const notes = path.join(root, 'workspace', 'NOTES');
  await fs.mkdir(path.join(notes, 'notes'), { recursive: true });
  await fs.writeFile(path.join(notes, '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'NOTES', title: 'Notes', folder: notes, repos: [{ name: 'notes', target: 'notes' }] }));

  const checks = Object.fromEntries((await manager.doctor('FIXTURE')).checks.map((check) => [check.name, check]));
  assert.deepEqual(Object.keys(checks).slice(0, 4), ['workspace metadata', 'backend worktree', 'api command', 'frontend worktree']);
  assert.equal(checks['api command'].ok, false);
  assert.equal(checks['api command'].path, path.join(root, 'workspace', 'bin', 'missing-launcher'));
  assert.equal(checks['frontend worktree'].skipped, true);
  assert.equal(checks['frontend command'], undefined);
  // On the PATH is enough; a failing --version is only a detail.
  assert.equal(checks['tool-on-path dependency'].available, true);
  assert.equal(checks['frontend-only dependency'], undefined);

  // A ticket that runs no service is not healthy, even with no failed check.
  const empty = await manager.doctor('NOTES');
  assert.deepEqual(empty.checks.filter((check) => !check.skipped && check.ok === false), []);
  assert.equal(empty.ok, false);
});

test('a config without dependencies is always ready and has no container command', async () => {
  const { manager } = await makeFixture();
  manager.dependencyCheck = undefined;
  const dependencies = await manager.checkDependencies(true);
  assert.equal(dependencies.ok, true);
  assert.equal((await manager.status()).dependencies, null);
  await assert.rejects(manager.runDependencies('start'), { code: 'no-containers' });
  // The doctor adds no container checks, so a missing docker is not a failure.
  manager.state.environmentPath = path.dirname(process.execPath);
  const names = (await manager.doctor('FIXTURE')).checks.map((check) => check.name);
  assert.equal(names.some((name) => /container|docker/.test(name)), false);
});

test('checks each declared dependency port over TCP', async () => {
  const listening = http.createServer();
  await new Promise((resolve) => listening.listen(0, '127.0.0.1', resolve));
  const closed = await new Promise((resolve) => { const server = http.createServer(); server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); }); });
  try {
    const { manager } = await makeFixture({ dependencies: [{ name: 'store', label: 'Store', port: listening.address().port }, { name: 'cache', port: closed }] });
    manager.dependencyCheck = undefined;
    const dependencies = await manager.checkDependencies(true);
    assert.deepEqual([dependencies.store, dependencies.cache], [
      { name: 'Store', host: 'localhost', port: listening.address().port, reachable: true },
      { name: 'cache', host: 'localhost', port: closed, reachable: false },
    ]);
    assert.equal(dependencies.ok, false);
    assert.equal((await manager.status()).dependencies.cache.reachable, false);
  } finally {
    await new Promise((resolve) => listening.close(resolve));
  }
});

test('doctor runs the checks of each dependency container through the container command', async () => {
  const { manager, root } = await makeFixture({
    install: { container_command: './bin/containers' },
    dependencies: [
      { name: 'store', label: 'Store', port: 1, container: 'fixture-store', checks: [
        { name: 'Store responds', exec: ['ping'], match: 'pong' },
        { name: 'Store headroom', exec: ['usage'], match: ' ok$' },
      ] },
      { name: 'queue', port: 2 },
      { name: 'cache', label: 'Cache', port: 3, container: 'fixture-cache', checks: [{ name: 'Cache responds', exec: ['ping'], match: 'PONG' }] },
    ],
  });
  // A fake container command: inspect reports running, ping answers, and usage reports a full store.
  await fs.mkdir(path.join(root, 'workspace', 'bin'));
  await fs.writeFile(path.join(root, 'workspace', 'bin', 'containers'), '#!/bin/sh\ncase "$*" in\n*State.Running*) echo true ;;\n*fixture-store\\ usage*) echo "9/10 full" ;;\n*ping*) echo pong ;;\nesac\n', { mode: 0o755 });

  const checks = (await manager.doctor('FIXTURE')).checks.filter((check) => /Store|Cache|containers/.test(check.name));
  assert.deepEqual(checks.map((check) => [check.name, check.ok ?? check.available]), [
    [`${path.join(root, 'workspace', 'bin', 'containers')} dependency`, true],
    ['Store container exists and is running', true],
    ['Store responds', true],
    ['Store headroom', false],
    ['Cache container exists and is running', true],
    ['Cache responds', true],
  ]);
  assert.equal(checks.find((check) => check.name === 'Store headroom').detail, '9/10 full');
});
