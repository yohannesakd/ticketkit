import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeError } from './common.mjs';

const kitRoot = fileURLToPath(new URL('../../', import.meta.url));
const PLACEHOLDER = /( ?)\{\{([a-z_]+)\}\}/g;
// Fields that the renderer computes from other settings. guidance.fields cannot set them.
const COMPUTED = ['kit_root', 'workspace_root', 'workspace_name', 'base_ref', 'remote', 'archive_dir', 'claude_command', 'guidance_rows'];

// Each source tree and where its rendered copy goes. AGENTS.md also renders as CLAUDE.md.
function outputs(config) {
  const { guidance, workspace } = config;
  return [
    { name: 'worker', source: path.join(kitRoot, 'flow', 'worker'), target: workspace.root },
    { name: 'runtime-skill', source: path.join(kitRoot, 'skills', 'ticket-runtime'), target: guidance.runtime_skill_dir },
    ...(guidance.manager_skill_dir ? [{ name: 'manager-skill', source: path.join(kitRoot, 'skills', 'ticket-manager'), target: guidance.manager_skill_dir }] : []),
  ];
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
  const { guidance, workspace } = config;
  const defaults = readBlocks(path.join(kitRoot, 'flow', 'blocks'));
  const project = readBlocks(guidance.blocks_dir);
  for (const name of project.keys()) {
    if (!defaults.has(name)) throw new RuntimeError('guidance-invalid', `${guidance.blocks_dir}: ${name}.md is not a block that the templates use`, { block: name });
  }
  for (const name of Object.keys(guidance.fields)) {
    if (COMPUTED.includes(name) || defaults.has(name)) throw new RuntimeError('guidance-invalid', `guidance.fields.${name} is set by ticketkit; it cannot be a field`, { field: name });
  }
  const fields = {
    scripts: path.join(kitRoot, 'scripts'),
    kit_root: kitRoot.replace(/\/$/, ''),
    ...guidance.fields,
    workspace_root: workspace.root,
    workspace_name: path.basename(workspace.root),
    base_ref: workspace.base_ref,
    remote: workspace.remote,
    archive_dir: workspace.archive_dir,
    claude_command: config.harness.claude.command,
  };
  const resolving = new Set();
  const lookup = (name, where) => {
    if (name === 'guidance_rows') {
      return guidance.rows.map((row) => `| ${row.need} | [${row.label}](${row.file}) | ${row.load_when} |`).join('\n');
    }
    if (name in fields) return fields[name];
    const block = project.get(name) ?? defaults.get(name);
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
    for (const relative of sourceFiles(output.source)) {
      const content = substitute(fs.readFileSync(path.join(output.source, relative), 'utf8'), lookup, path.relative(kitRoot, path.join(output.source, relative)));
      const targets = output.name === 'worker' && relative === 'AGENTS.md' ? ['AGENTS.md', 'CLAUDE.md'] : [relative];
      for (const target of targets) files.push({ output: output.name, relative: target, target: path.join(output.target, target), content });
    }
  }
  return files;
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
