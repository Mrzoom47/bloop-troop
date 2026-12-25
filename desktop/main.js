// Bloop Troop desktop shell: one locked-down window. The only remote address allowed is the room matchmaker.
const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('path');

const PAGE = path.join(__dirname, '..', 'index.html');
const ALLOWED = new Set(['pointerLock', 'fullscreen', 'clipboard-sanitized-write']);
// Used only after the player presses Host or Join. Friends then talk directly over WebRTC.
const MATCHMAKER = new Set(['https://0.peerjs.com', 'wss://0.peerjs.com']);
const allowedUrl = (url) => { try { return MATCHMAKER.has(new URL(url).origin); } catch { return false; } };

function createWindow() {
  const win = new BrowserWindow({
    title: 'Bloop Troop',
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    show: false,
    backgroundColor: '#04191d',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
      backgroundThrottling: false // a host keeps the room's dive running while minimised
    }
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  win.loadFile(PAGE);
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (e) => e.preventDefault());
  contents.on('will-redirect', (e) => e.preventDefault());
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const s = session.defaultSession;
    s.setPermissionRequestHandler((_wc, permission, done) => done(ALLOWED.has(permission)));
    s.setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission));
    s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (d, done) => done({ cancel: !allowedUrl(d.url) }));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
