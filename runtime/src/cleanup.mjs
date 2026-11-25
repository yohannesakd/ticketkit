// Cleanup finds the ticket workspaces whose work is done, from the workspace and
// worktree state alone: the close preview's archive dry run and branch status.
// It only reads. The CLI closes the ready workspaces one at a time through close.

import path from 'node:path';
import { SAFE_STATUSES, previewClose } from './close-workspace.mjs';

const PREVIEW_CONCURRENCY = 3;

function branchReason(branch) {
  const name = [branch.repo, branch.branch].filter(Boolean).join(' ') || 'workspace';
  if (branch.status === 'unmerged') return `${name}: ${branch.commits} unmerged commit(s)${branch.pr ? `, PR #${branch.pr.number} open` : ''}`;
  if (branch.status === 'changed-after-merge') return `${name}: ${branch.commits ?? 'some'} commit(s) after PR #${branch.pr.number} merged`;
  return `${name}: ${branch.error || branch.status}`;
}

// Ready needs merged work. A workspace whose branches have no commits beyond the
// base, such as one just provisioned, is not done; close it with close if it was dropped.
export function cleanupVerdict(preview) {
  const reasons = [...preview.blockers, ...preview.branches.filter((branch) => !SAFE_STATUSES.has(branch.status)).map(branchReason)];
  if (reasons.length) return { verdict: 'blocked', reasons };
  if (!preview.branches.some((branch) => branch.status === 'merged')) {
    return { verdict: 'no-work', reasons: ['No branch has merged work; close it with close if the work was dropped'] };
  }
  return { verdict: 'ready', reasons: [] };
}

// Inside a ticket folder, cleanup covers only that ticket; elsewhere, every ticket.
export function ticketsForFolder(tickets, folder) {
  const inside = tickets.filter((ticket) => {
    const relative = ticket.root ? path.relative(ticket.root, folder) : '..';
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  });
  return inside.length ? inside : tickets;
}

async function mapLimited(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  }));
  return results;
}

// tickets are full `show` records. A failed preview is blocked, never ready.
export async function reviewWorkspaces({ tickets, workspace, preview = previewClose }) {
  const rows = await mapLimited(tickets, PREVIEW_CONCURRENCY, async (ticket) => {
    const base = { ticket: ticket.id, root: ticket.root };
    try {
      const result = await preview({ ticket, workspace });
      return { ...base, ...cleanupVerdict(result), servicesToStop: result.servicesToStop, branches: result.branches };
    } catch (error) {
      return { ...base, verdict: 'blocked', reasons: [error.message], servicesToStop: false, branches: [] };
    }
  });
  return { schemaVersion: '1', workspaces: rows };
}

// Closes the ready workspaces one at a time. close repeats its own preview and refuses
// unmerged work, so a workspace that changed after the review stays. A failure does
// not stop the rest. Returns true when any close failed.
export async function closeReady(review, close) {
  for (const row of review.workspaces.filter((item) => item.verdict === 'ready')) {
    try {
      const closed = await close(row.ticket);
      row.closed = { archivePath: closed?.archivePath ?? null };
    } catch (error) {
      row.closeError = { code: error.code || 'close-failed', message: error.message };
    }
  }
  return review.workspaces.some((row) => row.closeError);
}
