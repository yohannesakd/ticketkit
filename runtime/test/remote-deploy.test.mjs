import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { RuntimeError } from '../src/common.mjs';
import {
  DeployJobs,
  DeploymentStore,
  apiServiceName,
  frontendServiceName,
  githubRepository,
  planDeployment,
  runDeployment,
  runUndeploy,
  serviceUrlFromLog,
} from '../src/remote-deploy.mjs';

const SUFFIX = '-abcdefghij-uk.a.run.app';
const API_SERVICE = apiServiceName('yohannes/demo-520-be');
const FE_SERVICE = frontendServiceName('yohannes/demo-520-fe');
const API_URL = `https://${API_SERVICE}${SUFFIX}`;
const FE_URL = `https://${FE_SERVICE}${SUFFIX}`;
const HEAD = { backend: 'b'.repeat(40), frontend: 'f'.repeat(40) };

const ticket = {
  id: 'DEMO-520',
  backendRoot: '/work/DEMO-520/backend',
  frontendRoot: '/work/DEMO-520/frontend',
  metadata: {
    remote: 'origin',
    repos: [
      { name: 'frontend', branch: 'yohannes/demo-520-fe' },
      { name: 'backend', branch: 'yohannes/demo-520-be' },
    ],
  },
};

async function tempStore() {
  return new DeploymentStore(await fs.mkdtemp(path.join(os.tmpdir(), 'aceticket-deploy-')));
}

function fakeGit({ remoteHeads = HEAD, dirty = '' } = {}) {
  return async (cwd, args) => {
    const repo = cwd.endsWith('backend') ? 'backend' : 'frontend';
    if (args[0] === 'remote') return repo === 'backend' ? 'git@github-ace:example-org/api-service.git' : 'git@github-ace:example-org/web-app.git';
    if (args[0] === 'rev-parse') return HEAD[repo];
    if (args[0] === 'ls-remote') return remoteHeads[repo] ? `${remoteHeads[repo]}\trefs/heads/x` : '';
    if (args[0] === 'status') return dirty;
    throw new Error(`unexpected git ${args.join(' ')}`);
  };
}

// A scripted gh: each dispatch gets a run id; each run completes on its second view.
function fakeGh({ conclusion = 'success', failDispatches = 0, runAppearsAfterFailure = false, frontendUrl = FE_URL } = {}) {
  const calls = [];
  const dispatches = [];
  const views = new Map();
  let nextRun = 100;
  let failuresLeft = failDispatches;
  const gh = async (args) => {
    calls.push(args);
    if (args[0] === 'api' && args[1] === 'user') return 'yohannes-akd\n';
    if (args[0] === 'workflow' && args[1] === 'run') {
      const workflow = args[2];
      const inputs = Object.fromEntries(args.flatMap((arg, index) => (args[index - 1] === '-f' ? [arg.split(/=(.*)/s).slice(0, 2)] : [])));
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        if (runAppearsAfterFailure) dispatches.push({ workflow, inputs, runId: String(nextRun++), createdAt: new Date().toISOString() });
        throw new RuntimeError('gh-command-failed', 'gh workflow run failed', { output: 'HTTP 500' });
      }
      const runId = String(nextRun++);
      dispatches.push({ workflow, inputs, runId });
      return `https://github.com/${args[4]}/actions/runs/${runId}\n`;
    }
    if (args[0] === 'run' && args[1] === 'list') {
      return JSON.stringify(dispatches.filter((item) => item.createdAt).map((item) => ({ databaseId: Number(item.runId), createdAt: item.createdAt })));
    }
    if (args[0] === 'run' && args[1] === 'view') {
      const runId = args[2];
      const dispatch = dispatches.find((item) => item.runId === runId);
      if (args.includes('--log')) {
        const service = dispatch.workflow === 'deploy-custom.yml' ? frontendUrl : API_URL;
        return `deploy\tDeploy to Cloud Run\t2026-10-07 Service URL: ${service.replace(SUFFIX, '-123456789012.us-east4.run.app')}\nDeployed to ${service}\n`;
      }
      if (args.includes('--log-failed')) return 'build\tstep\terror CS1002: ; expected\n';
      const seen = (views.get(runId) || 0) + 1;
      views.set(runId, seen);
      const done = seen >= 2;
      return JSON.stringify({
        status: done ? 'completed' : 'in_progress',
        conclusion: done ? conclusion : null,
        url: `https://github.com/x/actions/runs/${runId}`,
        jobs: [
          { name: 'Prepare', status: 'completed', conclusion: 'success' },
          { name: 'Deployment Summary', status: done ? 'completed' : 'queued', conclusion: done ? 'success' : null },
          { name: 'deploy / Deploy to Cloud Run', status: done ? 'completed' : 'queued', conclusion: done ? conclusion : null },
        ],
      });
    }
    throw new Error(`unexpected gh ${args.join(' ')}`);
  };
  return { gh, calls, dispatches };
}

async function httpGet(url) {
  if (url.endsWith('/api/configuration-settings')) return { status: 200, body: '[{"name":"x","value":"y"}]' };
  return { status: 200, body: `<script>window.__NUXT__={config:{baseURL:"${API_URL}/api/"}}</script>` };
}

const fast = { sleepFn: async () => {}, pollMs: 0, httpGet };

test('service names match the deploy workflows', () => {
  // Fixture names follow the deploy workflows' naming rules.
  assert.equal(API_SERVICE, 'app-api-fb-yohannes-demo-520-be-f40238');
  assert.equal(FE_SERVICE, 'app-site-custom-yohannes-demo-520-fe');
  assert.match(apiServiceName('Feature/Foo_Bar'), /^app-api-fb-feature-foo-bar-[0-9a-f]{6}$/);
  assert.notEqual(apiServiceName('feature/foo_bar'), apiServiceName('feature/foo-bar'));
  assert.equal(frontendServiceName(`x/${'a'.repeat(40)}`), `app-site-custom-x-${'a'.repeat(30)}`);
});

test('reads owner/repository from SSH aliases and HTTPS remotes', () => {
  assert.equal(githubRepository('git@github-ace:example-org/api-service.git'), 'example-org/api-service');
  assert.equal(githubRepository('https://github.com/example-org/web-app.git'), 'example-org/web-app');
  assert.equal(githubRepository('ssh://git@github.com/example-org/api-service'), 'example-org/api-service');
});

test('finds the service URL and ignores services that share its prefix', () => {
  const log = `Service URL: https://${FE_SERVICE}-123456789012.us-east4.run.app\nother https://${FE_SERVICE}-extra-abcdefghij-uk.a.run.app\nDeployed to ${FE_URL}\n`;
  assert.equal(serviceUrlFromLog(log, FE_SERVICE), FE_URL);
  assert.equal(serviceUrlFromLog(`Service URL: https://${FE_SERVICE}-123456789012.us-east4.run.app`, FE_SERVICE), `https://${FE_SERVICE}-123456789012.us-east4.run.app`);
  assert.equal(serviceUrlFromLog('nothing here', FE_SERVICE), null);
});

test('deploys the API, then the frontend against the API URL, and records both', async () => {
  const store = await tempStore();
  const { gh, dispatches } = fakeGh();
  const plan = await planDeployment({ ticket, roles: ['api', 'frontend'], git: fakeGit(), store });
  assert.deepEqual(plan.targets.map((target) => target.commit), [HEAD.backend, HEAD.frontend]);
  const result = await runDeployment({ plan, ticketId: ticket.id, gh, store, ...fast });

  assert.deepEqual(dispatches.map((item) => item.workflow), ['deploy-feature-branch.yml', 'deploy-custom.yml']);
  assert.deepEqual(dispatches[0].inputs, { branch: 'yohannes/demo-520-be' });
  assert.deepEqual(dispatches[1].inputs, { branch: 'yohannes/demo-520-fe', 'api-base-url': `${API_URL}/api/` });
  assert.equal(result.roles.api.url, API_URL);
  assert.equal(result.roles.frontend.url, FE_URL);
  assert.equal(result.roles.frontend.check.pairedApi, true);
  const recorded = await store.read(ticket.id);
  assert.equal(recorded.roles.api.status, 'deployed');
  assert.equal(recorded.roles.frontend.status, 'deployed');
  assert.equal(recorded.history.length, 2);
});

test('a failed API run stops before the frontend and records the failure', async () => {
  const store = await tempStore();
  const { gh, dispatches } = fakeGh({ conclusion: 'failure' });
  const plan = await planDeployment({ ticket, roles: ['api', 'frontend'], git: fakeGit(), store });
  await assert.rejects(runDeployment({ plan, ticketId: ticket.id, gh, store, ...fast }), (error) => {
    assert.equal(error.code, 'deploy-run-failed');
    assert.match(error.details.logTail, /CS1002/);
    return true;
  });
  assert.equal(dispatches.length, 1);
  assert.equal((await store.read(ticket.id)).roles.api.status, 'failed');
});

test('a failed dispatch is retried once only when no run appeared', async () => {
  const store = await tempStore();
  const lost = fakeGh({ failDispatches: 1 });
  const plan = await planDeployment({ ticket, roles: ['api'], git: fakeGit(), store });
  await runDeployment({ plan, ticketId: ticket.id, gh: lost.gh, store, ...fast });
  assert.equal(lost.dispatches.length, 1);
  assert.equal(lost.calls.filter((args) => args[0] === 'workflow').length, 2);

  const created = fakeGh({ failDispatches: 1, runAppearsAfterFailure: true });
  await runDeployment({ plan, ticketId: ticket.id, gh: created.gh, store: await tempStore(), ...fast });
  assert.equal(created.calls.filter((args) => args[0] === 'workflow').length, 1);
});

test('refuses commits that are not pushed unless allowed', async () => {
  const store = await tempStore();
  const git = fakeGit({ remoteHeads: { backend: 'c'.repeat(40), frontend: HEAD.frontend } });
  await assert.rejects(planDeployment({ ticket, roles: ['api'], git, store }), { code: 'branch-not-pushed' });
  const plan = await planDeployment({ ticket, roles: ['api'], git, store, allowUnpushed: true });
  assert.equal(plan.targets[0].commit, 'c'.repeat(40));
  assert.ok(plan.warnings.some((warning) => warning.includes('remote commit is deployed')));
  await assert.rejects(planDeployment({ ticket, roles: ['api'], git: fakeGit({ remoteHeads: { backend: null } }), store }), { code: 'branch-not-pushed' });
});

test('a frontend-only deploy uses the recorded API URL or --api-url', async () => {
  const store = await tempStore();
  await assert.rejects(planDeployment({ ticket, roles: ['frontend'], git: fakeGit(), store }), { code: 'api-url-required' });
  await store.update(ticket.id, 'api', { status: 'deployed', url: API_URL, service: API_SERVICE });
  assert.equal((await planDeployment({ ticket, roles: ['frontend'], git: fakeGit(), store })).apiUrl, API_URL);
  assert.equal((await planDeployment({ ticket, roles: ['frontend'], git: fakeGit(), store, apiUrl: 'https://other.example' })).apiUrl, 'https://other.example');
});

test('linking email URLs predicts the frontend URL when the Cloud Run suffix is known', async () => {
  const store = await tempStore();
  await store.update('OTHER-1', 'api', { status: 'deployed', url: `https://app-api-fb-other-abc123${SUFFIX}`, service: 'app-api-fb-other-abc123' });
  const { gh, dispatches } = fakeGh();
  const plan = await planDeployment({ ticket, roles: ['api', 'frontend'], git: fakeGit(), store, linkEmailUrls: true });
  await runDeployment({ plan, ticketId: ticket.id, gh, store, ...fast });
  assert.equal(dispatches.length, 2);
  assert.equal(dispatches[0].inputs['environment-base-url'], FE_URL);
});

test('linking email URLs redeploys the API when the frontend URL was not known', async () => {
  const store = await tempStore();
  const { gh, dispatches } = fakeGh();
  const plan = await planDeployment({ ticket, roles: ['api', 'frontend'], git: fakeGit(), store, linkEmailUrls: true });
  await runDeployment({ plan, ticketId: ticket.id, gh, store, ...fast });
  assert.deepEqual(dispatches.map((item) => item.workflow), ['deploy-feature-branch.yml', 'deploy-custom.yml', 'deploy-feature-branch.yml']);
  assert.equal(dispatches[0].inputs['environment-base-url'], undefined);
  assert.equal(dispatches[2].inputs['environment-base-url'], FE_URL);
  assert.equal((await store.read(ticket.id)).roles.api.emailBaseUrl, FE_URL);
});

test('undeploy deletes the frontend service and reports the API as not supported', async () => {
  const store = await tempStore();
  await store.update(ticket.id, 'api', { status: 'deployed', url: API_URL, service: API_SERVICE, repository: 'example-org/api-service' });
  await store.update(ticket.id, 'frontend', { status: 'deployed', url: FE_URL, service: FE_SERVICE, repository: 'example-org/web-app' });
  const { gh, dispatches } = fakeGh();
  const result = await runUndeploy({ ticketId: ticket.id, roles: ['api', 'frontend'], gh, store, sleepFn: async () => {}, pollMs: 0 });
  assert.equal(result.roles.api.status, 'not-supported');
  assert.equal(result.roles.frontend.status, 'removed');
  assert.deepEqual(dispatches.map((item) => [item.workflow, item.inputs]), [['cleanup-custom.yml', { 'service-name': FE_SERVICE }]]);
  assert.equal((await store.read(ticket.id)).roles.frontend.status, 'removed');
});

test('a running deploy blocks another until its run completes', async () => {
  const store = await tempStore();
  let runStatus = 'in_progress';
  const gh = async (args) => {
    assert.deepEqual(args.slice(0, 3), ['run', 'view', '555']);
    return JSON.stringify({ status: runStatus });
  };
  await store.update(ticket.id, 'api', { status: 'deploying', runId: '555', runUrl: 'https://github.com/x/actions/runs/555', repository: 'example-org/api-service' });
  await assert.rejects(planDeployment({ ticket, roles: ['api'], git: fakeGit(), gh, store }), { code: 'deploy-in-progress' });
  await planDeployment({ ticket, roles: ['frontend'], git: fakeGit(), gh, store, apiUrl: API_URL });
  runStatus = 'completed';
  await planDeployment({ ticket, roles: ['api'], git: fakeGit(), gh, store });

  await store.update(ticket.id, 'api', { status: 'deploying', runId: null });
  await assert.rejects(planDeployment({ ticket, roles: ['api'], git: fakeGit(), gh, store }), { code: 'deploy-in-progress' });
  await planDeployment({ ticket, roles: ['api'], git: fakeGit(), gh, store, now: () => Date.now() + 3 * 60_000 });
});

test('a failed dispatch is recorded as failed, not left deploying', async () => {
  const store = await tempStore();
  const plan = await planDeployment({ ticket, roles: ['api'], git: fakeGit(), store });
  const gh = async (args) => {
    if (args[0] === 'api') return 'yohannes-akd';
    if (args[0] === 'run') return '[]';
    throw new RuntimeError('gh-command-failed', 'gh workflow run failed', { output: 'HTTP 401' });
  };
  await assert.rejects(runDeployment({ plan, ticketId: ticket.id, gh, store, ...fast }), { code: 'gh-command-failed' });
  const entry = (await store.read(ticket.id)).roles.api;
  assert.equal(entry.status, 'failed');
  assert.match(entry.error, /dispatch failed/);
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
