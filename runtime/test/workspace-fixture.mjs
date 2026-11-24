import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWorkspace } from '../src/config.mjs';

const FIXTURE_SERVER = fileURLToPath(new URL('../fixtures/fixture-server.mjs', import.meta.url));

// An API and a frontend that run the fixture server. The API reports its build mode
// and diagnostics folder through FIXTURE_ENV_FILE. The failure patterns match what
// the fixture prints for FIXTURE_CONSOLE_FAILURE and FIXTURE_MSBUILD_FAILURE.
export const FIXTURE_SERVICES = [
  {
    name: 'api',
    repo: 'backend',
    run: [process.execPath, FIXTURE_SERVER, 'api'],
    rebuild: true,
    ready: { path: '/api/configuration-settings', json_array: true },
    failures: [
      { kind: 'startup-failed', pattern: 'FIXTURE_FATAL' },
      { kind: 'dependency-unavailable', pattern: 'required seeded local container' },
      { kind: 'build-failed', pattern: 'error MSB\\d{4}' },
    ],
    port: { preferred: 5100, min: 4000, max: 59999 },
    env: { PORT: '{port}', FRONTEND_BASE_URL: '{url:frontend}', BUILD_MODE: '{build_mode}', DIAGNOSTICS_DIR: '{diagnostics_dir}' },
  },
  {
    name: 'frontend',
    aliases: ['fe'],
    repo: 'frontend',
    after: ['api'],
    run: [process.execPath, FIXTURE_SERVER, 'frontend'],
    ready: { path: '/', status: 'below-500', building: 'FIXTURE_BUILDING', built: 'FIXTURE_READY' },
    failures: [{ kind: 'startup-failed', pattern: 'FIXTURE_FATAL' }],
    port: { preferred: 3000, min: 3000, max: 39999 },
    env: { PORT: '{port}' },
  },
];

// Writes a ticketkit.json for a fixture workspace and returns the runtime view of it.
// The environment is ignored, so a developer's TICKETKIT_CONFIG never leaks in.

export function writeWorkspace(root, { workspace = {}, install = {}, repos, services = FIXTURE_SERVICES, dependencies, runtime, deploy, records } = {}) {
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, 'ticketkit.json');
  fs.writeFileSync(file, `${JSON.stringify({
    install,
    workspace: { base_ref: 'staging', ...workspace },
    repos: repos || [{ name: 'frontend', source: '.' }, { name: 'backend', source: '.' }],
    services,
    ...(dependencies ? { dependencies } : {}),
    ...(runtime ? { runtime } : {}),
    ...(deploy ? { deploy } : {}),
    ...(records ? { records } : {}),
  }, null, 2)}\n`);
  return loadWorkspace({ configPath: file, env: {} });
}
