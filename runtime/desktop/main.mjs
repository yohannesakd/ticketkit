import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, screen, shell } from 'electron';
import { daemonRequest } from '../src/client.mjs';
import { randomId, runtimeRoot } from '../src/common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function readDesktopConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'runtime-config.json'), 'utf8'));
  } catch {
    return {};
  }
}

const desktopConfig = readDesktopConfig();
const cliPath = path.join(runtimeRoot(), 'bin', 'ticketkit');
// desktop:install records the workspace config; the bundle has no schema to resolve it again.
const { configFile, workspaceRoot, stateDir, launchdLabel } = desktopConfig;
const WINDOW_WIDTH = 720;
const WINDOW_HEIGHT = 460;

let mainWindow = null;
let dashboardOrigin = null;

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function workspaceFilePath(value) {
  try {
    const filePath = path.resolve(fileURLToPath(new URL(value)));
    const worktreesRoot = `${path.resolve(workspaceRoot)}${path.sep}`;
    return filePath.startsWith(worktreesRoot) ? filePath : null;
  } catch {
    return null;
  }
}

function isDashboardUrl(value) {
  try {
    return new URL(value).origin === dashboardOrigin;
  } catch {
    return false;
  }
}

async function getDashboardUrl() {
  if (!configFile || !stateDir) throw new Error('Run `npm run desktop:install` from a ticketkit workspace to record its config');
  const ping = await daemonRequest({
    stateDir,
    configFile,
    launchdLabel,
    cliPath,
    command: 'ping',
    requestId: randomId('desktop'),
  });
  const url = ping?.ui?.url;
  if (!url) throw new Error('The ticketkit runtime did not publish a dashboard URL');
  return url;
}

function cornerPosition() {
  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.max(workArea.x, workArea.x + workArea.width - WINDOW_WIDTH - 16),
    y: Math.max(workArea.y, workArea.y + workArea.height - WINDOW_HEIGHT - 16),
  };
}

function openExternal(value) {
  if (isHttpUrl(value)) {
    void shell.openExternal(value);
    return;
  }
  const filePath = workspaceFilePath(value);
  if (filePath) {
    void shell.openPath(filePath).then((error) => {
      if (error) console.error(`aceticket desktop could not open ${filePath}: ${error}`);
    });
  }
}

async function createWindow() {
  const dashboardUrl = await getDashboardUrl();
  dashboardOrigin = new URL(dashboardUrl).origin;
  const position = cornerPosition();
  mainWindow = new BrowserWindow({
    ...position,
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: 380,
    minHeight: 240,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f2229' : '#ffffff',
    title: 'ticketkit',
    titleBarStyle: 'hiddenInset',
    autoHideMenuBar: true,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isDashboardUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
  let shown = false;
  const showWindow = () => {
    if (shown || !mainWindow) return;
    shown = true;
    mainWindow.show();
  };
  mainWindow.once('ready-to-show', showWindow);
  mainWindow.webContents.once('did-finish-load', showWindow);
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`aceticket desktop failed to load ${validatedURL}: ${errorCode} ${errorDescription}`);
  });
  setTimeout(showWindow, 1_500).unref();
  mainWindow.on('closed', () => { mainWindow = null; });
  await mainWindow.loadURL(`${dashboardUrl}/?desktop=1`);
}

ipcMain.handle('desktop:always-on-top:get', () => Boolean(mainWindow?.isAlwaysOnTop()));
ipcMain.handle('desktop:always-on-top:set', (_event, value) => {
  const pinned = Boolean(value);
  mainWindow?.setAlwaysOnTop(pinned, 'floating');
  return pinned;
});

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (error) {
    dialog.showErrorBox('aceticket could not start', error?.message || String(error));
    app.quit();
  }
});

app.on('activate', () => {
  if (!mainWindow) void createWindow().catch((error) => dialog.showErrorBox('aceticket could not start', error?.message || String(error)));
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
