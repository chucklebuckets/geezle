import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function discoverPuzzleDates(publicDir) {
  const directory = join(publicDir, 'puzzles');
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return entries.filter(entry => {
    if (!entry.isDirectory() || !/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) return false;
    const date = new Date(entry.name + 'T00:00:00Z');
    if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== entry.name) return false;
    try {
      return statSync(join(directory, entry.name, 'puzzle.json')).isFile();
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }).map(entry => entry.name).sort();
}

// Serve a fresh index in development and emit the same index into dist on build.
export function puzzleManifest() {
  let publicDir;
  let base;
  const manifest = () => JSON.stringify(discoverPuzzleDates(publicDir), null, 2);
  return {
    name: 'geezle-puzzle-manifest',
    configResolved(config) {
      publicDir = config.publicDir || resolve(config.root, 'public');
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url || '/', 'http://localhost').pathname;
        if (pathname !== '/puzzles/index.json' && pathname !== base + 'puzzles/index.json') return next();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        response.end(manifest());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'puzzles/index.json', source: manifest() });
    },
  };
}
