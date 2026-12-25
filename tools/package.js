// Builds dist/Bloop Troop-win32-x64/Bloop Troop.exe: node tools/package.js
const path = require('path');

const root = path.join(__dirname, '..');
// package.json rides along because Electron reads its "main" entry.
const KEEP = /^\/(index\.html|package\.json|src|vendor|desktop)(\/|$)/;

(async () => {
  const { packager } = await import('@electron/packager');
  const out = await packager({
    dir: root,
    out: path.join(root, 'dist'),
    name: 'Bloop Troop',
    platform: 'win32',
    arch: 'x64',
    overwrite: true,
    asar: true,
    prune: true,
    ignore: (file) => file !== '' && !KEEP.test(file)
  });
  console.log('Built', out.join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
