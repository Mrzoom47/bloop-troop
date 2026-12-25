// Bundles PeerJS into one plain script (window.Peer) and collects the licences of everything inside it.
// Run: node tools/vendor-peer.js
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const root = path.join(__dirname, '..');

const built = esbuild.buildSync({
  stdin: { contents: "import { Peer } from 'peerjs'; globalThis.Peer = Peer;", resolveDir: root },
  bundle: true, minify: true, format: 'iife', platform: 'browser', metafile: true,
  banner: { js: '/*! PeerJS and its dependencies. Licences: vendor/LICENSE-peerjs.txt */' },
  outfile: path.join(root, 'vendor', 'peer.bundle.js'),
});

const names = [...new Set(Object.keys(built.metafile.inputs)
  .map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean))].sort();
const text = names.map((name) => {
  const dir = path.join(root, 'node_modules', name);
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  return '==== ' + name + ' ' + info.version + ' (' + info.license + ') ====\n\n' +
    (file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : 'No licence file shipped; see the package metadata above.');
}).join('\n\n');
fs.writeFileSync(path.join(root, 'vendor', 'LICENSE-peerjs.txt'), text + '\n');
console.log('vendored', names.join(', '));
