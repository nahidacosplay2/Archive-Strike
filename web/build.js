// Bundles the browser client into web/public/dist/app.js (GitHub Pages ready).
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = __dirname;
fs.mkdirSync(path.join(root, 'public', 'dist'), { recursive: true });
fs.copyFileSync(path.join(root, '..', 'shared', 'catalog.json'), path.join(root, 'public', 'catalog.json'));

esbuild.buildSync({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true,
  outfile: path.join(root, 'public', 'dist', 'app.js'),
  format: 'iife',
  target: ['es2020'],
  minify: true,
  sourcemap: false,
  loader: { '.glb': 'file' },
  logLevel: 'info',
});
console.log('Built web/public/dist/app.js');
