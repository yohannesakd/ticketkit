import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadWorkspace } from '../src/config.mjs';

const execFileAsync = promisify(execFile);
const runtimeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceElectronApp = path.join(runtimeRoot, 'node_modules', 'electron', 'dist', 'Electron.app');
// The app serves the workspace whose config is found from here (--config, TICKETKIT_CONFIG, or the nearest ticketkit.json).
const configFlag = process.argv.indexOf('--config');
const workspace = loadWorkspace({ configPath: configFlag >= 0 ? process.argv[configFlag + 1] : null });
const { appPath, bundleId } = workspace.desktop;
const appRoot = path.join(appPath, 'Contents', 'Resources', 'app');
const markerPath = path.join(appRoot, 'desktop', 'runtime-config.json');

const copiedPaths = [
  'bin',
  'src',
  'ui',
  'desktop',
  'package.json',
  'package-lock.json',
];
const runtimeDependencies = [
  'cli-table3',
  'picocolors',
  'string-width',
  'emoji-regex',
  'strip-ansi',
  'ansi-regex',
];

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function replacePlistValue(plistPath, key, value) {
  let plist = await fs.readFile(plistPath, 'utf8');
  const escaped = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const pattern = new RegExp(`(<key>${key}<\\/key>\\s*<string>)([^<]*)(<\\/string>)`);
  if (!pattern.test(plist)) throw new Error(`Electron bundle is missing ${key}`);
  plist = plist.replace(pattern, `$1${escaped}$3`);
  await fs.writeFile(plistPath, plist);
}

async function signBundle() {
  if (process.platform !== 'darwin') return false;
  // Electron's nested frameworks are already signed. Re-sign only the outer
  // bundle after adding Resources/app; --deep tries to rewrite those
  // frameworks and rejects their sealed layout.
  await execFileAsync('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', appPath], { maxBuffer: 64 * 1024 });
  return true;
}

async function install() {
  if (process.platform !== 'darwin') throw new Error('The desktop companion installer currently supports macOS only');
  if (!(await exists(sourceElectronApp))) throw new Error(`Electron.app was not found at ${sourceElectronApp}; run npm install first`);

  if (await exists(appPath)) {
    if (!(await exists(markerPath))) {
      throw new Error(`Refusing to replace unrelated application at ${appPath}`);
    }
    await fs.rm(appPath, { recursive: true, force: true });
  }

  await fs.mkdir(path.dirname(appPath), { recursive: true });
  // Electron's framework bundle contains relative symlinks. fs.cp rewrites
  // some of them to absolute source paths; ditto preserves the bundle layout.
  await execFileAsync('/usr/bin/ditto', [sourceElectronApp, appPath], { maxBuffer: 64 * 1024 });
  await fs.mkdir(appRoot, { recursive: true });

  for (const relativePath of copiedPaths) {
    await fs.cp(path.join(runtimeRoot, relativePath), path.join(appRoot, relativePath), {
      recursive: true,
      preserveTimestamps: true,
    });
  }
  for (const dependency of runtimeDependencies) {
    await fs.cp(
      path.join(runtimeRoot, 'node_modules', dependency),
      path.join(appRoot, 'node_modules', dependency),
      { recursive: true, preserveTimestamps: true },
    );
  }

  await fs.writeFile(markerPath, `${JSON.stringify({
    configFile: workspace.configFile,
    workspaceRoot: workspace.root,
    stateDir: workspace.stateDir,
    launchdLabel: workspace.launchdLabel,
    // The bundle has no defaults or schema, so the daemon runs from the source CLI, like the launchd service.
    cliPath: path.join(runtimeRoot, 'bin', 'ticketkit'),
    installedFrom: runtimeRoot,
    installedAt: new Date().toISOString(),
  }, null, 2)}\n`);
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  await replacePlistValue(plistPath, 'CFBundleDisplayName', 'ticketkit');
  await replacePlistValue(plistPath, 'CFBundleName', 'ticketkit');
  await replacePlistValue(plistPath, 'CFBundleIdentifier', bundleId);
  const signed = await signBundle();
  return { appPath, configFile: workspace.configFile, signed };
}

try {
  process.stdout.write(`${JSON.stringify({ installed: true, ...(await install()) })}\n`);
} catch (error) {
  process.stderr.write(`${error?.message || String(error)}\n`);
  process.exitCode = 1;
}
