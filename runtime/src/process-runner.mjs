import { spawn } from 'node:child_process';
import { atomicWriteJson } from './common.mjs';
import { RuntimeLogger, redactArgs } from './logger.mjs';

function valueAfter(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
}

const argv = process.argv.slice(2);
const separator = argv.indexOf('--');
if (separator < 0 || !argv[separator + 1]) {
  console.error('process-runner requires -- followed by a command');
  process.exit(64);
}

const command = argv[separator + 1];
const commandArgs = argv.slice(separator + 2);
const cwd = valueAfter(argv, '--cwd') || process.cwd();
const runtimeId = valueAfter(argv, '--runtime-id') || 'ticketkit-runtime-unknown';
const eventFile = valueAfter(argv, '--event-file');
const runtimeLogFile = valueAfter(argv, '--runtime-log');
const logger = runtimeLogFile ? new RuntimeLogger(null, { component: 'process-runner', logFile: runtimeLogFile }) : null;
const log = (level, event, fields = {}) => {
  if (!logger) return;
  void logger.write(level, event, fields);
};

log('info', 'process.wrapper.started', {
  runtimeId,
  ticket: valueAfter(argv, '--ticket'),
  role: valueAfter(argv, '--role'),
  wrapperPid: process.pid,
  cwd,
  command,
  args: redactArgs(commandArgs),
});

let child;
try {
  child = spawn(command, commandArgs, {
    cwd,
    env: process.env,
    stdio: 'inherit',
  });
} catch (error) {
  if (logger) void logger.error('process.child.spawn-failed', error, { runtimeId, cwd, command, args: redactArgs(commandArgs) });
  console.error(`[${runtimeId}] failed to spawn ${command}: ${error.message}`);
  process.exit(127);
}

let forwarding = false;
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    if (forwarding || !child || child.exitCode !== null) return;
    forwarding = true;
    log('info', 'process.signal.forwarded', { runtimeId, signal, wrapperPid: process.pid, childPid: child.pid });
    child.kill(signal);
  });
}

child.on('error', (error) => {
  console.error(`[${runtimeId}] child error: ${error.message}`);
  void (async () => {
    if (logger) await logger.error('process.child.error', error, { runtimeId, wrapperPid: process.pid, childPid: child?.pid || null });
    await recordExit({ code: 127, signal: null, error: error.message });
    await logger?.flush();
    process.exitCode = 127;
  })();
});

child.on('exit', (code, signal) => {
  void (async () => {
    if (logger) await logger.info('process.child.exited', { runtimeId, wrapperPid: process.pid, childPid: child?.pid || null, code: code ?? 1, signal: signal || null });
    await recordExit({ code: code ?? 1, signal: signal || null });
    await logger?.flush();
    process.exit(code ?? 1);
  })();
});

async function recordExit({ code, signal, error = null }) {
  if (!eventFile) return;
  try {
    await atomicWriteJson(eventFile, { runtimeId, wrapperPid: process.pid, childPid: child?.pid || null, code, signal, error, endedAt: new Date().toISOString() });
  } catch (writeError) {
    if (logger) void logger.error('process.exit-event.write-failed', writeError, { runtimeId, eventFile });
    console.error(`[${runtimeId}] Could not record exit: ${writeError.message}`);
  }
}
