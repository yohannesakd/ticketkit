import fs from 'node:fs';
import path from 'node:path';
import { loadWorkspace } from '../src/config.mjs';

// Writes a ticketkit.json for a fixture workspace and returns the runtime view of it.
// The environment is ignored, so a developer's TICKETKIT_CONFIG never leaks in.
export const FIXTURE_SERVICES = [{ name: 'api', repo: 'backend' }, { name: 'frontend', repo: 'frontend', after: ['api'] }];

export function writeWorkspace(root, { workspace = {}, install = {}, repos, services = FIXTURE_SERVICES, deploy } = {}) {
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, 'ticketkit.json');
  fs.writeFileSync(file, `${JSON.stringify({
    install,
    workspace: { base_ref: 'staging', ...workspace },
    repos: repos || [{ name: 'frontend', source: '.' }, { name: 'backend', source: '.' }],
    services,
    ...(deploy ? { deploy } : {}),
  }, null, 2)}\n`);
  return loadWorkspace({ configPath: file, env: {} });
}
