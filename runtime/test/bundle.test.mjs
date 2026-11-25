import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { linkDrift, renderGuidance, skillsDir, writeLinks } from '../src/guidance.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bundle = path.join(kit, 'bundle', 'skills');

function workspace() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ticketkit-bundle-')));
  const file = path.join(root, 'ticketkit.json');
  fs.writeFileSync(file, JSON.stringify({ repos: [{ name: 'app', source: '.' }] }));
  return { root, config: () => loadConfig({ configPath: file, env: {} }).config };
}

function markdownFiles(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// Quoted sources keep the relative links of the page that they copy.
function isQuotedSource(file) {
  const relative = path.relative(path.join(bundle, 'reduce', 'sources'), file);
  return !relative.startsWith('..') && relative !== 'README.md' && path.dirname(relative) !== 'languages';
}

test('every relative link in the bundled skills resolves inside the bundle', () => {
  const broken = [];
  for (const file of markdownFiles(bundle).filter((item) => !isQuotedSource(item))) {
    const text = fs.readFileSync(file, 'utf8').replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, destination] of text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
      const target = decodeURI(destination.split('#')[0]);
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/')) continue;
      const resolved = path.resolve(path.dirname(file), target);
      if (!resolved.startsWith(`${bundle}${path.sep}`) || !fs.existsSync(resolved)) broken.push(`${path.relative(bundle, file)} -> ${destination}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('the worker guidance names only bundled skill paths', () => {
  const { config } = workspace();
  const resolved = config();
  const prefix = `${skillsDir(resolved)}/`;
  const named = new Set();
  for (const file of renderGuidance(resolved)) {
    assert.doesNotMatch(file.content, /~\/\.(agents|claude|codex)\/skills/, file.target);
    for (const [match] of file.content.matchAll(new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\w./-]+`, 'g'))) named.add(match.slice(prefix.length).replace(/[.]$/, ''));
  }
  assert.ok(named.has('poteto-mode/references/principles.md'));
  for (const relative of named) {
    if (relative.startsWith('ticket-runtime')) continue;
    assert.ok(fs.existsSync(path.join(bundle, relative)), `not in the bundle: ${relative}`);
  }
});

test('render links the bundled skills, removes stale links, and keeps a real folder', () => {
  const { root, config } = workspace();
  const resolved = config();
  writeLinks(resolved);
  assert.deepEqual(linkDrift(resolved), []);
  assert.equal(fs.readlinkSync(path.join(root, '.agents/skills/poteto-mode')), path.join(bundle, 'poteto-mode'));
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/poteto-mode/SKILL.md')));

  const stale = path.join(skillsDir(resolved), 'removed-skill');
  fs.symlinkSync(path.join(bundle, 'removed-skill'), stale);
  assert.deepEqual(linkDrift(resolved).map((item) => item.status), ['stale']);
  writeLinks(resolved);
  assert.throws(() => fs.lstatSync(stale), { code: 'ENOENT' });
  assert.deepEqual(linkDrift(resolved), []);

  const own = path.join(skillsDir(resolved), 'tdd');
  fs.unlinkSync(own);
  fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'SKILL.md'), 'project skill\n');
  assert.throws(() => writeLinks(resolved), /will not replace it: .*\/tdd/);
  assert.equal(fs.readFileSync(path.join(own, 'SKILL.md'), 'utf8'), 'project skill\n');
});
