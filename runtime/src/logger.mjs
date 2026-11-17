import path from 'node:path';
import {
  LOG_KEEP_BYTES,
  MAX_LOG_BYTES,
  appendText,
  atomicWrite,
  fileSize,
  nowIso,
  readTail,
} from './common.mjs';

export const RUNTIME_LOG_NAME = 'runtime.jsonl';
export const RUNTIME_LOG_SCHEMA_VERSION = '1';

const MAX_STRING_LENGTH = 4_000;
const MAX_ARRAY_ITEMS = 100;
const MAX_OBJECT_KEYS = 100;
const MAX_DEPTH = 6;
const SENSITIVE_KEY = /(?:password|secret|token|(?:api[_-]?)?key|authorization|cookie|private[_-]?key|credential|^env$)/i;
const SENSITIVE_FLAG = /(?:password|secret|token|(?:api[_-]?)?key|authorization|cookie|private[_-]?key|credential)/i;

export function runtimeLogPath(stateDir) {
  return path.join(stateDir, RUNTIME_LOG_NAME);
}

export async function trimRuntimeLog(file, maxBytes = MAX_LOG_BYTES, keepBytes = LOG_KEEP_BYTES) {
  if (await fileSize(file) <= maxBytes) return false;
  const tail = await readTail(file, keepBytes);
  const firstCompleteLine = tail.content.indexOf('\n');
  const content = firstCompleteLine < 0 ? '' : tail.content.slice(firstCompleteLine + 1);
  await atomicWrite(file, content, 0o600);
  return true;
}

function boundedString(value) {
  const text = String(value);
  if (text.length <= MAX_STRING_LENGTH) return text;
  return `${text.slice(0, MAX_STRING_LENGTH)}…[truncated ${text.length - MAX_STRING_LENGTH} chars]`;
}

function redactFlag(value) {
  const text = boundedString(value);
  const [name] = text.split('=', 1);
  if (!SENSITIVE_FLAG.test(name)) return text;
  return text.includes('=') ? `${name}=[redacted]` : text;
}

export function redactArgs(args) {
  if (!Array.isArray(args)) return args;
  const result = [];
  let redactNext = false;
  for (const value of args.slice(0, MAX_ARRAY_ITEMS)) {
    const text = boundedString(value);
    if (redactNext) {
      result.push('[redacted]');
      redactNext = false;
      continue;
    }
    result.push(redactFlag(text));
    const name = text.split('=', 1)[0];
    redactNext = text === name && /^-{1,2}/.test(name) && SENSITIVE_FLAG.test(name);
  }
  if (args.length > MAX_ARRAY_ITEMS) result.push(`[truncated ${args.length - MAX_ARRAY_ITEMS} args]`);
  return result;
}

function sanitizeValue(value, key = '', depth = 0, seen = new WeakSet()) {
  if (SENSITIVE_KEY.test(key)) return '[redacted]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return boundedString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'function' || typeof value === 'symbol') return `[${typeof value}]`;
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) {
    const result = value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeValue(item, key, depth + 1, seen));
    if (value.length > MAX_ARRAY_ITEMS) result.push(`[truncated ${value.length - MAX_ARRAY_ITEMS} items]`);
    seen.delete(value);
    return result;
  }
  if (value instanceof Error) {
    const result = safeError(value, depth + 1, seen);
    seen.delete(value);
    return result;
  }
  if (typeof value === 'object') {
    const result = {};
    for (const [childKey, childValue] of Object.entries(value).slice(0, MAX_OBJECT_KEYS)) {
      result[childKey] = sanitizeValue(childValue, childKey, depth + 1, seen);
    }
    if (Object.keys(value).length > MAX_OBJECT_KEYS) result._truncated = true;
    seen.delete(value);
    return result;
  }
  seen.delete(value);
  return boundedString(value);
}

export function safeError(error, depth = 0, seen = new WeakSet()) {
  if (!error) return null;
  return sanitizeValue({
    name: error.name,
    code: error.code,
    exitCode: error.exitCode,
    message: error.message || String(error),
    details: error.details,
    stack: error.stack,
  }, 'error', depth, seen);
}

export class RuntimeLogger {
  constructor(stateDir, {
    component = 'runtime',
    logFile = null,
    maxBytes = MAX_LOG_BYTES,
    keepBytes = LOG_KEEP_BYTES,
  } = {}) {
    this.file = logFile || runtimeLogPath(stateDir);
    this.component = component;
    this.maxBytes = maxBytes;
    this.keepBytes = keepBytes;
    this.queue = Promise.resolve();
    this.writeCount = 0;
    this.closed = false;
  }

  async write(level, event, fields = {}) {
    if (this.closed) return null;
    let entry;
    try {
      const details = sanitizeValue(fields) || {};
      entry = {
        ...details,
        schemaVersion: RUNTIME_LOG_SCHEMA_VERSION,
        timestamp: nowIso(),
        pid: process.pid,
        component: this.component,
        level,
        event,
      };
    } catch {
      return null;
    }
    const line = `${JSON.stringify(entry)}\n`;
    const write = this.queue.then(async () => {
      try {
        await appendText(this.file, line);
        this.writeCount += 1;
        if (this.writeCount % 50 === 0 || await fileSize(this.file) > this.maxBytes) {
          await trimRuntimeLog(this.file, this.maxBytes, this.keepBytes);
        }
        return entry;
      } catch {
        // Diagnostics must never make a lifecycle command fail. The command's
        // own result and daemon-errors.log remain authoritative if this file
        // cannot be written.
        return null;
      }
    });
    this.queue = write.catch(() => null);
    return write;
  }

  info(event, fields = {}) {
    return this.write('info', event, fields);
  }

  debug(event, fields = {}) {
    return this.write('debug', event, fields);
  }

  warn(event, fields = {}) {
    return this.write('warn', event, fields);
  }

  error(event, error, fields = {}) {
    return this.write('error', event, { ...fields, error: safeError(error) });
  }

  async flush() {
    await this.queue;
  }

  close() {
    this.closed = true;
  }
}
