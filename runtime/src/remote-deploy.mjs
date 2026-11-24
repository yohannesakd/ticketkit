// Remote (Cloud Run) deployments of a ticket's branches through the repositories' own
// GitHub Actions workflows. The workflows stay the source of truth for how a branch is
// built and deployed; this module only dispatches them, waits, finds the service URL,
// checks it responds, and records the result per ticket in the runtime state directory.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RuntimeError, atomicWriteJson, ensureDir, nowIso, readJson, readTail, runtimeRoot, sleep } from './common.mjs';
import { execFileBounded } from './process-utils.mjs';
import { discoverTickets } from './registry.mjs';

const GIT_TIMEOUT_MS = 60_000;
const GH_TIMEOUT_MS = 120_000;
const RUN_LOG_MAX_BYTES = 64 * 1024 * 1024;
const FAILED_LOG_BYTES = 4 * 1024;
const HISTORY_LIMIT = 20;
export const DEFAULT_RUN_TIMEOUT_MS = 40 * 60_000;
export const DEFAULT_POLL_MS = 15_000;
const PROBE_DEADLINE_MS = 180_000;
const PROBE_INTERVAL_MS = 5_000;
// A deploy that has not recorded its run yet is still dispatching for at most this long.
const DISPATCH_WINDOW_MS = 2 * 60_000;
const SAFE_BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const SAFE_DB_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

// One entry per ticket role. Workflow inputs and service names must match the workflow files
// in the API and frontend repositories (.github/workflows).
export const DEPLOY_ROLES = {
  api: {
    repo: 'backend',
    rootKey: 'backendRoot',
    workflow: 'deploy-feature-branch.yml',
    serviceName: apiServiceName,
  },
  frontend: {
    repo: 'frontend',
    rootKey: 'frontendRoot',
    workflow: 'deploy-custom.yml',
    cleanupWorkflow: 'cleanup-custom.yml',
    serviceName: frontendServiceName,
  },
};
export const DEPLOY_ROLE_ORDER = ['api', 'frontend'];

// Port of deploy-feature-branch.yml "Compute branch metadata".
export function apiServiceName(branch) {
  const slug = String(branch)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-/, '')
    .replace(/-$/, '')
    .slice(0, 33);
  const hash = crypto.createHash('sha1').update(String(branch)).digest('hex').slice(0, 6);
  return `app-api-fb-${slug}-${hash}`;
}

// Port of deploy-custom.yml "Resolve branch and normalize inputs".
export function frontendServiceName(branch) {
  const sanitized = String(branch)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 32)
    .replace(/^-|-$/g, '');
  return `app-site-custom-${sanitized}`;
}

export function githubRepository(remoteUrl) {
  const match = String(remoteUrl || '').trim().match(/^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?[^:/]+[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (!match) throw new RuntimeError('unsupported-remote', `Cannot read a GitHub owner/repository from ${remoteUrl}`, { remoteUrl });
  return `${match[1]}/${match[2]}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Cloud Run prints two URL forms for a service; prefer the `<hash>-<region>.a.run.app` form the
// workflows report as "Deployed to".
export function serviceUrlFromLog(log, serviceName) {
  const service = escapeRegExp(serviceName);
  const preferred = new RegExp(`https://${service}-[a-z0-9]{6,}-[a-z]{2,4}\\.a\\.run\\.app`);
  const regional = new RegExp(`https://${service}-[0-9]+\\.[a-z0-9-]+\\.run\\.app`);
  return String(log).match(preferred)?.[0] || String(log).match(regional)?.[0] || null;
}

// Every service in one Cloud Run project and region shares the URL suffix after its name.
export function cloudRunSuffix(url, serviceName) {
  const prefix = `https://${serviceName}`;
  return url?.startsWith(prefix) ? url.slice(prefix.length) : null;
}

export function apiBaseUrl(url) {
  return `${String(url).replace(/\/+$/, '')}/api/`;
}

export function ghEnvironment(env = process.env) {
  if (env.GH_CONFIG_DIR) return env;
  const configured = env.ACETICKET_GH_CONFIG_DIR || path.join(os.homedir(), '.config', 'gh-acelab');
  return fs.existsSync(configured) ? { ...env, GH_CONFIG_DIR: configured } : env;
}

function commandOutput(error) {
  return String(error?.stderr || error?.stdout || error?.message || '').trim().slice(-FAILED_LOG_BYTES);
}

export function createGh({ env = ghEnvironment(), exec = execFileBounded } = {}) {
  return async (args, { maxBuffer = 4 * 1024 * 1024, timeout = GH_TIMEOUT_MS } = {}) => {
    try {
      return (await exec('gh', args, { env, maxBuffer, timeout })).stdout;
    } catch (error) {
      if (error?.code === 'ENOENT') throw new RuntimeError('gh-missing', 'GitHub CLI (gh) is not installed');
      throw new RuntimeError('gh-command-failed', `gh ${args.slice(0, 2).join(' ')} failed`, { output: commandOutput(error) });
    }
  };
}

export function createGit({ exec = execFileBounded } = {}) {
  return async (cwd, args) => {
    try {
      return (await exec('git', args, { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 1024 * 1024 })).stdout.trim();
    } catch (error) {
      throw new RuntimeError('git-command-failed', `git ${args[0]} failed in ${cwd}`, { output: commandOutput(error) });
    }
  };
}

export async function httpCheck(url, { timeoutMs = 30_000 } = {}) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  return { status: response.status, body: await response.text() };
}

// Deployment records live beside the runtime state, one JSON file per ticket.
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

  // Any recorded URL tells us the project's Cloud Run suffix.
  async knownSuffix() {
    for (const record of await this.list()) {
      for (const entry of Object.values(record.roles || {})) {
        const suffix = entry?.url && entry?.service ? cloudRunSuffix(entry.url, entry.service) : null;
        if (suffix) return suffix;
      }
    }
    return null;
  }
}

export async function findDeployTicket(workspace, input) {
  const tickets = await discoverTickets(workspace);
  const wanted = String(input).toLowerCase();
  const ticket = tickets.find((item) => item.id.toLowerCase() === wanted || path.basename(item.root).toLowerCase() === wanted);
  if (!ticket) throw new RuntimeError('ticket-not-found', `No ticket workspace named ${input}`, { ticket: input });
  return ticket;
}

function manifestBranch(ticket, role) {
  const repo = (ticket.metadata?.repos || []).find((entry) => entry?.name === DEPLOY_ROLES[role].repo);
  const branch = String(repo?.branch || '').trim();
  if (!branch) throw new RuntimeError('deploy-role-missing', `${ticket.id} declares no ${DEPLOY_ROLES[role].repo} branch`, { role });
  if (!SAFE_BRANCH.test(branch) || branch.includes('..')) throw new RuntimeError('invalid-git-ref', `${role} branch is not a safe Git ref`, { role, branch });
  return branch;
}

export function normalizeRoles(only) {
  if (!only) return [...DEPLOY_ROLE_ORDER];
  const role = only === 'fe' ? 'frontend' : only === 'backend' || only === 'be' ? 'api' : only;
  if (!DEPLOY_ROLES[role]) throw new RuntimeError('invalid-role', '--only must be api or frontend');
  return [role];
}

// A role recorded as deploying blocks another deploy while its run is still going. A record
// left by an interrupted CLI stops blocking once its run completes.
async function assertNoActiveDeploy({ ticketId, record, roles, gh, now }) {
  for (const role of roles) {
    const entry = record.roles[role];
    if (entry?.status !== 'deploying') continue;
    let active = !entry.runId && now() - Date.parse(entry.updatedAt) < DISPATCH_WINDOW_MS;
    if (entry.runId && entry.repository) {
      const run = JSON.parse(await gh(['run', 'view', entry.runId, '--repo', entry.repository, '--json', 'status']));
      active = run.status !== 'completed';
    }
    if (active) throw new RuntimeError('deploy-in-progress', `A ${role} deploy for ${ticketId} is still running`, { role, runUrl: entry.runUrl || null });
  }
}

// Read-only preflight: which branch and commit each role will deploy, and from which repository.
export async function planDeployment({ ticket, roles, git, gh, store, apiUrl = null, dbName = null, linkEmailUrls = false, allowUnpushed = false, now = Date.now }) {
  if (dbName !== null && !SAFE_DB_NAME.test(dbName)) throw new RuntimeError('invalid-option', '--db-name may contain letters, digits, "-" and "_" only');
  if (apiUrl !== null && !/^https:\/\/[^\s/]+/.test(apiUrl)) throw new RuntimeError('invalid-option', '--api-url must be an https URL');
  if (dbName !== null && !roles.includes('api')) throw new RuntimeError('invalid-option', '--db-name applies to the api deploy only');
  const recorded = await store.read(ticket.id);
  await assertNoActiveDeploy({ ticketId: ticket.id, record: recorded, roles, gh, now });
  const targets = [];
  const warnings = [];
  for (const role of roles) {
    const root = ticket[DEPLOY_ROLES[role].rootKey];
    if (!root) throw new RuntimeError('deploy-role-missing', `${ticket.id} has no ${role} worktree`, { role });
    const branch = manifestBranch(ticket, role);
    const repository = githubRepository(await git(root, ['remote', 'get-url', ticket.metadata?.remote || 'origin']));
    const localHead = await git(root, ['rev-parse', 'HEAD']);
    const remoteLine = await git(root, ['ls-remote', '--heads', ticket.metadata?.remote || 'origin', `refs/heads/${branch}`]);
    const remoteHead = remoteLine.split(/\s+/)[0] || null;
    if (!remoteHead) throw new RuntimeError('branch-not-pushed', `${branch} is not on the remote; push it before deploying`, { role, branch });
    if (remoteHead !== localHead) {
      const message = `${role}: the remote ${branch} is at ${remoteHead.slice(0, 9)}, the worktree at ${localHead.slice(0, 9)}; the remote commit is deployed`;
      if (!allowUnpushed) throw new RuntimeError('branch-not-pushed', `${message}. Push first, or pass --allow-unpushed`, { role, branch, localHead, remoteHead });
      warnings.push(message);
    }
    if (await git(root, ['status', '--porcelain', '--untracked-files=no'])) warnings.push(`${role}: uncommitted changes in the worktree are not deployed`);
    targets.push({ role, root, branch, repository, commit: remoteHead, service: DEPLOY_ROLES[role].serviceName(branch), workflow: DEPLOY_ROLES[role].workflow });
  }
  let knownApiUrl = apiUrl;
  if (roles.includes('frontend') && !roles.includes('api') && !knownApiUrl) {
    knownApiUrl = recorded.roles.api?.status === 'deployed' ? recorded.roles.api.url : null;
    if (!knownApiUrl) throw new RuntimeError('api-url-required', `No deployed API is recorded for ${ticket.id}; pass --api-url or deploy the api first`);
  }
  if (linkEmailUrls && !roles.includes('api')) throw new RuntimeError('invalid-option', '--link-email-urls needs the api deploy, which carries the email base URL');
  if (linkEmailUrls && !roles.includes('frontend') && recorded.roles.frontend?.status !== 'deployed') {
    throw new RuntimeError('frontend-url-required', `No deployed frontend is recorded for ${ticket.id} to link email URLs to`);
  }
  if (roles.includes('api')) warnings.push(`api: the API runs DbUp migrations at startup on ${dbName ? `database ${dbName}` : 'the default feature-branch database'}`);
  return { ticket: ticket.id, targets, apiUrl: knownApiUrl, dbName, linkEmailUrls, warnings };
}

async function ghLogin(gh) {
  return (await gh(['api', 'user', '--jq', '.login'])).trim();
}

// `gh workflow run` prints the new run URL. When it fails (GitHub has answered HTTP 500 here),
// retry once only if no run appeared, so a dispatch is never doubled.
async function dispatchWorkflow({ gh, repository, workflow, inputs, now, sleepFn }) {
  const args = ['workflow', 'run', workflow, '--repo', repository];
  for (const [key, value] of Object.entries(inputs)) if (value !== null && value !== undefined && value !== '') args.push('-f', `${key}=${value}`);
  const login = await ghLogin(gh);
  for (let attempt = 1; ; attempt += 1) {
    const dispatchedAt = now();
    try {
      const output = await gh(args);
      const runId = output.match(/\/actions\/runs\/(\d+)/)?.[1];
      if (runId) return runId;
    } catch (error) {
      const found = await findDispatchedRun({ gh, repository, workflow, login, since: dispatchedAt, sleepFn });
      if (found) return found;
      if (attempt >= 2) throw error;
      await sleepFn(5_000);
      continue;
    }
    const found = await findDispatchedRun({ gh, repository, workflow, login, since: dispatchedAt, sleepFn });
    if (found) return found;
    throw new RuntimeError('dispatch-run-not-found', `Dispatched ${workflow} but could not find its run`, { repository });
  }
}

async function findDispatchedRun({ gh, repository, workflow, login, since, sleepFn }) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const runs = JSON.parse(await gh(['run', 'list', '--repo', repository, '--workflow', workflow, '--event', 'workflow_dispatch', '--user', login, '--limit', '5', '--json', 'databaseId,createdAt']));
    const match = runs.find((run) => Date.parse(run.createdAt) >= since - 5_000);
    if (match) return String(match.databaseId);
    await sleepFn(3_000);
  }
  return null;
}

async function waitForRun({ gh, repository, runId, role, onProgress, now, sleepFn, timeoutMs, pollMs }) {
  const deadline = now() + timeoutMs;
  let lastSummary = '';
  for (;;) {
    const run = JSON.parse(await gh(['run', 'view', runId, '--repo', repository, '--json', 'status,conclusion,url,jobs']));
    const jobs = (run.jobs || []).map((job) => ({ name: job.name, status: job.status, conclusion: job.conclusion || null }));
    const summary = jobs.map((job) => `${job.name}: ${job.conclusion || job.status}`).join(', ');
    if (summary && summary !== lastSummary) {
      lastSummary = summary;
      onProgress({ role, stage: 'running', runId, runUrl: run.url, jobs });
    }
    if (run.status === 'completed') return { ...run, jobs };
    if (now() > deadline) throw new RuntimeError('deploy-timeout', `${role} deploy run ${runId} did not finish in time; it may still be running`, { role, runUrl: run.url });
    await sleepFn(pollMs);
  }
}

async function failedLogTail(gh, repository, runId) {
  try {
    const log = await gh(['run', 'view', runId, '--repo', repository, '--log-failed'], { maxBuffer: RUN_LOG_MAX_BYTES });
    return log.slice(-FAILED_LOG_BYTES);
  } catch {
    return null;
  }
}

async function probeUntil(check, { now, sleepFn, deadlineMs = PROBE_DEADLINE_MS }) {
  const deadline = now() + deadlineMs;
  let last = null;
  for (;;) {
    try {
      last = await check();
      if (last.ok) return last;
    } catch (error) {
      last = { ok: false, detail: error?.message || String(error) };
    }
    if (now() > deadline) return last;
    await sleepFn(PROBE_INTERVAL_MS);
  }
}

export async function checkApi(url, httpGet = httpCheck) {
  const response = await httpGet(`${url.replace(/\/+$/, '')}/api/configuration-settings`);
  let isArray = false;
  try { isArray = Array.isArray(JSON.parse(response.body)); } catch {}
  return { ok: response.status >= 200 && response.status < 300 && isArray, status: response.status };
}

export async function checkFrontend(url, apiUrl, httpGet = httpCheck) {
  const response = await httpGet(`${url.replace(/\/+$/, '')}/`);
  const pairedApi = apiUrl ? response.body.includes(new URL(apiUrl).host) : null;
  return { ok: response.status < 500 && pairedApi !== false, status: response.status, pairedApi };
}

async function deployRole({ target, inputs, gh, store, ticketId, onProgress, now, sleepFn, timeoutMs, pollMs, httpGet, apiUrlForCheck }) {
  const { role, repository, workflow, service } = target;
  const startedAt = nowIso();
  const base = { status: 'deploying', repository, branch: target.branch, commit: target.commit, workflow, service, startedAt, finishedAt: null, error: null, ...inputs.record };
  await store.update(ticketId, role, base);
  onProgress({ role, stage: 'dispatching', workflow, repository });
  let runId;
  try {
    runId = await dispatchWorkflow({ gh, repository, workflow, inputs: inputs.workflow, now, sleepFn });
  } catch (error) {
    await store.update(ticketId, role, { status: 'failed', finishedAt: nowIso(), error: `dispatch failed: ${error.message}` });
    throw error;
  }
  const runUrl = `https://github.com/${repository}/actions/runs/${runId}`;
  await store.update(ticketId, role, { runId, runUrl });
  onProgress({ role, stage: 'dispatched', runId, runUrl });
  const run = await waitForRun({ gh, repository, runId, role, onProgress, now, sleepFn, timeoutMs, pollMs });
  // The reusable deploy job is named "deploy / Deploy to Cloud Run"; "Deployment Summary" is not it.
  const deployJob = run.jobs.find((job) => /^deploy\b/i.test(job.name));
  if (run.conclusion !== 'success' || deployJob?.conclusion !== 'success') {
    const failedJobs = run.jobs.filter((job) => job.conclusion && !['success', 'skipped'].includes(job.conclusion)).map((job) => job.name);
    const logTail = await failedLogTail(gh, repository, runId);
    const message = deployJob?.conclusion === 'skipped' ? `${role} deploy job was skipped` : `${role} deploy run ${run.conclusion || 'failed'}`;
    await store.update(ticketId, role, { status: 'failed', finishedAt: nowIso(), error: message });
    throw new RuntimeError('deploy-run-failed', message, { role, runUrl, failedJobs, ...(logTail ? { logTail } : {}) });
  }
  const url = serviceUrlFromLog(await gh(['run', 'view', runId, '--repo', repository, '--log'], { maxBuffer: RUN_LOG_MAX_BYTES }), service);
  if (!url) {
    await store.update(ticketId, role, { status: 'failed', finishedAt: nowIso(), error: 'service URL not found in the run log' });
    throw new RuntimeError('deploy-url-not-found', `${role} deployed, but its ${service} URL was not found in the run log`, { role, runUrl });
  }
  onProgress({ role, stage: 'checking', url });
  const check = role === 'api'
    ? await probeUntil(() => checkApi(url, httpGet), { now, sleepFn })
    : await probeUntil(() => checkFrontend(url, apiUrlForCheck, httpGet), { now, sleepFn });
  const entry = await store.update(ticketId, role, { status: 'deployed', url, finishedAt: nowIso(), check, error: null });
  onProgress({ role, stage: 'deployed', url, check });
  return { role, ...entry };
}

// Dispatch and wait for each planned role in order: the API first, then the frontend built
// against the API URL. With linkEmailUrls the API also gets the frontend URL for email links.
export async function runDeployment({ plan, ticketId, gh, store, onProgress = () => {}, now = Date.now, sleepFn = sleep, timeoutMs = DEFAULT_RUN_TIMEOUT_MS, pollMs = DEFAULT_POLL_MS, httpGet = httpCheck }) {
  const results = {};
  const target = (role) => plan.targets.find((item) => item.role === role);
  const shared = { gh, store, ticketId, onProgress, now, sleepFn, timeoutMs, pollMs, httpGet };
  const recorded = await store.read(ticketId);
  let emailUrl = null;
  if (plan.linkEmailUrls) {
    const frontend = target('frontend');
    if (frontend) {
      const suffix = await store.knownSuffix();
      emailUrl = suffix ? `https://${frontend.service}${suffix}` : null;
    } else {
      emailUrl = recorded.roles.frontend.url;
    }
  }
  const apiInputs = (baseUrl) => ({
    workflow: { branch: target('api').branch, 'db-name': plan.dbName, 'environment-base-url': baseUrl },
    record: { dbName: plan.dbName || null, emailBaseUrl: baseUrl || null },
  });
  let apiUrl = plan.apiUrl;
  if (target('api')) {
    results.api = await deployRole({ ...shared, target: target('api'), inputs: apiInputs(emailUrl) });
    apiUrl = results.api.url;
  }
  if (target('frontend')) {
    const baseUrl = apiBaseUrl(apiUrl);
    results.frontend = await deployRole({
      ...shared,
      target: target('frontend'),
      inputs: { workflow: { branch: target('frontend').branch, 'api-base-url': baseUrl }, record: { apiBaseUrl: baseUrl } },
      apiUrlForCheck: apiUrl,
    });
    if (plan.linkEmailUrls && results.frontend.url !== emailUrl) {
      onProgress({ role: 'api', stage: 'relinking', url: results.frontend.url });
      results.api = await deployRole({ ...shared, target: target('api'), inputs: apiInputs(results.frontend.url) });
    }
  }
  return { schemaVersion: '1', ticket: ticketId, status: 'deployed', roles: results, warnings: plan.warnings };
}

// The frontend has a cleanup workflow for one custom service. No workflow deletes a single
// feature-branch API; Cleanup Review deletes it daily once its branch no longer exists.
export async function runUndeploy({ ticketId, roles, gh, store, onProgress = () => {}, now = Date.now, sleepFn = sleep, timeoutMs = DEFAULT_RUN_TIMEOUT_MS, pollMs = DEFAULT_POLL_MS }) {
  const recorded = await store.read(ticketId);
  const results = {};
  for (const role of roles) {
    const entry = recorded.roles[role];
    if (!entry?.service) {
      results[role] = { status: 'not-recorded', message: `No ${role} deployment is recorded for ${ticketId}` };
      continue;
    }
    if (role === 'api') {
      results.api = { status: 'not-supported', service: entry.service, message: 'No workflow deletes one feature-branch API; the daily Cleanup Review job deletes it after the branch is deleted' };
      continue;
    }
    onProgress({ role, stage: 'dispatching', workflow: DEPLOY_ROLES[role].cleanupWorkflow });
    const runId = await dispatchWorkflow({ gh, repository: entry.repository, workflow: DEPLOY_ROLES[role].cleanupWorkflow, inputs: { 'service-name': entry.service }, now, sleepFn });
    const runUrl = `https://github.com/${entry.repository}/actions/runs/${runId}`;
    onProgress({ role, stage: 'dispatched', runId, runUrl });
    const run = await waitForRun({ gh, repository: entry.repository, runId, role, onProgress, now, sleepFn, timeoutMs, pollMs });
    if (run.conclusion !== 'success') throw new RuntimeError('undeploy-run-failed', `${role} cleanup run ${run.conclusion}`, { role, runUrl });
    results[role] = { status: 'removed', service: entry.service, runUrl, ...(await store.update(ticketId, role, { status: 'removed', finishedAt: nowIso() })) };
  }
  return { schemaVersion: '1', ticket: ticketId, roles: results };
}

// Recorded deployments plus a live check, and the latest push-triggered rebuild of each branch
// since the recorded deploy (a push to a branch with an existing environment redeploys it).
export async function describeDeployments({ store, ticketId = null, gh = null, httpGet = httpCheck, live = true }) {
  const records = ticketId ? [await store.read(ticketId)] : await store.list();
  const describeRole = async (record, role) => {
    const entry = record.roles[role];
    const item = { ...entry };
    const liveCheck = async () => {
      if (!live || entry.status !== 'deployed' || !entry.url) return;
      try {
        item.live = role === 'api' ? await checkApi(entry.url, httpGet) : await checkFrontend(entry.url, record.roles.api?.url || null, httpGet);
      } catch (error) {
        item.live = { ok: false, detail: error?.message || String(error) };
      }
    };
    const pushRun = async () => {
      if (!live || !gh || !entry.repository || !entry.branch || entry.status === 'removed') return;
      try {
        const [latest] = JSON.parse(await gh(['run', 'list', '--repo', entry.repository, '--workflow', entry.workflow, '--branch', entry.branch, '--event', 'push', '--limit', '1', '--json', 'databaseId,status,conclusion,createdAt,headSha,url']));
        // A push before the environment existed ran with its deploy job skipped.
        if (latest && Date.parse(latest.createdAt) > Date.parse(entry.startedAt)) item.latestPushRun = latest;
      } catch {}
    };
    await Promise.all([liveCheck(), pushRun()]);
    return [role, item];
  };
  // Idle Cloud Run services start cold, so every check runs in parallel.
  const tickets = await Promise.all(records.map(async (record) => ({
    ticket: record.ticket,
    roles: Object.fromEntries(await Promise.all(DEPLOY_ROLE_ORDER.filter((role) => record.roles?.[role]).map((role) => describeRole(record, role)))),
  })));
  return { schemaVersion: '1', tickets };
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
