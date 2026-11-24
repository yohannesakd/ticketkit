import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  RUNTIME_VERSION,
  RuntimeError,
  assertPort,
  ensureDir,
  formatUrl,
  nowIso,
  readJson,
  safeName,
  atomicWriteJson,
  randomId,
} from './common.mjs';
import { buildGitSyncConfig } from './git-sync.mjs';

const STATE_FILE = 'state.json';

function emptyState() {
  return {
    schemaVersion: RUNTIME_VERSION,
    updatedAt: nowIso(),
    environmentPath: process.env.PATH || '',
    tickets: {},
    archivedTickets: {},
    dismissedTickets: {},
  };
}

export class StateStore {
  constructor(stateDir) {
    this.stateDir = stateDir;
    this.file = path.join(stateDir, STATE_FILE);
    this.lastQuarantinedFile = null;
    this.lastQuarantineReason = null;
    this.lastDerivedStateRemoved = false;
  }

  async quarantineCorruptState(error, reason = 'invalid-json') {
    const quarantinedFile = `${this.file}.corrupt-${Date.now()}-${randomId('state')}`;
    try {
      await fs.rename(this.file, quarantinedFile);
    } catch (renameError) {
      throw new RuntimeError('invalid-state', `Could not read ${this.file} and could not quarantine it: ${renameError.message}`, {
        file: this.file,
        quarantine: quarantinedFile,
        cause: error?.message || String(error),
      });
    }
    this.lastQuarantinedFile = quarantinedFile;
    this.lastQuarantineReason = reason;
    return emptyState();
  }

  async load() {
    await ensureDir(this.stateDir);
    this.lastQuarantinedFile = null;
    this.lastQuarantineReason = null;
    this.lastDerivedStateRemoved = false;
    let content;
    try {
      content = await fs.readFile(this.file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return emptyState();
      throw new RuntimeError('invalid-state', `Could not read ${this.file}: ${error.message}`, { file: this.file });
    }
    let state;
    try {
      state = JSON.parse(content);
    } catch (error) {
      return this.quarantineCorruptState(error, 'invalid-json');
    }
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return this.quarantineCorruptState(new Error('State must be a JSON object'), 'invalid-shape');
    }
    if (state.schemaVersion !== RUNTIME_VERSION) {
      return this.quarantineCorruptState(new Error(`Unsupported runtime state schema ${state.schemaVersion}`), 'unsupported-schema');
    }
    // A daemon can outlive an nvm/toolchain change. Prefer the current
    // launchd environment when it is available so future roles do not keep
    // resolving binaries from an obsolete PATH.
    state.environmentPath = process.env.PATH || state.environmentPath || '';
    state.tickets ||= {};
    state.archivedTickets ||= {};
    state.dismissedTickets ||= {};
    for (const record of Object.values(state.tickets)) {
      if (record && typeof record === 'object' && Object.hasOwn(record, 'unmanaged')) {
        delete record.unmanaged;
        this.lastDerivedStateRemoved = true;
      }
    }
    return state;
  }

  async save(state) {
    state.schemaVersion = RUNTIME_VERSION;
    state.updatedAt = nowIso();
    state.environmentPath ||= process.env.PATH || '';
    await atomicWriteJson(this.file, state);
  }
}

function metadataTicketKey(metadata, folder) {
  return String(metadata.ticket_id || path.basename(folder));
}

function repoPath(folder, repos, name) {
  const entry = Array.isArray(repos) ? repos.find((repo) => repo?.name === name) : null;
  if (!entry || typeof entry.target !== 'string') return null;
  return path.resolve(folder, entry.target);
}

function ticketField(content, label) {
  const match = String(content || '').match(new RegExp(`^\\s*-\\s*${label}:\\s*(.*?)\\s*$`, 'im'));
  const value = match?.[1]?.trim().replace(/^`|`$/g, '');
  if (!value || /^(?:not provided|<[^>]+>)$/i.test(value)) return null;
  return value;
}

function httpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

async function discoverTicketLinks(folder) {
  const ticketFile = path.join(folder, 'ticket.md');
  let content;
  try {
    content = await fs.readFile(ticketFile, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return {};
    return {};
  }

  const links = { ticket: pathToFileURL(ticketFile).href };
  const linear = httpUrl(ticketField(content, 'Linear'));
  if (linear) links.linear = linear;

  const docsValue = ticketField(content, 'Docs');
  if (docsValue) {
    const docsPath = path.resolve(folder, docsValue);
    const folderRoot = path.resolve(folder);
    const insideTicket = docsPath === folderRoot || docsPath.startsWith(`${folderRoot}${path.sep}`);
    if (insideTicket) {
      try {
        await fs.stat(docsPath);
        links.docs = pathToFileURL(docsPath).href;
      } catch {
        // A missing docs path should not make the ticket undiscoverable.
      }
    }
  }
  return links;
}

// Scans the workspace root for provisioned tickets. `workspace` is the
// loadWorkspace() view of the config.
export async function discoverTickets(workspace) {
  const worktreesRoot = workspace.root;
  let entries;
  try {
    entries = await fs.readdir(worktreesRoot, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw new RuntimeError('discovery-failed', `Could not scan ${worktreesRoot}: ${error.message}`, { root: worktreesRoot });
  }

  const tickets = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === workspace.archiveDir || entry.name === 'runtime' || entry.name.startsWith('.')) continue;
    const folder = path.join(worktreesRoot, entry.name);
    const metadataPath = path.join(folder, '.ticket-workspace.json');
    let metadata;
    try {
      metadata = await readJson(metadataPath, null);
    } catch {
      // A damaged sibling manifest must not make every other ticket unusable.
      // The affected folder remains discoverable after its manifest is fixed.
      continue;
    }
    if (!metadata) continue;
    if (typeof metadata !== 'object' || Array.isArray(metadata)) continue;
    const declaredFolder = typeof metadata.folder === 'string' ? path.resolve(metadata.folder) : folder;
    // The metadata is a record of a provisioned workspace. Keep discovery
    // bounded to the manager's worktree directory even if it is stale or
    // malformed, and use the directory that contained the metadata when the
    // declared folder no longer exists.
    const resolvedFolder = declaredFolder === folder || declaredFolder.startsWith(`${worktreesRoot}${path.sep}`)
      ? declaredFolder
      : folder;
    const repos = metadata.repos || [];
    const links = await discoverTicketLinks(resolvedFolder);
    const baseRef = metadata.base_ref || workspace.baseRef;
    tickets.push({
      id: metadataTicketKey(metadata, resolvedFolder),
      title: metadata.title || metadataTicketKey(metadata, resolvedFolder),
      root: resolvedFolder,
      metadataPath,
      baseRef,
      frontendRoot: repoPath(resolvedFolder, repos, 'frontend'),
      backendRoot: repoPath(resolvedFolder, repos, 'backend'),
      links,
      gitSync: buildGitSyncConfig({
        metadata,
        baseRef,
        frontendRoot: repoPath(resolvedFolder, repos, 'frontend'),
        backendRoot: repoPath(resolvedFolder, repos, 'backend'),
      }, workspace.baseRef),
      metadata,
    });
  }
  return tickets.sort((a, b) => a.id.localeCompare(b.id));
}

function defaultRoleState() {
  return {
    desired: 'stopped',
    startupDeadlineExplicit: false,
    process: null,
    everReady: false,
    restartCount: 0,
    retryCount: 0,
    nextRetryAt: null,
    lastFailure: null,
    lastExit: null,
    lastProbe: null,
    orphaned: null,
  };
}

export function createTicketState(ticket) {
  return {
    id: ticket.id,
    title: ticket.title,
    root: ticket.root,
    metadataPath: ticket.metadataPath,
    baseRef: ticket.baseRef,
    frontendRoot: ticket.frontendRoot,
    backendRoot: ticket.backendRoot,
    gitSync: ticket.gitSync,
    links: ticket.links || {},
    metadata: {
      ticketId: ticket.id,
      title: ticket.title,
      baseRef: ticket.baseRef,
    },
    ports: { api: null, frontend: null },
    urls: { api: null, frontend: null },
    readiness: {
      api: { path: '/api/configuration-settings', method: 'GET' },
      frontend: { path: '/', method: 'GET' },
    },
    roles: {
      api: defaultRoleState(),
      frontend: defaultRoleState(),
    },
    logs: {
      api: null,
      frontend: null,
    },
    updatedAt: nowIso(),
  };
}

export function updateTicketMetadata(record, ticket) {
  record.id = ticket.id;
  record.title = ticket.title;
  record.root = ticket.root;
  record.metadataPath = ticket.metadataPath;
  record.baseRef = ticket.baseRef;
  record.frontendRoot = ticket.frontendRoot;
  record.backendRoot = ticket.backendRoot;
  record.gitSync = ticket.gitSync;
  record.links = ticket.links || {};
  record.metadata = { ticketId: ticket.id, title: ticket.title, baseRef: ticket.baseRef };
  record.readiness ||= {
    api: { path: '/api/configuration-settings', method: 'GET' },
    frontend: { path: '/', method: 'GET' },
  };
  record.roles ||= { api: defaultRoleState(), frontend: defaultRoleState() };
  for (const role of ['api', 'frontend']) {
    record.roles[role] ||= defaultRoleState();
    record.roles[role].orphaned ??= null;
  }
  record.ports ||= { api: null, frontend: null };
  record.urls ||= { api: null, frontend: null };
  record.logs ||= { api: null, frontend: null };
  return record;
}

export function setPorts(record, apiPort, frontendPort) {
  if (apiPort !== null && apiPort !== undefined) apiPort = assertPort(apiPort, 'api port');
  if (frontendPort !== null && frontendPort !== undefined) frontendPort = assertPort(frontendPort, 'frontend port');
  if (apiPort && frontendPort && apiPort === frontendPort) {
    throw new RuntimeError('ports-must-differ', 'API and frontend ports must be different', { apiPort, frontendPort });
  }
  record.ports.api = apiPort ?? null;
  record.ports.frontend = frontendPort ?? null;
  record.urls.api = record.ports.api ? formatUrl(record.ports.api) : null;
  record.urls.frontend = record.ports.frontend ? formatUrl(record.ports.frontend) : null;
  record.updatedAt = nowIso();
}

export async function syncDiscoveredTickets(state, workspace, { includeDismissed = false } = {}) {
  const discoveredAll = await discoverTickets(workspace);
  const archivedIds = new Set(Object.values(state.archivedTickets || {})
    .map((record) => String(record?.id || '').toLowerCase())
    .filter(Boolean));
  const dismissed = state.dismissedTickets ||= {};
  let changed = false;
  for (const [key, record] of Object.entries(dismissed)) {
    if (!record?.root) {
      delete dismissed[key];
      changed = true;
      continue;
    }
    try {
      await fs.access(record.root);
    } catch (error) {
      if (error?.code === 'ENOENT') {
        delete dismissed[key];
        changed = true;
      }
    }
  }
  const dismissedById = new Map(Object.values(dismissed)
    .map((record) => [String(record?.id || '').toLowerCase(), record])
    .filter(([id, record]) => id && record?.root));
  // An archived record may still have its worktree on disk. Keep it out of
  // active discovery until the operator explicitly restores it.
  // A removed record may also have its worktree on disk. Keep it out until an
  // explicit start/adopt request reactivates that workspace.
  const discovered = discoveredAll.filter((ticket) => {
    if (archivedIds.has(ticket.id.toLowerCase())) return false;
    if (includeDismissed) return true;
    const dismissal = dismissedById.get(ticket.id.toLowerCase());
    return !dismissal || path.resolve(dismissal.root) !== path.resolve(ticket.root);
  });
  const byId = new Map(discovered.map((ticket) => [ticket.id.toLowerCase(), ticket]));
  for (const ticket of discovered) {
    const dismissal = dismissedById.get(ticket.id.toLowerCase());
    if (dismissal && path.resolve(dismissal.root) !== path.resolve(ticket.root)) {
      const dismissedKey = Object.keys(dismissed).find((key) => String(dismissed[key]?.id || '').toLowerCase() === ticket.id.toLowerCase());
      if (dismissedKey) {
        delete dismissed[dismissedKey];
        dismissedById.delete(ticket.id.toLowerCase());
        changed = true;
      }
    }
    const existingKey = Object.keys(state.tickets).find((key) => key.toLowerCase() === ticket.id.toLowerCase());
    if (!existingKey) {
      state.tickets[ticket.id] = createTicketState(ticket);
      changed = true;
    } else {
      const before = JSON.stringify(state.tickets[existingKey]);
      updateTicketMetadata(state.tickets[existingKey], ticket);
      if (before !== JSON.stringify(state.tickets[existingKey])) changed = true;
    }
  }
  return { discovered, byId, changed };
}

export function resolveArchivedTicket(state, input, { scanRoot = null } = {}) {
  const wanted = String(input || '').trim().toLowerCase();
  if (!wanted) throw new RuntimeError('ticket-required', 'A ticket ID is required');
  const archived = Object.values(state.archivedTickets || {});
  const matches = archived.filter((ticket) => [ticket.id, ticket.title, ticket.root, path.basename(ticket.root || '')]
    .some((value) => String(value || '').toLowerCase() === wanted));
  if (matches.length > 1) throw new RuntimeError('ticket-ambiguous', `Ticket ${input} matches more than one archived workspace`, { ticket: input });
  if (matches.length) return matches[0];
  const available = [...new Map(archived.map((ticket) => [ticket.id.toLowerCase(), ticket.id])).values()]
    .sort((a, b) => a.localeCompare(b));
  throw new RuntimeError('ticket-not-found', `Archived ticket ${input} was not found${scanRoot ? ` under ${scanRoot}` : ''}${available.length ? `. Available: ${available.slice(0, 20).join(', ')}` : ''}`, {
    ticket: input,
    archived: true,
    ...(scanRoot ? { scanRoot } : {}),
    ...(available.length ? { available: available.slice(0, 20) } : {}),
  });
}

export function resolveTicket(state, discovered, input, { scanRoot = null } = {}) {
  const wanted = String(input || '').trim().toLowerCase();
  if (!wanted) throw new RuntimeError('ticket-required', 'A ticket ID is required');
  const candidates = [
    ...Object.values(state.tickets),
    ...discovered,
  ];
  const matches = candidates.filter((ticket) => [ticket.id, ticket.title, ticket.root, path.basename(ticket.root || '')]
    .some((value) => String(value || '').toLowerCase() === wanted));
  const unique = new Map(matches.map((ticket) => [ticket.id.toLowerCase(), ticket]));
  if (!unique.size) {
    const available = [...new Map(candidates.map((ticket) => [ticket.id.toLowerCase(), ticket.id])).values()]
      .sort((a, b) => a.localeCompare(b));
    throw new RuntimeError('ticket-not-found', `Ticket ${input} was not found${scanRoot ? ` under ${scanRoot}` : ''}${available.length ? `. Available: ${available.slice(0, 20).join(', ')}` : ''}`, {
      ticket: input,
      ...(scanRoot ? { scanRoot } : {}),
      ...(available.length ? { available: available.slice(0, 20) } : {}),
    });
  }
  if (unique.size > 1) throw new RuntimeError('ticket-ambiguous', `Ticket ${input} matches more than one workspace`, { ticket: input });
  return [...unique.values()][0];
}

export function ensureStateRecord(state, ticket) {
  const key = Object.keys(state.tickets).find((candidate) => candidate.toLowerCase() === ticket.id.toLowerCase());
  if (key) return state.tickets[key];
  state.tickets[ticket.id] = createTicketState(ticket);
  return state.tickets[ticket.id];
}

export function logPath(stateDir, record, role) {
  const name = safeName(record.id);
  return path.join(stateDir, 'logs', name, `${role}.log`);
}
