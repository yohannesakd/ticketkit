import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { allocatePort } from '../src/process-utils.mjs';
import { runtimeTempRoot } from '../src/common.mjs';
import { requestSocket } from '../src/client.mjs';
import { RuntimeLogger } from '../src/logger.mjs';
import { writeWorkspace } from './workspace-fixture.mjs';

const runtimeRoot = path.resolve(new URL('..', import.meta.url).pathname);
const cli = path.join(runtimeRoot, 'bin', 'ticketkit');
const fixture = path.join(runtimeRoot, 'fixtures', 'fixture-server.mjs');
const demos = [];
const externalChildren = [];

// Role temp paths must stay short, so the demo's configured temp root sits in /tmp, not in its own folder.
function tempBaseFor(root) {
  return path.join(process.platform === 'darwin' ? '/tmp' : os.tmpdir(), `tk-${path.basename(root)}`);
}

function tempRootFor(demo) {
  return runtimeTempRoot(tempBaseFor(demo.root), demo.stateDir);
}

async function createDemo(id, { extraEnv = {}, includeFrontend = true } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aceticket-pty-'));
  const { configFile, root: workspaceRoot } = writeWorkspace(path.join(root, 'workspace'), { install: { temp_root: tempBaseFor(root) } });
  const worktree = path.join(workspaceRoot, id);
  const backend = path.join(worktree, 'backend');
  const frontend = path.join(worktree, 'frontend');
  await fs.mkdir(backend, { recursive: true });
  if (includeFrontend) {
    await fs.mkdir(frontend, { recursive: true });
    await fs.writeFile(path.join(frontend, 'package.json'), '{"scripts":{"dev":"fixture"}}\n');
  }
  const repos = [{ name: 'backend', target: 'backend' }];
  if (includeFrontend) repos.push({ name: 'frontend', target: 'frontend' });
  await fs.writeFile(path.join(worktree, '.ticket-workspace.json'), JSON.stringify({
    ticket_id: id,
    title: `PTY ${id}`,
    folder: worktree,
    repos,
  }));
  const stateDir = path.join(root, 'state');
  const env = {
    ...process.env,
    ACELAB_RUNTIME_API_LAUNCHER: process.execPath,
    ACELAB_RUNTIME_API_ARGS_JSON: JSON.stringify([fixture, 'api']),
    ACELAB_RUNTIME_FRONTEND_COMMAND: process.execPath,
    ACELAB_RUNTIME_FRONTEND_ARGS_JSON: JSON.stringify([fixture, 'frontend']),
    ...extraEnv,
  };
  const demo = { id, root, configFile, worktree, stateDir, env, disposed: false };
  demos.push(demo);
  return demo;
}

function runCli(demo, args, { env = demo.env, timeout = 30_000 } = {}) {
  const result = spawnSync(process.execPath, [cli, ...args, '--state-dir', demo.stateDir, '--config', demo.configFile], {
    cwd: runtimeRoot,
    env,
    encoding: 'utf8',
    timeout,
    maxBuffer: 256 * 1024,
  });
  return {
    ...result,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function runCliInherit(demo, args, { env = demo.env, timeout = 30_000 } = {}) {
  return spawnSync(process.execPath, [cli, ...args, '--state-dir', demo.stateDir, '--config', demo.configFile], {
    cwd: runtimeRoot,
    env,
    stdio: 'inherit',
    timeout,
  });
}

function runCliAsync(demo, args, { env = demo.env, timeout = 30_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args, '--state-dir', demo.stateDir, '--config', demo.configFile], {
      cwd: runtimeRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeout);
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ status: timedOut ? null : code, signal, stdout, stderr, timedOut });
    });
  });
}

function jsonOutput(result) {
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  return JSON.parse(result.stdout);
}

function jsonError(result) {
  assert.notEqual(result.status, 0, 'expected the CLI command to fail');
  return JSON.parse(result.stdout).error;
}

async function waitFor(url, { status = null, jsonArray = false, timeoutMs = 12_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(500) }).then(async (response) => ({
      status: response.status,
      body: jsonArray ? await response.json() : null,
    })).catch((error) => ({ error: error.message }));
    const statusOk = status === null ? Number.isInteger(last.status) : last.status === status;
    const bodyOk = !jsonArray || Array.isArray(last.body);
    if (statusOk && bodyOk) return last;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}: ${JSON.stringify(last)}`);
}

async function assertApiOrigin(apiUrl, frontendPort) {
  const allowed = await fetch(`${apiUrl}/api/configuration-settings`, {
    headers: { Origin: `http://localhost:${frontendPort}` },
  });
  assert.equal(allowed.status, 200);
  const denied = await fetch(`${apiUrl}/api/configuration-settings`, {
    headers: { Origin: `http://localhost:${frontendPort + 1}` },
  });
  assert.equal(denied.status, 403);
}

async function spawnExternal(demo, role, port) {
  const child = spawn(process.execPath, [fixture, role], {
    cwd: path.join(demo.worktree, role === 'api' ? 'backend' : 'frontend'),
    env: {
      ...process.env,
      ...(role === 'api' ? { ASPNETCORE_URLS: `http://127.0.0.1:${port}` } : { PORT: String(port) }),
    },
    detached: true,
    stdio: 'ignore',
  });
  await once(child, 'spawn');
  child.unref();
  externalChildren.push(child);
  return child;
}

async function stopProcess(child) {
  if (!child?.pid || child.pid === process.pid) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch {}
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try { process.kill(child.pid, 0); } catch { return; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try { process.kill(-child.pid, 'SIGKILL'); } catch {}
}

async function stopDaemon(demo, signal = 'SIGTERM') {
  let daemon;
  try { daemon = JSON.parse(await fs.readFile(path.join(demo.stateDir, 'daemon.json'), 'utf8')); } catch { return; }
  assert.equal(daemon.configFile, demo.configFile, 'refusing to stop a daemon for another workspace');
  const matchesExpectedDaemon = () => {
    const result = spawnSync('ps', ['-p', String(daemon.pid), '-o', 'command=', '-ww'], { encoding: 'utf8' });
    const command = result.status === 0 ? result.stdout : '';
    return command.includes(`${cli} daemon`)
      && command.includes(demo.stateDir)
      && command.includes(demo.configFile);
  };
  if (!matchesExpectedDaemon()) return;
  try { process.kill(daemon.pid, signal); } catch {}
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (!matchesExpectedDaemon()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (signal !== 'SIGKILL' && matchesExpectedDaemon()) {
    process.kill(daemon.pid, 'SIGKILL');
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!matchesExpectedDaemon()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.equal(matchesExpectedDaemon(), false, `daemon ${daemon.pid} did not exit during fixture cleanup`);
}

async function dispose(demo) {
  if (demo.disposed) return;
  demo.disposed = true;
  try { runCli(demo, ['stop', demo.id, '--json'], { timeout: 20_000 }); } catch {}
  await stopDaemon(demo);
  await fs.rm(demo.root, { recursive: true, force: true });
  await fs.rm(tempBaseFor(demo.root), { recursive: true, force: true });
}

async function scenarioReadyAndLifecycle() {
  const demo = await createDemo('PTY-READY', { extraEnv: { FIXTURE_FRONTEND_REDIRECT: '1' } });
  const buildModeFile = path.join(demo.root, 'fixture-build-mode.json');
  demo.env.FIXTURE_ENV_FILE = buildModeFile;
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  assert.equal(started.ready, true);
  assert.equal(started.roles.api.state, 'ready');
  assert.equal(started.roles.frontend.state, 'ready');
  assert.ok(started.urls.api && started.urls.frontend);
  assert.ok(JSON.stringify(started).length < 8_000, 'compact startup handoff is too large');
  await waitFor(`${started.urls.api}/api/configuration-settings`, { status: 200, jsonArray: true });
  await waitFor(started.urls.frontend, { status: 302 });
  const immediateStatus = jsonOutput(runCli(demo, ['status', demo.id, '--json']));
  if (immediateStatus.tickets[0].roles.api.state !== 'ready' || immediateStatus.tickets[0].roles.frontend.state !== 'ready') {
    const detail = runCli(demo, ['show', demo.id, '--json', '--verbose']);
    console.error(`[PTY DEBUG] immediate status=${JSON.stringify(immediateStatus)}\n[PTY DEBUG] show=${detail.stdout}`);
  }
  assert.equal(immediateStatus.tickets[0].roles.api.state, 'ready', JSON.stringify(immediateStatus));
  assert.equal(immediateStatus.tickets[0].roles.frontend.state, 'ready', JSON.stringify(immediateStatus));
  assert.equal(JSON.parse(await fs.readFile(buildModeFile, 'utf8')).ACELAB_RUNTIME_API_BUILD_MODE, 'warm');

  console.log('\n[PTY] human status view for a live managed ticket:');
  assert.equal(runCliInherit(demo, ['status', demo.id]).status, 0);

  const restarted = jsonOutput(runCli(demo, ['restart', demo.id, 'frontend', '--timeout', '5', '--json']));
  assert.equal(restarted.ready, true);
  assert.equal(restarted.roles.frontend.state, 'ready');
  await waitFor(started.urls.frontend, { status: 302 });
  const warmRestart = jsonOutput(runCli(demo, ['restart', demo.id, '--timeout', '5', '--json']));
  assert.equal(warmRestart.ready, true);
  assert.equal(JSON.parse(await fs.readFile(buildModeFile, 'utf8')).ACELAB_RUNTIME_API_BUILD_MODE, 'warm');
  const rebuilt = jsonOutput(runCli(demo, ['restart', demo.id, '--rebuild', '--timeout', '5', '--json']));
  assert.equal(rebuilt.ready, true);
  assert.equal(JSON.parse(await fs.readFile(buildModeFile, 'utf8')).ACELAB_RUNTIME_API_BUILD_MODE, 'build');
  assert.equal(runCli(demo, ['stop', demo.id, '--json']).status, 0);
  await assert.rejects(fs.stat(tempRootFor(demo)), { code: 'ENOENT' });
  await dispose(demo);
  console.log('[PASS] start, redirect readiness, human output, restart, stop, artifact cleanup');
}

async function scenarioConcurrentReadsAndPipe() {
  const demo = await createDemo('PTY-READS');
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  const startedAt = Date.now();
  const results = await Promise.all(Array.from({ length: 16 }, () => runCliAsync(demo, ['status', demo.id, '--json'])));
  const elapsedMs = Date.now() - startedAt;
  assert.ok(results.every((result) => result.status === 0), results.map((result) => result.stderr).join('\n'));
  assert.ok(results.every((result) => JSON.parse(result.stdout).tickets.length === 1));
  assert.ok(results.every((result) => result.stdout.length < 8_000));

  const logger = new RuntimeLogger(demo.stateDir, { component: 'pty-noise' });
  for (let index = 0; index < 450; index += 1) await logger.info('pty.output', { index, payload: 'x'.repeat(3_500) });
  await logger.flush();
  const piped = spawn(process.execPath, [cli, 'logs', 'runtime', '--bytes', '1048576', '--json', '--state-dir', demo.stateDir, '--config', demo.configFile], {
    cwd: runtimeRoot,
    env: demo.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let pipeError = '';
  piped.stderr.on('data', (chunk) => { pipeError += chunk; });
  await once(piped.stdout, 'data');
  piped.stdout.destroy();
  const [pipeCode, pipeSignal] = await once(piped, 'close');
  assert.equal(pipeCode, 0, pipeError);
  assert.equal(pipeSignal, null);
  await dispose(demo);
  console.log(`[PASS] 16 concurrent cached reads in ${elapsedMs}ms; large log pipe exits 0`);
}

async function scenarioFullAdoption() {
  const demo = await createDemo('PTY-ADOPT');
  const apiPort = await allocatePort({ preferred: 5800, min: 5800, max: 5899 });
  const frontendPort = await allocatePort({ preferred: 3800, min: 3800, max: 3899, reserved: new Set([apiPort]) });
  const apiExternal = await spawnExternal(demo, 'api', apiPort);
  const frontendExternal = await spawnExternal(demo, 'frontend', frontendPort);
  await waitFor(`http://127.0.0.1:${apiPort}/api/configuration-settings`, { status: 200, jsonArray: true });
  await waitFor(`http://127.0.0.1:${frontendPort}/`, { status: 200 });
  const observed = jsonOutput(runCli(demo, ['status', demo.id, '--json']));
  assert.equal(observed.tickets[0].roles.api.state, 'unmanaged');
  assert.equal(observed.tickets[0].roles.frontend.state, 'unmanaged');
  const adopted = jsonOutput(runCli(demo, ['adopt', demo.id, '--yes', '--timeout', '5', '--json']));
  assert.equal(adopted.ready, true);
  assert.equal(adopted.ports.api, apiPort);
  assert.equal(adopted.ports.frontend, frontendPort);
  assert.equal(adopted.unmanaged?.length || 0, 0);
  assert.notEqual(adopted.roles.api.process.pid, apiExternal.pid);
  assert.notEqual(adopted.roles.frontend.process.pid, frontendExternal.pid);
  await assertApiOrigin(adopted.urls.api, frontendPort);
  await dispose(demo);
  console.log('[PASS] exact external API/frontend process-group adoption preserves ports');
}

async function scenarioPartialAdoption() {
  const demo = await createDemo('PTY-PARTIAL');
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  const apiPid = started.roles.api.process.pid;
  await runCli(demo, ['stop', demo.id, 'frontend', '--json']);
  const frontendPort = started.ports.frontend;
  const external = await spawnExternal(demo, 'frontend', frontendPort);
  await waitFor(`http://127.0.0.1:${frontendPort}/`, { status: 200 });
  const adopted = jsonOutput(runCli(demo, ['adopt', demo.id, '--yes', '--timeout', '5', '--json']));
  assert.equal(adopted.ready, true);
  assert.equal(adopted.ports.api, started.ports.api);
  assert.equal(adopted.roles.api.process.pid, apiPid);
  assert.notEqual(adopted.roles.frontend.process.pid, external.pid);
  await assertApiOrigin(adopted.urls.api, frontendPort);
  await dispose(demo);
  console.log('[PASS] external frontend adoption preserves manager-owned API');
}

async function scenarioPartialAdoptionRelocation() {
  const demo = await createDemo('PTY-PARTIAL-MISMATCH');
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  await runCli(demo, ['stop', demo.id, 'frontend', '--json']);
  const frontendPort = await allocatePort({ preferred: 3950, min: 3950, max: 3999, reserved: new Set([started.ports.api]) });
  const external = await spawnExternal(demo, 'frontend', frontendPort);
  await waitFor(`http://127.0.0.1:${frontendPort}/`, { status: 200 });
  const adopted = jsonOutput(runCli(demo, ['adopt', demo.id, '--yes', '--timeout', '5', '--json']));
  assert.equal(adopted.ready, true);
  assert.equal(adopted.ports.frontend, started.ports.frontend);
  assert.notEqual(adopted.roles.frontend.process.pid, external.pid);
  await assertApiOrigin(adopted.urls.api, started.ports.frontend);
  await dispose(demo);
  console.log('[PASS] mismatched partial adoption is rehomed onto the API origin');
}

async function scenarioPortConflictRecovery() {
  const demo = await createDemo('PTY-CONFLICT');
  const provisioned = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  const port = provisioned.ports.api;
  assert.equal(runCli(demo, ['stop', demo.id, '--json']).status, 0);
  const blocker = http.createServer((_request, response) => response.end('blocker'));
  await new Promise((resolve) => blocker.listen(port, '127.0.0.1', resolve));
  const failed = runCli(demo, ['start', demo.id, '--timeout', '1', '--json']);
  assert.equal(jsonError(failed).code, 'port-conflict');
  await waitFor(`http://127.0.0.1:${port}/`, { status: 200 });
  await new Promise((resolve) => blocker.close(resolve));
  await waitFor(`http://127.0.0.1:${port}/api/configuration-settings`, { status: 200, jsonArray: true });
  let status;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    status = jsonOutput(runCli(demo, ['status', demo.id, '--json']));
    if (status.tickets[0].roles.api.state === 'ready') break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert.equal(status.tickets[0].roles.api.state, 'ready');
  await dispose(demo);
  console.log('[PASS] foreign port is never killed; manager recovers after it clears');
}

async function scenarioFailures() {
  const cases = [
    { id: 'PTY-MSBUILD', env: { FIXTURE_MSBUILD_FAILURE: '1', ACELAB_RUNTIME_MAX_RETRIES: '0' }, code: 'start-failed', detail: /MSB4166/ },
    { id: 'PTY-CONSOLE', env: { FIXTURE_CONSOLE_FAILURE: '1', ACELAB_RUNTIME_MAX_RETRIES: '0', ACELAB_RUNTIME_STARTUP_POLL_INTERVAL_MS: '100' }, code: 'start-failed', detail: /ACELAB_RUNTIME_FATAL/ },
  ];
  for (const item of cases) {
    const demo = await createDemo(item.id, { extraEnv: item.env });
    const error = jsonError(runCli(demo, ['start', demo.id, '--timeout', '1', '--json'], { timeout: 15_000 }));
    assert.equal(error.code, item.code);
    assert.equal(error.details.role, 'api');
    if (item.detail) assert.match(error.details.diagnostic.excerpt, item.detail);
    await dispose(demo);
    console.log(`[PASS] ${item.id.toLowerCase()} failure is bounded and self-diagnosing`);
  }

  const demo = await createDemo('PTY-NETWORK');
  const healthFile = path.join(demo.root, 'api-unhealthy');
  demo.env.FIXTURE_HEALTH_FILE = healthFile;
  demo.env.ACELAB_RUNTIME_MAX_RETRIES = '0';
  demo.env.ACELAB_RUNTIME_STARTUP_POLL_INTERVAL_MS = '100';
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '1', '--json'], { timeout: 15_000 }));
  assert.equal(started.ready, true);
  await fs.writeFile(healthFile, '503');
  const response = await waitFor(`${started.urls.api}/api/configuration-settings`, { status: 503 });
  assert.equal(response.status, 503);
  await dispose(demo);
  console.log('[PASS] post-start application HTTP failures do not restart a managed role');
}

async function scenarioDaemonEarlySocket() {
  const demo = await createDemo('PTY-SLOW-BOOT');
  const wrapperDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aceticket-pty-tools-'));
  let pingMs = null;
  try {
    const lsof = spawnSync('/usr/bin/which', ['lsof'], { encoding: 'utf8' }).stdout.trim() || '/usr/sbin/lsof';
    const wrapper = (target) => `#!/bin/sh\n/bin/sleep 0.5\nexec ${target} "$@"\n`;
    await fs.writeFile(path.join(wrapperDir, 'ps'), wrapper('/bin/ps'), { mode: 0o755 });
    await fs.writeFile(path.join(wrapperDir, 'lsof'), wrapper(lsof), { mode: 0o755 });
    const env = { ...demo.env, PATH: `${wrapperDir}:${process.env.PATH}` };
    const statusPromise = runCliAsync(demo, ['status', demo.id, '--json'], { env, timeout: 30_000 });
    let daemon = null;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      daemon = await fs.readFile(path.join(demo.stateDir, 'daemon.json'), 'utf8').then(JSON.parse).catch(() => null);
      if (daemon && fsSync.existsSync(path.join(demo.stateDir, 'daemon.sock'))) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(daemon, 'slow daemon did not publish its socket metadata');
    const pingStarted = Date.now();
    const ping = await requestSocket(path.join(demo.stateDir, 'daemon.sock'), { command: 'ping' }, 1_000);
    pingMs = Date.now() - pingStarted;
    assert.equal(ping.result.ok, true);
    assert.equal(ping.result.initializing, true);
    assert.ok(pingMs < 1_000, `early ping took ${pingMs}ms`);
    const status = await statusPromise;
    assert.equal(status.status, 0, `${status.stderr}\n${status.stdout}`);
    assert.equal(JSON.parse(status.stdout).tickets[0].id, demo.id);
  } finally {
    await fs.rm(wrapperDir, { recursive: true, force: true });
    await dispose(demo);
  }
  console.log(`[PASS] daemon ping answered in ${pingMs}ms while slow initial inspection continued`);
}

async function scenarioDaemonRestart() {
  const demo = await createDemo('PTY-RESTART');
  const started = jsonOutput(runCli(demo, ['start', demo.id, '--timeout', '5', '--json']));
  const startedApiPid = started.roles.api.process.pid;
  const startedFrontendPid = started.roles.frontend.process.pid;
  const daemon = JSON.parse(await fs.readFile(path.join(demo.stateDir, 'daemon.json'), 'utf8'));
  process.kill(daemon.pid, 'SIGKILL');
  await new Promise((resolve) => setTimeout(resolve, 400));
  const recovered = jsonOutput(runCli(demo, ['status', demo.id, '--json']));
  assert.equal(recovered.tickets[0].roles.api.state, 'ready');
  assert.equal(recovered.tickets[0].roles.frontend.state, 'ready');
  assert.equal(recovered.tickets[0].roles.api.process.pid, startedApiPid, 'daemon restart must reuse the surviving API wrapper');
  assert.equal(recovered.tickets[0].roles.frontend.process.pid, startedFrontendPid, 'daemon restart must reuse the surviving frontend wrapper');
  assert.equal(recovered.tickets[0].ports.api, started.ports.api);
  await dispose(demo);
  console.log('[PASS] daemon restart reuses verified surviving service groups');
}

async function scenarioStateAndPrune() {
  const corrupt = await createDemo('PTY-CORRUPT');
  await fs.mkdir(corrupt.stateDir, { recursive: true });
  await fs.writeFile(path.join(corrupt.stateDir, 'state.json'), '{broken');
  const status = jsonOutput(runCli(corrupt, ['status', '--json']));
  assert.equal(status.tickets[0].id, corrupt.id);
  const stateFiles = await fs.readdir(corrupt.stateDir);
  assert.ok(stateFiles.some((file) => file.startsWith('state.json.corrupt-')));
  await dispose(corrupt);
  console.log('[PASS] corrupt state is quarantined and the daemon continues');

  const prune = await createDemo('PTY-PRUNE');
  jsonOutput(runCli(prune, ['status', '--json']));
  await fs.rm(prune.worktree, { recursive: true, force: true });
  const preview = jsonOutput(runCli(prune, ['prune', '--json']));
  assert.equal(preview.dryRun, true);
  assert.deepEqual(preview.candidates.map((item) => item.id), [prune.id]);
  const removed = jsonOutput(runCli(prune, ['prune', '--yes', '--json']));
  assert.deepEqual(removed.removed.map((item) => item.id), [prune.id]);
  await dispose(prune);
  console.log('[PASS] prune previews and removes only the inactive missing-worktree record');

  const active = await createDemo('PTY-PRUNE-ACTIVE');
  jsonOutput(runCli(active, ['start', active.id, '--timeout', '5', '--json']));
  await fs.rm(active.worktree, { recursive: true, force: true });
  const activePreview = jsonOutput(runCli(active, ['prune', active.id, '--json']));
  assert.deepEqual(activePreview.candidates, [], 'prune must protect a live record even when its worktree disappeared');
  const activeRemoved = jsonOutput(runCli(active, ['prune', active.id, '--yes', '--json']));
  assert.deepEqual(activeRemoved.removed, []);
  await dispose(active);
  console.log('[PASS] prune protects an active process group with a missing worktree');
}

async function main() {
  console.log('[PTY] aceticket acceptance run: disposable demo worktrees, real child processes, HTTP listeners, Unix-socket daemon');
  try {
    const only = process.env.ACELAB_PTY_ONLY;
    const scenarios = {
      ready: scenarioReadyAndLifecycle,
      reads: scenarioConcurrentReadsAndPipe,
      adoption: scenarioFullAdoption,
      partial: scenarioPartialAdoption,
      partialRelocation: scenarioPartialAdoptionRelocation,
      conflict: scenarioPortConflictRecovery,
      failures: scenarioFailures,
      daemon: scenarioDaemonEarlySocket,
      restart: scenarioDaemonRestart,
      state: scenarioStateAndPrune,
    };
    if (only) {
      assert.ok(scenarios[only], `unknown ACELAB_PTY_ONLY scenario: ${only}`);
      await scenarios[only]();
    } else {
      for (const scenario of Object.values(scenarios)) await scenario();
    }
    console.log(`\n[PASS] all ${demos.length} disposable demo environments completed`);
  } finally {
    for (const child of externalChildren.splice(0)) await stopProcess(child);
    for (const demo of demos) await dispose(demo);
  }
}

if (process.env.ACELAB_RUN_PTY_ACCEPTANCE === '1') await main();
