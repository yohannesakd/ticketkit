// Close a ticket workspace from the dashboard. The manager-owned archive
// script stays the only code that archives and deletes the workspace; this
// module previews it, reports branch merge status, stops the ticket's own
// services, runs the script with --confirm-delete, and then removes the
// ticket's merged or unchanged local branches and its runtime logs.

import fs from 'node:fs/promises';
import path from 'node:path';
import { RuntimeError, runtimeRoot } from './common.mjs';
import { execFileBounded } from './process-utils.mjs';
import { createGh, createGit, githubRepository } from './github.mjs';
import { logPath } from './registry.mjs';

const PREVIEW_TIMEOUT_MS = 60_000;
const CLOSE_TIMEOUT_MS = 10 * 60_000;
const STOP_WAIT_MS = 20_000;
const STOP_POLL_MS = 1_000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const PROCESS_BLOCKER = 'ticket-owned processes still have a working directory inside the workspace';
export const SAFE_STATUSES = new Set(['merged', 'no-changes']);

const closing = new Set();

const ARCHIVE_SCRIPT = path.join(runtimeRoot(), '..', 'scripts', 'archive-ticket-workspace.sh');

function ticketRoot(ticket, workspace) {
  const root = path.resolve(String(ticket?.root || ''));
  if (!ticket?.root || path.dirname(root) !== path.resolve(workspace.root) || path.basename(root) === workspace.archiveDir) {
    throw new RuntimeError('close-unsupported-root', `${ticket?.id || 'The ticket'} has no closable workspace folder`, { root: ticket?.root || null });
  }
  return root;
}

function outputText(value) {
  return String(value || '').replace(/^archive-ticket-workspace: /gm, '').trim();
}

// The daemon may run from any folder (launchd uses /), so the script gets the
// daemon's config file instead of searching for one.
async function runArchiveScript(exec, workspace, args, timeout) {
  try {
    const { stdout } = await exec('/bin/bash', [ARCHIVE_SCRIPT, ...args], {
      timeout,
      maxBuffer: MAX_OUTPUT_BYTES,
      env: { ...process.env, TICKETKIT_CONFIG: workspace.configFile },
    });
    return { ok: true, output: outputText(stdout) };
  } catch (error) {
    return { ok: false, output: outputText(error?.stderr || error?.stdout || error?.message) };
  }
}

// The script lists blocking processes as "<pid>\t<cwd>" lines after its message.
function blockingPids(output) {
  if (!output.includes(PROCESS_BLOCKER)) return [];
  return output.split('\n').map((line) => line.match(/^(\d+)\t/)?.[1]).filter(Boolean);
}

async function processGroups(exec, pids) {
  const { stdout } = await exec('ps', ['-o', 'pid=,pgid=,comm=', '-p', pids.join(',')], { timeout: 5_000 });
  return stdout.split('\n').map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean)
    .map(([, pid, pgid, command]) => ({ pid: Number(pid), pgid: Number(pgid), command: path.basename(command) }));
}

function ticketGroups(ticket) {
  const groups = new Set();
  for (const role of Object.values(ticket.roles || {})) {
    if (role?.process?.groupId) groups.add(Number(role.process.groupId));
    if (role?.process?.pid) groups.add(Number(role.process.pid));
  }
  return groups;
}

// Runs the dry run and separates the ticket's own services, which the close
// stops first, from every other blocker.
async function inspectArchive({ ticket, workspace, exec }) {
  const root = ticketRoot(ticket, workspace);
  const dryRun = await runArchiveScript(exec, workspace, ['--dry-run', '--confirm-delete', root], PREVIEW_TIMEOUT_MS);
  if (dryRun.ok) return { root, plan: dryRun.output.split('\n').filter(Boolean), blockers: [], servicesToStop: false };
  const pids = blockingPids(dryRun.output);
  if (!pids.length) return { root, plan: [], blockers: [dryRun.output], servicesToStop: false };
  const owned = ticketGroups(ticket);
  const others = (await processGroups(exec, pids)).filter((item) => !owned.has(item.pgid) && !owned.has(item.pid));
  return {
    root,
    plan: [],
    blockers: others.length
      ? [`Other processes still work inside the folder: ${others.map((item) => `${item.command} (PID ${item.pid})`).join(', ')}. Close them first.`]
      : [],
    servicesToStop: !others.length,
  };
}

async function branchStatus({ repo, root, source, branch, remote, baseRef, git, gh }) {
  const result = { repo, branch, source };
  try {
    const head = await git(root, ['rev-parse', 'HEAD']);
    result.head = head;
    const repository = githubRepository(await git(root, ['remote', 'get-url', remote]));
    const pulls = JSON.parse(await gh(['pr', 'list', '--repo', repository, '--head', branch, '--state', 'all', '--json', 'number,state,url,headRefOid', '--limit', '20']));
    const merged = pulls.filter((pull) => pull.state === 'MERGED');
    const exact = merged.find((pull) => pull.headRefOid === head);
    if (exact) return { ...result, status: 'merged', pr: { number: exact.number, url: exact.url } };
    if (merged.length) {
      const after = await git(root, ['rev-list', '--count', `${merged[0].headRefOid}..HEAD`]).catch(() => null);
      return { ...result, status: 'changed-after-merge', commits: after === null ? null : Number(after), pr: { number: merged[0].number, url: merged[0].url } };
    }
    const ahead = Number(await git(root, ['rev-list', '--count', `${remote}/${baseRef}..HEAD`]));
    if (ahead === 0) return { ...result, status: 'no-changes', base: `${remote}/${baseRef}` };
    const open = pulls.find((pull) => pull.state === 'OPEN');
    return { ...result, status: 'unmerged', commits: ahead, ...(open ? { pr: { number: open.number, url: open.url } } : {}) };
  } catch (error) {
    return { ...result, status: 'unknown', error: error.message };
  }
}

// Branches come from the workspace state file that the archive script also
// reads. An unreadable file is reported as unknown, never as safe.
async function inspectBranches({ root, baseRef: defaultBaseRef, git, gh, readFile }) {
  let state;
  try {
    state = JSON.parse(await readFile(path.join(root, '.ticket-workspace.json'), 'utf8'));
  } catch (error) {
    return [{ repo: null, branch: '.ticket-workspace.json', status: 'unknown', error: error.message }];
  }
  const remote = state.remote || 'origin';
  const baseRef = String(state.base_ref || defaultBaseRef).replace(/^refs\/heads\//, '');
  return Promise.all((state.repos || []).map((repo) => branchStatus({
    repo: repo.name,
    root: path.join(root, repo.target || repo.name),
    source: repo.source,
    branch: repo.branch,
    remote,
    baseRef,
    git,
    gh,
  })));
}

// Archiving deletes the folder a running worker writes in. The ticket's
// factory record carries each registered worker's latest T3 turn.
function workerBlockers(ticket) {
  return (ticket.factory?.workers || []).filter((worker) => worker.t3?.latestTurn?.working)
    .map((worker) => `The worker ${worker.name || 'session'} (${worker.threadId}) is still working. Wait until its turn ends, then close.`);
}

export async function previewClose({ ticket, workspace, exec = execFileBounded, git = createGit(), gh = createGh({ configDir: workspace.ghConfigDir }), readFile = fs.readFile }) {
  const root = ticketRoot(ticket, workspace);
  const [archive, branches] = await Promise.all([
    inspectArchive({ ticket, workspace, exec }),
    inspectBranches({ root, baseRef: workspace.baseRef, git, gh, readFile }),
  ]);
  return {
    schemaVersion: '1',
    ticket: ticket.id,
    root: archive.root,
    archiveDir: path.join(path.resolve(workspace.root), workspace.archiveDir),
    plan: archive.plan,
    blockers: [...workerBlockers(ticket), ...archive.blockers],
    servicesToStop: archive.servicesToStop,
    branches,
    needsAbandon: branches.some((branch) => !SAFE_STATUSES.has(branch.status)),
  };
}

async function waitForServicesToStop({ ticket, workspace, exec, sleep }) {
  const deadline = Date.now() + STOP_WAIT_MS;
  for (;;) {
    const archive = await inspectArchive({ ticket, workspace, exec });
    if (archive.blockers.length) throw new RuntimeError('close-blocked', archive.blockers[0], { blockers: archive.blockers });
    if (!archive.servicesToStop) return;
    if (Date.now() >= deadline) throw new RuntimeError('close-blocked', 'The ticket services did not stop in time; the workspace was not changed');
    await sleep(STOP_POLL_MS);
  }
}

// The server repeats every check; the dashboard preview is only advisory.
// The archive keeps the ticket records, not application commits, so a local
// branch is deleted only when its own preview status shows the work is on the
// base branch, and only while it still points at the previewed commit. An
// abandoned branch stays as the only copy of that work.
async function deleteMergedBranches({ branches, git }) {
  const deleted = [];
  const kept = [];
  for (const branch of branches) {
    if (!SAFE_STATUSES.has(branch.status) || !branch.source || !branch.head) {
      kept.push({ branch: branch.branch, reason: branch.status });
      continue;
    }
    try {
      const tip = await git(branch.source, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch.branch}`]).catch(() => null);
      if (tip === null) continue;
      if (tip !== branch.head) {
        kept.push({ branch: branch.branch, reason: 'moved-since-preview' });
        continue;
      }
      await git(branch.source, ['branch', '-D', branch.branch]);
      deleted.push({ branch: branch.branch, source: branch.source, tip });
    } catch (error) {
      kept.push({ branch: branch.branch, reason: error.message });
    }
  }
  return { deleted, kept };
}

export async function closeWorkspace({
  manager,
  ticketId,
  workspace,
  abandonUnmerged = false,
  requestId = null,
  exec = execFileBounded,
  git = createGit(),
  gh = createGh({ configDir: workspace.ghConfigDir }),
  readFile = fs.readFile,
  removeDir = (target) => fs.rm(target, { recursive: true, force: true }),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  if (closing.has(ticketId)) throw new RuntimeError('close-in-progress', `${ticketId} is already closing`);
  closing.add(ticketId);
  try {
    const { ticket } = await manager.show(ticketId, { requestId });
    const preview = await previewClose({ ticket, workspace, exec, git, gh, readFile });
    if (preview.blockers.length) throw new RuntimeError('close-blocked', preview.blockers[0], { blockers: preview.blockers });
    if (preview.needsAbandon && abandonUnmerged !== true) {
      throw new RuntimeError('unmerged-work', `${ticket.id} has branches that are not merged; confirm abandoning that work to close it`);
    }
    if (preview.servicesToStop) {
      await manager.stopTicket(ticket.id, null, { requestId });
      await waitForServicesToStop({ ticket, workspace, exec, sleep });
    }
    const result = await runArchiveScript(exec, workspace, ['--confirm-delete', preview.root], CLOSE_TIMEOUT_MS);
    if (!result.ok) throw new RuntimeError('close-failed', result.output || 'The archive script failed', { output: result.output });
    const archivePath = result.output.match(/^Archived \S+ to (.+?) and removed the live ticket root\.$/m)?.[1] || null;
    const branches = await deleteMergedBranches({ branches: preview.branches, git });
    // The script does not touch branches; close does, so its report replaces the script's branch line.
    const branchLine = `Deleted ${branches.deleted.length} merged or unchanged local branch${branches.deleted.length === 1 ? '' : 'es'}; kept ${branches.kept.length}. Remote branches were not deleted.`;
    const output = `${result.output.replace(/^Application branches and remote refs were not deleted\..*$/m, '').trim()}\n${branchLine}`;
    // Runtime logs are excluded from the archive and belong to the closed ticket only.
    let logs = null;
    if (manager.stateDir) {
      const dir = path.dirname(logPath(manager.stateDir, ticket, 'service'));
      logs = await removeDir(dir).then(() => ({ removed: dir }), (error) => ({ kept: dir, error: error.message }));
    }
    return { ticket: ticket.id, root: preview.root, archivePath, branches, logs, output };
  } finally {
    closing.delete(ticketId);
  }
}
