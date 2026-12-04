/*
 * Sert le site généré (.output/public) en local avec les mêmes règles que nginx.conf :
 * /kafka/fondamentaux/1 → kafka/fondamentaux/1/index.html, sinon la page 404 du site.
 * Usage : pnpm serve (après pnpm generate), ou PORT=9000 pnpm serve.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const dist = new URL('../.output/public', import.meta.url).pathname;
const port = Number(process.env['PORT'] ?? 8080);
/** @type {Readonly<Record<string, string>>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/**
 * Premier fichier existant parmi les candidats, comme le try_files de nginx.
 * @param {readonly string[]} candidates
 * @returns {Promise<string | null>}
 */
async function find(candidates) {
  for (const file of candidates) {
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) return file;
  }
  return null;
}

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
  const file = join(dist, path);
  find([file, join(file, 'index.html'), file + '.html'])
    .then(async (found) => {
      const target = found ?? (await find([join(dist, '404.html')]));
      if (!target) {
        res.writeHead(404).end('Introuvable');
        return;
      }
      res.writeHead(found ? 200 : 404, {
        'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
      });
      res.end(await readFile(target));
    })
    .catch((e) => {
      console.error(e);
      res.writeHead(500).end();
    });
}).listen(port, () => {
  console.log(`Site complet : http://localhost:${port}/`);
});
