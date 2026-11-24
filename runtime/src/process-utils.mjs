import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { DEFAULT_PROBE_TIMEOUT_MS, RuntimeError, ensureDir, sleep, trimLog } from './common.mjs';

export function execFileBounded(file, args = [], options = {}) {
  const {
    timeout: timeoutMs = 0,
    maxBuffer = 1024 * 1024,
    encoding = 'utf8',
    ...spawnOptions
  } = options;
  const command = [file, ...args].join(' ');
  return new Promise((resolve, reject) => {
    let child;
    let settled = false;
    let timer = null;
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;

    const output = (chunks, value, bytes) => {
      const chunk = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
      chunks.push(chunk);
      return bytes + chunk.byteLength;
    };
    const text = (chunks) => {
      const value = Buffer.concat(chunks);
      return encoding === 'buffer' ? value : value.toString(encoding || 'utf8');
    };
    const kill = () => {
      try { child?.kill('SIGKILL'); } catch {}
    };
    const finish = (error, result = null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };
    const failForOutputLimit = (stream) => {
      const error = new Error(`${stream} maxBuffer length exceeded`);
      error.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
      error.cmd = command;
      error.stdout = text(stdout);
      error.stderr = text(stderr);
      error.killed = true;
      kill();
      finish(error);
    };
    try {
      child = spawn(file, args, { ...spawnOptions, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      finish(error);
      return;
    }
    child.stdout.on('data', (value) => {
      if (settled) return;
      stdoutBytes = output(stdout, value, stdoutBytes);
      if (stdoutBytes > maxBuffer) failForOutputLimit('stdout');
    });
    child.stderr.on('data', (value) => {
      if (settled) return;
      stderrBytes = output(stderr, value, stderrBytes);
      if (stderrBytes > maxBuffer) failForOutputLimit('stderr');
    });
    child.once('error', (error) => {
      error.cmd ||= command;
      error.stdout = text(stdout);
      error.stderr = text(stderr);
      finish(error);
    });
    child.once('close', (code, signal) => {
      if (settled) return;
      const result = { stdout: text(stdout), stderr: text(stderr) };
      if (code === 0 && !signal) {
        finish(null, result);
        return;
      }
      const error = new Error(`Command failed: ${command}\n${result.stderr}`);
      error.code = code;
      error.signal = signal;
      error.killed = Boolean(child.killed);
      error.cmd = command;
      error.stdout = result.stdout;
      error.stderr = result.stderr;
      finish(error);
    });
    const limit = Number(timeoutMs);
    if (Number.isFinite(limit) && limit > 0) {
      timer = setTimeout(() => {
        const result = { stdout: text(stdout), stderr: text(stderr) };
        const error = new Error(`Command timed out after ${limit}ms: ${command}`);
        error.code = 'ETIMEDOUT';
        error.signal = 'SIGKILL';
        error.killed = true;
        error.cmd = command;
        error.stdout = result.stdout;
        error.stderr = result.stderr;
        kill();
        finish(error);
      }, limit);
    }
  });
}

const execFileAsync = execFileBounded;

export function executableOnPath(command, envPath = process.env.PATH || '') {
  if (!command) return null;
  if (path.isAbsolute(command)) return fs.existsSync(command) ? command : null;
  for (const entry of String(envPath).split(path.delimiter)) {
    if (!entry) continue;
    const candidate = path.join(entry, command);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Continue through PATH entries.
    }
  }
  return null;
}

export function processInfo(pid, snapshot = null) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return null;
  if (snapshot instanceof Map) return snapshot.get(Number(pid)) || null;
  try {
    const output = execFileSync('ps', ['-p', String(pid), '-o', 'pid=,lstart=,stat=,command=', '-ww'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!output) return null;
    const fields = output.split(/\s+/);
    if (fields.length < 8) return null;
    const actualPid = Number(fields[0]);
    if (!Number.isInteger(actualPid)) return null;
    return { pid: actualPid, startedAt: fields.slice(1, 6).join(' ') || null, stat: fields[6] || null, command: fields.slice(7).join(' ').trim() };
  } catch {
    return null;
  }
}

function parseProcessTable(output) {
  const snapshot = new Map();
  for (const line of String(output || '').split('\n')) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 9) continue;
    const pid = Number(fields[0]);
    const groupId = Number(fields[1]);
    if (!Number.isInteger(pid) || !Number.isInteger(groupId)) continue;
    snapshot.set(pid, {
      pid,
      groupId: groupId > 0 ? groupId : null,
      startedAt: fields.slice(2, 7).join(' ') || null,
      stat: fields[7] || null,
      command: fields.slice(8).join(' ').trim(),
    });
  }
  return snapshot;
}

export async function processTableAsync(timeoutMs = 1_500) {
  const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,pgid=,lstart=,stat=,command=', '-ww'], {
    timeout: timeoutMs,
    maxBuffer: 2 * 1024 * 1024,
  });
  return parseProcessTable(stdout);
}

// Listener discovery runs from the daemon's request path. Keep that path
// asynchronous so a slow or busy `ps` call cannot block the daemon socket.
async function readProcessSnapshot(pid, timeoutMs) {
  const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'pid=,pgid=,lstart=,stat=,command=', '-ww'], {
    timeout: timeoutMs,
    maxBuffer: 64 * 1024,
  });
  const output = stdout.trim();
  if (!output) return null;
  const fields = output.split(/\s+/);
  if (fields.length < 9) {
    const error = new Error('ps returned an incomplete process record');
    error.code = 'EPROTO';
    throw error;
  }
  const actualPid = Number(fields[0]);
  const groupId = Number(fields[1]);
  if (!Number.isInteger(actualPid) || !Number.isInteger(groupId)) {
    const error = new Error('ps returned an invalid process record');
    error.code = 'EPROTO';
    throw error;
  }
  return {
    pid: actualPid,
    groupId: Number.isInteger(groupId) && groupId > 0 ? groupId : null,
    startedAt: fields.slice(2, 7).join(' ') || null,
    stat: fields[7] || null,
    command: fields.slice(8).join(' ').trim(),
  };
}

export async function processSnapshotAsync(pid, timeoutMs = 1_500) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return null;
  try {
    return await readProcessSnapshot(pid, timeoutMs);
  } catch {
    return null;
  }
}

// Callers that make ownership or lock decisions must distinguish a dead
// process from an unavailable process inspection. The older helpers retain
// their nullable return shape for ordinary read paths.
export async function processInspectionAsync(pid, snapshot = null, timeoutMs = 1_500) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return { state: 'stopped', info: null };
  if (snapshot instanceof Map) {
    const info = snapshot.get(Number(pid)) || null;
    return { state: info ? 'running' : 'stopped', info };
  }
  try {
    const info = await readProcessSnapshot(pid, timeoutMs);
    return { state: info ? 'running' : 'stopped', info };
  } catch (error) {
    // ps uses exit status 1 when the requested PID does not exist. Other
    // failures, including timeouts, are an unknown state and must not be
    // used to reclaim a lock or replace an unverified owner.
    if (Number(error?.code) === 1) return { state: 'stopped', info: null };
    return {
      state: 'indeterminate',
      info: null,
      error: { code: error?.code || 'process-inspection-failed', message: error?.message || String(error) },
    };
  }
}

export async function processInfoAsync(pid, snapshot = null, timeoutMs = 1_500) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return null;
  if (snapshot instanceof Map) return snapshot.get(Number(pid)) || null;
  return processSnapshotAsync(pid, timeoutMs);
}

export function processGroupId(pid) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return null;
  try {
    const value = execFileSync('ps', ['-p', String(pid), '-o', 'pgid=', '-ww'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const groupId = Number(value);
    return Number.isInteger(groupId) && groupId > 0 ? groupId : null;
  } catch {
    return null;
  }
}

export async function processGroupIdAsync(pid, snapshot = null, timeoutMs = 1_500) {
  const info = await processInfoAsync(pid, snapshot, timeoutMs);
  return info?.groupId || null;
}

function matchesProcessInfo(record, info) {
  if (!info || !info.command.includes(record.identity)) return null;
  if (String(info.stat || '').startsWith('Z')) return null;
  if (record.startedAt && info.startedAt && record.startedAt !== info.startedAt) return null;
  return info;
}

export function processMatches(record, snapshot = null) {
  if (!record?.pid || !record?.identity) return null;
  const info = snapshot instanceof Map ? snapshot.get(Number(record.pid)) || null : processInfo(record.pid);
  return matchesProcessInfo(record, info);
}

export async function processMatchesAsync(record, snapshot = null, timeoutMs = 1_500) {
  if (!record?.pid || !record?.identity) return null;
  return matchesProcessInfo(record, await processInfoAsync(record.pid, snapshot, timeoutMs));
}

export function processGroupPids(pgid, snapshot = null) {
  if (!Number.isInteger(Number(pgid)) || Number(pgid) <= 0) return [];
  if (snapshot instanceof Map) {
    return [...snapshot.values()]
      .filter((info) => Number(info.groupId) === Number(pgid) && !String(info.stat || '').startsWith('Z'))
      .map((info) => info.pid)
      .filter((value) => Number.isInteger(value) && value > 0);
  }
  try {
    const output = execFileSync('ps', ['-axo', 'pid=,pgid=,stat=', '-ww'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return output.split('\n')
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => Number(parts[1]) === Number(pgid) && !String(parts[2] || '').startsWith('Z'))
      .map((parts) => Number(parts[0]))
      .filter((value) => Number.isInteger(value) && value > 0);
  } catch {
    return [];
  }
}

export async function processGroupPidsAsync(pgid, snapshot = null, timeoutMs = 1_500) {
  if (!Number.isInteger(Number(pgid)) || Number(pgid) <= 0) return [];
  const observed = snapshot instanceof Map
    ? snapshot
    : await processTableAsync(timeoutMs).catch(() => null);
  if (!(observed instanceof Map)) return null;
  return processGroupPids(pgid, observed);
}

export function captureOwnedGroup(record, snapshot = null) {
  const info = processMatches(record, snapshot);
  if (!info) return null;
  const members = processGroupPids(record.pid, snapshot);
  if (!members.includes(Number(record.pid))) return null;
  return {
    pgid: Number(record.pid),
    wrapperPid: Number(record.pid),
    members: members.map((pid) => processInfo(pid, snapshot)).filter(Boolean),
    capturedAt: Date.now(),
  };
}

export async function captureOwnedGroupAsync(record, snapshot = null, timeoutMs = 1_500) {
  if (!record?.pid || !record?.identity) return null;
  const observed = snapshot instanceof Map
    ? snapshot
    : await processTableAsync(timeoutMs).catch(() => null);
  if (!(observed instanceof Map)) return null;
  const info = processMatches(record, observed);
  if (!info) return null;
  const pgid = Number(info.groupId) > 0 ? Number(info.groupId) : Number(record.pid);
  const members = processGroupPids(pgid, observed);
  if (!members.includes(Number(record.pid))) return null;
  return {
    pgid,
    wrapperPid: Number(record.pid),
    members: members.map((pid) => observed.get(pid)).filter(Boolean),
    capturedAt: Date.now(),
  };
}

export function groupAlive(group, snapshot = null) {
  if (!group?.pgid) return false;
  return processGroupPids(group.pgid, snapshot).length > 0;
}

export async function groupAliveAsync(group, snapshot = null, timeoutMs = 1_500) {
  if (!group?.pgid) return false;
  const members = await processGroupPidsAsync(group.pgid, snapshot, timeoutMs);
  return members === null ? null : members.length > 0;
}

export function signalOwnedGroup(group, signal = 'SIGTERM') {
  if (!group?.pgid) return false;
  const currentMembers = processGroupPids(group.pgid);
  if (!currentMembers.length) return false;
  const verified = group.members?.some(member => {
    if (!currentMembers.includes(member.pid)) return false;
    const current = processInfo(member.pid);
    return current?.startedAt === member.startedAt && current.command === member.command;
  });
  if (!verified) throw new RuntimeError('process-ownership-uncertain', 'Managed group has no surviving verified member; refusing to signal it', { pgid: group.pgid });
  try {
    process.kill(-group.pgid, signal);
    return true;
  } catch (error) {
    if (error?.code === 'ESRCH') return false;
    throw new RuntimeError('signal-failed', `Could not signal managed process group ${group.pgid}: ${error.message}`, { pgid: group.pgid, signal });
  }
}

export async function signalOwnedGroupAsync(group, signal = 'SIGTERM', snapshot = null, timeoutMs = 1_500) {
  if (!group?.pgid) return false;
  const observed = snapshot instanceof Map
    ? snapshot
    : await processTableAsync(timeoutMs).catch(() => null);
  if (!(observed instanceof Map)) {
    throw new RuntimeError('process-ownership-uncertain', 'Could not inspect the managed process group before signalling it', { pgid: group.pgid });
  }
  const currentMembers = processGroupPids(group.pgid, observed);
  if (!currentMembers.length) return false;
  const verified = group.members?.some((member) => {
    const current = observed.get(Number(member.pid));
    return currentMembers.includes(Number(member.pid))
      && current?.startedAt === member.startedAt
      && current.command === member.command;
  });
  if (!verified) {
    throw new RuntimeError('process-ownership-uncertain', 'Managed group has no surviving verified member; refusing to signal it', { pgid: group.pgid });
  }
  try {
    process.kill(-group.pgid, signal);
    return true;
  } catch (error) {
    if (error?.code === 'ESRCH') return false;
    throw new RuntimeError('signal-failed', `Could not signal managed process group ${group.pgid}: ${error.message}`, { pgid: group.pgid, signal });
  }
}

export async function waitForGroupExit(group, timeoutMs = 1_500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!groupAlive(group)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return !groupAlive(group);
}

export async function waitForGroupExitAsync(group, timeoutMs = 1_500, { pollMs = 100, stableMs = 200 } = {}) {
  if (!group?.pgid) return true;
  const deadline = Date.now() + timeoutMs;
  let absentSince = null;
  while (Date.now() < deadline) {
    const alive = await groupAliveAsync(group);
    if (alive === false) {
      absentSince ||= Date.now();
      if (Date.now() - absentSince >= stableMs) return true;
    } else {
      // An unavailable process snapshot is not evidence of exit. Reset the
      // stable window so one transient `ps` failure cannot authorize a new
      // process on top of a still-running child.
      absentSince = null;
    }
    await sleep(Math.min(pollMs, Math.max(1, deadline - Date.now())));
  }
  const alive = await groupAliveAsync(group);
  if (alive !== false) return false;
  absentSince ||= Date.now();
  const remainingStableMs = stableMs - (Date.now() - absentSince);
  if (remainingStableMs > 0) await sleep(remainingStableMs);
  return (await groupAliveAsync(group)) === false;
}

export async function inspectPortOwners(port) {
  try {
    const lsof = executableOnPath('lsof', process.env.PATH) || '/usr/sbin/lsof';
    const { stdout } = await execFileAsync(lsof, ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { timeout: 2000, maxBuffer: 32 * 1024 });
    return {
      available: true,
      owners: [...new Set(stdout.split(/\s+/).map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0))],
    };
  } catch (error) {
    // lsof exits 1 when no process owns the port. That is a valid empty
    // result; timeouts and execution errors must remain distinguishable.
    if (error?.code === 1) return { available: true, owners: [] };
    return {
      available: false,
      owners: [],
      error: { code: error?.code || null, message: error?.message || String(error) },
    };
  }
}

export async function portOwners(port) {
  return (await inspectPortOwners(port)).owners;
}

export async function isPortFree(port) {
  const inspection = await inspectPortOwners(port);
  if (inspection.available && inspection.owners.length) return false;
  // A frontend can bind IPv6 while an IPv4-only check still succeeds. Probe
  // both loopback families when lsof is unavailable or raced the listener.
  for (const host of ['127.0.0.1', '::1']) {
    const free = await new Promise((resolve) => {
      const server = net.createServer();
      server.once('error', (error) => resolve(error?.code === 'EADDRNOTAVAIL'));
      server.listen({ host, port }, () => {
        server.close(() => resolve(true));
      });
    });
    if (!free) return false;
  }
  return true;
}

export async function allocatePort({ preferred, reserved = new Set(), min = 3000, max = 59999 }) {
  const candidates = [];
  const addRange = (start, end) => {
    for (let port = start; port <= end; port += 1) candidates.push(port);
  };
  const preferredPort = Number(preferred);
  if (Number.isInteger(preferredPort) && preferredPort >= min && preferredPort <= max) {
    addRange(preferredPort, max);
    addRange(min, preferredPort - 1);
  } else {
    addRange(min, max);
  }
  for (const port of candidates) {
    if (!Number.isInteger(port) || port < 1 || port > 65535 || reserved.has(port)) continue;
    if (await isPortFree(port)) return port;
  }
  throw new RuntimeError('no-free-port', 'Could not find a free loopback port', { preferred, min, max });
}

export async function httpProbe(url, { timeoutMs = DEFAULT_PROBE_TIMEOUT_MS, expected = '2xx', jsonArray = false } = {}) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': 'ticketkit-runtime' } });
    const status = response.status;
    const statusOk = expected === 'http' ? status >= 100 && status < 500 : status >= 200 && status < 300;
    if (!statusOk) {
      await response.body?.cancel();
      return {ok:false, status, elapsedMs:Date.now()-started, detail:`HTTP ${status}`};
    }
    const bodyOk = jsonArray ? Array.isArray(await response.json()) : true;
    if (!jsonArray) await response.body?.cancel();
    return { ok: bodyOk, status, elapsedMs: Date.now() - started, detail: bodyOk ? null : `HTTP ${status}` };
  } catch (error) {
    return { ok: false, status: null, elapsedMs: Date.now() - started, detail: error?.name === 'AbortError' ? 'timeout' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function spawnManagedProcess({ runnerPath, runtimeId, ticketId, role, cwd, command, args, env, logFile, eventFile, runtimeLogFile }) {
  await ensureDir(path.dirname(logFile));
  await trimLog(logFile);
  const output = fs.openSync(logFile, 'a', 0o600);
  const logStartBytes = fs.fstatSync(output).size;
  const runnerArgs = [
    runnerPath,
    '--runtime-id', runtimeId,
    '--ticket', ticketId,
    '--role', role,
    '--cwd', cwd,
    '--event-file', eventFile,
    ...(runtimeLogFile ? ['--runtime-log', runtimeLogFile] : []),
    '--',
    command,
    ...args,
  ];
  const child = (await import('node:child_process')).spawn(process.execPath, runnerArgs, {
    cwd: cwd,
    env,
    detached: true,
    stdio: ['ignore', output, output],
  });
  child.unref();
  fs.closeSync(output);
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  return { child, args: runnerArgs, logStartBytes };
}

export function classifyFailure(logContent = '', failures = []) {
  const text = String(logContent).toLowerCase();
  const missingDependency = text.includes('command not found')
    || text.includes('executable file not found')
    || text.includes('cannot find module')
    || /\b(?:spawn|exec)\b[^\n]*\benoent\b/.test(text);
  return classifyConsoleFailure(logContent, failures)
    || (missingDependency ? 'dependency-unavailable' : 'process-exit');
}

// Lifecycle readiness is intentionally stricter than “the log contains the
// word error” because running applications can report recoverable background
// errors while continuing to serve. These patterns identify startup failures
// that are actionable even when a process briefly owns its port. The built-in
// checks run before a service's own failure patterns.
export function classifyConsoleFailure(logContent = '', failures = []) {
  const text = String(logContent).toLowerCase();
  if (text.includes('fatal startup error')) return 'startup-failed';
  if (text.includes('sun_path') || text.includes('listen einval') || text.includes('socket path') || text.includes('path too long')) return 'temp-path-too-long';
  if (text.includes('eaddrinuse') || text.includes('address already in use')) return 'port-conflict';
  if (text.includes('command not found')) return 'dependency-unavailable';
  return failures.find(({ pattern }) => pattern.test(logContent))?.kind ?? null;
}

// Compiles a service's failure and build-output patterns once.
export function compileServicePatterns(service) {
  const regex = (source) => (source ? new RegExp(source, 'i') : null);
  return {
    failures: (service.failures || []).map(({ kind, pattern }) => ({ kind, pattern: regex(pattern) })),
    building: regex(service.ready?.building),
    built: regex(service.ready?.built),
  };
}

// A service whose output shows a build in progress is not ready until the output shows the build is complete.
export function startupReady(logContent, { building, built }) {
  return !building || !building.test(logContent) || Boolean(built?.test(logContent));
}

export async function commandVersion(command, envPath = process.env.PATH || '') {
  const executable = executableOnPath(command, envPath);
  if (!executable) return { command, executable: null, available: false, version: null };
  try {
    const { stdout, stderr } = await execFileAsync(executable, ['--version'], { timeout: 3_000, maxBuffer: 16 * 1024 });
    return { command, executable, available: true, version: (stdout || stderr).trim().split('\n')[0] || null };
  } catch (error) {
    // A command on the PATH is available; --version is only a detail.
    return { command, executable, available: true, version: null, detail: error.message };
  }
}
