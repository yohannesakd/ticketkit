import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { startUiServer } from '../src/ui-server.mjs';
import { RuntimeManager } from '../src/daemon.mjs';
import { RuntimeError } from '../src/common.mjs';
import { writeWorkspace } from './workspace-fixture.mjs';

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      server,
      port: server.address().port,
      url: `http://127.0.0.1:${server.address().port}`,
    }));
  });
}

async function close(server) {
  if (!server?.listening) return;
  await new Promise((resolve) => server.close(resolve));
}

async function readResponse(response) {
  return { status: response.status, value: await response.json() };
}

test('dashboard serves a compact read model and safe lifecycle boundaries', async () => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-ui-'));
  const workspace = writeWorkspace(path.join(fixtureRoot, 'workspace'));
  const factoryMapFile = path.join(fixtureRoot, 'factory-map.json');
  const fixtureWorktree = path.join(workspace.root, 'FIXTURE');
  const outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-outside-'));
  await fs.mkdir(path.join(fixtureWorktree, 'docs'), { recursive: true });
  await fs.writeFile(path.join(fixtureWorktree, 'ticket.md'), '# Fixture\n');
  const symlinkPath = path.join(fixtureWorktree, 'docs-outside');
  await fs.symlink(outsideRoot, symlinkPath, 'dir');
  const app = await listen((_request, response) => {
    response.writeHead(302, { Location: '/login' });
    response.end();
  });
  const now = new Date().toISOString();
  const ticket = {
    id: 'FIXTURE',
    title: 'Fixture ticket',
    root: '/tmp/ticketkit/FIXTURE',
    worktrees: { api: '/tmp/ticketkit/FIXTURE/backend', frontend: '/tmp/ticketkit/FIXTURE/frontend' },
    ports: { api: app.port, frontend: app.port + 1 },
    urls: { api: app.url, frontend: `http://127.0.0.1:${app.port + 1}` },
    links: {
      source: 'https://tracker.example/issue/FIXTURE',
      ticket: pathToFileURL(path.join(fixtureWorktree, 'ticket.md')).href,
      docs: pathToFileURL(path.join(fixtureWorktree, 'docs')).href,
    },
    readiness: {
      api: { path: '/api/configuration-settings' },
      frontend: { path: '/' },
    },
    roles: {
      api: {
        state: 'ready', desired: 'running', next: 'none', observed: 'running',
        maxRetries: 3, retryCount: 0, observedUrl: app.url,
        probe: { ok: true, detail: 'process-listening' },
        process: { pid: 111, groupId: 111, startedAt: now, cwd: '/tmp/ticketkit/FIXTURE/backend', alive: true },
        log: '/tmp/ticketkit/runtime/api.log',
      },
      frontend: {
        state: 'stopped', desired: 'stopped', next: 'start', observed: 'stopped',
        maxRetries: 3, retryCount: 0, process: null,
        log: '/tmp/ticketkit/runtime/frontend.log',
      },
    },
    unmanaged: [{
      role: 'frontend', pid: 222, groupId: 222, port: app.port + 1,
      addresses: [`127.0.0.1:${app.port + 1}`], cwd: '/tmp/ticketkit/FIXTURE/frontend', startedAt: now,
    }],
    dependencies: { ok: true, postgres: { reachable: true }, mongo: { reachable: true } },
    updatedAt: now,
  };
  const calls = { logBytes: null, adopted: null, stopped: null, opened: null, archived: 0, restored: 0, removed: 0, sync: null };
  const archivedTicket = { ...ticket, archived: true, archivedAt: now };
  const manager = {
    observation: { at: Date.now() - 2_000 },
    services: workspace.services,
    resolveService: (name) => RuntimeManager.prototype.resolveService.call({ services: workspace.services }, name),
    async status() { return { generatedAt: now, dependencies: ticket.dependencies, tickets: [ticket] }; },
    async show() { return { generatedAt: now, ticket }; },
    async logs(_ticket, _role, maxBytes) {
      calls.logBytes = maxBytes;
      return { ticket: 'FIXTURE', role: 'api', content: 'x'.repeat(maxBytes), bytes: maxBytes + 100, truncated: true };
    },
    async startTicket() { return ticket; },
    async stopTicket(_ticket, role, options) { calls.stopped = { role, options }; return ticket; },
    async restartTicket() { return ticket; },
    async syncTicket(_ticket, options) {
      calls.sync = options;
      return {
        ticket: 'FIXTURE', remote: 'origin', baseRef: 'staging', status: 'merged',
        repos: [
          { repo: 'backend', branch: 'ticket/backend', status: 'merged', commit: 'backend-commit' },
          { repo: 'frontend', branch: 'ticket/frontend', status: 'up-to-date', commit: 'frontend-commit' },
        ],
      };
    },
    async adoptTicket(_ticket, options) { calls.adopted = options; return ticket; },
    async archiveTicket() { calls.archived += 1; return archivedTicket; },
    async restoreTicket() { calls.restored += 1; return ticket; },
    async removeTicket() { calls.removed += 1; return ticket; },
    async archived() { return { generatedAt: now, tickets: [archivedTicket] }; },
    async prune(_ticket, options) {
      return {
        schemaVersion: '1', dryRun: !options.confirmed,
        candidates: [{ id: 'OLD', root: '/tmp/ticketkit/OLD', ports: { api: 5100, frontend: 3000 }, reason: 'worktree-missing' }],
        removed: options.confirmed ? [{ id: 'OLD', root: '/tmp/ticketkit/OLD' }] : [],
      };
    },
  };
  const ui = await startUiServer({
    manager,
    stateDir: '/tmp/ticketkit/runtime',
    workspace,
    factoryMapFile,
    preferredPort: 0,
    openPath: async (filePath) => { calls.opened = filePath; },
  });
  try {
    const home = await fetch(`${ui.url}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /ticketkit/);

    const missingMap = await readResponse(await fetch(`${ui.url}/api/factory-map`));
    assert.equal(missingMap.value.error.code, 'factory-map-missing');
    await fs.writeFile(factoryMapFile, JSON.stringify({
      lanes: ['Worker'],
      rows: [{ stage: 'build', tiles: [{ id: 'build', lane: 'Worker', title: 'Build' }] }],
    }));
    const factoryMap = await readResponse(await fetch(`${ui.url}/api/factory-map`));
    assert.equal(factoryMap.status, 200);
    assert.deepEqual(factoryMap.value.map.rows[0].tiles[0], { id: 'build', lane: 0, title: 'Build', note: '' });

    const status = await readResponse(await fetch(`${ui.url}/api/status`));
    assert.equal(status.status, 200);
    assert.equal(status.value.tickets[0].id, 'FIXTURE');
    assert.equal(status.value.tickets[0].roles.api.process.pid, 111);
    assert.equal(status.value.tickets[0].roles.api.process.cwd, '/tmp/ticketkit/FIXTURE/backend');
    assert.equal(status.value.tickets[0].roles.api.process.command, undefined);
    assert.equal(status.value.tickets[0].roles.api.listening, 'yes');
    assert.equal(status.value.observation.state, 'observed');
    assert.equal(status.value.tickets[0].links, undefined);

    const shown = await readResponse(await fetch(`${ui.url}/api/show?ticket=FIXTURE`));
    assert.equal(shown.status, 200);
    assert.deepEqual(shown.value.ticket.links, ticket.links);
    assert.equal(shown.value.ticket.unmanaged[0].pid, 222);
    assert.equal(shown.value.ticket.unmanaged[0].groupId, 222);
    assert.equal(shown.value.ticket.unmanaged[0].cwd, '/tmp/ticketkit/FIXTURE/frontend');

    const opened = await readResponse(await fetch(`${ui.url}/api/open`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: 'FIXTURE', link: 'docs' }),
    }));
    assert.equal(opened.status, 200);
    assert.deepEqual(opened.value, { schemaVersion: '1', opened: true, ticket: 'FIXTURE', link: 'docs' });
    assert.equal(calls.opened, await fs.realpath(path.join(fixtureWorktree, 'docs')));

    ticket.links.docs = pathToFileURL(symlinkPath).href;
    const rejectedSymlink = await readResponse(await fetch(`${ui.url}/api/open`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: 'FIXTURE', link: 'docs' }),
    }));
    assert.equal(rejectedSymlink.status, 404);
    assert.equal(rejectedSymlink.value.error.code, 'link-not-found');

    const logs = await readResponse(await fetch(`${ui.url}/api/logs?ticket=FIXTURE&role=api&bytes=999999`));
    assert.equal(logs.status, 200);
    assert.equal(calls.logBytes, 16 * 1024);
    assert.equal(logs.value.truncated, true);
    assert.equal(logs.value.returnedBytes, 16 * 1024);

    const unknownCheck = await readResponse(await fetch(`${ui.url}/api/check?ticket=FIXTURE&role=nope`));
    assert.equal(unknownCheck.status, 400);
    assert.equal(unknownCheck.value.error.code, 'invalid-role');

    const appCheck = await readResponse(await fetch(`${ui.url}/api/check?ticket=FIXTURE&role=api`));
    assert.equal(appCheck.status, 200);
    assert.equal(appCheck.value.status, 302);
    assert.equal(appCheck.value.ok, true);

    const unsafeStop = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop', ticket: 'FIXTURE', role: 'api' }),
    }));
    assert.equal(unsafeStop.status, 400);
    assert.equal(unsafeStop.value.error.code, 'confirmation-required');
    assert.equal(calls.stopped, null);

    const unsafeSync = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sync', ticket: 'FIXTURE' }),
    }));
    assert.equal(unsafeSync.status, 400);
    assert.equal(unsafeSync.value.error.code, 'confirmation-required');
    assert.equal(calls.sync, null);

    const synced = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sync', ticket: 'FIXTURE', confirmed: true }),
    }));
    assert.equal(synced.status, 200);
    assert.equal(synced.value.sync.status, 'merged');
    assert.deepEqual(synced.value.sync.repos.map((item) => [item.repo, item.status]), [['backend', 'merged'], ['frontend', 'up-to-date']]);
    assert.equal(calls.sync.confirmed, true);

    const unsafeClose = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'close-workspace', ticket: 'FIXTURE' }),
    }));
    assert.equal(unsafeClose.status, 400);
    assert.equal(unsafeClose.value.error.code, 'confirmation-required');

    const unsafeCrossSite = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: 'http://127.0.0.1:1' },
      body: JSON.stringify({ action: 'stop', ticket: 'FIXTURE', role: 'api', confirmed: true }),
    }));
    assert.equal(unsafeCrossSite.status, 400);
    assert.equal(unsafeCrossSite.value.error.code, 'request-content-type-required');
    assert.equal(calls.stopped, null);

    const unsafeOrigin = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:1' },
      body: JSON.stringify({ action: 'stop', ticket: 'FIXTURE', role: 'api', confirmed: true }),
    }));
    assert.equal(unsafeOrigin.status, 400);
    assert.equal(unsafeOrigin.value.error.code, 'request-origin-refused');
    assert.equal(calls.stopped, null);

    const stopped = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop', ticket: 'FIXTURE', role: 'api', confirmed: true }),
    }));
    assert.equal(stopped.status, 200);
    assert.equal(calls.stopped.role, 'api');

    const adopted = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'adopt', ticket: 'FIXTURE', confirmed: true, expectedProcesses: ticket.unmanaged }),
    }));
    assert.equal(adopted.status, 200);
    assert.equal(calls.adopted.expectedProcesses[0].pid, 222);

    const prune = await readResponse(await fetch(`${ui.url}/api/prune`));
    assert.equal(prune.status, 200);
    assert.equal(prune.value.candidates[0].id, 'OLD');

    const archived = await readResponse(await fetch(`${ui.url}/api/archived`));
    assert.equal(archived.status, 200);
    assert.equal(archived.value.tickets[0].archived, true);

    const unsafeArchive = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive', ticket: 'FIXTURE' }),
    }));
    assert.equal(unsafeArchive.status, 400);
    assert.equal(unsafeArchive.value.error.code, 'confirmation-required');
    assert.equal(calls.archived, 0);

    const archiveAction = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive', ticket: 'FIXTURE', confirmed: true }),
    }));
    assert.equal(archiveAction.status, 200);
    assert.equal(archiveAction.value.ticket.archived, true);
    assert.equal(calls.archived, 1);

    const restoreAction = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restore', ticket: 'FIXTURE', confirmed: true }),
    }));
    assert.equal(restoreAction.status, 200);
    assert.equal(calls.restored, 1);

    const removeAction = await readResponse(await fetch(`${ui.url}/api/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove', ticket: 'FIXTURE', confirmed: true }),
    }));
    assert.equal(removeAction.status, 200);
    assert.equal(calls.removed, 1);
  } finally {
    await ui.close();
    await close(app.server);
    await fs.rm(outsideRoot, { recursive: true, force: true });
    await fs.rm(fixtureRoot, { recursive: true, force: true });
  }
});


test('dashboard projects each configured service in order, and reports sync conflicts and deploy module errors', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-ui-services-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const run = ['./serve'];
  await fs.writeFile(path.join(root, 'deploy.mjs'), `
    const fail = (code) => Object.assign(new Error(code), { name: 'DeployError', code });
    export function createDeployer() {
      return {
        label: 'Fixture host', removableRoles: [], options: {},
        normalizeRoles(only) { if (only) throw fail('invalid-role'); return ['site']; },
        plan: async () => { throw fail('site-branch-not-pushed'); },
        describe: async () => ({ tickets: [] }),
        confirmation: () => [], run: async () => ({}), undeploy: async () => ({}),
      };
    }
  `);
  const workspace = writeWorkspace(path.join(root, 'workspace'), {
    repos: [{ name: 'core', source: '.' }, { name: 'site', source: '.' }],
    services: [
      { name: 'db', repo: 'core', run, port: { min: 4000, max: 4999 } },
      { name: 'web', label: 'Website', repo: 'site', after: ['db'], run, port: { min: 3000, max: 3999 } },
      { name: 'worker', repo: 'core', after: ['db'], run, port: { min: 5000, max: 5999 } },
    ],
    deploy: { module: path.join(root, 'deploy.mjs') },
  });
  await fs.mkdir(path.join(workspace.root, 'T1'), { recursive: true });
  await fs.writeFile(path.join(workspace.root, 'T1', '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'T1', repos: [] }));
  const role = (state) => ({ state, desired: state === 'ready' ? 'running' : 'stopped', observed: state === 'ready' ? 'running' : 'stopped', process: null });
  const ticket = {
    id: 'T1',
    ports: { db: 4000, web: 3000 },
    roles: { worker: role('stopped'), web: role('ready'), db: role('ready') },
    unmanaged: [{ role: 'web', pid: 222, port: 3100, movesTo: 3000 }],
  };
  const conflict = { ticket: 'T1', remote: 'origin', baseRef: 'staging', status: 'conflict', repos: [{ repo: 'site', branch: 'ticket/site', status: 'conflict', conflictFiles: ['a.txt'], log: 'raw' }] };
  const manager = {
    services: workspace.services,
    resolveService: (name) => RuntimeManager.prototype.resolveService.call({ services: workspace.services }, name),
    async status() { return { tickets: [ticket] }; },
    async show() { return { ticket }; },
    async syncTicket() { throw new RuntimeError('sync-conflict', 'Merge of origin/staging stopped on site conflicts', { sync: conflict }); },
  };
  const ui = await startUiServer({ manager, stateDir: path.join(root, 'state'), workspace, preferredPort: 0 });
  t.after(() => ui.close());
  const post = async (body) => readResponse(await fetch(`${ui.url}/api/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

  const status = await readResponse(await fetch(`${ui.url}/api/status`));
  const projected = status.value.tickets[0];
  assert.deepEqual(Object.entries(projected.roles).map(([name, value]) => [name, value.label, value.state]), [
    ['db', 'db', 'ready'], ['web', 'Website', 'ready'], ['worker', 'worker', 'stopped'],
  ]);
  assert.equal(projected.ready, false);
  assert.deepEqual(projected.urls, {});
  const shown = await readResponse(await fetch(`${ui.url}/api/show?ticket=T1`));
  assert.equal(shown.value.ticket.unmanaged[0].movesTo, 3000);
  assert.deepEqual(shown.value.ticket.worktrees, {});

  const synced = await post({ action: 'sync', ticket: 'T1', confirmed: true });
  assert.equal(synced.status, 409);
  assert.deepEqual(synced.value.error.details.sync.repos, [{ repo: 'site', branch: 'ticket/site', status: 'conflict', conflictFiles: ['a.txt'] }]);

  const deployed = await post({ action: 'deploy', ticket: 'T1', confirmed: true });
  assert.equal(deployed.status, 409);
  assert.equal(deployed.value.error.code, 'site-branch-not-pushed');
  const wrongRole = await post({ action: 'deploy', ticket: 'T1', role: 'nope', confirmed: true });
  assert.equal(wrongRole.status, 400);
  assert.equal(wrongRole.value.error.code, 'invalid-role');
});

test('dashboard preloads hashed assets and refuses unknown or traversal paths', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-assets-'));
  const ui = await startUiServer({ manager: {}, stateDir: root, workspace: writeWorkspace(root), preferredPort: 0 });
  t.after(async () => { await ui.close(); await fs.rm(root, { recursive: true, force: true }); });
  const home = await fetch(`${ui.url}/`);
  const index = await home.text();
  const policy = "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'";
  assert.equal(home.headers.get('content-security-policy'), policy);
  assert.equal(home.headers.get('cache-control'), 'no-store');
  assert.equal(await (await fetch(`${ui.url}/index.html`)).text(), index);
  const entries = await fs.readdir(new URL('../ui/assets/', import.meta.url));
  assert.ok(entries.some((file) => file.endsWith('.js')));
  assert.ok(entries.some((file) => file.endsWith('.css')));
  assert.ok(entries.some((file) => file.endsWith('.woff2')));
  for (const file of entries) {
    const response = await fetch(`${ui.url}/assets/${file}`);
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('content-security-policy'), policy);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const expectedType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.woff2') ? 'font/woff2' : null;
    if (expectedType) assert.ok(response.headers.get('content-type').startsWith(expectedType), file);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await fs.readFile(new URL(`../ui/assets/${file}`, import.meta.url)));
  }
  for (const route of index.matchAll(/(?:src|href)="(\/assets\/[^" ]+)"/g)) {
    assert.equal((await fetch(`${ui.url}${route[1]}`)).status, 200);
  }
  for (const route of ['/missing', '//index.html', '/assets/missing.js', '/app.js', '/styles.css', '/gallery.html', '/../', '/assets/../index.html', '/assets/%2e%2e/index.html', '/assets/%2E%2e%2Findex.html', '/assets/..\\index.html', '/%00', '/%zz']) {
    const result = await new Promise((resolve, reject) => {
      const request = http.get({ host: '127.0.0.1', port: ui.port, path: route }, (response) => {
        response.resume();
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers }));
      });
      request.on('error', reject);
    });
    assert.equal(result.status, 404, route);
    assert.equal(result.headers['content-security-policy'], policy, route);
    assert.equal(result.headers['x-content-type-options'], 'nosniff', route);
  }
  const health = await fetch(`${ui.url}/api/health`);
  assert.equal(health.headers.get('content-security-policy'), policy);
});

test('dashboard starts and stops the shared dependencies, and stopping needs confirmation', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-db-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const calls = path.join(root, 'container-calls'), up = path.join(root, 'containers-up');
  const containers = path.join(root, 'containers');
  await fs.writeFile(containers, `#!/bin/sh\necho "$@" >> "${calls}"\nif [ "$1" = start ]; then touch "${up}"; else rm -f "${up}"; fi\n`, { mode: 0o755 });
  await fs.writeFile(up, '');
  // A dependency without a container is outside deps start and stop.
  const workspace = writeWorkspace(path.join(root, 'workspace'), {
    install: { container_command: containers },
    dependencies: [
      { name: 'store', label: 'Store', port: 1, container: 'fixture-store' },
      { name: 'cache', port: 2, container: 'fixture-cache' },
      { name: 'queue', port: 3 },
    ],
  });
  const dependencyCheck = async () => {
    const reachable = await fs.access(up).then(() => true, () => false);
    return { ok: reachable, store: { name: 'Store', reachable }, cache: { reachable }, queue: { reachable: true } };
  };
  const manager = await new RuntimeManager({ stateDir: path.join(root, 'state'), workspace, config: { dependencyCheck } }).init();
  const ui = await startUiServer({ manager, workspace, stateDir: manager.stateDir, preferredPort: 0 });
  t.after(() => ui.close());
  const action = async (body) => readResponse(await fetch(`${ui.url}/api/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  const refused = await action({ action: 'dependencies-stop' });
  assert.equal(refused.value.error.code, 'confirmation-required');
  await assert.rejects(fs.readFile(calls), { code: 'ENOENT' });
  const stopped = await action({ action: 'dependencies-stop', confirmed: true });
  assert.equal(stopped.status, 200);
  assert.deepEqual(stopped.value.dependencies, { ok: false, store: { label: 'Store', reachable: false }, cache: { label: 'cache', reachable: false }, queue: { label: 'queue', reachable: true } });
  assert.equal(stopped.value.settled, true);
  const started = await action({ action: 'dependencies-start' });
  assert.equal(started.value.dependencies.ok, true);
  assert.equal(started.value.settled, true);
  assert.equal(await fs.readFile(calls, 'utf8'), 'stop fixture-store fixture-cache\nstart fixture-store fixture-cache\n');
});

test('dashboard status carries the ticket base branch without refs/heads', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-base-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const workspace = writeWorkspace(path.join(root, 'workspace'));
  const folder = path.join(workspace.root, 'T-9');
  await fs.mkdir(path.join(folder, 'backend'), { recursive: true });
  await fs.writeFile(path.join(folder, '.ticket-workspace.json'), JSON.stringify({ ticket_id: 'T-9', folder, base_ref: 'refs/heads/develop', repos: [{ name: 'backend', target: 'backend' }] }));
  const manager = await new RuntimeManager({ stateDir: path.join(root, 'state'), workspace }).init();
  const ui = await startUiServer({ manager, workspace, stateDir: manager.stateDir, preferredPort: 0 });
  t.after(() => ui.close());
  const status = await readResponse(await fetch(`${ui.url}/api/status`));
  assert.equal(status.value.tickets.find((ticket) => ticket.id === 'T-9')?.baseRef, 'develop');
});

test('dashboard status has no dependencies when the config declares no dependencies', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-no-deps-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const workspace = writeWorkspace(path.join(root, 'workspace'));
  const manager = await new RuntimeManager({ stateDir: path.join(root, 'state'), workspace }).init();
  const ui = await startUiServer({ manager, workspace, stateDir: manager.stateDir, preferredPort: 0 });
  t.after(() => ui.close());
  // The dashboard hides its dependency actions when status has no dependencies.
  const status = await readResponse(await fetch(`${ui.url}/api/status`));
  assert.equal(status.status, 200);
  assert.ok(Array.isArray(status.value.tickets));
  assert.equal('dependencies' in status.value, false);
});
