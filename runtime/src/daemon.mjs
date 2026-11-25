import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  DEFAULT_RECONCILE_INTERVAL_MS,
  DEFAULT_START_TIMEOUT_MS,
  RuntimeError,
  atomicWriteJson,
  appendText,
  ensureDir,
  formatUrl,
  nowIso,
  readJson,
  readTail,
  readTailFrom,
  randomId,
  routeUrl,
  roleTempDir,
  safeName,
  sleep,
  trimLog,
} from './common.mjs';
import {
  StateStore,
  ensureStateRecord,
  logPath,
  resolveTicket,
  resolveArchivedTicket,
  setPorts,
  syncDiscoveredTickets,
} from './registry.mjs';
import {
  allocatePort,
  classifyConsoleFailure,
  classifyFailure,
  compileServicePatterns,
  startupReady,
  commandVersion,
  captureOwnedGroupAsync,
  processGroupPids,
  processGroupPidsAsync,
  executableOnPath,
  execFileBounded,
  groupAlive,
  groupAliveAsync,
  httpProbe,
  processInspectionAsync,
  processInfoAsync,
  processTableAsync,
  processSnapshotAsync,
  processMatches,
  processMatchesAsync,
  inspectPortOwners,
  isPortFree,
  signalOwnedGroupAsync,
  spawnManagedProcess,
  waitForGroupExitAsync,
} from './process-utils.mjs';
import { runtimeRoot } from './common.mjs';
import { loadWorkspace, placeholders, renderPattern } from './config.mjs';
import { RuntimeLogger, redactArgs, runtimeLogPath, trimRuntimeLog } from './logger.mjs';
import { startUiServer } from './ui-server.mjs';
import { syncTicketRepositories } from './git-sync.mjs';
import { FactoryReader } from './factory.mjs';
import { PhaseHistory } from './phase-history.mjs';
import { T3Threads } from './t3-threads.mjs';

const execFileAsync = execFileBounded;

const READ_ONLY_COMMANDS = new Set(['status', 'show', 'doctor', 'logs', 'archived', 'ping']);
// The commands that the provisioning, handoff, archive and session scripts run. install.sh checks the same list.
const WORKFLOW_COMMANDS = ['git', 'gh', 'jq', 'python3', 'rsync', 'perl', 'lsof', 'uuidgen', 'shasum', 'tar'];
const SLOW_OPERATION_MS = 750;
const READ_OBSERVATION_TTL_MS = 5_000;

async function gitHead(root) {
  if (!root) return null;
  try {
    const { stdout } = await execFileAsync('git', ['-C', root, 'rev-parse', 'HEAD'], { timeout: 3_000, maxBuffer: 4 * 1024 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

// The reachable flag of each dependency entry, for event logs.
function reachability(dependencies) {
  return Object.fromEntries(Object.entries(dependencies).flatMap(([name, entry]) => (entry && typeof entry === 'object' ? [[name, entry.reachable ?? null]] : [])));
}

function listenerPorts(addresses = []) {
  return [...new Set(addresses
    .map((address) => Number(String(address).match(/:(\d+)$/)?.[1]))
    .filter((port) => Number.isInteger(port) && port > 0))];
}

// The port an external service serves on, or null when no listener port is in
// the service's configured range. A dev server can also hold a reload port,
// often a higher one, so take the lowest port in range, in any listener order.
function listenerPort({ min, max }, addresses) {
  const inRange = listenerPorts(addresses).filter((port) => port >= min && port <= max);
  return inRange.length ? Math.min(...inRange) : null;
}

function canonicalPath(value) {
  if (!value) return null;
  try { return fsSync.realpathSync(value); } catch { return path.resolve(value); }
}

// Both paths are canonical.
function containsPath(root, candidate) {
  return Boolean(root && candidate && (candidate === root || candidate.startsWith(`${root}${path.sep}`)));
}

function isInside(root, candidate) {
  return containsPath(canonicalPath(root), canonicalPath(candidate));
}

// Canonical listener folders per observation. Status matches every listener against every
// ticket, so each folder resolves once per observation, not once per ticket and service.
const observedCanonicalPaths = new WeakMap();
function observedCanonicalPath(observation, value) {
  let paths = observedCanonicalPaths.get(observation);
  if (!paths) observedCanonicalPaths.set(observation, paths = new Map());
  if (!paths.has(value)) paths.set(value, canonicalPath(value));
  return paths.get(value);
}

function lsofExecutable() {
  return executableOnPath('lsof', process.env.PATH) || '/usr/sbin/lsof';
}

function keyFor(ticketId, role) {
  return `${ticketId}\u0000${role}`;
}

function nextRoleAction(state) {
  switch (state) {
    case 'ready':
    case 'unavailable':
      return 'none';
    case 'unmanaged':
      return 'adopt';
    case 'starting':
    case 'retrying':
    case 'unhealthy':
    case 'dependency-unavailable':
    case 'stopping':
      return 'poll';
    case 'orphaned':
      return 'inspect';
    case 'stopped':
    case 'failed':
      return 'start';
    case 'conflict':
      return 'poll';
    case 'stale':
      return 'prune';
    default:
      return 'inspect';
  }
}

function portConflictProbe(record, role, route, owners = []) {
  return {
    ok: false,
    status: null,
    detail: 'port-conflict',
    owners: owners.map((owner) => typeof owner === 'number' ? owner : owner?.pid).filter(Number.isInteger),
    url: routeUrl(record.ports?.[role], route),
  };
}

function portInspectionProbe(record, role, route) {
  return {
    ok: false,
    indeterminate: true,
    status: null,
    detail: 'port-inspection-unavailable',
    url: routeUrl(record.ports?.[role], route),
    route,
  };
}

async function publicProcessInfo(pid) {
  const info = await processInfoAsync(pid);
  return info ? { pid: info.pid, startedAt: info.startedAt } : null;
}

function publicUnmanaged(item) {
  return {
    role: item.role,
    pid: item.pid,
    ...(item.groupId ? { groupId: item.groupId } : {}),
    ...(item.port ? { port: item.port } : {}),
    ...(item.addresses?.length ? { addresses: item.addresses } : {}),
    ...(item.cwd ? { cwd: item.cwd } : {}),
    ...(item.startedAt ? { startedAt: item.startedAt } : {}),
  };
}

function adoptionIdentity(item) {
  return {
    role: item?.role || null,
    pid: Number(item?.pid) || null,
    groupId: Number(item?.groupId) || null,
    port: Number(item?.port) || null,
    addresses: [...new Set(item?.addresses || [])].sort(),
    cwd: item?.cwd || null,
    startedAt: item?.startedAt || null,
  };
}

function sameAdoptionSnapshot(expected = [], actual = []) {
  const normalize = (items) => items.map(adoptionIdentity).sort((a, b) => `${a.role}:${a.pid}`.localeCompare(`${b.role}:${b.pid}`));
  return JSON.stringify(normalize(expected)) === JSON.stringify(normalize(actual));
}

function stateFingerprint(state) {
  const snapshot = JSON.parse(JSON.stringify(state));
  delete snapshot.updatedAt;
  for (const collection of [snapshot.tickets || {}, snapshot.archivedTickets || {}]) {
    for (const record of Object.values(collection)) {
      delete record.updatedAt;
      delete record.unmanaged;
      for (const role of Object.values(record.roles || {})) {
        // Probe latency changes on every poll but does not represent a state
        // transition. Excluding it keeps reconciliation from rewriting state.json
        // every few seconds while retaining the useful probe result itself.
        if (role.lastProbe) delete role.lastProbe.elapsedMs;
        if (role.lastApplicationProbe) delete role.lastApplicationProbe.elapsedMs;
      }
    }
  }
  return JSON.stringify(snapshot);
}

function probeFingerprint(probe) {
  if (!probe) return null;
  const snapshot = { ...probe };
  delete snapshot.elapsedMs;
  return JSON.stringify(snapshot);
}

function inspectionSummary(observation) {
  if (observation?.indeterminate || !(observation?.processSnapshot instanceof Map)) {
    return {
      state: 'indeterminate',
      reason: observation?.reason || 'process-inspection-unavailable',
    };
  }
  return null;
}

function requestLogFields(request) {
  return {
    requestId: request.requestId || null,
    command: request.command || null,
    ticket: request.ticket || null,
    role: request.role || null,
    runtime: request.runtime === true,
    confirmed: typeof request.confirmed === 'boolean' ? request.confirmed : null,
    ports: request.ports && typeof request.ports === 'object' ? request.ports : null,
    timeoutMs: request.timeoutMs ?? null,
    rebuild: request.rebuild === true,
    action: request.action || null,
  };
}

function roleState(record, role) {
  record.roles ||= {};
  record.roles[role] ||= {
    desired: 'stopped',
    process: null,
    restartCount: 0,
    retryCount: 0,
    nextRetryAt: null,
    lastFailure: null,
    lastExit: null,
    lastProbe: null,
    lastApplicationProbe: null,
    startupApplicationPending: false,
    orphaned: null,
    launchMode: null,
  };
  record.roles[role].startupDeadlineExplicit ??= false;
  record.roles[role].launchMode ??= null;
  record.roles[role].everReady ??= false;
  record.roles[role].lastApplicationProbe ??= null;
  record.roles[role].startupApplicationPending ??= false;
  return record.roles[role];
}

function stateRecordKey(records, ticketId) {
  return Object.keys(records || {}).find((key) => String(records[key]?.id || '').toLowerCase() === String(ticketId || '').toLowerCase()) || null;
}

function recordHasLiveProcess(record, roles, processSnapshot) {
  if (!(processSnapshot instanceof Map)) return true;
  return roles.some((role) => {
    const state = roleState(record, role);
    if (state.orphaned) {
      if (!state.orphaned.groupId) return true;
      if (processGroupPids(state.orphaned.groupId, processSnapshot).length) return true;
    }
    return Boolean(
      (state.process && processMatches(state.process, processSnapshot))
      || groupAlive(state.process?.group, processSnapshot),
    );
  });
}

function processRef(process) {
  return process ? { pid: process.pid, identity: process.identity } : null;
}

function errorDetails(error) {
  return error instanceof RuntimeError
    ? { code: error.code, message: error.message, details: error.details }
    : { code: 'runtime-error', message: error?.message || String(error) };
}

export class RuntimeManager {
  constructor({ stateDir, workspace, config = {} } = {}) {
    this.stateDir = stateDir;
    this.workspace = workspace;
    // Services in start order; stops and cleanup walk it in reverse where they did before.
    this.services = workspace.services;
    this.roleOrder = this.services.map((service) => service.name);
    this.servicePatterns = new Map(this.services.map((service) => [service.name, compileServicePatterns(service)]));
    this.store = new StateStore(stateDir);
    this.factory = new FactoryReader({
      t3: new T3Threads({ database: config.t3StateDb ?? workspace.t3StateDb, environmentFile: config.t3EnvironmentFile }),
      sourceLabel: workspace.sourceLabel,
      history: stateDir ? new PhaseHistory(path.join(stateDir, 'phase-history.json')) : null,
    });
    this.state = null;
    this.children = new Map();
    this.startPromises = new Map();
    this.logger = config.logger || new RuntimeLogger(stateDir, { component: 'daemon' });
    this.dependencyCheck = config.dependencyCheck;
    this.dependencies = null;
    this.cacheObservations = config.cacheObservations === true;
    this.queue = Promise.resolve();
    this.lastPersistedFingerprint = null;
    this.lastProcessSnapshot = null;
    this.observation = { value: null, at: 0, pending: null, generation: 0 };
    this.observedUnmanaged = new Map();
    this.throttledErrors = new Map();
    this.dockerCheckCache = null;
    this.dependencyVersionCache = new Map();
    // ticketkit.json runtime.* holds the timing; a constructor option replaces one value for a test.
    const timing = workspace.runtime;
    this.config = {
      retryInitialMs: config.retryInitialMs ?? timing.retry_initial_ms,
      retryMaxMs: config.retryMaxMs ?? timing.retry_max_ms,
      maxRetries: config.maxRetries ?? timing.max_retries,
      startupDeadlineMs: config.startupDeadlineMs ?? timing.startup_deadline_ms,
      startupPollIntervalMs: config.startupPollIntervalMs ?? timing.startup_poll_interval_ms,
      applicationProbeTimeoutMs: config.applicationProbeTimeoutMs ?? timing.application_probe_timeout_ms,
      stopGraceMs: config.stopGraceMs ?? timing.stop_grace_ms,
      stopKillGraceMs: config.stopKillGraceMs ?? timing.stop_kill_grace_ms,
      portReleaseGraceMs: config.portReleaseGraceMs ?? timing.port_release_grace_ms,
      portReleaseStableMs: config.portReleaseStableMs ?? timing.port_release_stable_ms,
      latePortReleaseStableMs: config.latePortReleaseStableMs ?? timing.late_port_release_stable_ms,
      unhealthyGraceMs: config.unhealthyGraceMs ?? timing.unhealthy_grace_ms,
      reconcileIntervalMs: Number(config.reconcileIntervalMs || DEFAULT_RECONCILE_INTERVAL_MS),
      stableResetMs: Number(config.stableResetMs ?? 30_000),
      extraEnv: config.extraEnv || {},
    };
  }

  roleRoot(record, role) {
    const repo = this.services.find((service) => service.name === role)?.repo;
    return (repo && record.repoRoots?.[repo]) || null;
  }

  // The service that a name or one of its aliases selects.
  resolveService(name) {
    const service = this.services.find((item) => item.name === name || item.aliases.includes(name));
    if (!service) {
      const choices = this.services.map((item) => (item.aliases.length ? `${item.name} (${item.aliases.join(', ')})` : item.name));
      throw new RuntimeError('invalid-role', `Service must be one of: ${choices.join(', ')}`, { role: name ?? null });
    }
    return service.name;
  }

  selectRoles(role) {
    if (!role) return this.roleOrder;
    return [this.resolveService(role)];
  }

  startupDeadline(role) {
    return this.service(role).startup_deadline_ms ?? this.config.startupDeadlineMs;
  }

  // The services this ticket can run, in start order. Each needs its after
  // services in the same ticket.
  runnableRoles(record) {
    if (!this.services.length) throw new RuntimeError('no-services', `${path.basename(this.workspace.configFile)} declares no services`, { ticket: record.id });
    const runnable = this.roleOrder.filter((role) => this.roleRoot(record, role));
    if (!runnable.length) throw new RuntimeError('missing-worktree', `Ticket ${record.id} has no worktree for any service`, { ticket: record.id });
    for (const service of this.services.filter((candidate) => runnable.includes(candidate.name))) {
      const missing = service.after.find((name) => !runnable.includes(name));
      if (missing) throw new RuntimeError('missing-worktree', `Ticket ${record.id} has a ${service.name} worktree but no ${missing} worktree; ${service.name} starts after ${missing}`, { ticket: record.id, role: service.name, requires: missing });
    }
    return runnable;
  }

  async writeLog(level, event, fields = {}) {
    try {
      return await this.logger?.write(level, event, fields);
    } catch {
      // Logging is diagnostic support. A logging failure must not change the
      // lifecycle result that the caller is trying to inspect.
      return null;
    }
  }

  async writeError(event, error, fields = {}) {
    try {
      return await this.logger?.error(event, error, fields);
    } catch {
      return null;
    }
  }

  async writeThrottledError(event, error, fields = {}, windowMs = 10_000) {
    const key = `${event}|${error?.code || ''}|${error?.message || ''}`;
    const now = Date.now();
    const previous = this.throttledErrors.get(key);
    if (previous && now - previous.at < windowMs) {
      previous.suppressed += 1;
      return null;
    }
    this.throttledErrors.set(key, { at: now, suppressed: 0 });
    return this.writeError(event, error, {
      ...fields,
      ...(previous?.suppressed ? { suppressedSinceLastLog: previous.suppressed } : {}),
    });
  }

  async processEvent(process, fields = {}) {
    if (!process?.eventFile) return null;
    try {
      return await readJson(process.eventFile, null);
    } catch (error) {
      await this.writeError('role.event.read-failed', error, { ...fields, eventFile: process.eventFile });
      return null;
    }
  }

  async cleanupRoleArtifacts(record, role, { eventFile = null } = {}) {
    const runtimeRoleDir = roleTempDir(this.workspace.tempRoot, this.stateDir, record.id, role);
    const paths = [
      eventFile,
      runtimeRoleDir,
      path.join(this.stateDir, 'tmp', safeName(record.id), role),
    ].filter(Boolean);
    for (const target of paths) {
      try {
        await fs.rm(target, { recursive: true, force: true });
      } catch (error) {
        await this.writeError('role.artifact.cleanup-failed', error, { ticket: record.id, role, target });
      }
    }
    // Remove only empty runtime-owned parents. Keep the shared runtime root
    // in place so unrelated tickets and diagnostics remain untouched.
    for (const parent of [path.dirname(runtimeRoleDir), path.dirname(path.dirname(runtimeRoleDir))]) {
      try {
        await fs.rmdir(parent);
      } catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error?.code)) {
          await this.writeError('role.artifact.parent-cleanup-failed', error, { ticket: record.id, role, target: parent });
        }
      }
    }
  }

  async logOperation(event, fields, work) {
    const requestId = fields.requestId || randomId(event.replace(/[^A-Za-z0-9]+/g, '-'));
    const context = { ...fields, requestId };
    const startedAt = Date.now();
    const readOnly = ['runtime.status', 'runtime.show', 'runtime.doctor', 'runtime.archived'].includes(event);
    if (!readOnly) await this.writeLog('info', `${event}.requested`, context);
    try {
      const result = await work();
      const durationMs = Date.now() - startedAt;
      if (!readOnly) await this.writeLog('info', `${event}.succeeded`, { ...context, durationMs });
      if (readOnly && durationMs >= SLOW_OPERATION_MS) {
        await this.writeLog('warn', 'runtime.operation.slow', { ...context, operation: event, durationMs });
      }
      return result;
    } catch (error) {
      await this.writeError(`${event}.failed`, error, { ...context, durationMs: Date.now() - startedAt });
      throw error;
    }
  }

  async init() {
    return this.logOperation('manager.init', { stateDir: this.stateDir, workspaceRoot: this.workspace.root }, async () => {
      this.state = await this.store.load();
      const quarantinedState = this.store.lastQuarantinedFile;
      let startupDeadlinesNormalized = false;
      for (const record of Object.values(this.state.tickets || {})) {
        for (const role of this.roleOrder) {
          const state = roleState(record, role);
          const defaultDeadline = this.startupDeadline(role);
          const deadline = Number(state.startupDeadlineMs);
          const missingDeadline = !Number.isFinite(deadline) || deadline <= 0;
          // Pre-marker state only needs the known frontend-default migration.
          // Preserve any non-default value because it may have come from an
          // explicit timeout supplied by an older CLI.
          const legacyDefault = !state.startupDeadlineExplicit && deadline === DEFAULT_START_TIMEOUT_MS && defaultDeadline !== DEFAULT_START_TIMEOUT_MS;
          if (missingDeadline || legacyDefault) {
            state.startupDeadlineMs = defaultDeadline;
            startupDeadlinesNormalized = true;
          }
        }
      }
      this.lastPersistedFingerprint = quarantinedState || this.store.lastDerivedStateRemoved || startupDeadlinesNormalized ? null : stateFingerprint(this.state);
      if (quarantinedState) {
        await this.writeLog('warn', 'state.quarantined', {
          file: this.store.file,
          quarantinedFile: quarantinedState,
          reason: this.store.lastQuarantineReason || 'invalid-state',
        });
      }
      const synced = await syncDiscoveredTickets(this.state, this.workspace);
      if (synced.changed || quarantinedState || this.store.lastDerivedStateRemoved || startupDeadlinesNormalized) await this.persist();
      try {
        await this.reconcile({ allowLaunch: false });
      } catch (error) {
        await this.writeError('manager.init.reconcile-failed', error, { stateDir: this.stateDir, workspaceRoot: this.workspace.root });
      }
      return this;
    });
  }

  async persist() {
    // `unmanaged` is a live observation, not a durable ownership claim. A
    // stale copy can make a healthy ticket look adoptable after a restart.
    for (const collection of [this.state?.tickets || {}, this.state?.archivedTickets || {}]) {
      for (const record of Object.values(collection)) delete record.unmanaged;
    }
    const fingerprint = stateFingerprint(this.state);
    if (fingerprint === this.lastPersistedFingerprint) return false;
    for (const record of Object.values(this.state.tickets)) record.updatedAt = nowIso();
    await this.store.save(this.state);
    this.lastPersistedFingerprint = stateFingerprint(this.state);
    return true;
  }

  async sync({ persistChanges = true, includeDismissed = false } = {}) {
    const result = await syncDiscoveredTickets(this.state, this.workspace, { includeDismissed });
    if (result.changed && persistChanges) await this.persist();
    return result;
  }

  async observe({ force = false, maxAgeMs = READ_OBSERVATION_TTL_MS } = {}) {
    const fresh = this.observation.value && Date.now() - this.observation.at <= maxAgeMs;
    if (!force && (fresh || (this.observation.value && this.observation.pending))) return this.observation.value;
    if (this.observation.pending) return this.observation.pending;
    const generation = this.observation.generation;
    const pending = this.inspectListeners({ includeProcessSnapshot: true })
      .then((value) => {
        if (this.observation.generation === generation) {
          this.observation.value = value;
          this.observation.at = Date.now();
        }
        return value;
      })
      .finally(() => {
        if (this.observation.pending === pending) this.observation.pending = null;
      });
    this.observation.pending = pending;
    return pending;
  }

  invalidateObservation() {
    this.observation.value = null;
    this.observation.at = 0;
    this.observation.generation += 1;
    this.observation.pending = null;
  }

  async withMutation(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  async ticketFor(input, { register = true, persistChanges = true, includeDismissed = false } = {}) {
    const synced = await this.sync({ persistChanges, includeDismissed });
    const ticket = resolveTicket(this.state, synced.discovered, input, { scanRoot: this.workspace.root });
    if (!register) return ticket;
    return ensureStateRecord(this.state, ticket, this.roleOrder);
  }

  clearDismissal(record) {
    const key = stateRecordKey(this.state.dismissedTickets, record?.id);
    if (!key) return false;
    delete this.state.dismissedTickets[key];
    return true;
  }

  async ticketRecord(input, { allowArchived = false, persistChanges = false } = {}) {
    const synced = await this.sync({ persistChanges });
    try {
      const ticket = resolveTicket(this.state, synced.discovered, input, { scanRoot: this.workspace.root });
      return { record: ensureStateRecord(this.state, ticket, this.roleOrder), archived: false };
    } catch (error) {
      if (!allowArchived || error?.code !== 'ticket-not-found') throw error;
      return { record: resolveArchivedTicket(this.state, input, { scanRoot: this.workspace.root }), archived: true };
    }
  }

  async ownershipForMutation(record) {
    const inspected = await this.inspectListeners({ includeProcessSnapshot: true });
    if (inspected?.indeterminate || !(inspected?.processSnapshot instanceof Map)) {
      throw new RuntimeError(
        'process-inspection-indeterminate',
        `Could not verify process ownership for ${record.id}; refusing to change its runtime record`,
        { ticket: record.id, next: 'inspect' },
      );
    }
    const unmanagedResult = await this.findUnmanagedResult(record, inspected);
    if (unmanagedResult.indeterminate) {
      throw new RuntimeError(
        'process-inspection-indeterminate',
        `Could not verify process ownership for ${record.id}; refusing to change its runtime record`,
        { ticket: record.id, next: 'inspect' },
      );
    }
    return { inspected, unmanaged: unmanagedResult.services };
  }

  async autoRemoveMissingRecords(records, inspected, unmanagedById) {
    const processSnapshot = inspected?.processSnapshot;
    if (inspected?.indeterminate || !(processSnapshot instanceof Map) || !(unmanagedById instanceof Map)) return [];
    const removed = [];
    for (const candidate of records || []) {
      let rootExists = true;
      try { await fs.access(candidate.root); } catch { rootExists = false; }
      if (rootExists) continue;

      const collection = candidate?.archivedAt ? this.state.archivedTickets : this.state.tickets;
      const key = stateRecordKey(collection, candidate.id);
      const record = key ? collection[key] : null;
      if (!record || !unmanagedById.has(record.id) || unmanagedById.get(record.id)?.length) continue;
      if (recordHasLiveProcess(record, this.roleOrder, processSnapshot)) continue;

      for (const role of [...this.roleOrder].reverse()) await this.cleanupRoleArtifacts(record, role);
      delete collection[key];
      const item = { id: record.id, root: record.root || null };
      removed.push(item);
      await this.writeLog('info', 'ticket.auto-removed', {
        ticket: record.id,
        root: record.root || null,
        reason: 'worktree-missing',
        archived: Boolean(candidate?.archivedAt),
        ports: { ...record.ports },
      });
    }
    if (removed.length) await this.persist();
    return removed;
  }

  reservedPorts(excludeId = null) {
    const reserved = new Set();
    for (const record of Object.values(this.state.tickets || {})) {
      if (record.id === excludeId) continue;
      for (const port of Object.values(record.ports || {})) if (port) reserved.add(port);
    }
    return reserved;
  }

  // Keeps each runnable role's port unless the request names one, and allocates the rest from the service's range.
  async assignPorts(record, requested = {}) {
    const roles = this.runnableRoles(record);
    const previous = { ...record.ports };
    for (const role of Object.keys(requested)) {
      if (!roles.includes(role)) throw new RuntimeError('missing-worktree', `Ticket ${record.id} has no ${role} service for the requested port`, { ticket: record.id, role });
    }
    const reserved = this.reservedPorts(record.id);
    const ports = {};
    for (const role of roles) {
      const port = requested[role] ?? record.ports[role] ?? null;
      ports[role] = port === null ? null : Number(port);
      if (ports[role] && reserved.has(ports[role])) throw new RuntimeError('port-assigned', `${role} port ${ports[role]} is assigned to another ticket`, { role, port: ports[role] });
    }
    for (const role of roles) {
      const requestedPort = ports[role];
      if (requestedPort && requestedPort !== record.ports?.[role]) {
        const inspection = await inspectPortOwners(requestedPort);
        if (!inspection.available) {
          if (!await isPortFree(requestedPort)) {
            throw new RuntimeError('port-conflict', `${role} port ${requestedPort} is already occupied by another process`, { role, port: requestedPort, owners: [] });
          }
          continue;
        }
        const owners = inspection.owners;
        if (owners.length) {
          const ownerDetails = await Promise.all(owners.map(async (pid) => ({ pid, process: await publicProcessInfo(pid) })));
          throw new RuntimeError('port-conflict', `${role} port ${requestedPort} is already owned by another process`, { role, port: requestedPort, owners: ownerDetails });
        }
      }
    }
    const used = new Set([...reserved, ...Object.values(ports).filter(Boolean)]);
    for (const role of roles) {
      if (ports[role]) continue;
      ports[role] = await allocatePort({ ...this.services.find((service) => service.name === role).port, reserved: used });
      used.add(ports[role]);
    }
    setPorts(record, this.roleOrder, ports);
    return this.roleOrder.filter((role) => (previous[role] ?? null) !== (record.ports[role] ?? null));
  }

  // The services to restart when these services' ports change: the services
  // themselves and each service whose run or env reads one of their ports. A
  // reader keeps its own port, so the services that read the reader keep running.
  portReaders(changed) {
    return this.roleOrder.filter((role) => {
      const { run, env } = this.service(role);
      return changed.includes(role) || [...run, ...Object.values(env)].some((text) => placeholders(text).some((field) => changed.includes(field.split(':')[1])));
    });
  }

  service(role) {
    return this.services.find((service) => service.name === role);
  }

  // The port that adoption gives an external service: its own port, or the
  // recorded port when a running managed service reads it, so the reader keeps running.
  adoptionPort(record, role, externalPort, running) {
    const read = this.portReaders([role]).some((reader) => running.has(reader));
    return read ? record.ports?.[role] || this.service(role).port.preferred : externalPort;
  }

  // The folder, command, and env for one service, from its run and env templates.
  // A service the ticket lacks resolves to its preferred port.
  launchSpec(record, role, { tempDir, diagnosticsDir, buildMode }) {
    const service = this.service(role);
    const root = this.roleRoot(record, role);
    if (!root) throw new RuntimeError('missing-worktree', `Ticket ${record.id} has no ${service.repo} worktree in its manifest`, { ticket: record.id, role });
    const values = { repo_root: root, ticket: record.id, temp_dir: tempDir, diagnostics_dir: diagnosticsDir, build_mode: buildMode };
    for (const other of this.services) {
      const port = record.ports?.[other.name] || other.port.preferred;
      values[`port:${other.name}`] = port;
      values[`url:${other.name}`] = formatUrl(port);
    }
    values.port = values[`port:${role}`];
    values.url = values[`url:${role}`];
    const [command, ...args] = service.run.map((part) => renderPattern(part, values));
    const envPath = this.state.environmentPath || process.env.PATH || '';
    const executable = command.includes('/') ? path.resolve(path.dirname(this.workspace.configFile), command) : executableOnPath(command, envPath);
    if (!executable) throw new RuntimeError('dependency-unavailable', `${command} is not available on the captured PATH`, { role, command, path: envPath });
    const env = Object.fromEntries(Object.entries(service.env).map(([key, value]) => [key, renderPattern(value, values)]));
    const usesDiagnostics = [...service.run, ...Object.values(service.env)].some((part) => part.includes('{diagnostics_dir}'));
    return { cwd: root, command: executable, args, env, diagnosticsDir: usesDiagnostics ? diagnosticsDir : null };
  }

  async portConflict(record, role, processSnapshot = null) {
    const port = record.ports?.[role];
    if (!port) return null;
    const inspection = await inspectPortOwners(port);
    if (!inspection.available) {
      // lsof can fail transiently. A bind check still distinguishes a free
      // port from a foreign listener without inventing owner PIDs.
      if (await isPortFree(port)) return null;
      return { role, port, owners: [], inspectionUnavailable: true };
    }
    const owners = inspection.owners;
    if (!owners.length) return null;
    const current = await processMatchesAsync(roleState(record, role).process, processSnapshot);
    // A running wrapper may have a launcher child as the listener. Its child
    // PID is not an independent owner; the wrapper identity remains the
    // authority we can safely signal. A conflict is checked before a new wrapper is spawned.
    if (current) return null;
    const ownerDetails = await Promise.all(owners.map(async (pid) => ({ pid, process: await publicProcessInfo(pid) })));
    return { role, port, owners: ownerDetails };
  }

  async spawnRole(record, role, { resetFailure = false, buildMode = null } = {}) {
    const state = roleState(record, role);
    const { rebuild } = this.service(role);
    const selectedBuildMode = rebuild ? (buildMode || state.launchMode || 'warm') : null;
    if (rebuild) state.launchMode = selectedBuildMode;
    const existing = await processMatchesAsync(state.process);
    if (existing) {
      state.process.startedAt ||= existing.startedAt;
      await this.writeLog('debug', 'role.process.reused', {
        ticket: record.id,
        role,
        pid: state.process.pid,
        port: record.ports?.[role] || null,
      });
      return { reused: true, process: state.process };
    }
    const conflict = await this.portConflict(record, role);
    if (conflict) {
      state.lastProbe = portConflictProbe(record, role, this.service(role).ready.path, conflict.owners);
      state.lastFailure = { kind: 'port-conflict', message: `Port ${conflict.port} is already owned by another process`, at: nowIso(), details: conflict };
      state.nextRetryAt = null;
      // A foreign listener is not a failed child. Keep the crash retry budget
      // intact and let the background reconcile retry when the port clears.
      state.retryCount = 0;
      await this.persist();
      const error = new RuntimeError('port-conflict', state.lastFailure.message, conflict);
      await this.writeError('role.spawn.port-conflict', error, { ticket: record.id, role, port: conflict.port });
      throw error;
    }
    const runtimeId = `ticketkit-runtime:${safeName(record.id)}:${role}:${randomId()}`;
    const ticketLog = logPath(this.stateDir, record, role);
    const eventFile = path.join(this.stateDir, 'events', `${safeName(record.id)}-${role}-${randomId()}.json`);
    const tempDir = roleTempDir(this.workspace.tempRoot, this.stateDir, record.id, role);
    const paths = this.launchSpec(record, role, { tempDir, diagnosticsDir: path.join(path.dirname(ticketLog), `${role}-diagnostics`), buildMode: selectedBuildMode });
    const spawnDetails = {
      ticket: record.id,
      role,
      port: record.ports?.[role] || null,
      cwd: paths.cwd,
      command: paths.command,
      args: redactArgs(paths.args),
      tempDir,
      ...(rebuild ? { buildMode: selectedBuildMode } : {}),
      ...(paths.diagnosticsDir ? { diagnosticsDir: paths.diagnosticsDir } : {}),
    };
    await this.writeLog('info', 'role.spawn.requested', spawnDetails);
    try {
      await fs.access(paths.cwd, fsSync.constants.R_OK | fsSync.constants.X_OK);
    } catch (error) {
      const missing = new RuntimeError('missing-worktree', `${role} worktree is not available: ${paths.cwd}`, { role, path: paths.cwd });
      await this.writeError('role.spawn.failed', missing, { ...spawnDetails, cause: error?.code || error?.message });
      throw missing;
    }
    try {
      await fs.access(paths.command, fsSync.constants.X_OK);
    } catch (error) {
      const missing = new RuntimeError('missing-launcher', `Executable is not available: ${paths.command}`, { role, command: paths.command });
      await this.writeError('role.spawn.failed', missing, { ...spawnDetails, cause: error?.code || error?.message });
      throw missing;
    }
    const envPath = this.state.environmentPath || process.env.PATH || '';
    const env = {
      ...process.env,
      ...this.config.extraEnv,
      ...paths.env,
      PATH: envPath,
      TICKETKIT_RUNTIME_ID: runtimeId,
      TICKETKIT_TICKET: record.id,
      TICKETKIT_SERVICE: role,
      // Most toolchains read one of these variables for temporary files.
      // Keep every ticket role out of the shared macOS temp root so a failed
      // build or a cancelled retry cannot collide with another ticket.
      TICKETKIT_TMPDIR: tempDir,
      TMPDIR: tempDir,
      TMP: tempDir,
      TEMP: tempDir,
      TEMPDIR: tempDir,
    };
    await ensureDir(tempDir);
    if (paths.diagnosticsDir) await ensureDir(paths.diagnosticsDir);
    await ensureDir(path.dirname(eventFile));
    let spawned;
    try {
      spawned = await spawnManagedProcess({
        runnerPath: path.join(runtimeRoot(), 'src', 'process-runner.mjs'),
        runtimeId,
        ticketId: record.id,
        role,
        cwd: paths.cwd,
        command: paths.command,
        args: paths.args,
        env,
        logFile: ticketLog,
        eventFile,
        runtimeLogFile: runtimeLogPath(this.stateDir),
      });
    } catch (error) {
      await this.writeError('role.spawn.failed', error, { ...spawnDetails, runtimeId, eventFile, logFile: ticketLog });
      await this.cleanupRoleArtifacts(record, role, { eventFile });
      throw error;
    }
    const spawnedInfo = await processInfoAsync(spawned.child.pid);
    // A rebuild service builds from its worktree at start, so a later commit
    // leaves it running older code until it restarts.
    const sourceHead = this.service(role).rebuild ? await gitHead(this.roleRoot(record, role)) : null;
    state.process = {
      pid: spawned.child.pid,
      identity: runtimeId,
      ticket: record.id,
      role,
      // A missing process snapshot is uncertainty, not a new timestamp. A
      // synthetic timestamp would make a later PID-reuse check meaningless.
      startedAt: spawnedInfo?.startedAt || null,
      startedAtMs: Date.now(),
      command: paths.command,
      args: paths.args,
      cwd: paths.cwd,
      eventFile,
      logFile: ticketLog,
      logStartBytes: spawned.logStartBytes,
      ...(sourceHead ? { sourceHead } : {}),
    };
    this.invalidateObservation();
    state.process.group = await captureOwnedGroupAsync(state.process);
    if (!resetFailure && state.lastFailure) state.restartCount = Number(state.restartCount || 0) + 1;
    state.lastProbe = null;
    state.lastApplicationProbe = null;
    state.startupApplicationPending = true;
    state.healthySince = null;
    state.unhealthySince = null;
    state.everReady = false;
    record.logs[role] = ticketLog;
    if (resetFailure) {
      state.retryCount = 0;
      state.nextRetryAt = null;
      state.lastFailure = null;
      state.lastExit = null;
    }
    this.children.set(keyFor(record.id, role), spawned.child);
    spawned.child.on('exit', (code, signal) => {
      void this.withMutation(async () => {
        await this.handleChildExit(record.id, role, spawned.child.pid, code, signal);
      }).catch((error) => this.writeError('role.child-exit.reconcile-failed', error, {
        ticket: record.id,
        role,
        pid: spawned.child.pid,
        code,
        signal: signal || null,
      }));
    });
    await this.writeLog('info', 'role.spawned', {
      ...spawnDetails,
      runtimeId,
      wrapperPid: spawned.child.pid,
      groupId: state.process.group?.pgid || null,
      eventFile,
      logFile: ticketLog,
    });
    await this.persist();
    return { reused: false, process: state.process };
  }

  async handleChildExit(ticketId, role, pid, code, signal) {
    const record = Object.values(this.state.tickets).find((candidate) => candidate.id === ticketId);
    if (!record) return;
    const state = roleState(record, role);
    if (!state.process || state.process.pid !== pid) return;
    this.children.delete(keyFor(ticketId, role));
    const exitedProcess = state.process;
    const intentional = state.desired === 'stopped';
    const event = await this.processEvent(exitedProcess, { ticket: ticketId, role, pid });
    const identity = exitedProcess.identity;
    await this.writeLog(intentional ? 'info' : 'warn', 'role.process.exited', {
      ticket: ticketId,
      role,
      pid,
      identity,
      code,
      signal: signal || null,
      intentional,
      event: event ? { code: event.code, signal: event.signal, endedAt: event.endedAt } : null,
    });
    let stopError = null;
    try {
      await this.stopRole(record, role, {
        persistDesired: false,
        allowRetryAfterOwnershipUncertain: state.desired === 'running',
      });
    } catch (error) {
      // Child-exit handlers are launched with `void`; never let a teardown
      // uncertainty become an unhandled mutation rejection. stopRole has
      // already persisted an orphan marker when the group is unsafe.
      stopError = error;
      await this.writeError('role.child-exit.stop-failed', error, { ticket: ticketId, role, pid });
    }
    state.process = null;
    state.lastExit = { at: nowIso(), pid, identity, code, signal, event: event ? { code: event.code, signal: event.signal, endedAt: event.endedAt } : null };
    if (state.orphaned || stopError) {
      state.nextRetryAt = null;
    } else if (intentional) {
      state.nextRetryAt = null;
    } else {
      await this.scheduleFailure(record, role, 'process-exit', exitedProcess);
    }
    await this.persist();
  }

  async scheduleFailure(record, role, kind = 'process-exit', attemptProcess = null) {
    const state = roleState(record, role);
    const processRecord = attemptProcess || state.process;
    state.retryCount = Number(state.retryCount || 0) + 1;
    let log = '';
    try {
      const tail = await readTailFrom(
        logPath(this.stateDir, record, role),
        processRecord?.logStartBytes || 0,
        16 * 1024,
      );
      log = tail.content;
      kind = classifyFailure(log, this.servicePatterns.get(role).failures);
    } catch (error) {
      // Preserve the process-exit classification if the log disappeared.
      await this.writeError('role.failure-log.read-failed', error, { ticket: record.id, role });
    }
    state.lastFailure = {
      kind,
      message: kind === 'dependency-unavailable'
        ? 'Launcher reported an unavailable local dependency'
        : kind === 'build-failed'
          ? 'Launcher reported a build failure'
          : 'Managed process exited unexpectedly',
      at: nowIso(),
      log: logPath(this.stateDir, record, role),
    };
    if (state.retryCount <= this.config.maxRetries) {
      const delay = Math.min(this.config.retryMaxMs, this.config.retryInitialMs * (2 ** Math.max(0, state.retryCount - 1)));
      state.nextRetryAt = new Date(Date.now() + delay).toISOString();
    } else {
      state.nextRetryAt = null;
    }
    await this.writeLog(state.nextRetryAt ? 'warn' : 'error', 'role.retry.updated', {
      ticket: record.id,
      role,
      kind,
      retryCount: state.retryCount,
      maxRetries: this.config.maxRetries,
      nextRetryAt: state.nextRetryAt,
      logFile: state.lastFailure.log,
    });
  }

  async waitForPortFree(port, { timeoutMs = this.config.portReleaseGraceMs, stableMs = this.config.portReleaseStableMs } = {}) {
    if (!port) return true;
    const deadline = Date.now() + timeoutMs;
    let freeSince = null;
    while (Date.now() < deadline) {
      // lsof already answers the question we need here. The bind probe is a
      // fallback for an unavailable lsof, not a second check on every poll.
      const inspection = await inspectPortOwners(port);
      const free = inspection.available ? inspection.owners.length === 0 : await isPortFree(port);
      if (free) {
        freeSince ||= Date.now();
        if (Date.now() - freeSince >= stableMs) return true;
      } else {
        freeSince = null;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await sleep(Math.min(250, remaining));
    }
    return Boolean(freeSince && Date.now() - freeSince >= stableMs);
  }

  async stopRole(record, role, { persistDesired = true, allowRetryAfterOwnershipUncertain = false } = {}) {
    const state = roleState(record, role);
      await this.writeLog('info', 'role.stop.requested', {
      ticket: record.id,
      role,
      persistDesired,
      pid: state.process?.pid || null,
      groupId: state.process?.group?.pgid || null,
    });
    if (state.orphaned && !state.process) {
      const snapshot = await processTableAsync().catch(() => null);
      if (!(snapshot instanceof Map)) {
        throw new RuntimeError('process-ownership-uncertain', `Could not inspect the orphaned ${role} process group before stopping it`, { ticket: record.id, role, groupId: state.orphaned.groupId || null });
      }
      if (!state.orphaned.groupId) {
        throw new RuntimeError('orphaned-process', `The orphaned ${role} process has no verifiable group; inspect it before retrying`, { ticket: record.id, role, next: 'inspect' });
      }
      if (processGroupPids(state.orphaned.groupId, snapshot).length) {
        throw new RuntimeError('orphaned-process', `The orphaned ${role} process group ${state.orphaned.groupId} is still present; inspect it before retrying`, { ticket: record.id, role, groupId: state.orphaned.groupId, next: 'inspect' });
      }
      // A fresh snapshot proved that the uncertain group is gone. It is now
      // safe to clear the guard and remove only this role's artifacts.
      state.orphaned = null;
      state.lastFailure = null;
      await this.cleanupRoleArtifacts(record, role);
      await this.persist();
    }
    if (persistDesired) {
      state.desired = 'stopped';
      state.nextRetryAt = null;
      // Persist the stop intent before signalling. If the daemon exits during
      // teardown, a later daemon must not interpret the old running intent as
      // permission to relaunch the role.
      await this.persist();
    }
    const process = state.process;
    const waitForLatePortBind = !state.everReady || ['start-timeout', 'build-failed', 'process-exit'].includes(state.lastFailure?.kind);
    let group = null;
    let processStopped = !process;
    try {
      if (process) {
        group = await captureOwnedGroupAsync(process) || process.group || null;
        if (!group?.pgid) {
          const snapshot = await processTableAsync().catch(() => null);
          if (!(snapshot instanceof Map)) {
            throw new RuntimeError('process-ownership-uncertain', 'Could not inspect the managed process before stopping it', { pid: process.pid });
          }
          if (!processMatches(process, snapshot)) {
            processStopped = true;
          } else {
            throw new RuntimeError('process-ownership-uncertain', 'Managed process has no verified process group; refusing to stop it', { pid: process.pid });
          }
        }
      }
      if (group && !processStopped) {
        await signalOwnedGroupAsync(group, 'SIGTERM');
        await this.writeLog('info', 'role.signal.sent', { ticket: record.id, role, signal: 'SIGTERM', groupId: group.pgid });
        const exited = await waitForGroupExitAsync(group, this.config.stopGraceMs);
        if (!exited) {
          const alive = await groupAliveAsync(group);
          if (alive === null) throw new RuntimeError('process-ownership-uncertain', 'Could not verify the managed process group after the stop grace period', { pgid: group.pgid });
          if (alive) {
            await this.writeLog('warn', 'role.stop.escalated', { ticket: record.id, role, signal: 'SIGKILL', groupId: group.pgid });
            await signalOwnedGroupAsync(group, 'SIGKILL');
            if (!await waitForGroupExitAsync(group, this.config.stopKillGraceMs)) throw new RuntimeError('stop-timeout', 'Managed process group did not exit', { pgid: group.pgid });
          }
        }
        processStopped = true;
      }
      if (processStopped && process && waitForLatePortBind) {
        const port = record.ports?.[role];
        if (port && !await this.waitForPortFree(port, { stableMs: this.config.latePortReleaseStableMs })) {
          throw new RuntimeError('stop-timeout', `Managed ${role} port ${port} did not remain free after stopping the process`, { role, port });
        }
      } else if (processStopped && process) {
        const port = record.ports?.[role];
        if (port && !await this.waitForPortFree(port)) {
          throw new RuntimeError('stop-timeout', `Managed ${role} port ${port} did not become free after stopping the process`, { role, port });
        }
      }
    } catch (error) {
      const orphaningCodes = new Set(['process-ownership-uncertain', 'signal-failed', 'stop-timeout']);
      if (!(error instanceof RuntimeError) || !orphaningCodes.has(error.code)) throw error;
      await this.writeError(`role.stop.${error.code}`, error, { ticket: record.id, role, groupId: group?.pgid || null });
      if (allowRetryAfterOwnershipUncertain && state.desired === 'running' && error.code === 'process-ownership-uncertain') {
        // The wrapper already exited, so the caller can schedule the next
        // attempt. Do not signal or delete anything that may be an unverified
        // descendant; the next spawn will still be blocked by its port owner.
        this.children.delete(keyFor(record.id, role));
        state.process = null;
        state.orphaned = null;
        state.nextRetryAt = null;
        this.invalidateObservation();
        await this.persist();
        await this.writeLog('warn', 'role.stop.ownership-uncertain.retrying', {
          ticket: record.id,
          role,
          pid: process?.pid || null,
          groupId: group?.pgid || null,
        });
        return record;
      }
      if (error.code === 'stop-timeout' && record.ports?.[role]) {
        const inspection = await inspectPortOwners(record.ports[role]);
        const groupMembers = new Set((group?.members || []).map((member) => Number(member.pid)).filter((pid) => Number.isInteger(pid)));
        const foreignOwners = inspection.available
          ? inspection.owners.filter((pid) => !groupMembers.has(pid))
          : [];
        const managedGroupGone = group
          ? await groupAliveAsync(group) === false
          : !state.process;
        if (foreignOwners.length && managedGroupGone) {
          // The managed group is gone, but another process won the port. Do
          // not quarantine the ticket as an orphan or consume its retry
          // budget; the foreign listener remains observable and retryable.
          this.children.delete(keyFor(record.id, role));
          state.process = null;
          state.orphaned = null;
          state.lastFailure = {
            kind: 'port-conflict',
            message: `Port ${record.ports[role]} is owned by another process after the managed group stopped`,
            at: nowIso(),
            details: { role, port: record.ports[role], owners: foreignOwners },
          };
          state.retryCount = 0;
          state.nextRetryAt = null;
          this.invalidateObservation();
          await this.persist();
          await this.writeLog('warn', 'role.stop.port-conflict', {
            ticket: record.id,
            role,
            port: record.ports[role],
            owners: foreignOwners,
            explicitStop: persistDesired,
          });
          return record;
        }
      }
      // The group can no longer be proved safe to signal or did not exit.
      // Keep a small marker so reconciliation does not immediately relaunch
      // another server on top of an unknown process.
      this.children.delete(keyFor(record.id, role));
      state.process = null;
      state.orphaned = {
        pid: process?.pid || null,
        groupId: group?.pgid || null,
        reason: error.code,
        at: nowIso(),
      };
      state.lastFailure = {
        kind: 'orphaned',
        message: 'Managed process could not be safely stopped; inspect the process group before retrying',
        at: nowIso(),
        details: { code: error.code, pgid: group?.pgid || null },
      };
      state.nextRetryAt = null;
      this.invalidateObservation();
      await this.persist();
      await this.writeLog('error', 'role.orphaned', {
        ticket: record.id,
        role,
        groupId: group?.pgid || null,
        pid: process?.pid || null,
        reason: error.code,
      });
      // A stop failure is not a successful lifecycle operation. The orphan
      // marker is durable, and the caller must see the error instead of
      // immediately launching another process on the same port.
      throw error;
    }
    this.children.delete(keyFor(record.id, role));
    state.orphaned = null;
    if (processStopped) state.process = null;
    if (process) this.invalidateObservation();
    if (processStopped) {
      state.lastApplicationProbe = null;
      state.startupApplicationPending = false;
      await this.cleanupRoleArtifacts(record, role, { eventFile: process?.eventFile });
    }
    await this.persist();
    await this.writeLog('info', 'role.stopped', {
      ticket: record.id,
      role,
      groupId: group?.pgid || null,
      pid: process?.pid || null,
    });
    return record;
  }

  async resetAndStartRole(record, role, { buildMode = null, timeoutMs = null } = {}) {
    const state = roleState(record, role);
    state.desired = 'running';
    state.retryCount = 0;
    state.nextRetryAt = null;
    state.lastFailure = null;
    state.lastExit = null;
    state.orphaned = null;
    state.startupDeadlineExplicit = timeoutMs !== null && timeoutMs !== undefined;
    state.startupDeadlineMs = Number(timeoutMs ?? this.startupDeadline(role));
    const selectedBuildMode = this.service(role).rebuild ? (buildMode || 'warm') : null;
    if (selectedBuildMode) state.launchMode = selectedBuildMode;
    await this.spawnRole(record, role, { resetFailure: true, buildMode: selectedBuildMode });
  }

  async checkDependencies(force = false) {
    if (!force && this.dependencies && Date.now() - this.dependencies.checkedAtMs < 5000) return this.dependencies;
    const previous = this.dependencies;
    if (this.dependencyCheck) {
      try {
        this.dependencies = { ...(await this.dependencyCheck()), checkedAtMs: Date.now(), checkedAt: nowIso() };
      } catch (error) {
        await this.writeError('dependencies.check-failed', error, { forced: force });
        throw error;
      }
      if (force || previous?.ok !== this.dependencies.ok) {
        await this.writeLog(this.dependencies.ok ? 'info' : 'warn', 'dependencies.checked', {
          forced: force,
          ok: this.dependencies.ok,
          ...reachability(this.dependencies),
        });
      }
      return this.dependencies;
    }
    const check = ({ label, port }) => new Promise(resolve => {
      const socket = net.createConnection({host: '127.0.0.1', port});
      const finish = reachable => { socket.destroy(); resolve({name: label, host: 'localhost', port, reachable}); };
      socket.setTimeout(1000, () => finish(false));
      socket.once('connect', () => finish(true));
      socket.once('error', () => finish(false));
    });
    const entries = await Promise.all(this.workspace.dependencies.map(async (dependency) => [dependency.name, await check(dependency)]));
    this.dependencies = {ok: entries.every(([, entry]) => entry.reachable), ...Object.fromEntries(entries), checkedAtMs: Date.now(), checkedAt: nowIso(), check: 'TCP reachability; doctor runs the dependency checks'};
    if (force || previous?.ok !== this.dependencies.ok) {
      await this.writeLog(this.dependencies.ok ? 'info' : 'warn', 'dependencies.checked', {
        forced: force,
        ok: this.dependencies.ok,
        ...reachability(this.dependencies),
      });
    }
    return this.dependencies;
  }

  // Status responses report the dependencies only when the config declares some.
  dependencyReport() {
    return this.workspace.dependencies.length ? this.dependencies : null;
  }

  // install.container_command, found on the daemon PATH unless it is a path.
  containerCommand() {
    return executableOnPath(this.workspace.containerCommand, this.state?.environmentPath || process.env.PATH || '');
  }

  // Starts or stops the shared dependency containers. Every ticket service uses them, so stopping needs confirmation.
  // Ticket APIs report dependency-unavailable while the dependencies are down and recover through reconcile.
  async runDependencies(command, { confirmed = false, requestId = null } = {}) {
    return this.logOperation(`dependencies.${command}`, { requestId, command, confirmed }, async () => {
      if (!['start', 'stop'].includes(command)) throw new RuntimeError('invalid-dependency-command', 'Dependencies accept start or stop');
      const containers = this.workspace.dependencies.flatMap((dependency) => dependency.container ? [dependency.container] : []);
      if (!containers.length) throw new RuntimeError('no-containers', `${path.basename(this.workspace.configFile)} declares no dependency container`);
      if (command === 'stop' && !confirmed) throw new RuntimeError('confirmation-required', 'Stopping the shared dependencies affects every ticket service; confirm it first');
      const containerCommand = this.containerCommand();
      if (!containerCommand) throw new RuntimeError('docker-unavailable', `${this.workspace.containerCommand} is not on PATH; start the container runtime first`);
      try {
        await execFileAsync(containerCommand, [command, ...containers], { timeout: 60_000, maxBuffer: 64 * 1024 });
      } catch (error) {
        throw new RuntimeError('dependency-command-failed', `${this.workspace.containerCommand} ${command} failed: ${String(error.stderr || error.message).trim().slice(-400)}`);
      }
      this.dockerCheckCache = null;
      // A started container accepts connections a moment after docker returns.
      const settled = (value) => this.workspace.dependencies.filter((dependency) => dependency.container).every((dependency) => Boolean(value[dependency.name]?.reachable) === (command === 'start'));
      const deadline = Date.now() + 30_000;
      let value = await this.checkDependencies(true);
      while (!settled(value) && Date.now() < deadline) {
        await sleep(500);
        value = await this.checkDependencies(true);
      }
      return { schemaVersion: '1', command, settled: settled(value), dependencies: value };
    });
  }

  async consoleHealth(record, role) {
    const state = roleState(record, role);
    const logFile = state.process?.logFile || record.logs?.[role];
    if (!logFile) return { status: 'unobserved' };
    try {
      const tail = await readTailFrom(logFile, state.process?.logStartBytes || 0, 16 * 1024);
      const patterns = this.servicePatterns.get(role);
      const failureKind = classifyConsoleFailure(tail.content, patterns.failures);
      return failureKind
        ? { status: 'failed', failureKind }
        : { status: 'healthy', startupReady: startupReady(tail.content, patterns) };
    } catch (error) {
      await this.writeError('role.console.read-failed', error, { ticket: record.id, role, logFile });
      // A log read failure is not evidence that a listening process is dead.
      // Keep lifecycle decisions on process/listener ownership and expose the
      // missing observation to verbose diagnostics.
      return { status: 'unobserved' };
    }
  }

  async probeRole(record, role, { processSnapshot = null, portOwnersCache = null, application = false } = {}) {
    const state = roleState(record, role);
    const logProbe = async (result) => {
      const previous = state.lastProbe;
      if (result.ok && previous && !previous.ok) {
        await this.writeLog('info', 'role.probe.recovered', { ticket: record.id, role, ...result });
      } else if (!result.ok && (!previous || previous.ok || previous.detail !== result.detail)) {
        await this.writeLog('warn', 'role.probe.failed', { ticket: record.id, role, ...result });
      }
      return result;
    };
    const port = record.ports?.[role];
    const { ready } = this.service(role);
    const route = ready.path;
    if (!port) return logProbe({ ok: false, status: null, detail: 'port-unassigned', url: null });
    let observedProcessSnapshot = processSnapshot;
    if (state.process && !(observedProcessSnapshot instanceof Map)) {
      observedProcessSnapshot = await processTableAsync().catch(() => null);
      if (!(observedProcessSnapshot instanceof Map)) return logProbe(portInspectionProbe(record, role, route));
    }
    const group = await captureOwnedGroupAsync(state.process, observedProcessSnapshot);
    if (group) state.process.group = group;
    const checkPortOwnership = async () => {
      const ownershipGroup = group;
      let inspection = portOwnersCache?.get(port);
      if (!inspection) {
        inspection = await inspectPortOwners(port);
        portOwnersCache?.set(port, inspection);
      }
      if (Array.isArray(inspection)) inspection = { available: true, owners: inspection };
      if (!inspection.available) return { ok: false, indeterminate: true };
      const owners = inspection.owners;
      const memberIds = ownershipGroup?.members.map(member => member.pid) || [];
      if (!ownershipGroup && !owners.length) return { ok: false, detail: 'process-not-running' };
      if (ownershipGroup && !owners.length) return { ok: false, detail: 'process-not-listening' };
      if (owners.length && owners.some(pid => !memberIds.includes(pid))) return { ok: false, owners };
      return { ok: true };
    };
    const ownership = await checkPortOwnership();
    if (!ownership.ok) {
      if (ownership.indeterminate) return logProbe(portInspectionProbe(record, role, route));
      return ownership.owners
        ? logProbe(portConflictProbe(record, role, route, ownership.owners))
        : logProbe({ ok: false, status: null, detail: ownership.detail, url: routeUrl(port, route), route });
    }
    const console = await this.consoleHealth(record, role);
    if (console.status === 'failed') {
      return logProbe({
        ok: false,
        status: null,
        detail: 'console-failure',
        failureKind: console.failureKind,
        url: routeUrl(port, route),
        route,
      });
    }
    const url = routeUrl(port, route);
    if (!application) {
      return logProbe({
        ok: true,
        status: null,
        elapsedMs: 0,
        detail: 'process-listening',
        console: console.status,
        url,
        route,
      });
    }
    if (console.status === 'healthy' && !console.startupReady) {
      return logProbe({
        ok: false,
        status: null,
        elapsedMs: 0,
        detail: 'application-starting',
        console: console.status,
        url,
        route,
      });
    }
    const applicationProbe = await httpProbe(url, {
      timeoutMs: this.config.applicationProbeTimeoutMs,
      expected: ready.status === 'below-500' ? 'http' : '2xx',
      jsonArray: ready.json_array,
    });
    return logProbe({
      ...applicationProbe,
      application: true,
      detail: applicationProbe.ok ? 'http-ready' : applicationProbe.detail || 'application-not-ready',
      console: console.status,
      url,
      route,
    });
  }

  recordHealthy(state) {
    state.everReady = true;
    state.healthySince ||= Date.now();
    state.unhealthySince = null;
    state.nextRetryAt = null;
    state.lastFailure = null;
    if (Date.now() - state.healthySince >= this.config.stableResetMs) state.retryCount = 0;
  }

  recordRoleHealthy(record, role, state = roleState(record, role)) {
    this.recordHealthy(state);
    if (this.service(role).rebuild) state.launchMode = 'warm';
  }

  async reconcile({ allowLaunch = true } = {}) {
    if (!this.state) return;
    // One observation supplies the process table, listeners, CWDs, and port
    // owners for the whole pass. The previous background observe plus a
    // second ps snapshot could race and make a healthy role look absent.
    const observationPromise = this.observe({ force: true }).catch(async (error) => {
      await this.writeError('reconcile.observation-failed', error, { stateDir: this.stateDir });
      return { listeners: [], processSnapshot: null, portOwners: new Map(), indeterminate: true };
    });
    let dependencies;
    try {
      await this.sync();
      dependencies = await this.checkDependencies();
    } catch (error) {
      await this.writeError('reconcile.preflight-failed', error, { stateDir: this.stateDir, workspaceRoot: this.workspace.root });
      dependencies = { ...(this.dependencies || {}), ok: false };
    }
    const observation = await observationPromise;
    const processSnapshot = observation?.processSnapshot;
    if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
    if (observation?.indeterminate || !(processSnapshot instanceof Map)) {
      // A failed process snapshot is not evidence that managed roles exited.
      // Preserve the current lifecycle state and wait for the next pass rather
      // than making an unsafe stop or duplicate launch decision.
      for (const record of Object.values(this.state.tickets)) {
        for (const role of this.roleOrder) {
          const state = roleState(record, role);
          state.dependencyBlocked = state.desired === 'running' && !dependencies.ok;
        }
      }
      try {
        await this.persist();
      } catch (error) {
        await this.writeError('reconcile.persist-failed', error, { stateDir: this.stateDir });
      }
      try {
        await this.trimLogs();
      } catch (error) {
        await this.writeError('reconcile.trim-failed', error, { stateDir: this.stateDir });
      }
      return;
    }
    const recordsBeforeCleanup = [
      ...Object.values(this.state.tickets),
      ...Object.values(this.state.archivedTickets || {}),
    ];
    const unmanagedById = new Map();
    for (const record of recordsBeforeCleanup) {
      const unmanagedResult = await this.findUnmanagedResult(record, observation);
      if (!unmanagedResult.indeterminate) unmanagedById.set(record.id, unmanagedResult.services);
    }
    await this.autoRemoveMissingRecords(recordsBeforeCleanup, observation, unmanagedById);
    const portOwnersCache = observation.portOwners instanceof Map ? observation.portOwners : new Map();
    const probeCache = new Map();
    const cachedProbe = async (record, role) => {
      const key = keyFor(record.id, role);
      if (!probeCache.has(key)) {
        const application = roleState(record, role).startupApplicationPending;
        probeCache.set(key, await this.probeRole(record, role, {
          processSnapshot,
          portOwnersCache,
          application,
        }));
      }
      return probeCache.get(key);
    };
    for (const record of Object.values(this.state.tickets)) {
      roles: for (const role of this.roleOrder) {
        try {
          const state = roleState(record, role);
          const info = processMatches(state.process, processSnapshot);
          state.dependencyBlocked = state.desired === 'running' && !dependencies.ok;
          if (state.desired === 'stopped') {
            if (info || groupAlive(state.process?.group, processSnapshot)) await this.stopRole(record, role);
            continue;
          }
          if (state.orphaned) continue;
          if (info) {
            state.process.startedAt ||= info.startedAt;
            const probe = await cachedProbe(record, role);
            state.lastProbe = probe;
            if (probe.application) state.lastApplicationProbe = probe;
            if (probe.ok) {
              if (probe.application) state.startupApplicationPending = false;
              this.recordRoleHealthy(record, role, state);
            }
            else if (probe.indeterminate) {
              // A failed lsof/process inspection is not proof that the
              // service is unhealthy. Keep the process and wait for the next
              // observation instead of restarting a possibly healthy role.
              state.unhealthySince = null;
            }
            else {
              state.healthySince = null;
              if (state.dependencyBlocked) state.unhealthySince = null;
              else {
                state.unhealthySince ||= Date.now();
                const elapsed = state.everReady ? Date.now() - state.unhealthySince : Date.now() - state.process.startedAtMs;
                const defaultStartupDeadline = this.startupDeadline(role);
                const limit = state.everReady ? this.config.unhealthyGraceMs : (state.startupDeadlineMs || defaultStartupDeadline);
                if (elapsed >= limit) await this.terminateTimedOutStart(record, role, { probe, limit });
              }
            }
            continue;
          }
          if (state.process) {
            const exitedProcess = state.process;
            const exitedPid = state.process.pid;
            const exitedIdentity = state.process.identity;
            const event = await this.processEvent(state.process, { ticket: record.id, role, pid: state.process.pid });
            await this.stopRole(record, role, {
              persistDesired: false,
              allowRetryAfterOwnershipUncertain: state.desired === 'running',
            });
            state.process = null;
            if (state.desired === 'running' && (state.lastExit?.pid !== exitedPid || state.lastExit?.identity !== exitedIdentity)) {
              state.lastExit = { at: nowIso(), pid: exitedPid, identity: exitedIdentity, event: event ? { code: event.code, signal: event.signal, endedAt: event.endedAt } : null };
              await this.scheduleFailure(record, role, 'process-exit', exitedProcess);
            }
          }
          if (state.lastFailure?.kind === 'port-conflict') {
            const conflict = await this.portConflict(record, role, processSnapshot);
            if (conflict) {
              state.lastProbe = portConflictProbe(record, role, this.service(role).ready.path, conflict.owners);
              continue;
            }
            state.lastFailure = null;
            state.lastProbe = null;
            state.retryCount = 0;
            state.nextRetryAt = null;
            await this.writeLog('info', 'role.port-conflict.cleared', {
              ticket: record.id,
              role,
              port: record.ports?.[role] || null,
            });
          }
          if (!allowLaunch || state.desired !== 'running' || state.dependencyBlocked) continue;
          if (state.nextRetryAt && new Date(state.nextRetryAt).getTime() > Date.now()) continue;
          if (state.lastFailure && state.retryCount > this.config.maxRetries) continue;
          // A service launches only while each service in its after list runs and is ready.
          for (const name of this.service(role).after) {
            const dependency = roleState(record, name);
            if (!processMatches(dependency.process, processSnapshot)) continue roles;
            dependency.lastProbe = await cachedProbe(record, name);
            if (!dependency.lastProbe.ok || dependency.startupApplicationPending) continue roles;
          }
          try {
            await this.spawnRole(record, role);
          } catch (error) {
            await this.writeError('reconcile.role-start-failed', error, { ticket: record.id, role, port: record.ports?.[role] || null });
            if (error instanceof RuntimeError && error.code === 'port-conflict') continue;
            state.lastFailure = { kind: error.code || 'start-failed', message: error.message, at: nowIso(), details: error.details };
            state.retryCount = this.config.maxRetries + 1;
            state.nextRetryAt = null;
          }
        } catch (error) {
          const state = roleState(record, role);
          await this.writeError('reconcile.role-failed', error, {
            ticket: record.id,
            role,
            port: record.ports?.[role] || null,
          });
          if (!state.orphaned) {
            state.lastFailure = {
              kind: error.code || 'reconcile-failed',
              message: error.message || String(error),
              at: nowIso(),
              details: error.details,
            };
            state.nextRetryAt = null;
          }
        }
      }
    }
    try {
      await this.persist();
    } catch (error) {
      await this.writeError('reconcile.persist-failed', error, { stateDir: this.stateDir });
    }
    try {
      await this.trimLogs();
    } catch (error) {
      await this.writeError('reconcile.trim-failed', error, { stateDir: this.stateDir });
    }
  }

  async waitForReady(record, role, timeoutMs, generation = null) {
    const deadline = Date.now() + timeoutMs;
    let processSnapshot = null;
    let processSnapshotLoaded = false;
    let processSnapshotAt = 0;
    const portOwnersCache = new Map();
    while (Date.now() < deadline) {
      const attempt = await this.withMutation(async () => {
        const state = roleState(record, role);
        if (generation && (record.lifecycleGeneration !== generation || state.desired !== 'running')) return { ready: false, cancelled: true, probe: state.lastProbe, process: processRef(state.process) };
        if (state.orphaned) return { ready: false, orphaned: true, probe: state.lastProbe, process: processRef(state.process) };
        if (state.retryCount > this.config.maxRetries) return { ready: false, exhausted: true, probe: state.lastProbe, process: processRef(state.process) };
        if (!processSnapshotLoaded || Date.now() - processSnapshotAt >= this.config.startupPollIntervalMs) {
          processSnapshot = await processTableAsync().catch(() => null);
          if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
          processSnapshotLoaded = true;
          processSnapshotAt = Date.now();
          portOwnersCache.clear();
        }
        if (processSnapshot === null) {
          return { ready: false, observationUnavailable: true, probe: state.lastProbe, process: processRef(state.process) };
        }
        if (!processMatches(state.process, processSnapshot)) {
          if (state.desired === 'running' && !state.dependencyBlocked && (!state.lastFailure || state.retryCount <= this.config.maxRetries)) {
            if (!state.nextRetryAt || new Date(state.nextRetryAt).getTime() <= Date.now()) {
              try {
                await this.spawnRole(record, role);
                processSnapshot = null;
                processSnapshotLoaded = false;
                processSnapshotAt = 0;
              } catch (error) {
                await this.writeError('startup.retry-spawn-failed', error, { ticket: record.id, role });
                if (error instanceof RuntimeError && error.code === 'port-conflict') return { ready: false, conflict: error, probe: roleState(record, role).lastProbe };
              }
            }
          }
        }
        if (processMatches(state.process, processSnapshot)) {
          const probe = await this.probeRole(record, role, { processSnapshot, portOwnersCache, application: true });
          const probeChanged = probeFingerprint(state.lastProbe) !== probeFingerprint(probe);
          state.lastProbe = probe;
          if (probe.application) state.lastApplicationProbe = probe;
          if (probe.ok) {
            state.startupApplicationPending = false;
            this.recordRoleHealthy(record, role, state);
            await this.persist();
            return { ready: true, probe, process: processRef(state.process), processSnapshot };
          }
          if (probeChanged) await this.persist();
        }
        return { ready: false, probe: state.lastProbe, process: processRef(state.process) };
      });
      if (attempt.ready || attempt.cancelled || attempt.exhausted) return attempt;
      await sleep(this.config.startupPollIntervalMs);
    }
    return this.withMutation(async () => {
      const state = roleState(record, role);
      const cancelled = Boolean(generation && (record.lifecycleGeneration !== generation || state.desired !== 'running'));
      if (cancelled) return { ready: false, cancelled: true, probe: state.lastProbe };
      const finalProcessSnapshot = await processTableAsync().catch(() => null);
      if (finalProcessSnapshot instanceof Map) this.lastProcessSnapshot = finalProcessSnapshot;
      const probe = await this.probeRole(record, role, {
        processSnapshot: finalProcessSnapshot instanceof Map ? finalProcessSnapshot : null,
        application: true,
      });
      state.lastProbe = probe;
      if (probe.application) state.lastApplicationProbe = probe;
      if (probe.ok) {
        state.startupApplicationPending = false;
        this.recordRoleHealthy(record, role, state);
      }
      await this.persist();
      return {
        ready: Boolean(probe.ok),
        probe,
        process: processRef(state.process),
        processSnapshot: finalProcessSnapshot instanceof Map ? finalProcessSnapshot : null,
      };
    });
  }

  async terminateTimedOutStart(record, role, detail) {
    const state = roleState(record, role);
    if (!state.process || state.desired !== 'running') return;
    const timedOutProcess = state.process;
    // A final readiness probe is authoritative. Never kill a process after a
    // timeout if that probe already observed the service as healthy.
    if (detail?.probe?.ok || detail?.probe?.indeterminate || state.lastApplicationProbe?.ok || state.lastApplicationProbe?.indeterminate) return;
    await this.stopRole(record, role, { persistDesired: false });
    // stopRole either completed the teardown, preserved an orphan marker, or
    // found a foreign process holding the port. Never overwrite those safety
    // states with a generic startup timeout.
    if (state.orphaned) {
      throw new RuntimeError(
        'orphaned-process',
        `${role.toUpperCase()} for ${record.id} could not be safely stopped; inspect its process group before retrying`,
        { ticket: record.id, role, next: 'inspect', orphaned: state.orphaned },
      );
    }
    if (state.lastFailure?.kind === 'port-conflict') return;
    let failureKind = 'start-timeout';
    const failureLog = logPath(this.stateDir, record, role);
    try {
      const tail = await readTailFrom(failureLog, timedOutProcess.logStartBytes || 0, 16 * 1024);
      const classified = classifyFailure(tail.content, this.servicePatterns.get(role).failures);
      if (classified !== 'process-exit') failureKind = classified;
    } catch (error) {
      await this.writeError('role.failure-log.read-failed', error, { ticket: record.id, role, phase: 'startup-timeout' });
    }
    state.retryCount = Number(state.retryCount || 0) + 1;
    state.lastFailure = {
      kind: failureKind,
      message: failureKind === 'dependency-unavailable'
        ? 'Launcher reported an unavailable local dependency'
        : failureKind === 'build-failed'
          ? 'Launcher reported a build failure before readiness'
          : failureKind === 'temp-path-too-long'
            ? 'Launcher reported a temporary socket path that is too long'
          : `${role} did not pass its application readiness check before the deadline`,
      at: nowIso(),
      log: failureLog,
      details: detail,
    };
    if (state.retryCount <= this.config.maxRetries) {
      const delay = Math.min(this.config.retryMaxMs, this.config.retryInitialMs * (2 ** Math.max(0, state.retryCount - 1)));
      state.nextRetryAt = new Date(Date.now() + delay).toISOString();
    } else {
      state.nextRetryAt = null;
    }
    await this.persist();
    await this.writeLog(state.nextRetryAt ? 'warn' : 'error', 'role.start-timeout', {
      ticket: record.id,
      role,
      retryCount: state.retryCount,
      maxRetries: this.config.maxRetries,
      nextRetryAt: state.nextRetryAt,
      failureKind,
      probe: detail?.probe || null,
    });
  }

  startFailure(record, role, result, timeoutMs) {
    const state = roleState(record, role);
    const exhausted = Boolean(result.exhausted || state.retryCount > this.config.maxRetries);
    const failureKind = state.lastFailure?.kind || null;
    const seconds = Math.ceil(timeoutMs / 1000);
    const code = exhausted ? 'start-failed' : 'start-timeout';
    const message = exhausted
      ? `${role.toUpperCase()} for ${record.id} failed before application readiness after ${state.retryCount} attempts${failureKind ? ` (${failureKind})` : ''}`
      : `${role.toUpperCase()} for ${record.id} did not pass application readiness within ${seconds}s; automatic retries remain active`;
    return new RuntimeError(code, message, {
      ticket: this.serializeRecord(record),
      role,
      probe: result.probe || state.lastProbe || null,
      retryCount: state.retryCount || 0,
      maxRetries: this.config.maxRetries,
      next: exhausted ? 'start' : 'poll',
      ...(failureKind ? { failureKind } : {}),
    });
  }

  async waitForRoleReadyOrThrow(record, role, timeoutMs, generation = null) {
    while (true) {
      const result = await this.waitForReady(record, role, timeoutMs, generation);
      if (result.processSnapshot instanceof Map) this.lastProcessSnapshot = result.processSnapshot;
      if (result.ready) return result;
      if (result.conflict) throw new RuntimeError('port-conflict', result.conflict.message, {
        ticket: this.serializeRecord(record),
        role,
        ...result.conflict.details,
        next: 'poll',
      });
      if (result.orphaned) throw new RuntimeError(
        'orphaned-process',
        `${role.toUpperCase()} for ${record.id} could not be safely stopped; inspect its process group before retrying`,
        { ticket: this.serializeRecord(record), role, next: 'inspect' },
      );
      if (result.cancelled) throw new RuntimeError('start-cancelled', `Start for ${record.id} was cancelled`);

      // Reconciliation may already have stopped this attempt and scheduled
      // the next one. Do not count that timeout a second time. If it has not,
      // record the timeout here and let the next loop follow the scheduled
      // retry. A lifecycle request therefore ends only when the role is ready
      // or its retry budget is actually exhausted.
      await this.withMutation(() => {
        const state = roleState(record, role);
        const sameAttempt = result.process
          && state.process?.pid === result.process.pid
          && state.process?.identity === result.process.identity;
        if (!result.exhausted && sameAttempt) {
          return this.terminateTimedOutStart(record, role, { probe: result.probe });
        }
        return null;
      });
      const state = roleState(record, role);
      if (state.lastFailure?.kind === 'port-conflict') {
        throw new RuntimeError(
          'port-conflict',
          `Port ${record.ports?.[role] || '?'} for ${record.id} is occupied by another process; the manager will retry when it clears`,
          { ticket: this.serializeRecord(record), role, next: 'poll', owners: state.lastFailure.details?.owners || [] },
        );
      }
      if (state.retryCount <= this.config.maxRetries && state.nextRetryAt) {
        await this.writeLog('info', 'startup.retry.following', {
          ticket: record.id,
          role,
          retryCount: state.retryCount,
          maxRetries: this.config.maxRetries,
          nextRetryAt: state.nextRetryAt,
        });
        continue;
      }
      throw this.startFailure(record, role, result, timeoutMs);
    }
  }

  async startTicket(input, options = {}) {
    // Port keys can be aliases. They resolve before anything changes.
    const ports = {};
    for (const [name, port] of Object.entries(options.ports || {})) {
      if (port === null || port === undefined) continue;
      const role = this.resolveService(name);
      if (role in ports) throw new RuntimeError('invalid-port', `Two options set the ${role} port`, { role });
      ports[role] = port;
    }
    options = { ...options, ports };
    const requestedKey = String(input || '').trim().toLowerCase();
    if (this.startPromises.has(requestedKey)) {
      await this.writeLog('debug', 'ticket.start.deduplicated', { ticketInput: input });
      return this.startPromises.get(requestedKey);
    }
    // Resolve aliases before registering the operation so `FIXTURE`, its
    // workspace folder, and its title cannot launch competing process trees.
    // The actual start resolves again inside the mutation queue because the
    // record may change while this lightweight lookup is in flight.
    let canonicalKey = requestedKey;
    try {
      const resolved = await this.withMutation(() => this.ticketFor(input, { persistChanges: false, includeDismissed: true }));
      canonicalKey = String(resolved.id || input).trim().toLowerCase();
    } catch {
      // Let the normal operation produce the authoritative ticket error and
      // its structured log entry below.
    }
    for (const key of new Set([requestedKey, canonicalKey])) {
      if (this.startPromises.has(key)) {
        await this.writeLog('debug', 'ticket.start.deduplicated', { ticketInput: input, canonicalKey });
        return this.startPromises.get(key);
      }
    }
    const requestId = options.requestId || randomId('start');
    const work = async () => {
      const record = await this.withMutation(async () => {
      const record = await this.ticketFor(input, { includeDismissed: true });
      const runnableRoles = this.runnableRoles(record);
      if (this.clearDismissal(record)) await this.persist();
      const inspected = await this.observe({ force: true }).catch(async (error) => {
        await this.writeError('ticket.start.observation-failed', error, { ticket: record.id });
        return { listeners: [], processSnapshot: null, portOwners: new Map(), indeterminate: true };
      });
      const requestedPorts = options.ports;
      const canTryReuse = !Object.keys(requestedPorts).length
        && runnableRoles.every((role) => roleState(record, role).process);
      const processSnapshot = inspected?.processSnapshot instanceof Map ? inspected.processSnapshot : null;
      const roleProcessSnapshot = processSnapshot;
      const allRolesAlreadyManaged = runnableRoles.length > 0
        && canTryReuse
        && processSnapshot instanceof Map
        && runnableRoles.every((role) => {
          const roleStateValue = roleState(record, role);
          return !roleStateValue.orphaned && processMatches(roleStateValue.process, processSnapshot);
        });
      const unmanagedResult = await this.findUnmanagedResult(record, inspected);
      const unmanaged = unmanagedResult.services;
      const observation = inspectionSummary(inspected);
      record.unmanaged = unmanaged;
      if (unmanagedResult.indeterminate && !allRolesAlreadyManaged) {
        throw new RuntimeError(
          'process-inspection-indeterminate',
          `Could not verify existing ${record.id} processes before starting; retry when local process inspection is available`,
          { ticket: record.id, observation: observation || { state: 'indeterminate' }, next: 'start' },
        );
      }
      // A verified manager-owned group is authoritative for its role. Other
      // intentionally external listeners remain a warning and are never
      // stopped or adopted by an idempotent start.
      if (unmanaged.length && !allRolesAlreadyManaged) throw new RuntimeError('unmanaged-services', `Ticket ${record.id} has services running outside this manager; review them with ticketkit show ${record.id} and use ticketkit adopt ${record.id} only with explicit authorization`, { processes: unmanaged.map(publicUnmanaged) });
      // A prior stop can leave an orphan marker after its group disappears
      // between inspections. Reuse the guarded stop path so a fresh process
      // table can clear only a demonstrably empty group before starting.
      for (const role of runnableRoles) {
        const state = roleState(record, role);
        if (state.orphaned && !state.process) await this.stopRole(record, role, { persistDesired: false });
      }
      const orphanedRole = runnableRoles.find((role) => roleState(record, role).orphaned);
      if (orphanedRole) {
        throw new RuntimeError(
          'orphaned-process',
          `${orphanedRole.toUpperCase()} for ${record.id} could not be safely stopped; inspect its process group before starting`,
          { ticket: record.id, role: orphanedRole, next: 'inspect' },
        );
      }
      record.lifecycleGeneration = randomId('start');
      const generation = record.lifecycleGeneration;
      const restart = this.portReaders(await this.assignPorts(record, requestedPorts));
      for (const role of restart.reverse()) {
        await this.stopRole(record, role, { persistDesired: false });
        if (roleState(record, role).orphaned) {
          throw new RuntimeError(
            'orphaned-process',
            `${role.toUpperCase()} for ${record.id} could not be safely stopped for a port change`,
            { ticket: record.id, role, next: 'inspect' },
          );
        }
      }
      for (const role of this.roleOrder) {
        const state = roleState(record, role);
        state.desired = this.roleRoot(record, role) ? 'running' : 'stopped';
        if (this.service(role).rebuild) state.launchMode = 'warm';
        state.startupDeadlineExplicit = options.timeoutMs !== null && options.timeoutMs !== undefined;
        state.startupDeadlineMs = options.timeoutMs ?? this.startupDeadline(role);
        const processObserved = state.process
          ? roleProcessSnapshot instanceof Map && processMatches(state.process, roleProcessSnapshot)
          : false;
        if (!state.process || (roleProcessSnapshot instanceof Map && !processObserved)) {
          state.retryCount = 0;
          state.nextRetryAt = null;
          state.lastFailure = null;
          state.lastExit = null;
          state.orphaned = null;
        }
      }
      // Services wait while a shared dependency is down; reconcile launches them when it opens.
      const dependencies = await this.checkDependencies(true).catch(() => ({ ok: false }));
      for (const role of this.roleOrder) {
        const state = roleState(record, role);
        state.dependencyBlocked = state.desired === 'running' && !dependencies.ok;
      }
      await this.persist();
      if (!dependencies.ok) return { record, generation, processSnapshot, waiting: true, unmanaged, observation };
      let alreadyReady = allRolesAlreadyManaged;
      if (alreadyReady) {
        for (const role of runnableRoles) {
          const state = roleState(record, role);
          state.startupApplicationPending = true;
          state.lastApplicationProbe = null;
        }
        const probes = await Promise.all(runnableRoles.map((role) => this.probeRole(record, role, {
          processSnapshot,
          portOwnersCache: observation ? null : inspected.portOwners,
          application: true,
        })));
        probes.forEach((probe, index) => {
          const state = roleState(record, runnableRoles[index]);
          state.lastProbe = probe;
          if (probe.application) state.lastApplicationProbe = probe;
          if (probe.ok) {
            state.startupApplicationPending = false;
            this.recordRoleHealthy(record, runnableRoles[index], state);
          }
        });
        const failedRoles = runnableRoles.filter((role, index) => !probes[index].ok && !probes[index].indeterminate);
        if (failedRoles.length) {
          // A current-attempt startup error in the role log is actionable even
          // when the child briefly owns its port. Port conflicts and uncertain
          // inspections remain on the safe retry path and are never killed.
          for (const failedRole of failedRoles) {
            const failedProbe = probes[runnableRoles.indexOf(failedRole)];
            if (failedProbe.detail === 'console-failure') {
              await this.stopRole(record, failedRole, { persistDesired: false });
            }
          }
        }
        alreadyReady = runnableRoles.every((role, index) => {
          const probe = probes[index];
          const state = roleState(record, role);
          return probe.ok;
        });
      }
      await this.persist();
      if (alreadyReady) return { record, generation, processSnapshot, alreadyReady: true, unmanaged, observation };
      const [firstRole] = runnableRoles;
      try {
        await this.spawnRole(record, firstRole, {
          resetFailure: true,
          buildMode: roleState(record, firstRole).launchMode,
        });
      } catch (error) {
        await this.persist();
        if (error instanceof RuntimeError && error.code === 'port-conflict') {
          throw new RuntimeError('port-conflict', error.message, {
            ...(error.details || {}),
            ticket: this.serializeRecord(record),
            role: firstRole,
            next: 'poll',
          });
        }
        throw error;
      }
      return { record, generation, processSnapshot: null, alreadyReady: false, unmanaged, observation, runnableRoles };
      });
      const { record: preparedRecord, generation, processSnapshot, alreadyReady, waiting, unmanaged, observation, runnableRoles } = record;
      const activeRecord = preparedRecord;
      if (alreadyReady || waiting) return this.serializeRecord(activeRecord, { processSnapshot, unmanaged, observation });
      // Each later service starts only after the one before it is ready.
      for (const [index, role] of runnableRoles.entries()) {
        if (index > 0) {
          await this.withMutation(() => {
            if (activeRecord.lifecycleGeneration !== generation || roleState(activeRecord, role).desired !== 'running') throw new RuntimeError('start-cancelled', `Start for ${activeRecord.id} was cancelled`);
            return this.spawnRole(activeRecord, role, { resetFailure: true });
          });
        }
        await this.waitForRoleReadyOrThrow(activeRecord, role, options.timeoutMs ?? this.startupDeadline(role), generation);
      }
      const finalProcessSnapshot = await processTableAsync().catch(() => null);
      if (finalProcessSnapshot instanceof Map) this.lastProcessSnapshot = finalProcessSnapshot;
      return this.serializeRecord(activeRecord, {
        processSnapshot: finalProcessSnapshot instanceof Map ? finalProcessSnapshot : null,
        unmanaged,
        observation,
      });
    };
    const promise = this.logOperation('ticket.start', {
      requestId,
      ticketInput: input,
      options: {
        ports: options.ports ?? null,
        timeoutMs: options.timeoutMs ?? null,
      },
    }, work);
    for (const key of new Set([requestedKey, canonicalKey])) this.startPromises.set(key, promise);
    const release = () => {
      for (const [key, value] of this.startPromises) if (value === promise) this.startPromises.delete(key);
    };
    void promise.then(release, release);
    return promise;
  }

  async adoptTicket(input, { confirmed = false, timeoutMs = null, requestId = null, expectedProcesses = null } = {}) {
    requestId ||= randomId('adopt');
    return this.logOperation('ticket.adopt', {
      requestId,
      ticketInput: input,
      confirmed,
      timeoutMs,
      expectedProcessCount: Array.isArray(expectedProcesses) ? expectedProcesses.length : null,
    }, async () => {
      if (!confirmed) throw new RuntimeError('confirmation-required', 'Adoption requires explicit confirmation');
      const handoff = await this.withMutation(async () => {
      const record = await this.ticketFor(input, { includeDismissed: true });
      this.runnableRoles(record);
      if (this.clearDismissal(record)) await this.persist();
      const dependencies = await this.checkDependencies(true);
      if (!dependencies.ok) throw new RuntimeError('dependency-unavailable', `Cannot adopt ${record.id} while a shared dependency is unavailable`, { dependencies });
      const inspected = await this.observe({ force: true });
      const unmanagedResult = await this.findUnmanagedResult(record, inspected);
      if (unmanagedResult.indeterminate) {
        throw new RuntimeError(
          'process-inspection-indeterminate',
          `Could not verify external ${record.id} processes before adoption; retry when local process inspection is available`,
          { ticket: record.id, observation: inspectionSummary(inspected), next: 'adopt' },
        );
      }
      const unmanaged = unmanagedResult.services;
      record.unmanaged = unmanaged;
      if (!unmanaged.length) throw new RuntimeError('no-unmanaged-services', `Ticket ${record.id} has no externally started services to adopt`, { ticket: record.id });
      if (Array.isArray(expectedProcesses) && !sameAdoptionSnapshot(expectedProcesses, unmanaged)) {
        throw new RuntimeError(
          'adoption-changed',
          `The external services for ${record.id} changed after confirmation; review them again before adoption`,
          {
            ticket: record.id,
            expected: expectedProcesses.map(adoptionIdentity),
            current: unmanaged.map(adoptionIdentity),
            next: 'adopt',
          },
        );
      }

      const byRole = new Map();
      const groups = new Map();
      for (const item of unmanaged) {
        if (byRole.has(item.role)) throw new RuntimeError('adoption-ambiguous', `Ticket ${record.id} has more than one external ${item.role} process`, { processes: unmanaged.map(publicUnmanaged) });
        const group = await this.captureExternalGroup(record, item);
        const existingGroup = groups.get(group.pgid);
        if (existingGroup && existingGroup.role !== item.role) {
          throw new RuntimeError('adoption-ambiguous', `External ${existingGroup.role} and ${item.role} processes share process group ${group.pgid}`, { processes: unmanaged.map(publicUnmanaged), pgid: group.pgid });
        }
        byRole.set(item.role, item);
        groups.set(group.pgid, { role: item.role, group });
      }
      // Managed services that are running stay; adoption replaces only the external ones.
      const running = new Set();
      for (const role of this.roleOrder) {
        const state = roleState(record, role);
        if (state.desired !== 'running' || !await processMatchesAsync(state.process)) continue;
        if (byRole.has(role)) throw new RuntimeError('adoption-ambiguous', `${role} for ${record.id} already runs under the manager; stop the external ${role} process first`, { ticket: record.id, role, processes: unmanaged.map(publicUnmanaged) });
        running.add(role);
      }
      for (const role of byRole.keys()) {
        const missing = this.service(role).after.find((name) => !byRole.has(name) && !running.has(name));
        if (missing) throw new RuntimeError('adoption-incomplete', `Cannot adopt the ${role} for ${record.id} without its external ${missing}`, { processes: unmanaged.map(publicUnmanaged) });
      }

      const ports = { ...record.ports };
      const moves = [];
      for (const [role, item] of byRole) {
        ports[role] = this.adoptionPort(record, role, item.port, running);
        if (ports[role] !== item.port) moves.push(role);
      }
      // Every refusal comes before the first external group is signalled.
      const reserved = this.reservedPorts(record.id);
      const owner = new Map();
      for (const role of this.roleOrder) {
        const port = ports[role];
        if (!port) continue;
        if (reserved.has(port)) throw new RuntimeError('port-assigned', `${role} port ${port} is assigned to another ticket`, { ticket: record.id, role, port });
        if (owner.has(port)) throw new RuntimeError('ports-must-differ', `${owner.get(port)} and ${role} for ${record.id} use the same port ${port}`, { ticket: record.id, port, roles: [owner.get(port), role] });
        owner.set(port, role);
      }
      for (const role of moves) {
        const group = [...groups.values()].find((value) => value.role === role).group;
        const allowedOwners = new Set((group.members || []).map((member) => Number(member.pid)).filter((pid) => Number.isInteger(pid)));
        const port = ports[role];
        const inspection = await inspectPortOwners(port);
        const unexpectedOwners = inspection.available ? inspection.owners.filter((pid) => !allowedOwners.has(pid)) : [];
        if ((!inspection.available && !await isPortFree(port)) || unexpectedOwners.length) {
          throw new RuntimeError('adoption-port-busy', `The configured ${role} port ${port} for ${record.id} is occupied`, { ticket: record.id, role, port, owners: unexpectedOwners });
        }
        await this.writeLog('info', 'adoption.relocate', { ticket: record.id, role, fromPort: byRole.get(role).port, toPort: port });
      }

      const order = (role) => this.roleOrder.indexOf(role);
      for (const { group } of [...groups.values()].sort((a, b) => order(b.role) - order(a.role))) {
        await signalOwnedGroupAsync(group, 'SIGTERM');
        await this.writeLog('info', 'adoption.external-group.stop-requested', { ticket: record.id, groupId: group.pgid, signal: 'SIGTERM' });
        if (!await waitForGroupExitAsync(group, this.config.stopGraceMs)) {
          const alive = await groupAliveAsync(group);
          if (alive === null) throw new RuntimeError('process-ownership-uncertain', `Could not verify external ${group.role} process group ${group.pgid} after the stop grace period`, { pgid: group.pgid });
          if (alive) {
            await this.writeLog('warn', 'adoption.external-group.escalated', { ticket: record.id, groupId: group.pgid, signal: 'SIGKILL' });
            await signalOwnedGroupAsync(group, 'SIGKILL');
          }
          if (!await waitForGroupExitAsync(group, this.config.stopKillGraceMs)) throw new RuntimeError('adoption-stop-timeout', `External ${group.role} process group ${group.pgid} did not exit`, { pgid: group.pgid });
        }
        await this.writeLog('info', 'adoption.external-group.stopped', { ticket: record.id, groupId: group.pgid });
      }
      for (const role of this.roleOrder.filter((value) => byRole.has(value) || running.has(value))) {
        const externalPort = byRole.get(role)?.port || null;
        if (externalPort && !await this.waitForPortFree(externalPort, { stableMs: this.config.latePortReleaseStableMs })) {
          throw new RuntimeError('adoption-port-busy', `${role} port ${externalPort} did not remain free after stopping the external service`, { ticket: record.id, role, port: externalPort, owners: [] });
        }
        const port = ports[role];
        if (!port) continue;
        const members = running.has(role) ? await processGroupPidsAsync(roleState(record, role).process?.group?.pgid || roleState(record, role).process?.pid) : [];
        if (members === null) throw new RuntimeError('process-ownership-uncertain', `Could not verify the manager-owned ${role} process group for ${record.id}`, { ticket: record.id, role });
        const allowedOwners = new Set(members);
        const inspection = await inspectPortOwners(port);
        if (!inspection.available && !allowedOwners.size && !await isPortFree(port)) throw new RuntimeError('adoption-port-busy', `${role} port ${port} is still occupied after stopping the external service`, { ticket: record.id, role, port, owners: [] });
        const unexpectedOwners = inspection.owners.filter((pid) => !allowedOwners.has(pid));
        if (unexpectedOwners.length) throw new RuntimeError('adoption-port-busy', `${role} port ${port} is still occupied after stopping the external service`, { ticket: record.id, role, port, owners: unexpectedOwners });
      }

      setPorts(record, this.roleOrder, ports);
      record.unmanaged = [];
      this.invalidateObservation();
      await this.persist();
      return { ticket: record.id, ports: Object.fromEntries([...byRole.keys()].map((role) => [role, ports[role]])) };
      });
      await this.writeLog('info', 'ticket.adopt.handoff-complete', { requestId, ticket: handoff.ticket, ports: handoff.ports });
      return this.startTicket(input, { ports: handoff.ports, timeoutMs });
    });
  }

  async stopTicket(input, role = null, { requestId = null } = {}) {
    const work = async () => {
      const record = await this.ticketFor(input);
      record.lifecycleGeneration = randomId('stop');
      for (const currentRole of this.selectRoles(role)) await this.stopRole(record, currentRole);
      const finalProcessSnapshot = await processTableAsync().catch(() => null);
      if (finalProcessSnapshot instanceof Map) this.lastProcessSnapshot = finalProcessSnapshot;
      return this.serializeRecord(record, { processSnapshot: finalProcessSnapshot instanceof Map ? finalProcessSnapshot : null });
    };
    return this.logOperation('ticket.stop', { requestId, ticketInput: input, role: role || null }, () => this.withMutation(work));
  }

  async restartTicket(input, role = null, { requestId = null, timeoutMs = null, rebuild = false } = {}) {
    const work = async () => {
      const prepared = await this.withMutation(async () => {
        const record = await this.ticketFor(input);
        record.lifecycleGeneration = randomId('restart');
        const generation = record.lifecycleGeneration;
        if (!this.roleOrder.some((value) => record.ports?.[value])) throw new RuntimeError('not-started', 'Use start to provision the ticket before restarting it');
        // Refuse before anything stops: a restarted service could not become ready while a shared dependency is down.
        const dependencies = await this.checkDependencies(true).catch(() => ({ ok: false }));
        if (!dependencies.ok) throw new RuntimeError('dependency-unavailable', `Cannot restart ${record.id} while a shared dependency is unavailable`, { dependencies });
        const selected = this.selectRoles(role).filter((value) => this.roleRoot(record, value));
        for (const currentRole of selected) {
          const state = roleState(record, currentRole);
          if (state.orphaned && !state.process) await this.stopRole(record, currentRole, { persistDesired: false });
        }
        const orphanedRole = selected.find((currentRole) => roleState(record, currentRole).orphaned);
        if (orphanedRole) {
          throw new RuntimeError(
            'orphaned-process',
            `${orphanedRole.toUpperCase()} for ${record.id} could not be safely stopped; inspect its process group before restarting`,
            { ticket: record.id, role: orphanedRole, next: 'inspect' },
          );
        }
        for (const currentRole of selected) {
          await this.stopRole(record, currentRole);
          if (roleState(record, currentRole).orphaned) {
            throw new RuntimeError(
              'orphaned-process',
              `${currentRole.toUpperCase()} for ${record.id} could not be safely stopped; inspect its process group before restarting`,
              { ticket: record.id, role: currentRole, next: 'inspect' },
            );
          }
        }
        await this.persist();
        const buildMode = rebuild ? 'build' : 'warm';
        if (selected.length) await this.resetAndStartRole(record, selected[0], { buildMode, timeoutMs });
        return { record, generation, selected, buildMode };
      });
      const { record, generation, selected, buildMode } = prepared;
      // A later service comes back only after the one before it has passed
      // its readiness boundary and its port is usable.
      for (const [index, currentRole] of selected.entries()) {
        if (index > 0) {
          await this.withMutation(() => {
            if (record.lifecycleGeneration !== generation) throw new RuntimeError('start-cancelled', `Restart for ${record.id} was cancelled`);
            return this.resetAndStartRole(record, currentRole, { buildMode, timeoutMs });
          });
        }
        await this.waitForRoleReadyOrThrow(record, currentRole, timeoutMs ?? this.startupDeadline(currentRole), generation);
      }
      const finalProcessSnapshot = await processTableAsync().catch(() => null);
      if (finalProcessSnapshot instanceof Map) this.lastProcessSnapshot = finalProcessSnapshot;
      return this.serializeRecord(record, { processSnapshot: finalProcessSnapshot instanceof Map ? finalProcessSnapshot : null });
    };
    return this.logOperation('ticket.restart', { requestId, ticketInput: input, role: role || null, timeoutMs, rebuild }, work);
  }

  async syncTicket(input, { confirmed = false, requestId = null } = {}) {
    if (!confirmed) throw new RuntimeError('confirmation-required', 'Sync requires explicit confirmation');
    return this.logOperation('ticket.sync', { requestId, ticketInput: input }, () => this.withMutation(async () => {
      const record = await this.ticketFor(input);
      const sync = await syncTicketRepositories({
        ticket: record.id,
        config: record.gitSync,
      });
      await this.writeLog('info', 'ticket.sync.completed', {
        ticket: record.id,
        remote: sync.remote,
        baseRef: sync.baseRef,
        status: sync.status,
        repos: sync.repos.map((item) => ({ repo: item.repo, branch: item.branch, status: item.status })),
      });
      return sync;
    }));
  }

  async prune(input = null, { confirmed = false, requestId = null } = {}) {
    return this.logOperation('runtime.prune', { requestId, ticketInput: input || null, confirmed }, async () => {
      const synced = await this.sync({ persistChanges: confirmed });
      const records = (input
        ? [ensureStateRecord(this.state, resolveTicket(this.state, synced.discovered, input, { scanRoot: this.workspace.root }), this.roleOrder)]
        : Object.values(this.state.tickets || {}))
        .map((record) => confirmed ? record : structuredClone(record));
      const processSnapshot = confirmed
        ? await processTableAsync().catch(() => null)
        : this.observation.value?.processSnapshot || await processTableAsync().catch(() => null);
      if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
      const candidates = [];
      for (const record of records) {
        let rootExists = true;
        try { await fs.access(record.root); } catch { rootExists = false; }
        if (rootExists) continue;
        const active = this.roleOrder.some((role) => {
          const state = roleState(record, role);
          // An orphan marker deliberately clears the process record because
          // its ownership was not safe to verify. Keep the ticket protected
          // while that uncertain group is alive (or until it is inspected),
          // rather than deleting the only durable record that names it.
          if (state.orphaned) {
            if (!(processSnapshot instanceof Map)) return true;
            if (!state.orphaned.groupId) return true;
            return processGroupPids(state.orphaned.groupId, processSnapshot).length > 0;
          }
          const process = state.process;
          if (process && !(processSnapshot instanceof Map)) return true;
          return Boolean(processMatches(process, processSnapshot) || groupAlive(process?.group, processSnapshot));
        });
        if (active) continue;
        candidates.push({
          id: record.id,
          root: record.root || null,
          ports: { ...record.ports },
          reason: 'worktree-missing',
        });
      }
      if (!confirmed || !candidates.length) return { schemaVersion: '1', dryRun: !confirmed, candidates, removed: [] };

      const removed = [];
      for (const candidate of candidates) {
        const key = Object.keys(this.state.tickets).find((value) => this.state.tickets[value]?.id === candidate.id);
        if (!key) continue;
        const record = this.state.tickets[key];
        for (const role of [...this.roleOrder].reverse()) await this.cleanupRoleArtifacts(record, role);
        delete this.state.tickets[key];
        removed.push(candidate);
        await this.writeLog('info', 'ticket.pruned', { ticket: candidate.id, root: candidate.root, ports: candidate.ports });
      }
      if (removed.length) await this.persist();
      return { schemaVersion: '1', dryRun: false, candidates, removed };
    });
  }

  async archiveTicket(input, { confirmed = false, requestId = null } = {}) {
    return this.logOperation('ticket.archive', { requestId, ticketInput: input, confirmed }, () => this.withMutation(async () => {
      if (!confirmed) throw new RuntimeError('confirmation-required', 'Archiving requires explicit confirmation');
      const record = await this.ticketFor(input);
      const { unmanaged } = await this.ownershipForMutation(record);
      if (unmanaged.length) {
        throw new RuntimeError(
          'unmanaged-services',
          `Cannot archive ${record.id} while external services are running; review them with ticketkit adopt ${record.id}`,
          { ticket: record.id, owners: unmanaged.map(publicUnmanaged), next: 'adopt' },
        );
      }
      record.lifecycleGeneration = randomId('archive');
      for (const role of this.roleOrder) await this.stopRole(record, role);
      const blockedRole = this.roleOrder.find((role) => {
        const state = roleState(record, role);
        return state.process || state.orphaned || state.lastFailure?.kind === 'port-conflict';
      });
      if (blockedRole) {
        const state = roleState(record, blockedRole);
        throw new RuntimeError(
          state.orphaned ? 'orphaned-process' : 'process-stop-incomplete',
          `Could not safely archive ${record.id}; ${blockedRole} still needs process cleanup`,
          { ticket: record.id, role: blockedRole, next: state.orphaned ? 'inspect' : 'retry' },
        );
      }
      for (const role of this.roleOrder) roleState(record, role).desired = 'stopped';
      record.archivedAt = nowIso();
      record.archivedReason = 'operator';
      delete record.unmanaged;
      record.updatedAt = nowIso();
      const activeKey = stateRecordKey(this.state.tickets, record.id);
      if (activeKey) delete this.state.tickets[activeKey];
      this.state.archivedTickets ||= {};
      const previousArchiveKey = stateRecordKey(this.state.archivedTickets, record.id);
      if (previousArchiveKey) delete this.state.archivedTickets[previousArchiveKey];
      this.state.archivedTickets[record.id] = record;
      await this.persist();
      await this.writeLog('info', 'ticket.archived', { ticket: record.id, root: record.root || null });
      return this.serializeRecord(record, { processSnapshot: new Map() });
    }));
  }

  async restoreTicket(input, { requestId = null } = {}) {
    return this.logOperation('ticket.restore', { requestId, ticketInput: input }, () => this.withMutation(async () => {
      const record = resolveArchivedTicket(this.state, input, { scanRoot: this.workspace.root });
      if (stateRecordKey(this.state.tickets, record.id)) {
        throw new RuntimeError('ticket-already-active', `Ticket ${record.id} is already active`, { ticket: record.id });
      }
      try {
        await fs.access(record.root);
      } catch {
        throw new RuntimeError('missing-worktree', `Cannot restore ${record.id}; its worktree root is missing: ${record.root}`, {
          ticket: record.id,
          path: record.root,
          next: 'remove',
        });
      }
      const archivedKey = stateRecordKey(this.state.archivedTickets, record.id);
      if (archivedKey) delete this.state.archivedTickets[archivedKey];
      delete record.archivedAt;
      delete record.archivedReason;
      delete record.unmanaged;
      for (const role of this.roleOrder) {
        const state = roleState(record, role);
        state.desired = 'stopped';
        state.nextRetryAt = null;
        state.orphaned = null;
      }
      this.clearDismissal(record);
      record.updatedAt = nowIso();
      this.state.tickets[record.id] = record;
      await this.persist();
      await this.writeLog('info', 'ticket.restored', { ticket: record.id, root: record.root || null });
      return this.serializeRecord(record, { processSnapshot: new Map() });
    }));
  }

  async removeTicket(input, { confirmed = false, requestId = null } = {}) {
    return this.logOperation('ticket.remove', { requestId, ticketInput: input, confirmed }, () => this.withMutation(async () => {
      if (!confirmed) throw new RuntimeError('confirmation-required', 'Removing requires explicit confirmation');
      const resolved = await this.ticketRecord(input, { allowArchived: true });
      const { record, archived } = resolved;
      const { unmanaged } = await this.ownershipForMutation(record);
      if (unmanaged.length) {
        throw new RuntimeError(
          'unmanaged-services',
          `Cannot remove ${record.id} while external services are running; review them with ticketkit adopt ${record.id}`,
          { ticket: record.id, owners: unmanaged.map(publicUnmanaged), next: 'adopt' },
        );
      }
      record.lifecycleGeneration = randomId('remove');
      for (const role of this.roleOrder) await this.stopRole(record, role);
      const blockedRole = this.roleOrder.find((role) => {
        const state = roleState(record, role);
        return state.process || state.orphaned || state.lastFailure?.kind === 'port-conflict';
      });
      if (blockedRole) {
        const state = roleState(record, blockedRole);
        throw new RuntimeError(
          state.orphaned ? 'orphaned-process' : 'process-stop-incomplete',
          `Could not safely remove ${record.id}; ${blockedRole} still needs process cleanup`,
          { ticket: record.id, role: blockedRole, next: state.orphaned ? 'inspect' : 'retry' },
        );
      }
      const collection = archived ? this.state.archivedTickets : this.state.tickets;
      const key = stateRecordKey(collection, record.id);
      if (key) delete collection[key];
      this.state.dismissedTickets ||= {};
      this.state.dismissedTickets[record.id] = {
        id: record.id,
        root: record.root || null,
        dismissedAt: nowIso(),
        reason: 'operator',
      };
      for (const role of this.roleOrder) await this.cleanupRoleArtifacts(record, role);
      await this.persist();
      await this.writeLog('info', 'ticket.removed', { ticket: record.id, root: record.root || null, archived });
      return {
        ...this.serializeRecord(record, { processSnapshot: new Map() }),
        removed: true,
        dismissed: true,
      };
    }));
  }

  async archived({ ticket = null, requestId = null } = {}) {
    return this.logOperation('runtime.archived', { requestId, ticket: ticket || null }, async () => {
      const records = ticket
        ? [resolveArchivedTicket(this.state, ticket, { scanRoot: this.workspace.root })]
        : Object.values(this.state.archivedTickets || {});
      return {
        schemaVersion: '1',
        generatedAt: nowIso(),
        tickets: records
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((record) => this.serializeRecord(structuredClone(record), { processSnapshot: new Map() })),
      };
    });
  }

  serializeRecord(record, { factory, includeMetadata = false, unmanaged = [], processSnapshot = undefined, observation = null } = {}) {
    // An explicit null means the caller could not obtain a snapshot. Do not
    // silently fall back to a stale snapshot or a synchronous ps call while
    // serializing a read response.
    const observedProcessSnapshot = processSnapshot === undefined
      ? this.lastProcessSnapshot || new Map()
      : processSnapshot instanceof Map ? processSnapshot : new Map();
    const observationUnavailable = processSnapshot === null || observation?.state === 'indeterminate';
    const roles = {};
    for (const role of this.roleOrder) {
      const state = roleState(record, role);
      const lastKnownHealthy = observationUnavailable
        && Boolean(state.process && state.everReady && state.lastProbe?.ok && !state.startupApplicationPending && !state.orphaned);
      const stateName = this.deriveRoleState(record, role, {
        unmanaged,
        processSnapshot: observedProcessSnapshot,
        observationUnavailable,
      });
      const liveProcess = lastKnownHealthy ? null : state.process && processMatches(state.process, observedProcessSnapshot);
      const external = unmanaged?.find((item) => item.role === role);
      const processIsLive = Boolean(liveProcess);
      const observedUrl = processIsLive && record.ports?.[role]
        ? formatUrl(record.ports[role])
        : external?.port ? formatUrl(external.port) : lastKnownHealthy && record.ports?.[role] ? formatUrl(record.ports[role]) : null;
      roles[role] = {
        desired: state.desired,
        observed: !state.process ? 'stopped' : liveProcess === null ? 'unknown' : processIsLive ? 'running' : 'exited',
        state: stateName,
        next: nextRoleAction(stateName),
        ...(state.orphaned ? { orphaned: state.orphaned } : {}),
        maxRetries: this.config.maxRetries,
        process: state.process ? {
          pid: state.process.pid,
          identity: state.process.identity,
          groupId: state.process.group?.pgid || null,
          startedAt: state.process.startedAt,
          command: state.process.command,
          cwd: state.process.cwd,
          ...(state.process.sourceHead ? { sourceHead: state.process.sourceHead } : {}),
          alive: liveProcess === null ? null : processIsLive,
        } : null,
        ...(observedUrl ? { observedUrl } : {}),
        probe: state.lastProbe,
        restartCount: state.restartCount || 0,
        retryCount: state.retryCount || 0,
        nextRetryAt: state.nextRetryAt,
        lastFailure: state.lastFailure,
        lastExit: state.lastExit,
        log: record.logs?.[role] || logPath(this.stateDir, record, role),
      };
    }
    return {
      schemaVersion: '1',
      id: record.id,
      title: record.title,
      root: record.root,
      metadataPath: record.metadataPath,
      baseRef: record.baseRef,
      worktrees: record.repoRoots || {},
      links: record.links || {},
      ...(factory ? { factory } : {}),
      ...(record.archivedAt ? { archived: true, archivedAt: record.archivedAt, archivedReason: record.archivedReason || null } : {}),
      desired: Object.fromEntries(this.roleOrder.map((role) => [role, roleState(record, role).desired])),
      ports: { ...record.ports },
      urls: record.urls,
      readiness: Object.fromEntries(this.roleOrder.map((role) => [role, { path: this.service(role).ready.path, method: 'GET' }])),
      dependencies: this.dependencyReport(),
      unmanaged: (unmanaged || []).map(publicUnmanaged),
      roles,
      updatedAt: record.updatedAt,
      ...(observation ? { observation } : {}),
      ...(includeMetadata ? { metadata: record.metadata } : {}),
    };
  }

  deriveRoleState(record, role, { unmanaged = [], processSnapshot = undefined, observationUnavailable = false } = {}) {
    const state = roleState(record, role);
    const observedProcessSnapshot = processSnapshot === undefined
      ? this.lastProcessSnapshot || new Map()
      : processSnapshot instanceof Map ? processSnapshot : new Map();
    const managedProcess = state.process && processMatches(state.process, observedProcessSnapshot);
    if (state.orphaned) return 'orphaned';
    if (record.archivedAt) return 'stopped';
    if (record.root && !fsSync.existsSync(record.root)) return 'stale';
    if (!this.roleRoot(record, role)) return 'unavailable';
    if (!managedProcess && unmanaged?.some(item => item.role === role)) return 'unmanaged';
    if (state.desired === 'stopped') return managedProcess || groupAlive(state.process?.group, observedProcessSnapshot) ? 'stopping' : 'stopped';
    if (state.dependencyBlocked) return 'dependency-unavailable';
    if (state.lastFailure?.kind === 'port-conflict') return 'conflict';
    if (observationUnavailable && state.process && state.everReady && state.lastProbe?.ok) return 'ready';
    // A second, intentionally unmanaged listener is a warning about the
    // worktree, not evidence that the manager-owned role is unhealthy.
    if (managedProcess) {
      if (state.startupApplicationPending) return 'starting';
      if (state.lastProbe?.ok || (state.lastProbe?.indeterminate && state.everReady)) return 'ready';
      return state.everReady ? 'unhealthy' : 'starting';
    }
    if (state.nextRetryAt && new Date(state.nextRetryAt).getTime() > Date.now()) return 'retrying';
    if (state.lastFailure && state.retryCount > this.config.maxRetries) return 'failed';
    return 'starting';
  }

  async inspectListeners({ includeProcessSnapshot = false } = {}) {
    const startedAt = Date.now();
    try {
      const listenerStartedAt = Date.now();
      const {stdout} = await execFileAsync(lsofExecutable(), ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpcfn'], {timeout: 3000, maxBuffer: 512*1024});
      const listenerMs = Date.now() - listenerStartedAt;
      const listeners = new Map();
      let pid;
      for (const line of stdout.split('\n')) {
        if (line.startsWith('p')) {
          pid = Number(line.slice(1));
          listeners.set(pid, { pid, commandName: null, addresses: [] });
        } else if (line.startsWith('c') && pid) {
          listeners.get(pid).commandName = line.slice(1);
        } else if (line.startsWith('n') && pid) {
          listeners.get(pid).addresses.push(line.slice(1));
        }
      }
      // Every listener is a candidate, whatever its stack. A service is told
      // apart by its folder and its configured port range, not its name.
      const candidates = [...listeners.values()];
      const ownersByPort = new Map();
      for (const listener of listeners.values()) {
        for (const port of listenerPorts(listener.addresses)) {
          const owners = ownersByPort.get(port) || [];
          if (!owners.includes(listener.pid)) owners.push(listener.pid);
          ownersByPort.set(port, owners);
        }
      }
      if (!candidates.length) {
        if (!includeProcessSnapshot) return [];
        const processSnapshot = await processTableAsync().catch(() => null);
        if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
        return {
          listeners: [],
          processSnapshot,
          portOwners: ownersByPort,
          ...(processSnapshot instanceof Map ? {} : { indeterminate: true }),
        };
      }

      const candidatePids = candidates.map((listener) => listener.pid).join(',');
      const processStartedAt = Date.now();
      const cwdStartedAt = Date.now();
      let cwdInspectionFailed = false;
      const [processSnapshot, cwdMap] = await Promise.all([
        processTableAsync().catch(() => null),
        (async () => {
          const result = new Map();
          try {
            const value = await execFileAsync(lsofExecutable(), ['-a', '-p', candidatePids, '-d', 'cwd', '-Fn'], { timeout: 3000, maxBuffer: 128 * 1024 });
            let currentPid = null;
            for (const line of value.stdout.split('\n')) {
              if (line.startsWith('p')) currentPid = Number(line.slice(1));
              else if (line.startsWith('n') && currentPid) result.set(currentPid, line.slice(1));
            }
          } catch {
            // A process may exit between the listener and cwd snapshots, but
            // an unavailable CWD scan must remain visible to mutation callers.
            cwdInspectionFailed = true;
          }
          return result;
        })(),
      ]);
      if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
      const parallelInspectionMs = Date.now() - processStartedAt;

      const snapshots = await Promise.all(candidates.map((listener) => (
        processSnapshot?.get(listener.pid) || processSnapshotAsync(listener.pid)
      )));
      const inspected = candidates.map((listener, index) => {
        const snapshot = snapshots[index];
        const cwd = cwdMap.get(listener.pid);
        if (!snapshot || !cwd) return null;
        const info = {
          pid: snapshot.pid,
          startedAt: snapshot.startedAt,
          command: snapshot.command,
        };
        return { pid: listener.pid, addresses: listener.addresses, info, cwd, groupId: snapshot.groupId };
      }).filter(Boolean);
      const durationMs = Date.now() - startedAt;
      if (durationMs >= SLOW_OPERATION_MS) {
        await this.writeLog('warn', 'process.listeners.slow', {
          durationMs,
          listenerMs,
          parallelInspectionMs,
          cwdMs: Date.now() - cwdStartedAt,
          candidateCount: candidates.length,
          inspectedCount: inspected.length,
        });
      }
      return includeProcessSnapshot
        ? {
          listeners: inspected,
          processSnapshot,
          portOwners: ownersByPort,
          ...(cwdInspectionFailed || !(processSnapshot instanceof Map) ? { indeterminate: true } : {}),
        }
        : inspected;
    } catch (error) {
      // lsof uses exit 1 for a valid empty listener set. Preserve the
      // includeProcessSnapshot response shape so read callers do not turn a
      // normal “nothing is listening” result into a TypeError.
      if (error.code === 1) {
        if (!includeProcessSnapshot) return [];
        const processSnapshot = await processTableAsync().catch(() => null);
        if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
        return {
          listeners: [],
          processSnapshot,
          portOwners: new Map(),
          ...(processSnapshot instanceof Map ? {} : { indeterminate: true }),
        };
      }
      const inspectionError = new RuntimeError('process-inspection-failed', 'Could not inspect external listeners', { code: error.code, message: error.message, stdout: error.stdout, stderr: error.stderr });
      await this.writeThrottledError('process.listeners.inspection-failed', inspectionError);
      // Listener inspection is an observation, not a lifecycle command. A
      // timeout or a transient lsof failure must not make status/show fail or
      // cause a caller to restart a healthy service. Return an explicit empty
      // observation and let the role probes mark it indeterminate.
      const processSnapshot = await processTableAsync().catch(() => null);
      if (processSnapshot instanceof Map) this.lastProcessSnapshot = processSnapshot;
      return includeProcessSnapshot
        ? { listeners: [], processSnapshot, portOwners: new Map(), indeterminate: true, reason: 'listener-inspection-failed' }
        : [];
    }
  }

  async findUnmanagedResult(record, observation = null) {
    const inspected = observation || await this.inspectListeners({ includeProcessSnapshot: true });
    const listeners = inspected?.listeners || [];
    const processSnapshot = inspected?.processSnapshot;
    // Do not fall back to synchronous ps calls when an observation is
    // unavailable. An uncertain ownership result is safer than blocking the
    // daemon or declaring a manager-owned process external.
    if (inspected?.indeterminate || !(processSnapshot instanceof Map)) return { services: [], indeterminate: true };
    const managed = new Set(this.roleOrder.flatMap((role) => processGroupPids(roleState(record, role).process?.group?.pgid || roleState(record, role).process?.pid, processSnapshot)));
    const byGroup = new Map();
    const roots = this.roleOrder.map((name) => [name, canonicalPath(this.roleRoot(record, name))]);
    for (const listener of listeners) {
      if (managed.has(listener.pid)) continue;
      const { pid, addresses, info, cwd, groupId } = listener;
      const canonicalCwd = cwd ? observedCanonicalPath(inspected, cwd) : null;
      for (const [role, worktree] of roots) {
        // A listener outside the service's port range, such as a debugger or
        // a test runner, is not that service.
        const port = containsPath(worktree, canonicalCwd) ? listenerPort(this.service(role).port, addresses) : null;
        if (port) {
          const candidate = {
            pid,
            role,
            cwd,
            addresses,
            port,
            groupId,
            startedAt: info.startedAt,
            command: info.command,
          };
          // A dev server and its reload server can expose several listeners
          // from one process group. Adoption owns the group, not each
          // listener; merge those observations so one healthy service is not
          // reported as two ambiguous external services.
          const key = `${role}:${groupId || pid}`;
          const existing = byGroup.get(key);
          if (!existing) {
            byGroup.set(key, candidate);
          } else {
            existing.addresses = [...new Set([...(existing.addresses || []), ...(addresses || [])])];
            existing.port = listenerPort(this.service(role).port, existing.addresses);
          }
        }
      }
    }
    return { services: [...byGroup.values()], indeterminate: false };
  }

  async findUnmanaged(record, snapshot = null, processSnapshot = null) {
    const observation = snapshot !== null || processSnapshot !== null
      ? { listeners: snapshot || [], processSnapshot }
      : null;
    return (await this.findUnmanagedResult(record, observation)).services;
  }

  async captureExternalGroup(record, item) {
    const safeItem = publicUnmanaged(item);
    const processSnapshot = await processTableAsync().catch(() => null);
    if (!(processSnapshot instanceof Map)) {
      throw new RuntimeError('process-ownership-uncertain', `Could not inspect external ${item.role} process ${item.pid} while preparing adoption`, { item: safeItem });
    }
    const current = processSnapshot.get(item.pid) || null;
    if (!current || current.startedAt !== item.startedAt || current.command !== item.command) {
      throw new RuntimeError('process-ownership-uncertain', `External ${item.role} process ${item.pid} changed while adoption was being prepared`, { item: safeItem });
    }
    const pgid = item.groupId || current.groupId || null;
    const pids = processGroupPids(pgid, processSnapshot);
    const worktree = this.roleRoot(record, item.role);
    if (!pgid || !pids.includes(item.pid) || !worktree) {
      throw new RuntimeError('process-ownership-uncertain', `Could not verify the process group for external ${item.role} process ${item.pid}`, { item: safeItem, pgid, pids });
    }
    const cwdMap = new Map();
    try {
      const value = await execFileAsync(lsofExecutable(), ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn'], { timeout: 1500, maxBuffer: 128 * 1024 });
      let currentPid = null;
      for (const line of value.stdout.split('\n')) {
        if (line.startsWith('p')) currentPid = Number(line.slice(1));
        else if (line.startsWith('n') && currentPid) cwdMap.set(currentPid, line.slice(1));
      }
    } catch {
      // Treat an incomplete CWD snapshot as an ownership failure below.
    }
    const members = [];
    for (const pid of pids) {
      const info = processSnapshot.get(pid) || null;
      const cwd = cwdMap.get(pid) || null;
      if (!info || !cwd || !isInside(worktree, cwd)) {
        throw new RuntimeError('process-ownership-uncertain', `External ${item.role} process group ${pgid} contains an unverified member`, { item: safeItem, pgid, pid, process: info ? { pid: info.pid, startedAt: info.startedAt, stat: info.stat } : null, cwd, worktree });
      }
      members.push(info);
    }
    if (!item.port) {
      throw new RuntimeError('port-conflict', `Could not determine the application port for external ${item.role} process ${item.pid}`, { item: safeItem });
    }
    const inspection = await inspectPortOwners(item.port);
    if (!inspection.available) throw new RuntimeError('process-inspection-failed', `Could not verify the external ${item.role} port owner`, { item: safeItem, port: item.port, error: inspection.error });
    const owners = inspection.owners;
    if (!owners.length || owners.some((pid) => !pids.includes(pid))) {
      throw new RuntimeError('port-conflict', `External ${item.role} port ${item.port} has an unverified owner`, { item: safeItem, owners, pgid, pids });
    }
    await this.writeLog('info', 'adoption.process-group.verified', {
      ticket: record.id,
      role: item.role,
      pid: item.pid,
      groupId: pgid,
      members: members.map((member) => ({ pid: member.pid, startedAt: member.startedAt })),
      port: item.port,
      worktree,
    });
    return { pgid, members, capturedAt: Date.now() };
  }

  async status({ ticket = null, requestId = null } = {}) {
    return this.logOperation('runtime.status', { requestId, ticket: ticket || null }, async () => {
      const synced = await this.sync({ persistChanges: false });
      const records = (ticket
        ? [ensureStateRecord(this.state, resolveTicket(this.state, synced.discovered, ticket, { scanRoot: this.workspace.root }), this.roleOrder)]
        : Object.values(this.state.tickets))
        .map((record) => structuredClone(record));
      const recordsForCleanup = [
        ...records,
        ...(ticket ? [] : Object.values(this.state.archivedTickets || {}).map((record) => structuredClone(record))),
      ];
      const inspected = this.cacheObservations
        ? await this.observe()
        : await this.inspectListeners({ includeProcessSnapshot: true });
      const unmanagedById = new Map();
      for (const record of recordsForCleanup) {
        const unmanagedResult = await this.findUnmanagedResult(record, inspected);
        const unmanaged = unmanagedResult.services;
        const currentUnmanaged = JSON.stringify(unmanaged.map(publicUnmanaged));
        if (currentUnmanaged !== this.observedUnmanaged.get(record.id) && unmanaged.length) {
          await this.writeLog('warn', 'ticket.unmanaged.observed', { ticket: record.id, services: unmanaged.map(publicUnmanaged) });
        }
        this.observedUnmanaged.set(record.id, currentUnmanaged);
        record.unmanaged = unmanaged;
        unmanagedById.set(record.id, unmanaged);
      }
      await this.autoRemoveMissingRecords(recordsForCleanup, inspected, unmanagedById);
      const observation = inspectionSummary(inspected);
      const visible = records.filter((record) => stateRecordKey(this.state.tickets, record.id));
      const factories = await this.factory.readAll(visible);
      const result = visible
        .map((record, index) => this.serializeRecord(record, {
        factory: factories[index],
        unmanaged: unmanagedById.get(record.id) || [],
        processSnapshot: inspected.processSnapshot,
        observation,
        }));
      return {
        schemaVersion: '1',
        generatedAt: nowIso(),
        stateDir: this.stateDir,
        runtimeLog: runtimeLogPath(this.stateDir),
        dependencies: this.dependencyReport(),
        ...(observation ? { observation } : {}),
        tickets: result,
      };
    });
  }

  // Marks each running service that was launched from an older HEAD of its
  // repository. Uncommitted edits made after launch are not detected.
  async annotateSourceChange(ticket) {
    for (const role of this.roleOrder) {
      const state = ticket?.roles?.[role];
      const launchedHead = state?.process?.sourceHead;
      if (!launchedHead || state.process.alive === false) continue;
      const currentHead = await gitHead(ticket.worktrees?.[this.service(role).repo]);
      if (currentHead && currentHead !== launchedHead) state.sourceChanged = { launchedHead, currentHead, next: 'restart' };
    }
    return ticket;
  }

  async show(input, { requestId = null } = {}) {
    return this.logOperation('runtime.show', { requestId, ticketInput: input }, async () => {
      const { record: resolvedRecord } = await this.ticketRecord(input, { allowArchived: true });
      const record = structuredClone(resolvedRecord);
      const inspected = this.cacheObservations
        ? await this.observe()
        : await this.inspectListeners({ includeProcessSnapshot: true });
      const unmanagedResult = await this.findUnmanagedResult(record, inspected);
      const unmanaged = unmanagedResult.services;
      const currentUnmanaged = JSON.stringify(unmanaged.map(publicUnmanaged));
      if (currentUnmanaged !== this.observedUnmanaged.get(record.id) && unmanaged.length) {
        await this.writeLog('warn', 'ticket.unmanaged.observed', { ticket: record.id, services: unmanaged.map(publicUnmanaged) });
      }
      this.observedUnmanaged.set(record.id, currentUnmanaged);
      record.unmanaged = unmanaged;
      const ticket = await this.annotateSourceChange(this.serializeRecord(record, {
        includeMetadata: true,
        factory: (await this.factory.readAll([record]))[0],
        unmanaged,
        processSnapshot: inspected.processSnapshot,
        observation: inspectionSummary(inspected),
      }));
      // The port that adoption would give each external service, for the adopt preview.
      const running = new Set(this.roleOrder.filter((role) => roleState(record, role).desired === 'running' && processMatches(roleState(record, role).process, inspected.processSnapshot)));
      for (const item of ticket.unmanaged) {
        const port = this.adoptionPort(record, item.role, item.port, running);
        if (port !== item.port) item.movesTo = port;
      }
      return {
        schemaVersion: '1',
        generatedAt: nowIso(),
        stateDir: this.stateDir,
        runtimeLog: runtimeLogPath(this.stateDir),
        ticket,
      };
    });
  }

  async activity(input, { requestId = null } = {}) {
    return this.logOperation('runtime.activity', { requestId, ticketInput: input }, async () => {
      const { record } = await this.ticketRecord(input, { allowArchived: true });
      return { schemaVersion: '1', ticket: record.id, generatedAt: nowIso(), ...(await this.factory.activity(record)) };
    });
  }

  async logs(input, role, maxBytes = 128 * 1024, { runtime = false } = {}) {
    if (runtime) {
      const snapshot = await readTail(runtimeLogPath(this.stateDir), maxBytes);
      return { schemaVersion: '1', scope: 'runtime', path: runtimeLogPath(this.stateDir), ...snapshot };
    }
    const { record } = await this.ticketRecord(input, { allowArchived: true, persistChanges: false });
    role = role ? this.resolveService(role) : this.roleOrder[0];
    const file = record.logs?.[role] || logPath(this.stateDir, record, role);
    const snapshot = await readTail(file, maxBytes);
    return { schemaVersion: '1', ticket: record.id, role, path: file, ...snapshot };
  }

  async doctor(input, { requestId = null } = {}) {
    return this.logOperation('runtime.doctor', { requestId, ticketInput: input }, async () => {
      const doctorStartedAt = Date.now();
      const synced = await this.sync({ persistChanges: false });
      const record = structuredClone(ensureStateRecord(this.state, resolveTicket(this.state, synced.discovered, input, { scanRoot: this.workspace.root }), this.roleOrder));
      const preflightMs = Date.now() - doctorStartedAt;
      const envPath = this.state.environmentPath || process.env.PATH || '';
      const checks = [];
      const addPathCheck = async (name, target, kind = 'directory') => {
        try {
          await fs.access(target, kind === 'executable' ? fsSync.constants.X_OK : fsSync.constants.F_OK);
          return { name, ok: true, path: target };
        } catch (error) {
          return { name, ok: false, path: target, detail: error.code || error.message };
        }
      };

      // Each service repository once, in service order, then the command of
      // each service the ticket runs, resolved as a start resolves it.
      const pathChecks = [addPathCheck('workspace metadata', record.metadataPath)];
      const checkedRepos = new Set();
      for (const role of this.roleOrder) {
        const { repo } = this.service(role);
        const root = this.roleRoot(record, role);
        if (!checkedRepos.has(repo)) {
          checkedRepos.add(repo);
          pathChecks.push(root
            ? addPathCheck(`${repo} worktree`, root)
            : Promise.resolve({ name: `${repo} worktree`, ok: true, available: false, skipped: true, detail: 'not present in ticket manifest' }));
        }
        if (!root) continue;
        try {
          const { command } = this.launchSpec(record, role, { tempDir: roleTempDir(this.workspace.tempRoot, this.stateDir, record.id, role), diagnosticsDir: '', buildMode: 'warm' });
          pathChecks.push(addPathCheck(`${role} command`, command, 'executable'));
        } catch (error) {
          if (error.code !== 'dependency-unavailable') throw error;
          pathChecks.push(Promise.resolve({ name: `${role} command`, ok: false, detail: error.message }));
        }
      }
      const pathChecksPromise = Promise.all(pathChecks);

      const temporaryChecks = [];
      if (process.platform === 'darwin') {
        for (const role of this.roleOrder) {
          if (!this.roleRoot(record, role)) continue;
          const tempDir = roleTempDir(this.workspace.tempRoot, this.stateDir, record.id, role);
          const bytes = Buffer.byteLength(tempDir, 'utf8');
          temporaryChecks.push({ name: `${role} temporary path`, role, ok: bytes + 40 < 104, path: tempDir, detail: `${bytes} bytes before framework socket suffix` });
        }
      }

      // The prepare commands of the ticket repositories, and the container command when the
      // ticket runs a service and a dependency has a container.
      const containers = this.roleOrder.some((role) => this.roleRoot(record, role))
        ? this.workspace.dependencies.filter((dependency) => dependency.container)
        : [];
      const commands = [...new Set([
        ...WORKFLOW_COMMANDS,
        ...this.workspace.repos.filter((repo) => record.repoRoots?.[repo.name]).flatMap((repo) => repo.prepare?.commands || []),
        ...(containers.length ? [this.workspace.containerCommand] : []),
      ])];
      const dependencyChecksPromise = Promise.all(commands.map(async (command) => ({
        name: `${command} dependency`,
        ...(await (async () => {
          const cached = this.dependencyVersionCache.get(command);
          if (cached && Date.now() - cached.at <= 30_000) return cached.value;
          const value = await commandVersion(command, envPath);
          this.dependencyVersionCache.set(command, { at: Date.now(), value });
          return value;
        })()),
      })));

      const dockerChecksPromise = (async () => {
        if (!containers.length) return [];
        if (this.dockerCheckCache && Date.now() - this.dockerCheckCache.at <= 5_000) return structuredClone(this.dockerCheckCache.checks);
        const docker = this.containerCommand();
        if (!docker) return [];
        const durations = {};
        const runDockerCheck = async (name, args, predicate = () => true) => {
          const startedAt = Date.now();
          try {
            const result = await execFileAsync(docker, args, { timeout: 4_000, maxBuffer: 32 * 1024 });
            const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
            durations[name] = Date.now() - startedAt;
            return { name, ok: predicate(output), detail: output.slice(-240) || null };
          } catch (error) {
            durations[name] = Date.now() - startedAt;
            return { name, ok: false, detail: error.code === 'ETIMEDOUT' ? 'timeout' : (error.stderr || error.message).trim().slice(-240) };
          }
        };
        const results = await Promise.all(containers.flatMap((dependency) => [
          runDockerCheck(`${dependency.label} container exists and is running`, ['inspect', '-f', '{{.State.Running}}', dependency.container], (output) => output.endsWith('true')),
          ...dependency.checks.map((check) => runDockerCheck(check.name, ['exec', dependency.container, ...check.exec], (output) => new RegExp(check.match, 'i').test(output))),
        ]));
        const maxMs = Math.max(0, ...Object.values(durations));
        if (maxMs >= SLOW_OPERATION_MS) await this.writeLog('warn', 'doctor.docker.slow', { ticket: record.id, maxMs, durations });
        this.dockerCheckCache = { at: Date.now(), checks: structuredClone(results) };
        return results;
      })();

      const inspectionPromise = this.cacheObservations
        ? this.observe()
        : this.inspectListeners({ includeProcessSnapshot: true });
      const [inspected, resolvedPathChecks, dependencyChecks, dockerChecks] = await Promise.all([
        inspectionPromise,
        pathChecksPromise,
        dependencyChecksPromise,
        dockerChecksPromise,
      ]);
      const checksMs = Date.now() - doctorStartedAt - preflightMs;
      const unmanagedResult = await this.findUnmanagedResult(record, inspected);
      const unmanaged = unmanagedResult.services;
      record.unmanaged = unmanaged;
      checks.push(...resolvedPathChecks, ...temporaryChecks, ...dependencyChecks, ...dockerChecks);
      for (const role of this.roleOrder) {
        const launchedHead = roleState(record, role).process?.sourceHead;
        if (!launchedHead) continue;
        const currentHead = await gitHead(this.roleRoot(record, role));
        const changed = Boolean(currentHead) && currentHead !== launchedHead;
        checks.push({ name: `${role} runs the current ${this.service(role).repo} HEAD`, ok: !changed, detail: changed ? `launched from ${launchedHead.slice(0, 9)}; HEAD is now ${currentHead.slice(0, 9)}; restart ${role}` : null });
      }
      const observation = inspectionSummary(inspected);
      if (observation) checks.push({ name: 'process and listener inspection', ok: false, detail: observation.reason });

      const roleSummaries = Object.fromEntries(this.roleOrder.map((role) => {
        const state = roleState(record, role);
        const stateName = this.deriveRoleState(record, role, { unmanaged, processSnapshot: inspected.processSnapshot });
        return [role, {
          desired: state.desired,
          state: stateName,
          next: nextRoleAction(stateName),
          ...(state.lastFailure?.kind ? { failureKind: state.lastFailure.kind } : {}),
        }];
      }));
      for (const role of this.roleOrder) {
        const state = roleState(record, role);
        if (!this.roleRoot(record, role) || state.desired !== 'running') continue;
        const stateName = this.deriveRoleState(record, role, { unmanaged, processSnapshot: inspected.processSnapshot });
        checks.push({
          name: `${role} readiness`,
          role,
          desired: state.desired,
          state: stateName,
          ok: stateName === 'ready',
          ...(state.lastFailure?.kind ? { failureKind: state.lastFailure.kind } : {}),
          detail: state.lastFailure?.kind ? `${stateName}: ${state.lastFailure.kind}` : stateName,
        });
      }

      const ports = Object.fromEntries(this.roleOrder.map((role) => {
        const port = record.ports?.[role];
        return [role, port ? { port, owners: inspected.portOwners?.get(port) || [], assigned: true } : { port: null, owners: [], assigned: false }];
      }));
      const failures = checks.filter((check) => !check.skipped && (check.ok === false || check.available === false));
      const result = {
        schemaVersion: '1',
        generatedAt: nowIso(),
        ticket: record.id,
        ok: failures.length === 0 && this.roleOrder.some((role) => this.roleRoot(record, role)),
        checks,
        ports,
        roles: roleSummaries,
        unmanaged: unmanaged.map((item) => ({
          role: item.role,
          pid: item.pid,
          ...(item.groupId ? { groupId: item.groupId } : {}),
          ...(item.port ? { port: item.port } : {}),
          ...(item.addresses?.length ? { addresses: item.addresses } : {}),
          ...(item.cwd ? { cwd: item.cwd } : {}),
        })),
        stateDir: this.stateDir,
        ...(observation ? { observation } : {}),
        note: 'Doctor diagnoses local configuration and does not start, stop, or mutate dependency services.',
      };
      await this.writeLog(result.ok ? 'info' : 'warn', 'doctor.checks.completed', {
        ticket: record.id,
        ok: result.ok,
        checkCount: checks.length,
        failureCount: failures.length,
        durationMs: Date.now() - doctorStartedAt,
        preflightMs,
        checksMs,
      });
      return result;
    });
  }

  async trimLogs() {
    for (const file of ['daemon.log', 'daemon-errors.log', 'logs/daemon.stdout.log', 'logs/daemon.stderr.log']) await trimLog(path.join(this.stateDir, file));
    await trimRuntimeLog(runtimeLogPath(this.stateDir));
    for (const record of Object.values(this.state.tickets || {})) {
      for (const role of this.roleOrder) {
        await trimLog(record.logs?.[role] || logPath(this.stateDir, record, role));
      }
    }
    await this.trimEvents();
  }

  async trimEvents(maxInactiveFiles = 128) {
    const directory = path.join(this.stateDir, 'events');
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    const active = new Set();
    for (const record of Object.values(this.state.tickets || {})) {
      for (const role of this.roleOrder) {
        const eventFile = roleState(record, role).process?.eventFile;
        if (eventFile) active.add(path.resolve(eventFile));
      }
    }
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const file = path.join(directory, entry.name);
      if (active.has(path.resolve(file))) continue;
      const stat = await fs.stat(file).catch(() => null);
      if (stat) files.push({ file, mtimeMs: stat.mtimeMs });
    }
    files.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const item of files.slice(maxInactiveFiles)) await fs.rm(item.file, { force: true });
  }

  async recordDaemonError(error) {
    const file = path.join(this.stateDir, 'daemon-errors.log');
    await appendText(file, `${nowIso()} ${error?.stack || error?.message || String(error)}\n`);
    await trimLog(file, 256 * 1024, 128 * 1024);
    await this.writeError('daemon.unhandled-error', error, { logFile: file });
  }
}

export async function runDaemon({ stateDir, configFile, socketPath = path.join(stateDir, 'daemon.sock') } = {}) {
  // The config is read once; a changed ticketkit.json takes effect on the next daemon start.
  const workspace = loadWorkspace({ configPath: configFile });
  const workspaceRoot = workspace.root;
  await ensureDir(stateDir);
  const logger = new RuntimeLogger(stateDir, { component: 'daemon' });
  await logger.info('daemon.start.requested', { stateDir, configFile: workspace.configFile, workspaceRoot, socketPath });
  const lifetimeLockFile = path.join(stateDir, 'daemon.lifetime.lock');
  let lifetimeHandle;
  try {
    lifetimeHandle = await fs.open(lifetimeLockFile, 'wx', 0o600);
    await lifetimeHandle.writeFile(`${JSON.stringify({ pid: process.pid, startedAt: nowIso() })}\n`);
  } catch (error) {
    if (error?.code !== 'EEXIST') {
      await logger.error('daemon.lock.failed', error, { lockFile: lifetimeLockFile });
      throw error;
    }
    let ownerPid = null;
    try { ownerPid = Number(JSON.parse(await fs.readFile(lifetimeLockFile, 'utf8')).pid); }
    catch (readError) {
      const lockError = new RuntimeError('daemon-lock-busy', 'Another daemon is initializing its lock; retry shortly', {stateDir});
      await logger.error('daemon.lock.busy', lockError, { lockFile: lifetimeLockFile, cause: readError?.code || readError?.message });
      throw lockError;
    }
    const ownerInspection = ownerPid ? await processInspectionAsync(ownerPid) : { state: 'stopped', info: null };
    if (ownerInspection.state === 'indeterminate') {
      const lockError = new RuntimeError('daemon-lock-ownership-uncertain', 'Could not verify whether the existing runtime daemon is alive; refusing to reclaim its lock', {
        stateDir,
        ownerPid,
        inspection: ownerInspection.error || null,
      });
      await logger.error('daemon.lock.ownership-uncertain', lockError, { lockFile: lifetimeLockFile, ownerPid });
      throw lockError;
    }
    if (ownerPid && ownerInspection.state === 'running') {
      const runningError = new RuntimeError('daemon-already-running', `Runtime daemon ${ownerPid} is already running`, { pid: ownerPid, stateDir });
      await logger.error('daemon.already-running', runningError, { ownerPid, lockFile: lifetimeLockFile });
      throw runningError;
    }
    await fs.rm(lifetimeLockFile, { force: true });
    await logger.warn('daemon.lock.reclaimed', { lockFile: lifetimeLockFile, ownerPid });
    lifetimeHandle = await fs.open(lifetimeLockFile, 'wx', 0o600);
    await lifetimeHandle.writeFile(`${JSON.stringify({ pid: process.pid, startedAt: nowIso() })}\n`);
  }
  const existingDaemon = await (async () => {
    try { return JSON.parse(await fs.readFile(path.join(stateDir, 'daemon.json'), 'utf8')); } catch { return null; }
  })();
  if (existingDaemon?.socketPath && existingDaemon.socketPath !== socketPath) {
    await lifetimeHandle.close();
    const mismatch = new RuntimeError('daemon-state-mismatch', 'A daemon for this state directory uses another socket', { existingDaemon });
    await logger.error('daemon.state-mismatch', mismatch, { existingSocketPath: existingDaemon.socketPath, socketPath });
    throw mismatch;
  }
  await fs.rm(socketPath, { force: true });
  const manager = new RuntimeManager({ stateDir, workspace, config: { logger, cacheObservations: true } });
  const daemonFile = path.join(stateDir, 'daemon.json');
  const identity = randomId('daemon');
  const server = net.createServer();
  const connections = new Set();
  let closing = false;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(socketPath, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await logger.error('daemon.socket.listen-failed', error, { socketPath });
    throw error;
  }
  let managerStatus = 'starting';
  let managerInitError = null;
  let managerReady;
  let uiServer = null;
  try {
    uiServer = await startUiServer({
      manager,
      stateDir,
      workspace,
      logger,
      getManagerReady: () => managerReady,
      getManagerStatus: () => managerStatus,
    });
  } catch (error) {
    await logger.error('ui.server.start-failed', error, { stateDir, workspaceRoot });
  }
  await atomicWriteJson(daemonFile, {
    schemaVersion: '1',
    pid: process.pid,
    identity,
    socketPath,
    startedAt: nowIso(),
    stateDir,
    configFile: workspace.configFile,
    workspaceRoot,
    ui: uiServer ? { url: uiServer.url, port: uiServer.port, host: '127.0.0.1' } : null,
  });

  const handle = async (request) => {
    if (request.command === 'ping') {
      return {
        schemaVersion: '1',
        ok: true,
        pid: process.pid,
        identity,
        configFile: workspace.configFile,
        workspaceRoot,
        ready: managerStatus === 'ready',
        initializing: managerStatus === 'starting',
        maxRetries: manager.config.maxRetries,
        startupDeadlinesMs: Object.fromEntries(manager.roleOrder.map((role) => [role, manager.startupDeadline(role)])),
        ui: uiServer ? { url: uiServer.url, port: uiServer.port, host: '127.0.0.1' } : null,
        ...(managerInitError ? { error: { code: 'daemon-initialization-failed', message: managerInitError.message } } : {}),
      };
    }
    const initialized = await managerReady;
    if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager could not initialize', { stateDir, workspaceRoot });
    switch (request.command) {
      case 'start': return manager.annotateSourceChange(await manager.startTicket(request.ticket, { ports: request.ports, timeoutMs: request.timeoutMs, requestId: request.requestId }));
      case 'adopt': return manager.adoptTicket(request.ticket, { confirmed: request.confirmed, timeoutMs: request.timeoutMs, expectedProcesses: request.expectedProcesses, requestId: request.requestId });
      case 'stop': return manager.stopTicket(request.ticket, request.role || null, { requestId: request.requestId });
      case 'restart': return manager.restartTicket(request.ticket, request.role || null, { timeoutMs: request.timeoutMs, rebuild: request.rebuild === true, requestId: request.requestId });
      case 'sync': return manager.syncTicket(request.ticket, { confirmed: request.confirmed === true, requestId: request.requestId });
      case 'prune': return manager.prune(request.ticket || null, { confirmed: request.confirmed === true, requestId: request.requestId });
      case 'archive': return manager.archiveTicket(request.ticket, { confirmed: request.confirmed === true, requestId: request.requestId });
      case 'restore': return manager.restoreTicket(request.ticket, { requestId: request.requestId });
      case 'remove': return manager.removeTicket(request.ticket, { confirmed: request.confirmed === true, requestId: request.requestId });
      case 'archived': return manager.archived({ ticket: request.ticket || null, requestId: request.requestId });
      case 'status': return manager.status({ ticket: request.ticket || null, requestId: request.requestId });
      case 'show': return manager.show(request.ticket, { requestId: request.requestId });
      case 'logs': return manager.logs(request.ticket, request.role, request.maxBytes, { runtime: request.runtime === true });
      case 'doctor': return manager.doctor(request.ticket, { requestId: request.requestId });
      case 'dependencies': return manager.runDependencies(request.action, { confirmed: request.confirmed === true, requestId: request.requestId });
      default: throw new RuntimeError('unknown-command', `Unknown daemon command ${request.command}`);
    }
  };

  server.on('connection', (socket) => {
    connections.add(socket);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (!line.trim()) continue;
        let request;
        try { request = JSON.parse(line); } catch (error) {
          void logger.error('daemon.request.invalid-json', error, { lineLength: line.length });
          socket.write(`${JSON.stringify({ ok: false, error: { code: 'invalid-request', message: 'Request was not valid JSON' } })}\n`);
          continue;
        }
        const runRequest = async () => {
          const fields = requestLogFields(request);
          const startedAt = Date.now();
          const readOnly = READ_ONLY_COMMANDS.has(request.command);
          if (!readOnly) await logger.info('daemon.request.received', fields);
          try {
            const result = await handle(request);
            if (!socket.destroyed) socket.write(`${JSON.stringify({ ok: true, result })}\n`);
            if (!readOnly) await logger.info('daemon.request.succeeded', { ...fields, durationMs: Date.now() - startedAt });
          } catch (error) {
            if (!socket.destroyed) socket.write(`${JSON.stringify({ ok: false, error: errorDetails(error) })}\n`);
            await logger.error('daemon.request.failed', error, { ...fields, durationMs: Date.now() - startedAt });
          }
        };
        const previewPrune = request.command === 'prune' && request.confirmed !== true;
        if (READ_ONLY_COMMANDS.has(request.command) || previewPrune || ['start', 'adopt', 'stop', 'restart', 'sync', 'archive', 'restore', 'remove', 'dependencies'].includes(request.command)) void runRequest();
        else void manager.withMutation(runRequest);
      }
    });
    socket.on('close', () => connections.delete(socket));
    socket.on('error', () => connections.delete(socket));
  });

  // Attach the socket handler before starting initialization. Slow discovery
  // or dependency checks must not make the daemon appear offline; ping can
  // report initialization progress while other requests wait on managerReady.
  managerReady = manager.init()
    .then((value) => {
      managerStatus = 'ready';
      void logger.info('daemon.manager.ready', { stateDir, workspaceRoot });
      return value;
    })
    .catch(async (error) => {
      managerStatus = 'failed';
      managerInitError = error;
      await logger.error('daemon.manager.failed', error, { stateDir, workspaceRoot });
      return null;
    });
  void logger.info('daemon.ready', { pid: process.pid, identity, socketPath, stateDir, workspaceRoot });

  let tickPending = false;
  const interval = setInterval(() => {
    if (tickPending || managerStatus !== 'ready') return;
    tickPending = true;
    void manager.withMutation(() => manager.reconcile({ allowLaunch: true }))
      .catch((error) => manager.recordDaemonError(error).catch(console.error))
      .finally(() => { tickPending = false; });
  }, manager.config.reconcileIntervalMs);
  interval.unref();

  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await logger.info('daemon.shutdown.started', { pid: process.pid, identity });
    clearInterval(interval);
    await uiServer?.close();
    server.close();
    // Finish the serialized mutation already in flight before removing the
    // daemon state. Otherwise a kickstart/reload can leave a half-written
    // record and a second daemon can double-spawn the role.
    await manager.queue;
    await logger.info('daemon.shutdown.queue-drained', { pid: process.pid, identity });
    await logger.flush();
    logger.close();
    for (const socket of connections) socket.destroy();
    const current = await readJson(daemonFile, null);
    if (current?.identity === identity) {
      await fs.rm(socketPath, { force: true });
      await fs.rm(daemonFile, { force: true });
    }
    await lifetimeHandle.close();
    await fs.rm(lifetimeLockFile, { force: true });
  };
  process.once('SIGTERM', () => void shutdown().finally(() => process.exit(0)));
  process.once('SIGINT', () => void shutdown().finally(() => process.exit(0)));
  process.once('uncaughtException', (error) => {
    console.error(error.stack || error.message);
    void logger.error('daemon.uncaught-exception', error).finally(() => shutdown()).finally(() => process.exit(1));
  });
  return new Promise(() => {});
}
