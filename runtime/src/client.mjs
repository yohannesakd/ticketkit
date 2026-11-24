import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import fsSync from 'node:fs';
import {
  DEFAULT_MAX_RETRIES,
  DEFAULT_SERVICE_START_TIMEOUT_MS,
  RuntimeError,
  ensureDir,
  runtimeRoot,
  randomId,
  sleep } from './common.mjs';
import { execFileBounded, processInspectionAsync } from './process-utils.mjs';
import { RuntimeLogger } from './logger.mjs';
const execFileAsync = execFileBounded;
const READ_ONLY_COMMANDS = new Set(['status', 'show', 'doctor', 'logs', 'archived', 'ping']);

function daemonSocket(stateDir) {
  return path.join(stateDir, 'daemon.sock');
}

async function ping(stateDir, timeoutMs = 5_000) {
  try {
    const response = await requestSocket(daemonSocket(stateDir), { command: 'ping' }, timeoutMs);
    return response.ok ? response.result : null;
  } catch {
    return null;
  }
}

async function waitForDaemon(stateDir, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await ping(stateDir, Math.min(5_000, Math.max(100, deadline - Date.now())));
    if (ready) return ready;
    await sleep(200);
  }
  return null;
}

async function liveDaemonMetadata(stateDir, configFile, cliPath) {
  let metadata;
  try {
    metadata = JSON.parse(await fs.readFile(path.join(stateDir, 'daemon.json'), 'utf8'));
  } catch {
    return null;
  }
  if (!metadata?.pid || metadata.configFile !== configFile) return null;
  const inspection = await processInspectionAsync(Number(metadata.pid));
  if (inspection.state === 'indeterminate') {
    throw new RuntimeError('daemon-ownership-uncertain', 'Could not verify whether the recorded runtime daemon is alive', {
      stateDir,
      pid: Number(metadata.pid),
      inspection: inspection.error || null,
    });
  }
  if (inspection.state !== 'running') return null;
  const info = inspection.info;
  const expectedCli = cliPath || path.join(runtimeRoot(), 'bin', 'ticketkit');
  if (!info.command.includes(expectedCli) || !info.command.includes(' daemon')) return null;
  try {
    await fs.access(metadata.socketPath || daemonSocket(stateDir));
  } catch {
    return null;
  }
  return {
    ...metadata,
    pid: Number(metadata.pid),
    busy: true,
    ready: false,
    initializing: true,
  };
}

async function kickstartLaunchdService(stateDir, launchdLabel, logger) {
  const target = `gui/${process.getuid()}/${launchdLabel}`;
  try {
    await logger?.warn('client.daemon.launchd-kickstart.requested', { stateDir, target });
    await execFileAsync('/bin/launchctl', ['kickstart', '-k', target], { timeout: 5000, maxBuffer: 32 * 1024 });
    await logger?.info('client.daemon.launchd-kickstart.succeeded', { stateDir, target });
    return { ok: true, target };
  } catch (error) {
    await logger?.error('client.daemon.launchd-kickstart.failed', error, { stateDir, target });
    return { ok: false, target, error: error?.message || String(error) };
  }
}

async function acquireLock(stateDir, name, timeoutMs = 10_000) {
  const file = path.join(stateDir, `${name}.lock`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const handle = await fs.open(file, 'wx', 0o600);
      await handle.writeFile(`${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })}\n`);
      return async () => {
        await handle.close();
        await fs.rm(file, { force: true });
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      let stale = false;
      try {
        const current = JSON.parse(await fs.readFile(file, 'utf8'));
        const inspection = await processInspectionAsync(Number(current.pid));
        if (inspection.state === 'indeterminate') {
          await sleep(100);
          continue;
        }
        stale = inspection.state === 'stopped';
      } catch {
        // The owner may be between exclusive creation and writing its PID.
        stale = false;
      }
      if (stale) {
        await fs.rm(file, { force: true });
        continue;
      }
      await sleep(50);
    }
  }
  throw new RuntimeError('daemon-lock-timeout', `Timed out waiting for ${name} lock`, { stateDir });
}

export async function requestSocket(socketPath, request, timeoutMs = 120_000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath);
    let buffer = '';
    let settled = false;
    const timer = setTimeout(() => finish(new RuntimeError('daemon-timeout', `Runtime daemon did not answer within ${timeoutMs}ms`, { socketPath })), timeoutMs);
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    };
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on('data', (chunk) => {
      buffer += chunk;
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      const line = buffer.slice(0, newline);
      try {
        const response = JSON.parse(line);
        if (response.ok) finish(null, response);
        else finish(new RuntimeError(response.error?.code || 'daemon-error', response.error?.message || 'Runtime daemon request failed', response.error?.details));
      } catch (error) {
        finish(new RuntimeError('invalid-daemon-response', error.message));
      }
    });
    socket.on('error', (error) => finish(new RuntimeError('daemon-unavailable', error.message, { socketPath })));
    socket.on('close', () => { if (!settled) finish(new RuntimeError('daemon-unavailable', 'Daemon closed the connection before replying', { socketPath })); });
  });
}

// One state directory serves one workspace config; a daemon for another config is never reused.
function assertSameConfig(daemon, configFile) {
  if (!daemon || daemon.configFile === configFile) return;
  throw new RuntimeError('daemon-config-mismatch', `This state directory belongs to the daemon for ${daemon.configFile || 'another workspace'}; stop it or pass --state-dir`, { configFile, actual: daemon.configFile || null });
}

export async function ensureDaemon({ stateDir, configFile, launchdLabel, cliPath, logger = null, quiet = false }) {
  await ensureDir(stateDir);
  const existing = await ping(stateDir);
  assertSameConfig(existing, configFile);
  if (existing) {
    if (!quiet) await logger?.debug('client.daemon.reused', { stateDir, configFile, pid: existing.pid, identity: existing.identity });
    return existing;
  }
  // A live daemon can be temporarily busy in an asynchronous inspection or
  // startup transition. Never kickstart or duplicate it merely because a
  // short ping missed its reply; send the real request to that same socket.
  const live = await liveDaemonMetadata(stateDir, configFile, cliPath);
  if (live) {
    if (!quiet) await logger?.warn('client.daemon.busy', { stateDir, configFile, pid: live.pid, identity: live.identity });
    return live;
  }
  if (process.platform === 'darwin') {
    let launchdOwnsState = false;
    try {
      const {stdout} = await execFileAsync('/bin/launchctl', ['print', `gui/${process.getuid()}/${launchdLabel}`], {timeout:2000});
      launchdOwnsState = stdout.includes(stateDir);
    } catch {}
    if (launchdOwnsState) {
      const ready = await waitForDaemon(stateDir, 15000);
      if (ready) {
        assertSameConfig(ready, configFile);
        await logger?.info('client.daemon.launchd-ready', { stateDir, configFile, pid: ready.pid, identity: ready.identity });
        return ready;
      }
      const recovery = await kickstartLaunchdService(stateDir, launchdLabel, logger);
      if (recovery.ok) {
        const recovered = await waitForDaemon(stateDir, 15000);
        if (recovered) {
          assertSameConfig(recovered, configFile);
          await logger?.info('client.daemon.launchd-recovered', { stateDir, configFile, pid: recovered.pid, identity: recovered.identity });
          return recovered;
        }
      }
      const daemonStderrLog = path.join(stateDir, 'logs', 'daemon.stderr.log');
      throw new RuntimeError(
        'service-unavailable',
        `launchd owns this runtime but it is not responding after one recovery attempt; inspect ${daemonStderrLog}`,
        { stateDir, daemonStderrLog, runtimeLog: path.join(stateDir, 'runtime.jsonl'), recovery },
      );
    }
  }
  const release = await acquireLock(stateDir, 'daemon-start');
  try {
    const afterLock = await ping(stateDir);
    assertSameConfig(afterLock, configFile);
    if (afterLock) return afterLock;
    const daemonCli = cliPath || path.join(runtimeRoot(), 'bin', 'ticketkit');
    await logger?.info('client.daemon.spawn-requested', { stateDir, configFile, executable: daemonCli });
    const logFile = path.join(stateDir, 'daemon.log');
    const logFd = fsSync.openSync(logFile, 'a', 0o600);
    const child = spawn(process.execPath, [daemonCli, 'daemon', '--state-dir', stateDir, '--config', configFile], {
      cwd: runtimeRoot(),
      detached: true,
      stdio: ['ignore', logFd, logFd],
    });
    fsSync.closeSync(logFd);
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.unref();
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const ready = await ping(stateDir, 1_000);
      if (ready) {
        await logger?.info('client.daemon.spawned', { stateDir, configFile, pid: ready.pid, identity: ready.identity });
        return ready;
      }
      await sleep(100);
    }
    throw new RuntimeError(
      'daemon-start-failed',
      `Runtime daemon did not become ready; inspect ${logFile}`,
      { stateDir, pid: child.pid, daemonLog: logFile },
    );
  } finally {
    await release();
  }
}

export async function daemonRequest({ stateDir, configFile, launchdLabel, cliPath, ...request }) {
  const logger = new RuntimeLogger(stateDir, { component: 'client' });
  const requestId = request.requestId || randomId('request');
  const payload = { ...request, requestId };
  const fields = {
    requestId,
    command: request.command || null,
    ticket: request.ticket || null,
    role: request.role || null,
    runtime: request.runtime === true,
    confirmed: typeof request.confirmed === 'boolean' ? request.confirmed : null,
    ports: request.ports ?? null,
    timeoutMs: request.timeoutMs ?? null,
    rebuild: request.rebuild === true,
  };
  const startedAt = Date.now();
  const readOnly = READ_ONLY_COMMANDS.has(request.command);
  let connectedDaemon = null;
  if (!readOnly) await logger.info('client.request.started', fields);
  try {
    const daemon = await ensureDaemon({ stateDir, configFile, launchdLabel, cliPath, logger, quiet: readOnly });
    connectedDaemon = daemon;
    // Services start one after another, so a lifecycle request can take every service's deadline.
    const deadlines = Object.values(daemon?.startupDeadlinesMs || {}).map(Number);
    const configuredAttemptDeadline = request.timeoutMs || Math.max(DEFAULT_SERVICE_START_TIMEOUT_MS, ...deadlines);
    const lifecycleCommand = ['start', 'adopt', 'restart'].includes(request.command);
    const roleCount = request.role ? 1 : Math.max(1, deadlines.length);
    const maxRetries = Number(daemon?.maxRetries ?? DEFAULT_MAX_RETRIES);
    const lifecycleSocketTimeout = configuredAttemptDeadline * (maxRetries + 1) * roleCount + 60_000;
    const result = (await requestSocket(daemonSocket(stateDir), payload, lifecycleCommand ? lifecycleSocketTimeout : 30000)).result;
    if (!readOnly) await logger.info('client.request.succeeded', { ...fields, durationMs: Date.now() - startedAt });
    return result;
  } catch (error) {
    // A timeout does not tell us whether a mutation completed. Replaying
    // start/stop/restart could duplicate or reverse an operation, so only
    // read-only requests are retried automatically.
    const retryable = ['status', 'show', 'doctor', 'logs', 'archived', 'ping'].includes(request.command)
      && error instanceof RuntimeError
      && ['daemon-unavailable', 'daemon-timeout'].includes(error.code)
      && !connectedDaemon?.busy;
    if (!retryable) {
      await logger.error('client.request.failed', error, { ...fields, durationMs: Date.now() - startedAt, retry: false });
      throw error;
    }
    await logger.warn('client.request.retrying', { ...fields, durationMs: Date.now() - startedAt, reason: error.code });
    try {
      await ensureDaemon({ stateDir, configFile, launchdLabel, cliPath, logger, quiet: true });
      const result = (await requestSocket(daemonSocket(stateDir), payload)).result;
      await logger.info('client.request.retry-succeeded', { ...fields, durationMs: Date.now() - startedAt });
      return result;
    } catch (retryError) {
      await logger.error('client.request.failed', retryError, { ...fields, durationMs: Date.now() - startedAt, retry: true });
      throw retryError;
    }
  }
}
