import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const RUNTIME_VERSION = '1';
export const DEFAULT_RETRY_INITIAL_MS = 1_000;
export const DEFAULT_RETRY_MAX_MS = 10_000;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_PROBE_TIMEOUT_MS = 1_500;
export const DEFAULT_APPLICATION_PROBE_TIMEOUT_MS = 5_000;
export const DEFAULT_RECONCILE_INTERVAL_MS = 3000;
export const DEFAULT_START_TIMEOUT_MS = 60_000;
export const DEFAULT_FRONTEND_START_TIMEOUT_MS = 180_000;
export const DEFAULT_API_START_TIMEOUT_MS = 180_000;
export const DEFAULT_STARTUP_POLL_INTERVAL_MS = 1_000;
export const DEFAULT_STOP_GRACE_MS = 5_000;
export const DEFAULT_STOP_KILL_GRACE_MS = 3_000;
export const DEFAULT_PORT_RELEASE_GRACE_MS = 5_000;
export const DEFAULT_PORT_RELEASE_STABLE_MS = 250;
export const DEFAULT_LATE_PORT_RELEASE_STABLE_MS = 4_000;
export const MAX_LOG_BYTES = 5 * 1024 * 1024;
export const LOG_KEEP_BYTES = 2 * 1024 * 1024;

export const LAUNCHD_LABEL = 'dev.ticketkit.runtime';

export function runtimeRoot() {
  return fileURLToPath(new URL('..', import.meta.url));
}

export function managerRoot() {
  return path.resolve(runtimeRoot(), '..', '..');
}

export function defaultStateDir() {
  const home = process.env.HOME || os.homedir();
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ticketkit', 'runtime');
  }
  return path.join(process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'ticketkit');
}

export function stateDirFromEnv() {
  return path.resolve(process.env.ACELAB_RUNTIME_STATE_DIR || defaultStateDir());
}

// Runtime-owned temporary files need a stable, private root that both the
// daemon and its acceptance harness can derive from the same state directory.
// macOS exposes a per-process os.tmpdir(), so using it directly makes cleanup
// and diagnostics point at a different tree on every invocation.
export function runtimeTempRoot(stateDir) {
  const stateKey = crypto.createHash('sha256').update(path.resolve(String(stateDir))).digest('hex').slice(0, 8);
  const base = process.platform === 'darwin' ? '/tmp' : os.tmpdir();
  return path.join(base, 'ticketkit-runtime', stateKey);
}

export function roleTempDir(stateDir, ticketId, role) {
  return path.join(runtimeTempRoot(stateDir), safeName(ticketId), role);
}

export function nowIso() {
  return new Date().toISOString();
}

export function randomId(prefix = '') {
  const value = crypto.randomBytes(10).toString('hex');
  return prefix ? `${prefix}-${value}` : value;
}

export function safeName(value) {
  const cleaned = String(value || 'ticket')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'ticket';
}

export function assertPort(value, field = 'port') {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RuntimeError('invalid-port', `${field} must be an integer between 1 and 65535`, { field, value });
  }
  return port;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureDir(dir, mode = 0o700) {
  await fs.mkdir(dir, { recursive: true, mode });
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback;
    throw new RuntimeError('invalid-state', `Could not read ${file}: ${error.message}`, { file });
  }
}

export async function atomicWrite(file, content, mode = 0o600) {
  await ensureDir(path.dirname(file));
  const temp = `${file}.${process.pid}.${randomId('tmp')}`;
  await fs.writeFile(temp, content, { encoding: 'utf8', mode });
  await fs.rename(temp, file);
}

export async function atomicWriteJson(file, value) {
  await atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}

export async function appendText(file, content) {
  await ensureDir(path.dirname(file));
  await fs.appendFile(file, content, { encoding: 'utf8', mode: 0o600 });
}

export async function fileSize(file) {
  try {
    return (await fs.stat(file)).size;
  } catch (error) {
    if (error?.code === 'ENOENT') return 0;
    throw error;
  }
}

export async function trimLog(file, maxBytes = MAX_LOG_BYTES, keepBytes = LOG_KEEP_BYTES) {
  const size = await fileSize(file);
  if (size <= maxBytes) return false;
  const handle = await fs.open(file, 'r');
  try {
    const start = Math.max(0, size - keepBytes);
    const buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);
    await fs.writeFile(file, buffer, { mode: 0o600 });
  } finally {
    await handle.close();
  }
  return true;
}

export async function readTail(file, maxBytes = 128 * 1024) {
  return readTailFrom(file, 0, maxBytes);
}

export async function readTailFrom(file, startOffset = 0, maxBytes = 128 * 1024) {
  try {
    const stat = await fs.stat(file);
    const requestedOffset = Number(startOffset);
    // A log can be trimmed by an older runtime while a process is still
    // exiting. If that happens, the current file begins at the current
    // attempt rather than at the recorded byte offset.
    const attemptStart = Number.isFinite(requestedOffset) && requestedOffset >= 0 && requestedOffset <= stat.size
      ? requestedOffset
      : 0;
    const start = Math.max(attemptStart, stat.size - maxBytes);
    const handle = await fs.open(file, 'r');
    try {
      const buffer = Buffer.alloc(stat.size - start);
      await handle.read(buffer, 0, buffer.length, start);
      return { content: buffer.toString('utf8'), bytes: stat.size, truncated: start > attemptStart };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return { content: '', bytes: 0, truncated: false };
    throw error;
  }
}

export function normalizeError(error, fallbackCode = 'runtime-error') {
  if (error instanceof RuntimeError) return error;
  return new RuntimeError(fallbackCode, error?.message || String(error));
}

export class RuntimeError extends Error {
  constructor(code, message, details = undefined, exitCode = 1) {
    super(message);
    this.name = 'RuntimeError';
    this.code = code;
    this.details = details;
    this.exitCode = exitCode;
  }
}

export function roleNames(role = null) {
  if (!role) return ['api', 'frontend'];
  if (role === 'fe') return ['frontend'];
  if (!['api', 'frontend'].includes(role)) {
    throw new RuntimeError('invalid-role', 'Role must be api, frontend, or fe', { role });
  }
  return [role];
}

export function canonicalRole(role) {
  if (role === 'fe') return 'frontend';
  if (!['api', 'frontend'].includes(role)) {
    throw new RuntimeError('invalid-role', 'Role must be api, frontend, or fe', { role });
  }
  return role;
}

export function formatUrl(port) {
  return `http://localhost:${port}`;
}

export function routeUrl(port, route) {
  return `${formatUrl(port)}${route}`;
}
