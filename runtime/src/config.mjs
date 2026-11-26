import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeError } from './common.mjs';
import { factoryMapSource } from './guidance.mjs';

export const CONFIG_FILE = 'ticketkit.json';
const kitRoot = fileURLToPath(new URL('../../', import.meta.url));
const schemaPath = path.join(kitRoot, 'schema', 'config.schema.json');
const defaultsPath = path.join(kitRoot, 'defaults.json');
const CONFIG_LIMIT = 256 * 1024;
const BRANCH_FIELDS = ['ticket', 'ticket_lower', 'repo', 'repo_short'];
const FOLDER_FIELDS = ['ticket', 'ticket_lower'];

const invalid = (message, where, file) => new RuntimeError('config-invalid', `${file}: ${where ? `${where} ` : ''}${message}`, { file, path: where || null });

function readJsonFile(file, code) {
  let text;
  try {
    if (fs.statSync(file).size > CONFIG_LIMIT) throw new RuntimeError(code, `${file} is larger than ${CONFIG_LIMIT} bytes`, { file });
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof RuntimeError) throw error;
    throw new RuntimeError(code, `Could not read ${file}: ${error.message}`, { file });
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new RuntimeError('config-invalid', `${file} is not valid JSON: ${error.message}`, { file });
  }
}

// The config file is found once per entry point: an explicit path, then
// TICKETKIT_CONFIG, then the nearest ticketkit.json above the working folder.
// The daemon matches clients by this path, so every route to one file gives one string.
function canonicalPath(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

export function findConfigPath({ configPath = null, env = process.env, cwd = process.cwd() } = {}) {
  const explicit = configPath || env.TICKETKIT_CONFIG;
  if (explicit) return canonicalPath(path.resolve(cwd, explicit));
  for (let folder = path.resolve(cwd); ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, CONFIG_FILE);
    if (fs.existsSync(candidate)) return canonicalPath(candidate);
    if (path.dirname(folder) === folder) break;
  }
  throw new RuntimeError('config-missing', `No ${CONFIG_FILE} found above ${cwd}; set TICKETKIT_CONFIG or pass --config`, { cwd });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function merge(base, override) {
  if (!isObject(base) || !isObject(override)) return structuredClone(override);
  const result = structuredClone(base);
  for (const [key, value] of Object.entries(override)) result[key] = key in result ? merge(result[key], value) : structuredClone(value);
  return result;
}

const typeOf = (value) => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
};

// Interprets the subset of JSON Schema that config.schema.json uses, so the
// schema stays the only description of valid keys and values.
function validate(schema, value, where, file) {
  const types = [schema.type].flat().filter(Boolean);
  const actual = typeOf(value);
  if (types.length && !types.some((type) => type === actual || (type === 'number' && actual === 'integer'))) {
    throw invalid(`must be ${types.join(' or ')}`, where, file);
  }
  if (value === null) return;
  if (schema.enum && !schema.enum.includes(value)) throw invalid(`must be one of ${schema.enum.join(', ')}`, where, file);
  if (actual === 'string') {
    if (schema.minLength && value.length < schema.minLength) throw invalid('must not be empty', where, file);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) throw invalid(`must match ${schema.pattern}`, where, file);
  }
  if (actual === 'integer') {
    if (schema.minimum !== undefined && value < schema.minimum) throw invalid(`must be at least ${schema.minimum}`, where, file);
    if (schema.maximum !== undefined && value > schema.maximum) throw invalid(`must be at most ${schema.maximum}`, where, file);
  }
  if (actual === 'array') {
    if (schema.minItems && value.length < schema.minItems) throw invalid(`must have at least ${schema.minItems} item${schema.minItems === 1 ? '' : 's'}`, where, file);
    if (schema.items) value.forEach((item, index) => validate(schema.items, item, `${where}[${index}]`, file));
  }
  if (actual === 'object') {
    for (const key of schema.required || []) if (!(key in value)) throw invalid(`is required`, where ? `${where}.${key}` : key, file);
    for (const [key, item] of Object.entries(value)) {
      const child = schema.properties?.[key];
      const childWhere = where ? `${where}.${key}` : key;
      if (!child) {
        if (schema.additionalProperties === false) throw invalid('is not a known setting', childWhere, file);
        if (typeof schema.additionalProperties === 'object') validate(schema.additionalProperties, item, childWhere, file);
        continue;
      }
      validate(child, item, childWhere, file);
    }
  }
}

function expandPath(value, base) {
  if (typeof value !== 'string') return value;
  const home = process.env.HOME || os.homedir();
  const expanded = value === '~' ? home : value.startsWith('~/') ? path.join(home, value.slice(2)) : value;
  return path.resolve(base, expanded);
}

// The values a service's run and env templates can use. port and url also take :SERVICE.
const SERVICE_FIELDS = ['port', 'url', 'repo_root', 'ticket', 'temp_dir', 'diagnostics_dir', 'build_mode'];

export function placeholders(pattern) {
  return [...pattern.matchAll(/\{([^}]*)\}/g)].map((match) => match[1]);
}

export function renderPattern(pattern, values) {
  return pattern.replace(/\{([^}]*)\}/g, (_, name) => values[name]);
}

function relativePath(value, where, file) {
  if (path.isAbsolute(value) || value.split(/[\\/]/).includes('..')) throw invalid('must be a relative path inside the checkout', where, file);
}

function checkConfig(config, file) {
  for (const name of placeholders(config.workspace.branch_pattern)) {
    if (!BRANCH_FIELDS.includes(name)) throw invalid(`uses unknown placeholder {${name}}`, 'workspace.branch_pattern', file);
  }
  for (const name of placeholders(config.workspace.folder_name)) {
    if (!FOLDER_FIELDS.includes(name)) throw invalid(`uses unknown placeholder {${name}}`, 'workspace.folder_name', file);
  }
  if (/[\\/]/.test(config.workspace.folder_name.replace(/\{[^}]*\}/g, ''))) throw invalid('must name one folder', 'workspace.folder_name', file);
  const names = new Set();
  const targets = new Set();
  const shorts = new Set();
  config.repos.forEach((repo, index) => {
    const where = `repos[${index}]`;
    for (const [set, value, key] of [[names, repo.name, 'name'], [targets, repo.target, 'target'], [shorts, repo.short, 'short']]) {
      if (set.has(value)) throw invalid(`repeats ${key} ${value}`, `${where}.${key}`, file);
      set.add(value);
    }
    if (repo.target === config.workspace.archive_dir || ['docs', '.local', '.git'].includes(repo.target)) {
      throw invalid(`must not use the reserved folder ${repo.target}`, `${where}.target`, file);
    }
    for (const key of ['secret_files', 'copy']) repo[key].forEach((item, i) => relativePath(item, `${where}.${key}[${i}]`, file));
    for (const key of ['files', 'inputs', 'ready']) (repo.prepare?.[key] || []).forEach((item, i) => relativePath(item, `${where}.prepare.${key}[${i}]`, file));
  });
  config.repos.forEach((repo, index) => repo.requires.forEach((name, i) => {
    if (!names.has(name) || name === repo.name) throw invalid(`must name another repository: ${name}`, `repos[${index}].requires[${i}]`, file);
  }));
  const services = new Set();
  config.services.forEach((service, index) => {
    if (services.has(service.name)) throw invalid(`repeats name ${service.name}`, `services[${index}].name`, file);
    services.add(service.name);
    if (!names.has(service.repo)) throw invalid(`must name a repository: ${service.repo}`, `services[${index}].repo`, file);
    const { preferred, min, max } = service.port;
    if (!(min <= preferred && preferred <= max)) throw invalid(`must have min <= preferred <= max`, `services[${index}].port`, file);
  });
  const selectors = new Set(services);
  config.services.forEach((service, index) => service.aliases.forEach((alias, i) => {
    if (selectors.has(alias)) throw invalid(`repeats name ${alias}`, `services[${index}].aliases[${i}]`, file);
    selectors.add(alias);
  }));
  config.services.forEach((service, index) => {
    const templates = [
      ...service.run.map((part, i) => [part, `services[${index}].run[${i}]`]),
      ...Object.entries(service.env).map(([key, value]) => [value, `services[${index}].env.${key}`]),
    ];
    const patterns = [
      ...['building', 'built'].map((key) => [service.ready[key], `services[${index}].ready.${key}`]),
      ...service.failures.map((failure, i) => [failure.pattern, `services[${index}].failures[${i}].pattern`]),
    ];
    for (const [source, where] of patterns) {
      if (source === null) continue;
      try {
        new RegExp(source, 'i');
      } catch {
        throw invalid('is not a valid regular expression', where, file);
      }
    }
    for (const [text, where] of templates) {
      for (const field of placeholders(text)) {
        const [name, other] = field.split(':');
        if (!SERVICE_FIELDS.includes(name) || (other !== undefined && !['port', 'url'].includes(name))) throw invalid(`uses unknown placeholder {${field}}`, where, file);
        if (other !== undefined && !services.has(other)) throw invalid(`must name a service: {${field}}`, where, file);
        if (name === 'build_mode' && !service.rebuild) throw invalid('uses {build_mode}, which needs rebuild: true', where, file);
      }
    }
  });
  config.services.forEach((service, index) => service.after.forEach((name, i) => {
    if (!services.has(name) || name === service.name) throw invalid(`must name another service: ${name}`, `services[${index}].after[${i}]`, file);
  }));
  config.services = startOrder(config.services, file);
  const dependencies = new Set();
  config.dependencies.forEach((dependency, index) => {
    const where = `dependencies[${index}]`;
    // Status responses put the entries next to ok and check.
    if (['ok', 'check'].includes(dependency.name)) throw invalid(`must not be ${dependency.name}`, `${where}.name`, file);
    if (dependencies.has(dependency.name)) throw invalid(`repeats name ${dependency.name}`, `${where}.name`, file);
    dependencies.add(dependency.name);
    if (dependency.checks.length && !dependency.container) throw invalid('needs a container', `${where}.checks`, file);
    dependency.checks.forEach((check, i) => {
      try {
        new RegExp(check.match, 'i');
      } catch {
        throw invalid('is not a valid regular expression', `${where}.checks[${i}].match`, file);
      }
    });
  });
}

// Orders services so each one follows the services in its after list. Services
// that do not depend on each other keep their config order.
function startOrder(services, file) {
  const ordered = [];
  const placed = new Set();
  while (ordered.length < services.length) {
    const next = services.find((service) => !placed.has(service.name) && service.after.every((name) => placed.has(name)));
    if (!next) {
      const waiting = services.filter((service) => !placed.has(service.name)).map((service) => service.name);
      throw invalid(`have a cycle in after: ${waiting.join(', ')}`, 'services', file);
    }
    ordered.push(next);
    placed.add(next.name);
  }
  return ordered;
}

function safeId(name) {
  const id = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return id || 'workspace';
}

// T3 exports T3CODE_HOME, or only its CLI wrapper path <T3CODE_HOME>/bin/t3, to its sessions.
function defaultT3StateDb(env) {
  const home = env.T3CODE_HOME || (env.T3CODE_CLI_PATH ? path.dirname(path.dirname(env.T3CODE_CLI_PATH)) : path.join(env.HOME || os.homedir(), '.t3'));
  return path.join(home, 'userdata', 'statev2.sqlite');
}

function platformStateBase() {
  const home = process.env.HOME || os.homedir();
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'ticketkit');
  return path.join(process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'ticketkit');
}

// The runtime's view of one workspace: where tickets live, what they branch from,
// and where its daemon, service, and dashboard run.
export function loadWorkspace(options = {}) {
  const { file, config } = loadConfig(options);
  const { root, base_ref: baseRef, remote, archive_dir: archiveDir } = config.workspace;
  const { command_aliases: commandAliases, state_dir: stateDir, launchd_label: launchdLabel, temp_root: tempRoot, gh_config_dir: ghConfigDir, ui_port: uiPort, desktop } = config.install;
  return {
    configFile: file, root, baseRef, remote, archiveDir,
    commandAliases, stateDir, launchdLabel, tempRoot, ghConfigDir, uiPort,
    desktop: { bundleId: desktop.bundle_id, appPath: desktop.app_path },
    deployModule: config.deploy.module,
    repos: config.repos,
    services: config.services,
    dependencies: config.dependencies,
    runtime: config.runtime,
    containerCommand: config.install.container_command,
    t3StateDb: config.harness.t3.state_db,
    sourceLabel: config.records.ticket_source.label,
    factoryMap: factoryMapSource(config),
  };
}

// Returns the resolved config: shipped defaults, then the workspace file,
// validated once, with derived defaults filled and paths made absolute.
export function loadConfig({ configPath = null, env = process.env, cwd = process.cwd() } = {}) {
  const file = findConfigPath({ configPath, env, cwd });
  const user = readJsonFile(file, 'config-missing');
  if (!isObject(user)) throw invalid('must be a JSON object', '', file);
  const { $schema: _schema, ...settings } = user;
  const config = merge(readJsonFile(defaultsPath, 'config-defaults-missing'), settings);
  validate(readJsonFile(schemaPath, 'config-schema-missing'), config, '', file);
  if (!config.repos) throw invalid('is required', 'repos', file);

  const base = path.dirname(file);
  const { install, workspace } = config;
  workspace.root = expandPath(workspace.root ?? base, base);
  workspace.id ??= safeId(path.basename(workspace.root));
  workspace.templates_dir = expandPath(workspace.templates_dir ?? path.join(kitRoot, 'templates'), base);
  install.state_dir = expandPath(install.state_dir ?? path.join(platformStateBase(), workspace.id), base);
  install.launchd_label ??= `dev.ticketkit.${workspace.id}`;
  // macOS gives each process its own os.tmpdir(), and role temp paths must stay short.
  install.temp_root = expandPath(install.temp_root ?? path.join(process.platform === 'darwin' ? '/tmp' : os.tmpdir(), 'ticketkit-runtime'), base);
  install.desktop.app_path = expandPath(install.desktop.app_path, base);
  install.gh_config_dir = expandPath(install.gh_config_dir, base);
  if (install.container_command.includes('/')) install.container_command = expandPath(install.container_command, base);
  config.deploy.module = expandPath(config.deploy.module, base);
  const { claude, t3 } = config.harness;
  if (claude.command.includes('/')) claude.command = expandPath(claude.command, base);
  claude.config_json = expandPath(claude.config_json, base);
  t3.state_db = expandPath(t3.state_db ?? defaultT3StateDb(env), base);
  config.sessions.transcript_tool = expandPath(config.sessions.transcript_tool ?? path.join(kitRoot, 'bundle', 'skills', 'agent-transcript', 'scripts', 'agent-transcript'), base);
  const { guidance } = config;
  guidance.flow_dir = expandPath(guidance.flow_dir, base);
  guidance.manager_skill_dir = expandPath(guidance.manager_skill_dir, base);
  guidance.runtime_skill_dir = expandPath(guidance.runtime_skill_dir ?? path.join(workspace.root, '.agents', 'skills', guidance.fields.runtime_skill), base);
  config.dependencies = config.dependencies.map((dependency) => ({
    name: dependency.name,
    label: dependency.label ?? dependency.name,
    port: dependency.port,
    container: dependency.container ?? null,
    checks: dependency.checks ?? [],
  }));
  config.repos = config.repos.map((repo) => ({
    name: repo.name,
    short: repo.short ?? repo.name,
    target: repo.target ?? repo.name,
    source: expandPath(repo.source, base),
    secret_files: repo.secret_files ?? [],
    copy: repo.copy ?? [],
    requires: repo.requires ?? [],
    ...(repo.prepare ? { prepare: { commands: [], files: [], toolchain: [], ready: [], ...repo.prepare } } : {}),
  }));
  config.services = config.services.map((service) => {
    const min = service.port?.min ?? 3000;
    return {
      name: service.name,
      label: service.label ?? service.name,
      aliases: service.aliases ?? [],
      repo: service.repo,
      run: service.run,
      env: service.env ?? {},
      rebuild: service.rebuild === true,
      ready: {
        path: service.ready?.path ?? '/',
        status: service.ready?.status ?? '2xx',
        json_array: service.ready?.json_array === true,
        building: service.ready?.building ?? null,
        built: service.ready?.built ?? null,
      },
      startup_deadline_ms: service.startup_deadline_ms ?? null,
      failures: service.failures ?? [],
      after: service.after ?? [],
      port: { preferred: service.port?.preferred ?? min, min, max: service.port?.max ?? 59999 },
    };
  });
  checkConfig(config, file);
  return { file, config };
}

// ticket_lifecycle_id is set only by restore, to keep the archived ticket's identity.
const MANIFEST_KEYS = ['ticket_id', 'title', 'description', 'discussion_prompt', 'folder_name', 'base_ref', 'remote', 'repos', 'worker', 'workflow', 'ticket_lifecycle_id'];
const badManifest = (message, file) => new RuntimeError('manifest-invalid', `${file}: ${message}`, { file });

// Turns a ticket manifest (ticket facts only) into the full manifest that
// provisioning records: repository sources, targets, branches, and copies come
// from the config.
export function resolveManifest(manifest, config, file = 'manifest') {
  if (!isObject(manifest)) throw badManifest('must be a JSON object', file);
  const sourceField = config.records.ticket_source.field;
  for (const key of Object.keys(manifest)) {
    if (!MANIFEST_KEYS.includes(key) && key !== sourceField) throw badManifest(`${key} is not a manifest field; project settings belong in ${CONFIG_FILE}`, file);
  }
  for (const key of ['ticket_id', 'title']) {
    if (typeof manifest[key] !== 'string' || !manifest[key].trim()) throw badManifest(`${key} must be non-empty text`, file);
  }
  const optional = (key) => (manifest[key] === undefined ? {} : { [key]: manifest[key] });
  const ticket = manifest.ticket_id;
  const values = { ticket, ticket_lower: ticket.toLowerCase() };
  const selection = manifest.repos ?? config.repos.map((repo) => repo.name);
  if (!Array.isArray(selection) || selection.length === 0) throw badManifest('repos must list at least one repository', file);
  const repos = selection.map((entry, index) => {
    const { name, branch, ...rest } = typeof entry === 'string' ? { name: entry } : isObject(entry) ? entry : {};
    if (Object.keys(rest).length) throw badManifest(`repos[${index}] accepts only name and branch`, file);
    const repo = config.repos.find((candidate) => candidate.name === name);
    if (!repo) throw badManifest(`repos[${index}] names an unknown repository: ${name}`, file);
    if (branch !== undefined && (typeof branch !== 'string' || !branch)) throw badManifest(`repos[${index}].branch must be non-empty text`, file);
    return {
      name: repo.name,
      source: repo.source,
      target: repo.target,
      branch: branch ?? renderPattern(config.workspace.branch_pattern, { ...values, repo: repo.name, repo_short: repo.short }),
      copy: [...repo.secret_files, ...repo.copy],
    };
  });
  const selected = new Set(repos.map((repo) => repo.name));
  if (selected.size !== repos.length) throw badManifest('repos must not repeat a repository', file);
  for (const repo of config.repos.filter((candidate) => selected.has(candidate.name))) {
    for (const required of repo.requires) {
      if (!selected.has(required)) throw badManifest(`a ${repo.name} workspace requires a declared ${required} worktree`, file);
    }
  }
  return {
    ticket_id: ticket,
    title: manifest.title,
    ...optional(sourceField),
    ...optional('description'),
    ...optional('discussion_prompt'),
    folder_name: manifest.folder_name ?? renderPattern(config.workspace.folder_name, values),
    base_ref: manifest.base_ref ?? config.workspace.base_ref,
    remote: manifest.remote ?? config.workspace.remote,
    ticket_repo: config.workspace.ticket_repo,
    repos,
    ...optional('worker'),
    ...optional('workflow'),
    ...optional('ticket_lifecycle_id'),
  };
}
