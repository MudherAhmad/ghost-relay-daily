import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist/client', { recursive: true });
await Promise.all([
  copyFile('index.html', 'dist/client/index.html'),
  copyFile('watcher.html', 'dist/client/watcher.html'),
  copyFile('lantern.html', 'dist/client/lantern.html'),
  build({ entryPoints: ['lantern.mjs'], bundle: true, format: 'esm', outfile: 'dist/client/lantern.js' }),
  copyFile('sound.js', 'dist/client/sound.js'),
  copyFile('coast-map.webp', 'dist/client/coast-map.webp'),
  build({ entryPoints: ['game.mjs'], bundle: true, format: 'esm', outfile: 'dist/client/game.js' }),
  build({ entryPoints: ['server.mjs'], bundle: true, platform: 'node', format: 'cjs', outfile: 'dist/server/index.js' })
]);
