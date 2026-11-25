import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findConfigPath, loadConfig, resolveManifest } from '../src/config.mjs';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../test/fixtures/configs');
const load = (name) => loadConfig({ configPath: path.join(fixtures, name, 'ticketkit.json'), env: {} }).config;

function writeConfig(value) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-config-')), 'ticketkit.json');
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
}

test('derives workspace and install settings from the config location', () => {
  const config = load('single-repo');
  const root = path.join(fixtures, 'single-repo');
  assert.equal(config.workspace.root, root);
  assert.equal(config.workspace.id, 'single-repo');
  assert.equal(config.install.launchd_label, 'dev.ticketkit.single-repo');
  assert.equal(path.basename(config.install.state_dir), 'single-repo');
  assert.deepEqual(config.repos[0], { name: 'app', short: 'app', target: 'app', source: path.join(fixtures, 'sources/app'), secret_files: [], copy: [], requires: [] });
  assert.equal(config.runtime.max_retries, 3);
  // One runtime key replaces only its default.
  const tuned = loadConfig({ configPath: writeConfig({ repos: [{ name: 'app', source: '.' }], runtime: { max_retries: 0 } }), env: {} }).config.runtime;
  assert.deepEqual([tuned.max_retries, tuned.stop_grace_ms], [0, 5000]);
});

test('finds the T3 database from the config, then from the T3 variables, then in ~/.t3', () => {
  const configPath = writeConfig({ repos: [{ name: 'app', source: '.' }], harness: { claude: { command: 'bin/claude' } } });
  const stateDb = (env) => loadConfig({ configPath, env }).config.harness.t3.state_db;
  assert.equal(stateDb({ T3CODE_HOME: '/t3home', T3CODE_CLI_PATH: '/other/bin/t3' }), '/t3home/userdata/statev2.sqlite');
  assert.equal(stateDb({ T3CODE_CLI_PATH: '/t3cli/bin/t3' }), '/t3cli/userdata/statev2.sqlite');
  assert.equal(stateDb({ HOME: '/home/me' }), '/home/me/.t3/userdata/statev2.sqlite');
  const explicit = writeConfig({ repos: [{ name: 'app', source: '.' }], harness: { t3: { state_db: 'state.sqlite' } } });
  assert.equal(loadConfig({ configPath: explicit, env: { T3CODE_HOME: '/t3home' } }).config.harness.t3.state_db, path.join(fs.realpathSync(path.dirname(explicit)), 'state.sqlite'));
  assert.equal(loadConfig({ configPath, env: {} }).config.harness.claude.command, path.join(fs.realpathSync(path.dirname(configPath)), 'bin/claude'));
});

test('finds the nearest config above the working folder unless one is named', () => {
  const nested = path.join(fixtures, 'web-and-api', 'some', 'folder');
  assert.equal(findConfigPath({ env: {}, cwd: nested }), path.join(fixtures, 'web-and-api', 'ticketkit.json'));
  assert.equal(findConfigPath({ env: { TICKETKIT_CONFIG: 'x.json' }, cwd: '/tmp' }), '/tmp/x.json');
  assert.throws(() => findConfigPath({ env: {}, cwd: '/' }), { code: 'config-missing' });
});

test('gives one config path for a symlinked and a real workspace folder', () => {
  const real = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-config-')));
  try {
    fs.writeFileSync(path.join(real, 'ticketkit.json'), '{}');
    const link = `${real}-link`;
    fs.symlinkSync(real, link);
    try {
      const expected = path.join(real, 'ticketkit.json');
      assert.equal(findConfigPath({ env: {}, cwd: real }), expected);
      assert.equal(findConfigPath({ configPath: path.join(link, 'ticketkit.json'), env: {}, cwd: '/' }), expected);
      assert.equal(findConfigPath({ env: { TICKETKIT_CONFIG: path.join(link, 'ticketkit.json') }, cwd: '/' }), expected);
    } finally {
      fs.rmSync(link);
    }
  } finally {
    fs.rmSync(real, { recursive: true, force: true });
  }
});

test('rejects unknown settings, bad values, and inconsistent repositories with their path', () => {
  const repos = [{ name: 'app', source: '.' }];
  const cases = [
    [{ repos, workspace: { base_branch: 'main' } }, /workspace\.base_branch is not a known setting/],
    [{ repos: [{ name: 'app', source: '.', prepare: { steps: [] } }] }, /repos\[0\]\.prepare\.steps must have at least 1 item/],
    [{ repos, install: { ui_port: 80 } }, /install\.ui_port must be at least 1024/],
    [{ repos, workspace: { branch_pattern: '{owner}/{ticket}' } }, /unknown placeholder \{owner\}/],
    [{ repos: [...repos, { name: 'web', source: '.', target: 'app' }] }, /repos\[1\]\.target repeats target app/],
    [{ repos: [{ name: 'app', source: '.', requires: ['api'] }] }, /must name another repository: api/],
    [{ repos: [{ name: 'app', source: '.', copy: ['../secret'] }] }, /copy\[0\] must be a relative path/],
    [{}, /repos is required/],
    [{ repos, services: [{ name: 'web', repo: 'site', run: ['x'] }] }, /services\[0\]\.repo must name a repository: site/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'], after: ['api'] }] }, /services\[0\]\.after\[0\] must name another service: api/],
    [{ repos, services: [{ name: 'a', repo: 'app', run: ['x'], after: ['b'] }, { name: 'b', repo: 'app', run: ['x'], after: ['a'] }] }, /services have a cycle in after: a, b/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'], port: { min: 5000, max: 4000 } }] }, /services\[0\]\.port must have min <= preferred <= max/],
    [{ repos, services: [{ name: 'web', repo: 'app' }] }, /services\[0\]\.run is required/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'], failures: [{ kind: 'build-failed', pattern: '(' }] }] }, /services\[0\]\.failures\[0\]\.pattern is not a valid regular expression/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'], failures: [{ kind: 'port-conflict', pattern: 'x' }] }] }, /services\[0\]\.failures\[0\]\.kind/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'], ready: { building: '[' } }] }, /services\[0\]\.ready\.building is not a valid regular expression/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['serve', '{host}'] }] }, /services\[0\]\.run\[1\] uses unknown placeholder \{host\}/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['serve'], env: { API: '{url:api}' } }] }, /services\[0\]\.env\.API must name a service: \{url:api\}/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['serve'], env: { ROOT: '{repo_root:web}' } }] }, /uses unknown placeholder \{repo_root:web\}/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['serve', '{build_mode}'] }] }, /services\[0\]\.run\[1\] uses \{build_mode\}, which needs rebuild: true/],
    [{ repos, services: [{ name: 'web', repo: 'app', run: ['x'] }, { name: 'api', aliases: ['web'], repo: 'app', run: ['x'] }] }, /services\[1\]\.aliases\[0\] repeats name web/],
    [{ repos, services: [{ name: 'web', aliases: ['w'], repo: 'app', run: ['x'] }, { name: 'api', aliases: ['w'], repo: 'app', run: ['x'] }] }, /services\[1\]\.aliases\[0\] repeats name w/],
    [{ repos, dependencies: [{ name: 'ok', port: 5432 }] }, /dependencies\[0\]\.name must not be ok/],
    [{ repos, dependencies: [{ name: 'db', port: 5432 }, { name: 'db', port: 5433 }] }, /dependencies\[1\]\.name repeats name db/],
    [{ repos, dependencies: [{ name: 'db', port: 5432, checks: [{ name: 'responds', exec: ['true'], match: 'x' }] }] }, /dependencies\[0\]\.checks needs a container/],
    [{ repos, dependencies: [{ name: 'db', port: 5432, container: 'db', checks: [{ name: 'responds', exec: ['true'], match: '(' }] }] }, /dependencies\[0\]\.checks\[0\]\.match is not a valid regular expression/],
    [{ repos, dependencies: [{ name: 'db' }] }, /dependencies\[0\]\.port is required/],
    [{ repos, runtime: { retry_ms: 1 } }, /runtime\.retry_ms is not a known setting/],
    [{ repos, harness: { claude: { unset_env: ['OK', 'X; rm -rf ~'] } } }, /harness\.claude\.unset_env\[1\] must match/],
  ];
  for (const [value, message] of cases) {
    assert.throws(() => loadConfig({ configPath: writeConfig(value), env: {} }), { code: 'config-invalid', message });
  }
});

test('orders services after the services they wait for and keeps config order otherwise', () => {
  const repos = [{ name: 'app', source: '.' }];
  const services = [
    { name: 'web', repo: 'app', after: ['api'] },
    { name: 'worker', repo: 'app' },
    { name: 'api', repo: 'app', after: ['db'] },
    { name: 'db', repo: 'app' },
  ].map((service) => ({ ...service, run: ['serve'] }));
  const { config } = loadConfig({ configPath: writeConfig({ repos, services }), env: {} });
  assert.deepEqual(config.services.map((service) => service.name), ['worker', 'db', 'api', 'web']);
});

test('resolves a ticket manifest into repositories, branches, and copies from the config', () => {
  const config = load('web-and-api');
  const resolved = resolveManifest({ ticket_id: 'SHOP-7', title: 'Fix cart', issue_url: 'https://example.com/7' }, config);
  assert.equal(resolved.issue_url, 'https://example.com/7');
  assert.equal(resolved.folder_name, 'SHOP-7');
  assert.equal(resolved.base_ref, 'develop');
  assert.deepEqual(resolved.repos.map(({ name, target, branch, copy }) => ({ name, target, branch, copy })), [
    { name: 'web', target: 'web', branch: 'dev/shop-7-w', copy: ['.env', '.editorconfig'] },
    { name: 'api', target: 'server', branch: 'dev/shop-7-a', copy: [] },
  ]);
  const apiOnly = resolveManifest({ ticket_id: 'SHOP-8', title: 'API', repos: [{ name: 'api', branch: 'existing/branch' }] }, config);
  assert.deepEqual(apiOnly.repos.map((repo) => repo.branch), ['existing/branch']);
});

test('rejects manifests that carry project settings or break repository rules', () => {
  const config = load('web-and-api');
  const base = { ticket_id: 'SHOP-9', title: 'T' };
  assert.throws(() => resolveManifest({ ...base, repos: ['web'] }, config), { code: 'manifest-invalid', message: /a web workspace requires a declared api worktree/ });
  assert.throws(() => resolveManifest({ ...base, ticket_repo: {} }, config), { message: /ticket_repo is not a manifest field/ });
  assert.throws(() => resolveManifest({ ...base, repos: [{ name: 'api', source: '/x' }] }, config), { message: /accepts only name and branch/ });
  assert.throws(() => resolveManifest({ ...base, repos: ['db'] }, config), { message: /unknown repository: db/ });
});

test('the launchd service runs node through its stable link on PATH', async (t) => {
  const { plistContents } = await import('../src/service.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-node-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.symlinkSync(process.execPath, path.join(dir, 'bin', 'node'));
  const plist = plistContents({ cliPath: '/kit/ticketkit', stateDir: '/state', configFile: '/ws/ticketkit.json', launchdLabel: 'dev.ticketkit.ws', pathValue: `/nonexistent:${dir}/bin` });
  assert.match(plist, new RegExp(`<array><string>${dir}/bin/node</string>`));
});
