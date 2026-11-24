import fs from 'node:fs/promises';
import path from 'node:path';
import { RuntimeError } from './common.mjs';
import { execFileBounded } from './process-utils.mjs';

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 16 * 1024;
const MAX_FILES = 50;
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function trimText(value, maxBytes = MAX_OUTPUT_BYTES) {
  const text = String(value || '').trim();
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  const buffer = Buffer.from(text, 'utf8');
  let end = maxBytes;
  while (end > 0 && (buffer[end] & 0xc0) === 0x80) end -= 1;
  return `${buffer.subarray(0, end).toString('utf8')}…`;
}

function listLines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_FILES);
}

function safeGitRef(value, label) {
  const ref = String(value || '').trim();
  if (!ref || ref.startsWith('-') || ref.includes('..') || ref.includes('@{') || !SAFE_REF.test(ref)) {
    throw new RuntimeError('invalid-git-ref', `${label} is not a safe Git ref`, { label, value: ref || null });
  }
  return ref;
}

function sourceBranch(value) {
  const ref = String(value || '').trim();
  return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref;
}

function publicCommandError(error, operation) {
  return {
    code: error?.code || 'git-command-failed',
    operation,
    message: error?.code === 'ETIMEDOUT'
      ? `Git ${operation} timed out`
      : `Git ${operation} failed`,
    ...(error?.stderr || error?.stdout ? { output: trimText(error.stderr || error.stdout) } : {}),
  };
}

class GitCommandError extends Error {
  constructor(operation, error) {
    super(error?.message || `Git ${operation} failed`);
    this.name = 'GitCommandError';
    this.operation = operation;
    this.cause = error;
  }
}

async function runGit(cwd, args, operation, timeoutMs) {
  try {
    return await execFileBounded('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
  } catch (error) {
    throw new GitCommandError(operation, error);
  }
}

async function gitText(cwd, args, operation, timeoutMs) {
  return (await runGit(cwd, args, operation, timeoutMs)).stdout.trim();
}

function roleResult(repository) {
  return {
    role: repository.role,
    branch: repository.branch,
    root: repository.root,
    status: 'pending',
  };
}

function roleFailure(result, error, fallbackCode = 'sync-staging-failed') {
  if (error instanceof GitCommandError) {
    result.error = publicCommandError(error.cause, error.operation);
  } else if (error instanceof RuntimeError) {
    result.error = { code: error.code || fallbackCode, message: error.message };
    if (error.details?.expected !== undefined) result.error.expected = error.details.expected;
    if (error.details?.actual !== undefined) result.error.actual = error.details.actual;
    if (error.details?.path !== undefined) result.error.path = error.details.path;
    if (error.details?.files?.length) result.files = error.details.files.slice(0, MAX_FILES);
  } else {
    result.error = { code: fallbackCode, message: error?.message || String(error) };
  }
  result.status = result.status === 'conflict' ? 'conflict' : 'failed';
  return result;
}

function ensureRepositoryConfig(config) {
  const remote = safeGitRef(config?.remote || 'origin', 'remote');
  const expected = sourceBranch(config?.workspaceBaseRef);
  const baseRef = safeGitRef(sourceBranch(config?.baseRef || expected), 'base_ref');
  if (baseRef !== expected) {
    throw new RuntimeError(
      'unsupported-sync-source',
      `Sync only accepts the workspace base_ref ${expected}; manifest declares ${baseRef}`,
      { expected, actual: baseRef },
    );
  }
  const repositories = (config?.roles || [])
    .filter((repository) => repository?.root)
    .map((repository) => ({
      role: repository.role,
      root: path.resolve(repository.root),
      branch: safeGitRef(repository.branch, `${repository.role} branch`),
    }));
  if (!repositories.length) throw new RuntimeError('no-sync-repositories', 'The ticket has no declared frontend or backend Git worktrees to sync');
  return { remote, baseRef, repositories };
}

async function verifyRepository(repository, remote, timeoutMs) {
  const root = path.resolve(repository.root);
  try {
    await fs.access(root);
  } catch (error) {
    throw new RuntimeError('missing-worktree', `${repository.role} worktree is missing: ${root}`, { path: root });
  }

  const topLevel = path.resolve(await gitText(root, ['rev-parse', '--show-toplevel'], 'verify repository', timeoutMs));
  const [realRoot, realTopLevel] = await Promise.all([fs.realpath(root), fs.realpath(topLevel)]);
  if (realTopLevel !== realRoot) {
    throw new RuntimeError('wrong-worktree', `${repository.role} path is not the declared Git worktree`, { expected: realRoot, actual: realTopLevel });
  }
  const currentBranch = await gitText(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], 'read current branch', timeoutMs);
  if (currentBranch !== repository.branch) {
    throw new RuntimeError(
      'branch-mismatch',
      `${repository.role} is on ${currentBranch || 'a detached HEAD'}, expected ${repository.branch}`,
      { expected: repository.branch, actual: currentBranch || null },
    );
  }
  const dirty = await gitText(root, ['status', '--porcelain=v1', '--untracked-files=all'], 'check worktree', timeoutMs);
  if (dirty) {
    throw new RuntimeError(
      'dirty-worktree',
      `${repository.role} worktree has uncommitted changes; sync stopped before merge`,
      { files: listLines(dirty) },
    );
  }
  await gitText(root, ['remote', 'get-url', remote], 'verify remote', timeoutMs);
  return { currentBranch, head: await gitText(root, ['rev-parse', '--verify', 'HEAD'], 'read HEAD', timeoutMs) };
}

function syncSummary({ ticket, remote, baseRef, roles, status }) {
  return {
    schemaVersion: '1',
    ticket,
    remote,
    baseRef,
    status,
    roles: roles.map((role) => ({
      role: role.role,
      branch: role.branch,
      status: role.status,
      ...(role.root ? { root: role.root } : {}),
      ...(role.fetchedCommit ? { fetchedCommit: role.fetchedCommit } : {}),
      ...(role.commit ? { commit: role.commit } : {}),
      ...(role.files?.length ? { files: role.files.slice(0, MAX_FILES) } : {}),
      ...(role.conflictFiles?.length ? { conflictFiles: role.conflictFiles.slice(0, MAX_FILES) } : {}),
      ...(role.error ? { error: role.error } : {}),
      ...(role.output ? { output: role.output } : {}),
    })),
  };
}

export function buildGitSyncConfig(ticket, workspaceBaseRef) {
  const metadata = ticket?.metadata || {};
  const entries = Array.isArray(metadata.repos) ? metadata.repos : [];
  const entryFor = (name) => entries.find((entry) => entry?.name === name);
  return {
    remote: metadata.remote || 'origin',
    baseRef: ticket?.baseRef || metadata.base_ref || workspaceBaseRef,
    workspaceBaseRef,
    roles: [
      { role: 'api', root: ticket?.repoRoots?.backend || null, branch: entryFor('backend')?.branch || null },
      { role: 'frontend', root: ticket?.repoRoots?.frontend || null, branch: entryFor('frontend')?.branch || null },
    ],
  };
}

export async function syncTicketRepositories({ ticket, config, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const normalized = ensureRepositoryConfig(config);
  const results = normalized.repositories.map(roleResult);
  const remoteRef = `refs/remotes/${normalized.remote}/${normalized.baseRef}`;
  const sync = () => syncSummary({
    ticket,
    remote: normalized.remote,
    baseRef: normalized.baseRef,
    roles: results,
    status: results.some((role) => role.status === 'conflict') ? 'conflict' : 'failed',
  });

  for (const result of results) {
    const repository = normalized.repositories.find((item) => item.role === result.role);
    try {
      result.verification = await verifyRepository(repository, normalized.remote, timeoutMs);
      result.status = 'verified';
    } catch (error) {
      roleFailure(result, error);
      for (const skipped of results.filter((item) => item.status === 'pending')) {
        skipped.status = 'skipped';
        skipped.error = { code: 'sync-preflight-failed', message: `Skipped because ${result.role} preflight failed` };
      }
      throw new RuntimeError('sync-staging-failed', `Staging sync stopped during ${result.role} preflight`, { sync: sync() });
    }
  }

  for (const result of results) {
    const repository = normalized.repositories.find((item) => item.role === result.role);
    try {
      await runGit(repository.root, ['fetch', '--no-tags', normalized.remote, `${normalized.baseRef}:${remoteRef}`], 'fetch staging', timeoutMs);
      result.fetchedCommit = await gitText(repository.root, ['rev-parse', '--verify', `${remoteRef}^{commit}`], 'read fetched staging commit', timeoutMs);
      result.status = 'fetched';
    } catch (error) {
      roleFailure(result, error);
      for (const skipped of results.filter((item) => item.status === 'verified')) {
        skipped.status = 'skipped';
        skipped.error = { code: 'sync-fetch-failed', message: `Skipped because ${result.role} fetch failed` };
      }
      throw new RuntimeError('sync-staging-failed', `Staging fetch failed for ${result.role}`, { sync: sync() });
    }
  }

  for (const result of results) {
    const repository = normalized.repositories.find((item) => item.role === result.role);
    try {
      await verifyRepository(repository, normalized.remote, timeoutMs);
      const before = await gitText(repository.root, ['rev-parse', '--verify', 'HEAD'], 'read pre-merge HEAD', timeoutMs);
      try {
        await runGit(repository.root, ['merge', '--no-edit', remoteRef], 'merge staging', timeoutMs);
      } catch (error) {
        const conflictFiles = listLines(await gitText(repository.root, ['diff', '--name-only', '--diff-filter=U'], 'list merge conflicts', timeoutMs).catch(() => ''));
        if (conflictFiles.length) {
          result.status = 'conflict';
          result.conflictFiles = conflictFiles;
          result.error = {
            code: 'merge-conflict',
            message: `${result.role} has merge conflicts; resolve them in the worktree before retrying`,
          };
          result.output = trimText(error.cause?.stderr || error.cause?.stdout);
          for (const skipped of results.filter((item) => item.status === 'fetched')) {
            skipped.status = 'skipped';
            skipped.error = { code: 'sync-merge-stopped', message: `Skipped because ${result.role} has merge conflicts` };
          }
          throw new RuntimeError('sync-staging-conflict', `Staging merge stopped on ${result.role} conflicts`, { sync: sync() });
        }
        roleFailure(result, error);
        for (const skipped of results.filter((item) => item.status === 'fetched')) {
          skipped.status = 'skipped';
          skipped.error = { code: 'sync-merge-stopped', message: `Skipped because ${result.role} merge failed` };
        }
        throw new RuntimeError('sync-staging-failed', `Staging merge failed for ${result.role}`, { sync: sync() });
      }
      result.commit = await gitText(repository.root, ['rev-parse', '--verify', 'HEAD'], 'read post-merge HEAD', timeoutMs);
      result.status = result.commit === before ? 'up-to-date' : 'merged';
    } catch (error) {
      if (error instanceof RuntimeError && ['sync-staging-conflict', 'sync-staging-failed'].includes(error.code)) throw error;
      roleFailure(result, error);
      throw new RuntimeError('sync-staging-failed', `Staging merge preflight failed for ${result.role}`, { sync: sync() });
    }
  }

  const status = results.every((result) => result.status === 'up-to-date') ? 'up-to-date' : 'merged';
  return syncSummary({
    ticket,
    remote: normalized.remote,
    baseRef: normalized.baseRef,
    roles: results,
    status,
  });
}
