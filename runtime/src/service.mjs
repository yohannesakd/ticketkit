import fs from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, ensureDir, managerRoot, runtimeRoot, readJson, randomId, sleep, RuntimeError, LAUNCHD_LABEL } from './common.mjs';
import { execFileBounded, processInspectionAsync } from './process-utils.mjs';
import { requestSocket } from './client.mjs';
import { RuntimeLogger } from './logger.mjs';

const execFileAsync = execFileBounded;
const MARKER = 'TicketkitRuntimeManaged';

function isRuntimeCliCommand(command, cliPath) {
  return String(command || '').includes(cliPath);
}

function xml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function plistPath() {
  return path.join(process.env.HOME || process.env.USERPROFILE || '', 'Library', 'LaunchAgents', `${LAUNCHD_LABEL}.plist`);
}

export function plistContents({ cliPath, stateDir, repoRoot = managerRoot(), pathValue = process.env.PATH || '' }) {
  const stdout = path.join(stateDir, 'logs', 'daemon.stdout.log');
  const stderr = path.join(stateDir, 'logs', 'daemon.stderr.log');
  const args = [process.execPath, cliPath, 'daemon', '--state-dir', stateDir, '--repo-root', repoRoot];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(LAUNCHD_LABEL)}</string>
  <key>${MARKER}</key><true/>
  <key>ProgramArguments</key>
  <array>${args.map((arg) => `<string>${xml(arg)}</string>`).join('')}</array>
  <key>WorkingDirectory</key><string>${xml(runtimeRoot())}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${xml(pathValue)}</string><key>ACELAB_RUNTIME_REPO_ROOT</key><string>${xml(repoRoot)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>${xml(stdout)}</string>
  <key>StandardErrorPath</key><string>${xml(stderr)}</string>
</dict>
</plist>
`;
}

async function launchctl(args) {
  try {
    const result = await execFileAsync('/bin/launchctl', args, { timeout: 10_000, maxBuffer: 64 * 1024 });
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: error.message, stdout: error.stdout, stderr: error.stderr };
  }
}

async function performInstallService({ cliPath, stateDir, repoRoot = managerRoot(), load = true } = {}) {
  if (process.platform !== 'darwin') return { installed: false, loaded: false, path: null, detail: 'macOS launchd is only available on macOS' };
  const file = plistPath();
  await ensureDir(path.dirname(file));
  await ensureDir(path.join(stateDir, 'logs'));
  let existing = null;
  try { existing = await fs.readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existing && (!existing.includes(`<key>Label</key><string>${LAUNCHD_LABEL}</string>`) || !existing.includes(`<key>${MARKER}</key>`))) {
    throw new Error(`Refusing to replace unrelated launchd plist ${file}`);
  }
  const uid = String(process.getuid?.() || '');
  const loadedBefore = await launchctl(['print', `gui/${uid}/${LAUNCHD_LABEL}`]);
  if (loadedBefore.ok && !existing) throw new RuntimeError('service-ownership-uncertain', 'An existing launchd job has no managed plist; refusing to replace it');
  if (loadedBefore.ok && existing && !existing.includes(`<string>${xml(stateDir)}</string>`)) {
    throw new Error(`Refusing to replace the loaded Acelab runtime with another state directory: ${file}`);
  }
  const plist = plistContents({ cliPath, stateDir, repoRoot, pathValue: process.env.PATH || '' });
  if (loadedBefore.ok && !load && existing !== plist) throw new RuntimeError('service-loaded', 'Refusing to rewrite a loaded service without applying its configuration');
  // Reinstalling the same launchd configuration must still reload the daemon:
  // the CLI path points at mutable source, so an unchanged plist can otherwise
  // keep an older manager process alive after a code update. `--no-load` keeps
  // the existing job untouched because it explicitly asks not to apply it.
  if (loadedBefore.ok && existing === plist && !load) {
    return {installed:true, loaded:true, path:file, label:LAUNCHD_LABEL, reused:true};
  }
  if (loadedBefore.ok) {
    const result = await launchctl(['bootout', `gui/${uid}/${LAUNCHD_LABEL}`]);
    if (!result.ok) throw new RuntimeError('service-stop-failed', result.error, { operation: 'bootout', stdout: result.stdout, stderr: result.stderr });
  }
  await atomicWrite(file, plist, 0o600);
  let loaded = false;
  let launchctlResult = null;
  if (load) {
    // Transfer a CLI-started daemon to launchd while its detached servers live on.
    const daemon = await readJson(path.join(stateDir, 'daemon.json'));
    const daemonInspection = daemon ? await processInspectionAsync(daemon.pid) : null;
    if (daemonInspection?.state === 'indeterminate') {
      throw new RuntimeError('daemon-ownership-uncertain', 'Could not verify whether the CLI-started daemon is alive; refusing to transfer ownership', {
        stateDir,
        pid: Number(daemon.pid),
        inspection: daemonInspection.error || null,
      });
    }
    if (daemon && daemonInspection?.state === 'running') {
      let reply;
      try {
        reply = await requestSocket(daemon.socketPath, {command:'ping'}, 2000);
      } catch (error) {
        if (!(error instanceof RuntimeError) || !['daemon-unavailable', 'daemon-timeout'].includes(error.code)) throw error;
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          const inspection = await processInspectionAsync(daemon.pid);
          if (inspection.state === 'indeterminate') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot determine whether the CLI-started daemon stopped', { stateDir, pid: Number(daemon.pid), inspection: inspection.error || null });
          if (inspection.state === 'stopped') break;
          await sleep(100);
        }
        const inspection = await processInspectionAsync(daemon.pid);
        if (inspection.state === 'indeterminate') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot determine whether the CLI-started daemon stopped', { stateDir, pid: Number(daemon.pid), inspection: inspection.error || null });
        if (inspection.state === 'running') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot transfer an unverified daemon to launchd');
        reply = null;
      }
      if (reply) {
        const inspection = await processInspectionAsync(daemon.pid);
        if (inspection.state !== 'running') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot verify the CLI-started daemon before transferring ownership', { stateDir, pid: Number(daemon.pid), inspection: inspection.error || null });
        const info = inspection.info;
        if (reply.result?.identity !== daemon.identity || !isRuntimeCliCommand(info?.command, cliPath)) throw new RuntimeError('daemon-ownership-uncertain', 'Cannot transfer an unverified daemon to launchd');
        process.kill(daemon.pid, 'SIGTERM');
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          const stoppedInspection = await processInspectionAsync(daemon.pid);
          if (stoppedInspection.state === 'indeterminate') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot determine whether the CLI-started daemon stopped', { stateDir, pid: Number(daemon.pid), inspection: stoppedInspection.error || null });
          if (stoppedInspection.state === 'stopped') break;
          await sleep(100);
        }
        const stoppedInspection = await processInspectionAsync(daemon.pid);
        if (stoppedInspection.state === 'indeterminate') throw new RuntimeError('daemon-ownership-uncertain', 'Cannot determine whether the CLI-started daemon stopped', { stateDir, pid: Number(daemon.pid), inspection: stoppedInspection.error || null });
        if (stoppedInspection.state === 'running') throw new RuntimeError('daemon-stop-timeout', 'Daemon did not stop for service installation');
      }
    }
    launchctlResult = await launchctl(['bootstrap', `gui/${uid}`, file]);
    loaded = launchctlResult.ok;
    if (loaded) {
      const deadline = Date.now() + 15000;
      let responding = false;
      while (Date.now() < deadline) {
        try { responding = (await requestSocket(path.join(stateDir,'daemon.sock'), {command:'ping'}, 1000)).ok; } catch {}
        if (responding) break;
        await sleep(200);
      }
      if (!responding) throw new RuntimeError('service-not-ready', 'launchd loaded the job but the daemon did not respond; inspect its logs', {stateDir});
    }
  }
  return { installed: true, loaded, path: file, label: LAUNCHD_LABEL, launchctl: launchctlResult };
}

function serviceResultDetails(result) {
  return {
    installed: result?.installed ?? false,
    loaded: result?.loaded ?? false,
    path: result?.path || null,
    label: result?.label || LAUNCHD_LABEL,
    reused: result?.reused || false,
    detail: result?.detail || null,
    launchctl: result?.launchctl ? {
      ok: result.launchctl.ok,
      error: result.launchctl.error || null,
      stdout: result.launchctl.stdout || null,
      stderr: result.launchctl.stderr || null,
    } : null,
  };
}

export { LAUNCHD_LABEL };

export async function installService(options = {}) {
  const { cliPath, stateDir, repoRoot = managerRoot(), load = true, requestId: suppliedRequestId = null } = options;
  const logger = stateDir ? new RuntimeLogger(stateDir, { component: 'service' }) : null;
  const requestId = suppliedRequestId || randomId('service');
  await logger?.info('service.install.requested', { requestId, cliPath, stateDir, repoRoot, load });
  try {
    const result = await performInstallService(options);
    await logger?.info('service.install.succeeded', { requestId, ...serviceResultDetails(result) });
    return result;
  } catch (error) {
    await logger?.error('service.install.failed', error, { requestId, cliPath, stateDir, repoRoot, load });
    throw error;
  }
}
