import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [shell, css, core, art, score, audio, game] = await Promise.all([
  read('shell.html'), read('style.css'), read('core.mjs'), read('night-sprites.js'), read('night-score.js'),
  read('audio.js'), read('game.js'),
]);
const script = [score, art, '(() => {', core.replace(/^export /gm, ''), audio, game, '})();'].join('\n');
const contents = shell
  .replace('/* STYLE */', () => css)
  .replace('/* SCRIPT */', () => script.replace(/<\/script/gi, '<\\/script'));
await writeFile(new URL('downbeat.html', root), contents);
console.log(`downbeat.html: ${Buffer.byteLength(contents).toLocaleString('en-US')} bytes, self-contained`);
