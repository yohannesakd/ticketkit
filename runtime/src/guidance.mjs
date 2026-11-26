import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeError } from './common.mjs';

const kitRoot = fileURLToPath(new URL('../../', import.meta.url));
const PLACEHOLDER = /( ?)\{\{([a-z_]+)\}\}/g;
const kitFlow = path.join(kitRoot, 'flow');
const bundle = path.join(kitRoot, 'bundle', 'skills');
// Fields that the renderer computes from other settings. guidance.fields cannot set them.
const COMPUTED = ['kit_root', 'skills_dir', 'workspace_root', 'workspace_name', 'base_ref', 'remote', 'archive_dir', 'claude_command', 'cli_name', 'takeover_skill', 'worker_harness', 'worker_surface', 'worker_model', 'worker_effort', 'guidance_rows'];

// A flow folder has the layout of the kit's flow/ folder. Each of its files
// replaces the kit file at the same path; the kit supplies the rest.
function flowPath(config, relative) {
  const own = config.guidance.flow_dir && path.join(config.guidance.flow_dir, relative);
  return own && fs.existsSync(own) ? own : path.join(kitFlow, relative);
}

// Each output is a list of [relative path, source file] and where its rendered copy goes. AGENTS.md also renders as CLAUDE.md.
function outputs(config) {
  const { guidance, workspace } = config;
  const tree = (...folders) => {
    const files = new Map();
    for (const folder of folders.filter((item) => item && fs.existsSync(item))) {
      for (const relative of sourceFiles(folder)) files.set(relative, path.join(folder, relative));
    }
    return [...files].sort(([a], [b]) => a.localeCompare(b));
  };
  return [
    { name: 'worker', files: tree(path.join(kitFlow, 'worker'), guidance.flow_dir && path.join(guidance.flow_dir, 'worker')), target: workspace.root },
    { name: 'runtime-skill', files: tree(path.join(kitRoot, 'skills', 'ticket-runtime')), target: guidance.runtime_skill_dir },
    ...(guidance.manager_skill_dir ? [{ name: 'manager-skill', files: tree(path.join(kitRoot, 'skills', 'ticket-manager')), target: guidance.manager_skill_dir }] : []),
  ];
}

// The values of the plain {{name}} fields: the configured fields and the computed ones.
export function guidanceFields(config) {
  const { guidance, workspace, worker } = config;
  return {
    scripts: path.join(kitRoot, 'scripts'),
    kit_root: kitRoot.replace(/\/$/, ''),
    ...guidance.fields,
    skills_dir: skillsDir(config),
    workspace_root: workspace.root,
    workspace_name: path.basename(workspace.root),
    base_ref: workspace.base_ref,
    remote: workspace.remote,
    archive_dir: workspace.archive_dir,
    claude_command: config.harness.claude.command,
    cli_name: path.basename(guidance.fields.cli),
    takeover_skill: config.sessions.takeover_skill,
    worker_harness: worker.harness,
    worker_surface: worker.surface,
    worker_model: worker.profiles[worker.harness].model ?? 'none',
    worker_effort: worker.profiles[worker.harness].effort,
  };
}

// The dashboard map file of the flow and the fields its text can use.
export function factoryMapSource(config) {
  return { file: flowPath(config, 'factory-map.json'), fields: guidanceFields(config) };
}

// Where Claude and Codex find workspace skills. Each ticket root links its own
// .agents/skills and .claude/skills here, because neither harness looks above
// the ticket root's Git repository.
export function skillsDir(config) {
  return path.join(config.workspace.root, '.agents', 'skills');
}

function readBlocks(folder) {
  if (!folder) return new Map();
  return new Map(fs.readdirSync(folder).filter((name) => name.endsWith('.md'))
    .map((name) => [name.slice(0, -3), fs.readFileSync(path.join(folder, name), 'utf8').replace(/\n$/, '')]));
}

function sourceFiles(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
    .sort();
}

// Replaces each {{name}}. An empty value also removes the space before it; a
// placeholder alone on its line is removed with its line and one blank line after it.
export function substitute(text, lookup, where) {
  const lines = text.split('\n');
  const result = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const alone = line.match(/^\{\{([a-z_]+)\}\}$/);
    if (alone && lookup(alone[1], where) === '') {
      if (lines[index + 1] === '') index += 1;
      continue;
    }
    result.push(line.replace(PLACEHOLDER, (_, space, name) => {
      const value = lookup(name, where);
      return value === '' ? '' : space + value;
    }));
  }
  return result.join('\n');
}

export function renderGuidance(config) {
  const { guidance } = config;
  const blocks = new Map([...readBlocks(path.join(kitFlow, 'blocks')), ...readBlocks(guidance.flow_dir && path.join(guidance.flow_dir, 'blocks'))]);
  for (const name of Object.keys(guidance.fields)) {
    if (COMPUTED.includes(name) || blocks.has(name)) throw new RuntimeError('guidance-invalid', `guidance.fields.${name} is set by ticketkit or a block; it cannot be a field`, { field: name });
  }
  const fields = guidanceFields(config);
  const resolving = new Set();
  const lookup = (name, where) => {
    if (name === 'guidance_rows') {
      return guidance.rows.map((row) => `| ${row.need} | [${row.label}](${row.file}) | ${row.load_when} |`).join('\n');
    }
    if (name in fields) return fields[name];
    const block = blocks.get(name);
    if (block === undefined) throw new RuntimeError('guidance-invalid', `${where}: unknown field {{${name}}}`, { file: where, field: name });
    if (resolving.has(name)) throw new RuntimeError('guidance-invalid', `${where}: block ${name} includes itself`, { file: where, field: name });
    resolving.add(name);
    try {
      return substitute(block, lookup, `${where} (block ${name})`);
    } finally {
      resolving.delete(name);
    }
  };

  const files = [];
  for (const output of outputs(config)) {
    for (const [relative, source] of output.files) {
      const content = substitute(fs.readFileSync(source, 'utf8'), lookup, source.startsWith(kitRoot) ? path.relative(kitRoot, source) : source);
      const targets = output.name === 'worker' && relative === 'AGENTS.md' ? ['AGENTS.md', 'CLAUDE.md'] : [relative];
      for (const target of targets) files.push({ output: output.name, relative: target, target: path.join(output.target, target), content });
    }
  }
  checkSkillPaths(config, files);
  return files;
}

// A folder, or a link that render did not make, is the user's skill.
function userSkill(config, target) {
  try {
    return !fs.lstatSync(target).isSymbolicLink() || !skillSources(config).includes(path.dirname(fs.readlinkSync(target)));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// Guidance that reads a file of an excluded skill fails, unless the flow or the
// user supplies that skill. Only a path is checked; a skill named in prose is not.
function checkSkillPaths(config, files) {
  const dir = skillsDir(config);
  const linked = new Set(desiredLinks(config).map((link) => path.basename(link.target)));
  const missing = config.guidance.skills.exclude.filter((name) => !linked.has(name) && !userSkill(config, path.join(dir, name)));
  for (const file of files) {
    const name = missing.find((skill) => file.content.includes(`${dir}/${skill}/`));
    if (name) throw new RuntimeError('guidance-invalid', `${file.relative} uses the ${name} skill, which guidance.skills.exclude leaves out; replace that guidance in the flow folder`, { file: file.relative, skill: name });
  }
}

// With out, writes each output tree under out/<output name> instead of its configured place.
export function placeGuidance(files, out = null) {
  return out ? files.map((file) => ({ ...file, target: path.join(out, file.output, file.relative) })) : files;
}

export function guidanceDrift(files) {
  return files.flatMap((file) => {
    let current;
    try {
      current = fs.readFileSync(file.target, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return [{ status: 'missing', target: file.target }];
      throw error;
    }
    return current === file.content ? [] : [{ status: 'changed', target: file.target }];
  });
}

export function writeGuidance(files) {
  const written = [];
  for (const { target, status } of guidanceDrift(files)) {
    const file = files.find((item) => item.target === target);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.ticketkit-${process.pid}`;
    fs.writeFileSync(temporary, file.content);
    fs.renameSync(temporary, target);
    written.push({ status, target });
  }
  return written;
}

const skillFolders = (folder) => fs.existsSync(folder)
  ? fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  : [];

// The folders whose skills render links: the bundle, then the flow's skills/.
function skillSources(config) {
  return [bundle, ...(config.guidance.flow_dir ? [path.join(config.guidance.flow_dir, 'skills')] : [])];
}

// The bundled skills, less the excluded ones, and the flow's skills, which
// replace a bundled skill of the same name. They are linked, not copied, so an
// update reaches every workspace. Target is a symbolic link to source.
function desiredLinks(config) {
  const bundled = skillFolders(bundle);
  const { exclude } = config.guidance.skills;
  const unknown = exclude.filter((name) => !bundled.includes(name));
  if (unknown.length) throw new RuntimeError('guidance-invalid', `guidance.skills.exclude: ${unknown.join(', ')} is not a bundled skill`, { skills: unknown });
  const sources = new Map(bundled.filter((name) => !exclude.includes(name)).map((name) => [name, path.join(bundle, name)]));
  const [, flowSkills] = skillSources(config);
  if (flowSkills) for (const name of skillFolders(flowSkills)) sources.set(name, path.join(flowSkills, name));
  const dir = skillsDir(config);
  return [...sources].sort(([a], [b]) => a.localeCompare(b)).map(([name, source]) => ({ target: path.join(dir, name), source }));
}

export function skillLinks(config) {
  return [...desiredLinks(config), { target: path.join(config.workspace.root, '.claude', 'skills'), source: skillsDir(config) }];
}

// A link that render made, judged by its target folder, that no desired skill
// keeps: an excluded or removed skill. A link to anywhere else is the user's.
function staleLinks(config) {
  let entries;
  try {
    entries = fs.readdirSync(skillsDir(config), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const desired = new Set(desiredLinks(config).map((link) => link.target));
  return entries.map((entry) => path.join(skillsDir(config), entry.name))
    .filter((target) => !desired.has(target) && !userSkill(config, target));
}

export function linkDrift(config) {
  const drift = skillLinks(config).flatMap(({ target, source }) => {
    let current;
    try {
      current = fs.readlinkSync(target);
    } catch (error) {
      if (error.code === 'ENOENT') return [{ status: 'missing', target, source }];
      if (error.code === 'EINVAL') return [{ status: 'blocked', target, source }];
      throw error;
    }
    return current === source ? [] : [{ status: 'changed', target, source }];
  });
  return [...drift, ...staleLinks(config).map((target) => ({ status: 'stale', target }))];
}

// Never replaces a real file or folder: a project skill with a bundled name stops the write.
export function writeLinks(config) {
  const drift = linkDrift(config);
  const blocked = drift.filter((item) => item.status === 'blocked');
  if (blocked.length) {
    throw new RuntimeError('guidance-invalid', `not a link, so ticketkit will not replace it: ${blocked.map((item) => item.target).join(', ')}`, { targets: blocked.map((item) => item.target) });
  }
  for (const { status, target, source } of drift) {
    if (status !== 'missing') fs.unlinkSync(target);
    if (status === 'stale') continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.symlinkSync(source, target);
  }
  return drift;
}
