// git and gh commands with bounded output and RuntimeError failures. Close uses them to check
// pull requests; deploy modules get them through their context.
import { RuntimeError } from './common.mjs';
import { execFileBounded } from './process-utils.mjs';

const GIT_TIMEOUT_MS = 60_000;
const GH_TIMEOUT_MS = 120_000;
const FAILED_OUTPUT_BYTES = 4 * 1024;

export function githubRepository(remoteUrl) {
  const match = String(remoteUrl || '').trim().match(/^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?[^:/]+[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (!match) throw new RuntimeError('unsupported-remote', `Cannot read a GitHub owner/repository from ${remoteUrl}`, { remoteUrl });
  return `${match[1]}/${match[2]}`;
}

// install.gh_config_dir selects the GitHub account; a GH_CONFIG_DIR in the environment wins.
export function ghEnvironment(configDir, env = process.env) {
  return env.GH_CONFIG_DIR || !configDir ? env : { ...env, GH_CONFIG_DIR: configDir };
}

function commandOutput(error) {
  return String(error?.stderr || error?.stdout || error?.message || '').trim().slice(-FAILED_OUTPUT_BYTES);
}

export function createGh({ configDir = null, env = ghEnvironment(configDir), exec = execFileBounded } = {}) {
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
