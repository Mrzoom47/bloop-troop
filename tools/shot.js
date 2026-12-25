// Screenshot tool: electron tools/shot.js <page.html> <out.png> [width] [height] [waitMs] [js to run after load]
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const a = process.argv.slice(process.argv.findIndex((x) => /shot\.js$/.test(x)) + 1);
const [page, out, w = 1280, h = 720, wait = 2500, script = '', args = 'null'] = a;
// A script given as @file is read from disk; ARGS in it becomes the next argument (JSON).
const js = script.startsWith('@') ? fs.readFileSync(path.resolve(script.slice(1)), 'utf8').replace('ARGS', () => args) : script;
// Its own profile, so parallel shots do not share caches or save data.
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'bloop-shot-')));
app.commandLine.appendSwitch('ignore-gpu-blocklist');
setTimeout(() => { console.error('shot: timed out'); app.exit(2); }, 110000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: +w, height: +h, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => console.log('[page]', e.level, e.message));
  try {
    await win.loadFile(path.resolve(page));
    await new Promise((r) => setTimeout(r, 800));
    if (js) console.log('[js]', JSON.stringify(await win.webContents.executeJavaScript(js, true)));
    await new Promise((r) => setTimeout(r, +wait));
    fs.writeFileSync(path.resolve(out), (await win.webContents.capturePage()).toPNG());
    console.log('saved', out);
    app.exit(0);
  } catch (e) { console.error('shot failed:', e); app.exit(1); }
});
