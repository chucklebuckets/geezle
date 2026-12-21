import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { localDateKey, isPuzzleDate, releasedDates, selectedDate } from '../src/archive.ts';
import { discoverPuzzleDates, puzzleManifest } from '../scripts/puzzle-manifest.mjs';

test('use local calendar date, including midnight and a year boundary', () => {
  assert.equal(localDateKey(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
  assert.equal(localDateKey(new Date(2027, 0, 1, 0, 0)), '2027-01-01');
});

test('validate actual calendar dates, not sample names or traversal', () => {
  assert.equal(isPuzzleDate('2028-02-29'), true);
  for (const invalid of ['2026-02-29', '2026-01-32', '2026-13-01', 'sample-1', '../foo', '2026-1-01']) {
    assert.equal(isPuzzleDate(invalid), false);
  }
});

test('released archive is sorted, unique, and excludes future dates', () => {
  assert.deepEqual(releasedDates(['2026-12-22', '2026-12-19', '2026-12-21', '2026-12-19'], '2026-12-21'), ['2026-12-21', '2026-12-19']);
  assert.throws(() => releasedDates(['invalid'], '2026-12-21'), /Invalid puzzle archive/);
});

test('select today or a released requested date; no fallback on missing days', () => {
  const dates = ['2026-12-21', '2026-12-19'];
  assert.equal(selectedDate(dates, '2026-12-21', null), '2026-12-21');
  assert.equal(selectedDate(dates, '2026-12-21', '2026-12-19'), '2026-12-19');
  assert.equal(selectedDate(dates, '2026-12-22', null), null);
  assert.equal(selectedDate(dates, '2026-12-21', '2026-12-22'), null);
});

test('manifest discovers published puzzle folders and excludes local drafts', () => {
  const root = mkdtempSync(join(process.cwd(), '.archive-test-'));
  try {
    const publicDir = join(root, 'public');
    const fixture = (folder: string, withJson = true) => {
      mkdirSync(folder, { recursive: true });
      if (withJson) writeFileSync(join(folder, 'puzzle.json'), '[]');
    };
    fixture(join(publicDir, 'puzzles', '2026-12-21'));
    fixture(join(publicDir, 'puzzles', '2026-12-19'));
    fixture(join(publicDir, 'puzzles', '2026-12-20'), false);
    fixture(join(publicDir, 'puzzles', '2026-02-30'));
    fixture(join(publicDir, 'puzzles', 'sample-1'));
    fixture(join(root, 'drafts', '2026-12-22'));
    assert.deepEqual(discoverPuzzleDates(publicDir), ['2026-12-19', '2026-12-21']);
    const plugin = puzzleManifest();
    plugin.configResolved({ root, publicDir, base: './' });
    let asset;
    plugin.generateBundle.call({ emitFile(value: unknown) { asset = value; } });
    assert.deepEqual(asset, { type: 'asset', fileName: 'puzzles/index.json', source: JSON.stringify(['2026-12-19', '2026-12-21'], null, 2) });

    // Development requests regenerate the manifest after folder changes.
    let middleware: Function;
    plugin.configureServer({ middlewares: { use(fn: Function) { middleware = fn; } } });
    fixture(join(publicDir, 'puzzles', '2026-12-22'));
    let body = '';
    middleware!({ url: '/puzzles/index.json' }, {
      setHeader() {}, end(value: string) { body = value; },
    }, () => assert.fail('Index middleware skipped'));
    assert.deepEqual(JSON.parse(body), ['2026-12-19', '2026-12-21', '2026-12-22']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
