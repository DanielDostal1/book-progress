import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const shell = ['./', ...readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name !== 'sw.js' && entry.name !== '_worker.js')
  .map(entry => `.${entry.parentPath.slice(4)}/${entry.name}`)];
writeFileSync('dist/sw.js', `const BUILD_ID = ${Date.now()};
const shell = ${JSON.stringify(shell)};
${readFileSync('sw.js', 'utf8')}`);
