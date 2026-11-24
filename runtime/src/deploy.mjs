// Remote deploys of a ticket's branches. The workspace config names a deploy module
// (deploy.module) that plans and runs them; this module loads it, gives it a record store and
// git and gh commands, and runs dashboard deploys as detached CLI jobs.
// docs/deploy-modules.md describes the module interface.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RuntimeError, atomicWriteJson, ensureDir, nowIso, readJson, readTail, runtimeRoot } from './common.mjs';
import { createGh, createGit } from './github.mjs';
import { discoverTickets } from './registry.mjs';

const HISTORY_LIMIT = 20;
const FAILED_LOG_BYTES = 4 * 1024;
const DEPLOYER_FUNCTIONS = ['normalizeRoles', 'plan', 'confirmation', 'run', 'undeploy', 'describe'];

// One JSON record per ticket: the latest entry per role and the finished entries, newest first.
export class DeploymentStore {
  constructor(stateDir) {
    this.dir = path.join(stateDir, 'deployments');
  }

  file(ticketId) {
    return path.join(this.dir, `${ticketId.replace(/[^A-Za-z0-9._-]/g, '_')}.json`);
  }

  async read(ticketId) {
    return (await readJson(this.file(ticketId), null)) || { schemaVersion: '1', ticket: ticketId, roles: {}, history: [] };
  }

  async list() {
    let names = [];
    try { names = await fs.promises.readdir(this.dir); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    const records = [];
    for (const name of names.filter((item) => item.endsWith('.json')).sort()) {
      const record = await readJson(path.join(this.dir, name), null);
      if (record?.ticket) records.push(record);
    }
    return records;
  }

  async update(ticketId, role, fields) {
    await ensureDir(this.dir);
    const record = await this.read(ticketId);
    const entry = { ...(record.roles[role] || {}), ...fields, updatedAt: nowIso() };
    record.roles[role] = entry;
    if (['deployed', 'failed', 'removed'].includes(entry.status)) {
      record.history = [{ role, ...entry }, ...(record.history || [])].slice(0, HISTORY_LIMIT);
    }
    await atomicWriteJson(this.file(ticketId), record);
    return entry;
  }
}

export async function findDeployTicket(workspace, input) {
  const tickets = await discoverTickets(workspace);
  const wanted = String(input).toLowerCase();
  const ticket = tickets.find((item) => item.id.toLowerCase() === wanted || path.basename(item.root).toLowerCase() === wanted);
  if (!ticket) throw new RuntimeError('ticket-not-found', `No ticket workspace named ${input}`, { ticket: input });
  return ticket;
}

// A module reports an expected failure with an Error named DeployError that has a string code;
// ticketkit reports it as its own error with that code.
function reportedAsRuntimeError(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      if (error?.name === 'DeployError' && typeof error.code === 'string') {
        throw Object.assign(new RuntimeError(error.code, error.message, error.details), { fromDeployModule: true });
      }
      throw error;
    }
  };
}

// Loaded on first use, so a module that fails to load fails only the deploy commands. Node keeps
// the imported code, so the daemon uses a changed module after it restarts.
export async function loadDeployer(workspace, stateDir) {
  const file = workspace.deployModule;
  if (!file) throw new RuntimeError('deploy-not-configured', `${path.basename(workspace.configFile)} names no deploy module (deploy.module)`);
  let module;
  try {
    module = await import(pathToFileURL(file).href);
  } catch (error) {
    throw new RuntimeError('deploy-module-failed', `Cannot load the deploy module ${file}: ${error?.message || error}`, { module: file });
  }
  if (typeof module.createDeployer !== 'function') throw new RuntimeError('deploy-module-invalid', `${file} does not export createDeployer`, { module: file });
  const deployer = module.createDeployer({ store: new DeploymentStore(stateDir), gh: createGh({ configDir: workspace.ghConfigDir }), git: createGit() });
  const missing = [
    ...DEPLOYER_FUNCTIONS.filter((name) => typeof deployer?.[name] !== 'function'),
    ...(typeof deployer?.label === 'string' ? [] : ['label']),
    ...(Array.isArray(deployer?.removableRoles) ? [] : ['removableRoles']),
  ];
  if (missing.length) throw new RuntimeError('deploy-module-invalid', `The deployer from ${file} lacks ${missing.join(', ')}`, { module: file, missing });
  return {
    label: deployer.label,
    removableRoles: deployer.removableRoles,
    options: deployer.options || {},
    configuredRoles: (ticket) => (deployer.configuredRoles ? deployer.configuredRoles(ticket) : deployer.normalizeRoles(null)),
    ...Object.fromEntries(DEPLOYER_FUNCTIONS.map((name) => [name, reportedAsRuntimeError(deployer[name].bind(deployer))])),
  };
}

// Dashboard deploys run the CLI as a detached child with its output in
// <state-dir>/deployments/<TICKET>.log, so a daemon reload does not stop a deploy.
// One job runs per ticket; the last finished job stays visible until the next one.
export class DeployJobs {
  constructor({ stateDir, configFile, cliPath = path.join(runtimeRoot(), 'bin', 'ticketkit'), spawnFn = spawn }) {
    this.store = new DeploymentStore(stateDir);
    this.stateDir = stateDir;
    this.configFile = configFile;
    this.cliPath = cliPath;
    this.spawnFn = spawnFn;
    this.jobs = new Map();
  }

  current(ticketId) {
    return this.jobs.get(ticketId) || null;
  }

  start(ticketId, command, flags = []) {
    if (this.current(ticketId)?.running) throw new RuntimeError('deploy-in-progress', `A ${this.current(ticketId).command} for ${ticketId} is still running`);
    fs.mkdirSync(this.store.dir, { recursive: true, mode: 0o700 });
    const logFile = this.store.file(ticketId).replace(/\.json$/, '.log');
    const fd = fs.openSync(logFile, 'a', 0o600);
    fs.writeSync(fd, `\n# ${nowIso()} ${command} ${ticketId} ${flags.join(' ')}\n`);
    let child;
    try {
      child = this.spawnFn(process.execPath, [this.cliPath, command, ticketId, ...flags, '--yes', '--json', '--state-dir', this.stateDir, '--config', this.configFile], {
        cwd: runtimeRoot(),
        detached: true,
        stdio: ['ignore', fd, fd],
      });
    } finally {
      fs.closeSync(fd);
    }
    const job = { command, flags, running: true, pid: child.pid, startedAt: nowIso(), finishedAt: null, exitCode: null, error: null, logFile };
    this.jobs.set(ticketId, job);
    child.once('error', (error) => Object.assign(job, { running: false, finishedAt: nowIso(), error: { code: 'spawn-failed', message: error.message } }));
    child.once('exit', (code) => {
      Object.assign(job, { running: false, finishedAt: nowIso(), exitCode: code });
      if (code !== 0) void this.readError(job).then((error) => { job.error = error; });
    });
    child.unref();
    return job;
  }

  // The CLI prints its JSON result or error as the last line of the log.
  async readError(job) {
    const { content } = await readTail(job.logFile, FAILED_LOG_BYTES).catch(() => ({ content: '' }));
    const lines = content.trim().split('\n').reverse();
    for (const line of lines) {
      try {
        const value = JSON.parse(line);
        if (value?.error) return { code: value.error.code, message: value.error.message, runUrl: value.error.details?.runUrl || null };
      } catch {}
    }
    return { code: 'deploy-command-failed', message: `${job.command} exited with code ${job.exitCode}; see ${job.logFile}` };
  }
}
