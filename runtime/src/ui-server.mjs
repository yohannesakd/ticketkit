import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, URL } from 'node:url';
import { closeWorkspace, previewClose } from './close-workspace.mjs';
import { FACTORY_MAP_PATH, loadFactoryMap } from './factory-map.mjs';
import { nowIso, randomId, RuntimeError } from './common.mjs';
import { DeployJobs, DeploymentStore, findDeployTicket, loadDeployer } from './deploy.mjs';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_LOG_BYTES = 16 * 1024;
const APPLICATION_CHECK_TIMEOUT_MS = 5_000;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const execFileAsync = promisify(execFile);
const CONTENT_TYPES = new Map([
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.ttf', 'font/ttf'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.avif', 'image/avif'],
]);
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'",
};

function errorDetails(error) {
  const details = error instanceof RuntimeError ? error.details : null;
  const safeDetails = {};
  for (const key of [
    'ticket',
    'role',
    'next',
    'port',
    'roles',
    'owners',
    'ownerPids',
    'runUrl',
  ]) {
    if (details?.[key] !== undefined) safeDetails[key] = details[key];
  }
  if (details?.sync) safeDetails.sync = projectSync(details.sync);
  if (details?.diagnostic) {
    safeDetails.diagnostic = {
      role: details.diagnostic.role || null,
      kind: details.diagnostic.kind || null,
      message: details.diagnostic.message || null,
      excerpt: String(details.diagnostic.excerpt || '').slice(-4 * 1024),
    };
  }
  return {
    code: error instanceof RuntimeError ? error.code : 'runtime-error',
    message: error?.message || String(error),
    ...(Object.keys(safeDetails).length ? { details: safeDetails } : {}),
  };
}

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function text(res, status, body, contentType) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function projectFailure(failure) {
  if (!failure) return null;
  return {
    ...(failure.kind ? { kind: failure.kind } : {}),
    ...(failure.message ? { message: failure.message } : {}),
    ...(failure.at ? { at: failure.at } : {}),
  };
}

function projectProcess(process) {
  if (!process) return null;
  return {
    pid: process.pid,
    ...(process.groupId ? { groupId: process.groupId } : {}),
    ...(process.cwd ? { cwd: process.cwd } : {}),
    ...(process.startedAt ? { startedAt: process.startedAt } : {}),
    alive: typeof process.alive === 'boolean' ? process.alive : null,
  };
}

function projectRole(role, label) {
  if (!role) return null;
  const processIsRunning = role.process?.alive === true && role.observed === 'running';
  const listening = role.state === 'unmanaged'
    ? 'external'
    : processIsRunning && role.probe?.ok === true
      ? 'yes'
      : role.probe?.indeterminate || role.observed === 'unknown'
        ? 'unknown'
        : ['starting', 'retrying', 'stopping'].includes(role.state)
          ? 'waiting'
          : 'no';
  return {
    label,
    state: role.state || null,
    desired: role.desired || null,
    next: role.next || null,
    observed: role.observed || null,
    listening,
    process: projectProcess(role.process),
    ...(role.observedUrl && (listening === 'yes' || listening === 'external' || listening === 'unknown') ? { observedUrl: role.observedUrl } : {}),
    retry: {
      count: Number(role.retryCount || 0),
      max: role.maxRetries === undefined ? null : Number(role.maxRetries),
      ...(role.nextRetryAt ? { nextAt: role.nextRetryAt } : {}),
    },
    ...(role.orphaned ? { orphaned: role.orphaned } : {}),
    ...(role.lastFailure ? { lastFailure: projectFailure(role.lastFailure) } : {}),
    ...(role.lastExit ? { lastExit: role.lastExit } : {}),
    ...(role.log ? { log: role.log } : {}),
  };
}

function projectUnmanaged(item) {
  return {
    role: item.role,
    pid: item.pid,
    ...(item.groupId ? { groupId: item.groupId } : {}),
    ...(item.port ? { port: item.port } : {}),
    ...(item.addresses?.length ? { addresses: item.addresses } : {}),
    ...(item.cwd ? { cwd: item.cwd } : {}),
    ...(item.startedAt ? { startedAt: item.startedAt } : {}),
    ...(item.movesTo ? { movesTo: item.movesTo } : {}),
  };
}

function projectObservation(manager, value) {
  if (value?.observation?.state === 'indeterminate') return value.observation;
  const observedAt = Number(manager?.observation?.at || 0);
  if (!observedAt) return null;
  return {
    state: 'observed',
    observedAt: new Date(observedAt).toISOString(),
    ageMs: Math.max(0, Date.now() - observedAt),
  };
}

function projectDatabases(databases) {
  if (!databases) return null;
  return {
    ok: Boolean(databases.ok),
    ...(databases.postgres ? { postgres: { reachable: databases.postgres.reachable } } : {}),
    ...(databases.mongo ? { mongo: { reachable: databases.mongo.reachable } } : {}),
  };
}

function projectLinks(links) {
  if (!links || typeof links !== 'object') return null;
  const projected = {};
  for (const key of ['linear', 'ticket', 'docs']) {
    if (typeof links[key] === 'string' && links[key]) projected[key] = links[key];
  }
  return Object.keys(projected).length ? projected : null;
}

// Configured services first, in start order. An archived record can name a service that the
// config no longer has.
function projectRoles(ticket, manager) {
  const labels = new Map((manager?.services || []).map((service) => [service.name, service.label]));
  const names = new Set([...labels.keys(), ...Object.keys(ticket?.roles || {})]);
  return Object.fromEntries([...names].map((name) => [name, projectRole(ticket?.roles?.[name], labels.has(name) ? labels.get(name) : name)]));
}

function projectTicket(ticket, manager, { includePaths = false } = {}) {
  const roles = projectRoles(ticket, manager);
  const links = includePaths ? projectLinks(ticket?.links) : null;
  const ready = Object.values(roles).every((role) => ['ready', 'unavailable'].includes(role?.state));
  return {
    schemaVersion: '1',
    id: ticket?.id || null,
    ...(ticket?.title ? { title: ticket.title } : {}),
    ready,
    ...(ticket?.factory ? { factory: ticket.factory } : {}),
    ports: ticket?.ports || {},
    urls: ticket?.urls || {},
    roles,
    ...(ticket?.archived ? { archived: true, archivedAt: ticket.archivedAt || null, archivedReason: ticket.archivedReason || null } : {}),
    ...(ticket?.unmanaged?.length ? { unmanaged: ticket.unmanaged.map(projectUnmanaged) } : {}),
    ...(projectDatabases(ticket?.databases) ? { databases: projectDatabases(ticket.databases) } : {}),
    ...(projectObservation(manager, ticket) ? { observation: projectObservation(manager, ticket) } : {}),
    ...(ticket?.updatedAt ? { updatedAt: ticket.updatedAt } : {}),
    ...(includePaths ? {
      root: ticket.root || null,
      worktrees: ticket.worktrees || {},
      ...(links ? { links } : {}),
    } : {}),
  };
}

function projectStatus(value, manager) {
  return {
    schemaVersion: '1',
    generatedAt: value.generatedAt || nowIso(),
    ...(projectObservation(manager, value) ? { observation: projectObservation(manager, value) } : {}),
    ...(projectDatabases(value.databases) ? { databases: projectDatabases(value.databases) } : {}),
    tickets: (value.tickets || []).map((ticket) => projectTicket(ticket, manager)),
  };
}

function projectShow(value, manager) {
  return {
    schemaVersion: '1',
    generatedAt: value.generatedAt || nowIso(),
    ticket: projectTicket(value.ticket, manager, { includePaths: true }),
  };
}

function projectLog(value) {
  const content = String(value.content || '');
  return {
    schemaVersion: '1',
    ticket: value.ticket || null,
    role: value.role || null,
    content,
    bytes: Number(value.bytes || 0),
    returnedBytes: Buffer.byteLength(content),
    truncated: Boolean(value.truncated),
  };
}

function projectPrune(value) {
  return {
    schemaVersion: '1',
    dryRun: Boolean(value.dryRun),
    candidates: (value.candidates || []).map((candidate) => ({
      id: candidate.id,
      ...(candidate.title ? { title: candidate.title } : {}),
      ...(candidate.root ? { root: candidate.root } : {}),
      ...(candidate.ports ? { ports: candidate.ports } : {}),
      ...(candidate.reason ? { reason: candidate.reason } : {}),
    })),
    removed: (value.removed || []).map((candidate) => ({
      id: candidate.id,
      ...(candidate.root ? { root: candidate.root } : {}),
    })),
  };
}

function projectSync(value) {
  return {
    schemaVersion: '1',
    ticket: value.ticket,
    remote: value.remote,
    baseRef: value.baseRef,
    status: value.status,
    repos: (value.repos || []).map((item) => ({
      repo: item.repo,
      branch: item.branch,
      status: item.status,
      ...(item.fetchedCommit ? { fetchedCommit: item.fetchedCommit } : {}),
      ...(item.commit ? { commit: item.commit } : {}),
      ...(item.conflictFiles?.length ? { conflictFiles: item.conflictFiles } : {}),
    })),
  };
}

function requiredTicket(value) {
  const ticket = String(value || '').trim();
  if (!ticket || ticket.length > 160) throw new RuntimeError('ticket-required', 'A ticket is required');
  return ticket;
}

async function localTicketPath(value, workspaceRoot) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'file:') return null;
    const filePath = path.resolve(fileURLToPath(parsed));
    const worktreesRoot = `${path.resolve(workspaceRoot)}${path.sep}`;
    const [resolvedPath, resolvedRoot] = await Promise.all([
      fs.realpath(filePath),
      fs.realpath(worktreesRoot),
    ]);
    return resolvedPath.startsWith(`${resolvedRoot}${path.sep}`) ? resolvedPath : null;
  } catch {
    return null;
  }
}

async function openLocalPath(filePath) {
  const command = process.platform === 'darwin'
    ? '/usr/bin/open'
    : process.platform === 'linux'
      ? 'xdg-open'
      : null;
  if (!command) throw new RuntimeError('link-open-unsupported', 'Opening local links is not supported on this platform');
  await execFileAsync(command, [filePath], { timeout: 5_000 });
}

async function openTicketLink(manager, ticketInput, linkKind, workspaceRoot, opener) {
  const ticket = requiredTicket(ticketInput);
  if (!['ticket', 'docs'].includes(linkKind)) {
    throw new RuntimeError('invalid-link', 'Only ticket notes and the docs folder can be opened locally');
  }
  const shown = await manager.show(ticket, { requestId: randomId('ui-open') });
  const target = shown.ticket?.links?.[linkKind];
  const filePath = await localTicketPath(target, workspaceRoot);
  if (!filePath) {
    throw new RuntimeError('link-not-found', `No local ${linkKind === 'ticket' ? 'ticket notes' : 'docs folder'} link is available`);
  }
  try {
    await opener(filePath);
  } catch (error) {
    throw new RuntimeError('link-open-failed', `Could not open the local ${linkKind === 'ticket' ? 'ticket notes' : 'docs folder'}: ${error?.message || error}`);
  }
  return { ticket, link: linkKind };
}

function roleFrom(manager, value) {
  return value ? manager.resolveService(String(value)) : null;
}

async function readJsonBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk);
    if (size > MAX_BODY_BYTES) throw new RuntimeError('request-too-large', `Request body exceeds ${MAX_BODY_BYTES} bytes`);
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON body must be an object');
    return value;
  } catch (error) {
    throw new RuntimeError('invalid-request', `Request body was not valid JSON: ${error.message}`);
  }
}

function applicationUrl(ticket, role) {
  const roleState = ticket?.roles?.[role];
  const base = roleState?.observedUrl || ticket?.urls?.[role];
  if (!base) throw new RuntimeError('not-listening', `${role} for ${ticket?.id || 'ticket'} has no observed URL`);
  let target;
  try {
    target = new URL(base);
  } catch {
    throw new RuntimeError('application-check-refused', 'The observed service URL is invalid');
  }
  if (!['http:', 'https:'].includes(target.protocol) || !LOOPBACK_HOSTS.has(target.hostname)) {
    throw new RuntimeError('application-check-refused', 'Application checks are limited to loopback service URLs');
  }
  const targetPort = Number(target.port || (target.protocol === 'https:' ? 443 : 80));
  const allowedPorts = new Set([
    Number(ticket.ports?.[role]),
    ...(ticket.unmanaged || []).filter((item) => item.role === role).map((item) => Number(item.port)),
  ].filter((port) => Number.isInteger(port) && port > 0));
  if (!allowedPorts.has(targetPort)) {
    throw new RuntimeError('application-check-refused', 'The application URL is not one of this ticket’s observed ports');
  }
  target.pathname = ticket.readiness?.[role]?.path || '/';
  target.search = '';
  target.hash = '';
  return target;
}

async function checkApplication(manager, ticketInput, role) {
  const shown = await manager.show(ticketInput, { requestId: randomId('ui-check') });
  const ticket = shown.ticket;
  const target = applicationUrl(ticket, role);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), APPLICATION_CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(target, { redirect: 'manual', signal: controller.signal });
    if (response.body) await response.body.cancel().catch(() => {});
    return {
      schemaVersion: '1',
      ticket: ticket.id,
      role,
      url: target.toString(),
      checkedAt: nowIso(),
      elapsedMs: Date.now() - startedAt,
      status: response.status,
      ok: response.status >= 100 && response.status < 500,
      detail: response.status >= 500 ? 'application returned a server error' : null,
    };
  } catch (error) {
    return {
      schemaVersion: '1',
      ticket: ticket.id,
      role,
      url: target.toString(),
      checkedAt: nowIso(),
      elapsedMs: Date.now() - startedAt,
      ok: false,
      detail: error?.name === 'AbortError' ? 'timeout' : (error?.message || 'request failed'),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function actionStatus(error) {
  if (error instanceof RuntimeError && ['confirmation-required', 'invalid-request', 'ticket-required', 'invalid-role', 'invalid-link', 'request-content-type-required', 'request-origin-refused', 'invalid-option', 'invalid-git-ref'].includes(error.code)) return 400;
  if (error instanceof RuntimeError && ['link-not-found', 'ticket-not-found'].includes(error.code)) return 404;
  if (error instanceof RuntimeError && ['port-conflict', 'adoption-port-busy', 'adoption-changed', 'adoption-ambiguous', 'process-inspection-indeterminate', 'orphaned-process', 'process-stop-incomplete', 'unmanaged-services', 'ticket-already-active', 'sync-staging-conflict', 'deploy-in-progress', 'deploy-not-configured', 'not-deployed', 'no-services'].includes(error.code)) return 409;
  // A deploy module reports expected failures, such as an unpushed branch, as DeployError.
  if (error instanceof RuntimeError && error.fromDeployModule) return 409;
  return 500;
}

function isLoopbackUiAddress(value, port, hostHeader = false) {
  if (!value) return false;
  let parsed;
  try { parsed = new URL(hostHeader ? `http://${value}` : value); } catch { return false; }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const actualPort = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
  if (parsed.protocol !== 'http:' || !LOOPBACK_HOSTS.has(hostname) || actualPort !== port) return false;
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
  return true;
}

function validateMutationRequest(request, port) {
  const contentType = String(request.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new RuntimeError('request-content-type-required', 'Lifecycle requests must use application/json');
  }
  if (!isLoopbackUiAddress(request.headers.host, port, true)) {
    throw new RuntimeError('request-origin-refused', 'Lifecycle requests must target this loopback dashboard');
  }
  const origin = request.headers.origin;
  if (origin && !isLoopbackUiAddress(origin, port)) {
    throw new RuntimeError('request-origin-refused', 'Lifecycle requests must come from this loopback dashboard');
  }
}

// Deploys reuse the CLI: the dashboard checks the plan, then runs the confirmed command as a
// background job and polls the recorded deployment.
async function planTicketDeploy(deploy, ticketInput, role) {
  const deployer = await loadDeployer(deploy.workspace, deploy.stateDir);
  const ticket = await findDeployTicket(deploy.workspace, ticketInput);
  const roles = await deployer.normalizeRoles(role);
  return { ticket, roles, plan: await deployer.plan(ticket, roles) };
}

async function describeTicketDeploys(deploy, ticketInput, live) {
  const ticket = await findDeployTicket(deploy.workspace, ticketInput);
  if (!deploy.workspace.deployModule) return { schemaVersion: '1', ticket: ticket.id, enabled: false, roles: {}, job: null };
  const deployer = await loadDeployer(deploy.workspace, deploy.stateDir);
  const value = await deployer.describe({ ticketId: ticket.id, live });
  return {
    schemaVersion: '1',
    ticket: ticket.id,
    enabled: true,
    label: deployer.label,
    removable: deployer.removableRoles,
    configured: deployer.configuredRoles(ticket),
    roles: value.tickets[0]?.roles || {},
    job: deploy.jobs.current(ticket.id),
  };
}

async function performAction(manager, body, deploy) {
  const action = String(body.action || '').trim();
  const requestId = randomId(`ui-${action || 'action'}`);
  if (!action) throw new RuntimeError('invalid-request', 'An action is required');
  if (action === 'start') {
    const ticket = requiredTicket(body.ticket);
    return { action, ticket: await manager.startTicket(ticket, { requestId }) };
  }

  if (action === 'stop' || action === 'restart') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', `Confirm ${action} before changing the ticket service`);
    const role = roleFrom(manager, body.role);
    const value = action === 'stop'
      ? await manager.stopTicket(ticket, role, { requestId })
      : await manager.restartTicket(ticket, role, { requestId, rebuild: body.rebuild === true });
    return { action, ticket: value };
  }

  if (action === 'adopt') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true || !Array.isArray(body.expectedProcesses)) {
      throw new RuntimeError('confirmation-required', 'Review the exact external process groups before adopting them');
    }
    return {
      action,
      ticket: await manager.adoptTicket(ticket, {
        confirmed: true,
        expectedProcesses: body.expectedProcesses,
        requestId,
      }),
    };
  }

  if (action === 'sync-staging') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Confirm staging sync before merging remote changes');
    return {
      action,
      sync: await manager.syncStagingTicket(ticket, { confirmed: true, requestId }),
    };
  }

  if (action === 'deploy') {
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Review the deploy plan before deploying');
    const { ticket, roles } = await planTicketDeploy(deploy, requiredTicket(body.ticket), body.role || null);
    return { action, job: deploy.jobs.start(ticket.id, 'deploy', roles.length === 1 ? ['--only', roles[0]] : []) };
  }

  if (action === 'undeploy') {
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Confirm before deleting the deployment');
    const deployer = await loadDeployer(deploy.workspace, deploy.stateDir);
    const ticket = await findDeployTicket(deploy.workspace, requiredTicket(body.ticket));
    const recorded = await deploy.store.read(ticket.id);
    const roles = deployer.removableRoles.filter((role) => recorded.roles[role]?.status === 'deployed');
    if (!roles.length) throw new RuntimeError('not-deployed', `No removable deployment is recorded for ${ticket.id}`);
    return { action, job: deploy.jobs.start(ticket.id, 'undeploy', roles.length === 1 ? ['--only', roles[0]] : []) };
  }

  if (action === 'prune') {
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Review stale records before pruning them');
    const ticket = body.ticket ? requiredTicket(body.ticket) : null;
    return { action, prune: await manager.prune(ticket, { confirmed: true, requestId }) };
  }

  if (action === 'archive' || action === 'remove') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', `Confirm ${action} before changing the ticket record`);
    const value = action === 'archive'
      ? await manager.archiveTicket(ticket, { confirmed: true, requestId })
      : await manager.removeTicket(ticket, { confirmed: true, requestId });
    return { action, ticket: value };
  }

  if (action === 'databases-start' || action === 'databases-stop') {
    const value = await manager.databases(action === 'databases-start' ? 'start' : 'stop', { confirmed: body.confirmed === true, requestId });
    return { action, settled: value.settled, databases: projectDatabases(value.databases) };
  }

  if (action === 'close-workspace') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Review the close preview before archiving and deleting the workspace');
    return {
      action,
      close: await closeWorkspace({ manager, ticketId: ticket, workspace: deploy.workspace, abandonUnmerged: body.abandonUnmerged === true, requestId }),
    };
  }

  if (action === 'restore') {
    const ticket = requiredTicket(body.ticket);
    if (body.confirmed !== true) throw new RuntimeError('confirmation-required', 'Confirm restore before returning the ticket to the active list');
    return { action, ticket: await manager.restoreTicket(ticket, { requestId }) };
  }

  throw new RuntimeError('invalid-request', `Unknown UI action ${action}`);
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ host: '127.0.0.1', port });
  });
}

export async function startUiServer({
  manager,
  stateDir,
  workspace,
  factoryMapFile = FACTORY_MAP_PATH,
  logger = null,
  getManagerReady = () => manager,
  getManagerStatus = () => 'ready',
  openPath = openLocalPath,
  preferredPort = workspace.uiPort,
} = {}) {
  if (!manager) throw new Error('UI server requires the runtime manager');
  const deploy = { workspace, stateDir, store: new DeploymentStore(stateDir), jobs: new DeployJobs({ stateDir, configFile: workspace.configFile }) };
  const assetRoot = new URL('../ui/', import.meta.url);
  const assets = new Map();
  const index = { content: await fs.readFile(new URL('index.html', assetRoot)), contentType: 'text/html; charset=utf-8' };
  assets.set('/', index);
  assets.set('/index.html', index);
  for (const entry of await fs.readdir(new URL('assets/', assetRoot), { withFileTypes: true })) {
    const contentType = CONTENT_TYPES.get(path.extname(entry.name));
    if (entry.isFile() && contentType) {
      assets.set(`/assets/${entry.name}`, { content: await fs.readFile(new URL(`assets/${entry.name}`, assetRoot)), contentType });
    }
  }

  let actualPort = null;
  const server = http.createServer(async (request, response) => {
    let rawPath;
    try { rawPath = decodeURIComponent((request.url || '/').split(/[?#]/, 1)[0]); } catch { rawPath = null; }
    if (rawPath === null || rawPath.startsWith('//') || rawPath.includes('\\') || rawPath.includes('\0') || rawPath.split('/').some((part) => part === '..' || part === '.')) {
      json(response, 404, { schemaVersion: '1', error: { code: 'not-found', message: 'UI route not found' } });
      return;
    }
    const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
    try {
      if (request.method === 'GET' && assets.has(requestUrl.pathname)) {
        const asset = assets.get(requestUrl.pathname);
        text(response, 200, asset.content, asset.contentType);
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/health') {
        json(response, 200, {
          schemaVersion: '1',
          ok: true,
          manager: { state: getManagerStatus(), ready: getManagerStatus() === 'ready' },
        });
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/factory-map') {
        json(response, 200, { schemaVersion: '1', map: await loadFactoryMap(factoryMapFile) });
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/status') {
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const value = await manager.status({ ticket: requestUrl.searchParams.get('ticket') || null, requestId: randomId('ui-status') });
        json(response, 200, projectStatus(value, manager));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/archived') {
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const value = await manager.archived({ ticket: requestUrl.searchParams.get('ticket') || null, requestId: randomId('ui-archived') });
        json(response, 200, projectStatus(value, manager));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/show') {
        const ticket = requiredTicket(requestUrl.searchParams.get('ticket'));
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const value = await manager.show(ticket, { requestId: randomId('ui-show') });
        json(response, 200, projectShow(value, manager));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/activity') {
        const ticket = requiredTicket(requestUrl.searchParams.get('ticket'));
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        json(response, 200, await manager.activity(ticket, { requestId: randomId('ui-activity') }));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/logs') {
        const ticket = requiredTicket(requestUrl.searchParams.get('ticket'));
        const role = roleFrom(manager, requestUrl.searchParams.get('role'));
        const requestedBytes = Number(requestUrl.searchParams.get('bytes') || MAX_LOG_BYTES);
        const maxBytes = Number.isInteger(requestedBytes) ? Math.min(Math.max(requestedBytes, 1), MAX_LOG_BYTES) : MAX_LOG_BYTES;
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        json(response, 200, projectLog(await manager.logs(ticket, role, maxBytes)));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/prune') {
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const ticket = requestUrl.searchParams.get('ticket');
        json(response, 200, projectPrune(await manager.prune(ticket || null, { confirmed: false, requestId: randomId('ui-prune') })));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/check') {
        const ticket = requiredTicket(requestUrl.searchParams.get('ticket'));
        const role = roleFrom(manager, requestUrl.searchParams.get('role'));
        if (!role) throw new RuntimeError('invalid-role', 'Application checks require a service');
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        json(response, 200, await checkApplication(manager, ticket, role));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/deployments') {
        const ticket = requiredTicket(requestUrl.searchParams.get('ticket'));
        json(response, 200, await describeTicketDeploys(deploy, ticket, requestUrl.searchParams.get('live') === '1'));
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/close-preview') {
        const { ticket } = await manager.show(requiredTicket(requestUrl.searchParams.get('ticket')));
        json(response, 200, await previewClose({ ticket, workspace }));
        return;
      }
      if (request.method === 'POST' && requestUrl.pathname === '/api/action') {
        validateMutationRequest(request, actualPort);
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const body = await readJsonBody(request);
        const result = await performAction(manager, body, deploy);
        if (result.ticket?.id && result.ticket?.roles) {
          json(response, 200, { schemaVersion: '1', action: result.action, ticket: projectTicket(result.ticket, manager, { includePaths: true }) });
        } else if (result.sync) {
          json(response, 200, { schemaVersion: '1', action: result.action, sync: projectSync(result.sync) });
        } else if (result.job) {
          json(response, 200, { schemaVersion: '1', action: result.action, job: result.job });
        } else if (result.prune) {
          json(response, 200, { schemaVersion: '1', action: result.action, prune: projectPrune(result.prune) });
        } else if (result.databases) {
          json(response, 200, { schemaVersion: '1', action: result.action, settled: result.settled, databases: result.databases });
        } else if (result.close) {
          await logger?.info('ui.close.completed', { ticket: result.close.ticket, archivePath: result.close.archivePath });
          json(response, 200, { schemaVersion: '1', action: result.action, close: result.close });
        } else {
          json(response, 200, { schemaVersion: '1', action: result.action });
        }
        return;
      }
      if (request.method === 'POST' && requestUrl.pathname === '/api/open') {
        validateMutationRequest(request, actualPort);
        const initialized = await getManagerReady();
        if (!initialized) throw new RuntimeError('daemon-initialization-failed', 'Runtime manager is not ready');
        const body = await readJsonBody(request);
        const opened = await openTicketLink(manager, body.ticket, String(body.link || '').trim(), workspace.root, openPath);
        json(response, 200, { schemaVersion: '1', opened: true, ...opened });
        return;
      }
      json(response, 404, { schemaVersion: '1', error: { code: 'not-found', message: 'UI route not found' } });
    } catch (error) {
      const details = errorDetails(error);
      if (request.method === 'POST' && ['/api/action', '/api/open'].includes(requestUrl.pathname)) {
        await logger?.error('ui.action.failed', error, {
          requestId: details.details?.requestId || null,
          action: 'ui',
          code: details.code,
        });
      }
      if (!response.headersSent) json(response, actionStatus(error), { schemaVersion: '1', error: details });
      else response.destroy();
    }
  });

  let fallback = false;
  try {
    await listen(server, preferredPort);
  } catch (error) {
    if (error?.code !== 'EADDRINUSE' || preferredPort === 0) throw error;
    fallback = true;
    await listen(server, 0);
  }
  actualPort = server.address().port;
  const url = `http://127.0.0.1:${actualPort}`;
  if (fallback) await logger?.warn('ui.server.port-fallback', { stateDir, workspaceRoot: workspace.root, preferredPort, port: actualPort });
  await logger?.info('ui.server.started', { stateDir, workspaceRoot: workspace.root, port: actualPort, url });
  return {
    server,
    port: actualPort,
    url,
    async close() {
      if (!server.listening) return;
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await logger?.info('ui.server.stopped', { stateDir, workspaceRoot: workspace.root, port: actualPort });
    },
  };
}
