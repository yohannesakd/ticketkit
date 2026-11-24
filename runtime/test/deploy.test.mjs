import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { RuntimeError } from '../src/common.mjs';
import { DeployJobs, loadDeployer } from '../src/deploy.mjs';
import { createGh, ghEnvironment, githubRepository } from '../src/github.mjs';
import { writeWorkspace } from './workspace-fixture.mjs';

const execFileAsync = promisify(execFile);
const cli = path.resolve('bin/ticketkit');
const fixtureModule = path.resolve('fixtures/deploy-module.mjs');

async function deployWorkspace(deploy) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-deploy-')));
  const folder = path.join(root, 'FIXTURE');
  await fs.mkdir(path.join(folder, 'frontend'), { recursive: true });
  await fs.writeFile(path.join(folder, '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'FIXTURE', title: 'Fixture', folder, repos: [{ name: 'frontend', target: 'frontend' }] }));
  const workspace = writeWorkspace(root, { deploy });
  return { root, workspace, stateDir: path.join(root, 'state') };
}

async function runCli(fixture, args) {
  try {
    const { stdout } = await execFileAsync(process.execPath, [cli, ...args, '--state-dir', fixture.stateDir, '--config', fixture.workspace.configFile, '--json'], { env: { ...process.env, TICKETKIT_CONFIG: '' } });
    return { exitCode: 0, value: JSON.parse(stdout) };
  } catch (error) {
    return { exitCode: error.code, value: JSON.parse(error.stdout) };
  }
}

test('reads owner/repository from SSH aliases and HTTPS remotes', () => {
  assert.equal(githubRepository('git@github-ace:example-org/api-service.git'), 'example-org/api-service');
  assert.equal(githubRepository('https://github.com/example-org/web-app.git'), 'example-org/web-app');
  assert.equal(githubRepository('ssh://git@github.com/example-org/api-service'), 'example-org/api-service');
});

test('gh uses install.gh_config_dir unless the environment sets GH_CONFIG_DIR', async () => {
  const seen = [];
  const exec = async (file, args, options) => { seen.push(options.env.GH_CONFIG_DIR); return { stdout: 'ok' }; };
  await createGh({ configDir: '/config/gh-work', env: ghEnvironment('/config/gh-work', { PATH: '/bin' }), exec })(['api', 'user']);
  await createGh({ env: ghEnvironment('/config/gh-work', { GH_CONFIG_DIR: '/env/gh' }), exec })(['api', 'user']);
  await createGh({ env: ghEnvironment(null, {}), exec })(['api', 'user']);
  assert.deepEqual(seen, ['/config/gh-work', '/env/gh', undefined]);
});

test('deploy commands are refused when the config names no deploy module', async () => {
  const fixture = await deployWorkspace(null);
  for (const args of [['deploy', 'FIXTURE', '--yes'], ['deployments'], ['undeploy', 'FIXTURE', '--yes']]) {
    const { exitCode, value } = await runCli(fixture, args);
    assert.notEqual(exitCode, 0);
    assert.equal(value.error.code, 'deploy-not-configured', args[0]);
  }
});

test('the CLI plans, runs, and records a deploy through the configured module', async () => {
  const fixture = await deployWorkspace({ module: fixtureModule });
  const unconfirmed = await runCli(fixture, ['deploy', 'FIXTURE', '--note', 'first']);
  assert.equal(unconfirmed.value.error.code, 'confirmation-required');
  assert.equal(unconfirmed.value.error.details.plan.note, 'first');

  const deployed = await runCli(fixture, ['deploy', 'FIXTURE', '--note', 'first', '--yes']);
  assert.equal(deployed.exitCode, 0);
  assert.equal(deployed.value.roles.web.status, 'deployed');
  const listed = await runCli(fixture, ['deployments', 'FIXTURE', '--no-live']);
  assert.equal(listed.value.tickets[0].roles.web.note, 'first');

  // A DeployError keeps its code; an option the module does not declare is refused.
  assert.equal((await runCli(fixture, ['deploy', 'FIXTURE', '--only', 'api', '--yes'])).value.error.code, 'invalid-role');
  assert.equal((await runCli(fixture, ['deploy', 'FIXTURE', '--db-name', 'x', '--yes'])).value.error.code, 'unknown-option');
});

test('a deploy module that cannot load or lacks the interface is reported, not run', async () => {
  const fixture = await deployWorkspace(null);
  const load = (file) => loadDeployer({ ...fixture.workspace, deployModule: file }, fixture.stateDir);
  await assert.rejects(load(path.join(fixture.root, 'missing.mjs')), { code: 'deploy-module-failed' });
  const partial = path.join(fixture.root, 'partial.mjs');
  await fs.writeFile(partial, "export function createDeployer() { return { label: 'Partial', removableRoles: [], plan() {} }; }\n");
  await assert.rejects(load(partial), (error) => {
    assert.ok(error instanceof RuntimeError);
    assert.equal(error.code, 'deploy-module-invalid');
    assert.deepEqual(error.details.missing, ['normalizeRoles', 'confirmation', 'run', 'undeploy', 'describe']);
    return true;
  });
});

test('dashboard jobs run the CLI detached, one per ticket, and report its error', async () => {
  const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aceticket-jobs-'));
  const spawned = [];
  const spawnFn = (file, args, options) => {
    const child = new EventEmitter();
    child.pid = 4242;
    child.unref = () => {};
    spawned.push({ file, args, options, child });
    return child;
  };
  const jobs = new DeployJobs({ stateDir, configFile: '/repo/ticketkit.json', cliPath: '/cli/aceticket', spawnFn });
  const job = jobs.start('DEMO-520', 'deploy', ['--only', 'api']);
  assert.deepEqual(spawned[0].args, ['/cli/aceticket', 'deploy', 'DEMO-520', '--only', 'api', '--yes', '--json', '--state-dir', stateDir, '--config', '/repo/ticketkit.json']);
  assert.equal(spawned[0].options.detached, true);
  assert.throws(() => jobs.start('DEMO-520', 'undeploy'), { code: 'deploy-in-progress' });

  await fs.appendFile(job.logFile, '{"schemaVersion":"1","error":{"code":"deploy-run-failed","message":"api deploy run failure","details":{"runUrl":"https://github.com/x/actions/runs/9"}}}\n');
  spawned[0].child.emit('exit', 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(jobs.current('DEMO-520').running, false);
  assert.deepEqual(jobs.current('DEMO-520').error, { code: 'deploy-run-failed', message: 'api deploy run failure', runUrl: 'https://github.com/x/actions/runs/9' });
  jobs.start('DEMO-520', 'undeploy', ['--only', 'frontend']);
  assert.equal(spawned.length, 2);
});
