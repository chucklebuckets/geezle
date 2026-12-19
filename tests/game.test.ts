import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TimelineGame, shuffle } from '../src/game.ts';
import type { PuzzleItem } from '../src/puzzle.ts';

const item = (year: number, id = String(year)): PuzzleItem => ({ id, year, img: 'images/test.webp', label: id });
const makeGame = (...years: number[]) => new TimelineGame(years.map(year => item(year)), () => 0.999);
const years = (game: TimelineGame) => game.slots.map(slot => slot.item.year);
const feedback = (game: TimelineGame) => game.slots.map(slot => slot.feedback);

test('shuffle preserves items without mutating input', () => {
  const original = [1, 2, 3, 4];
  assert.deepEqual(shuffle(original, () => 0), [2, 3, 4, 1]);
  assert.deepEqual(original, [1, 2, 3, 4]);
});

test('before first check, swapping changes only the two chosen slots', () => {
  const g = makeGame(3, 1, 4, 2);
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [4, 1, 3, 2]);
  assert.equal(g.move(3, 1), true);
  assert.deepEqual(years(g), [4, 2, 3, 1]);
  assert.deepEqual(feedback(g), Array(4).fill('unchecked'));
  assert.equal(g.checksRemaining, 3);
});

test('checking locks correct absolute positions; swapping remains available for other slots', () => {
  const g = makeGame(4, 2, 1, 3, 5);
  assert.equal(g.check(), 'playing');
  assert.equal(g.checksRemaining, 2);
  assert.deepEqual(feedback(g), ['incorrect', 'correct', 'incorrect', 'incorrect', 'correct']);
  assert.equal(g.move(1, 0), false);
  assert.equal(g.move(0, 4), false);
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [1, 2, 4, 3, 5]);
  assert.deepEqual(feedback(g), ['unchecked', 'correct', 'unchecked', 'incorrect', 'correct']);
  g.check();
  assert.deepEqual(feedback(g), ['correct', 'correct', 'incorrect', 'incorrect', 'correct']);
  assert.equal(g.move(2, 3), true);
  assert.equal(g.check(), 'won');
  assert.equal(g.checksRemaining, 0);
  assert.equal(g.move(0, 1), false);
});

test('swapping still works after a check when nothing is correct', () => {
  const g = makeGame(2, 3, 1);
  g.check();
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [1, 3, 2]);
});

test('third failed check loses, and further moves/checks do nothing', () => {
  const g = makeGame(3, 2, 1);
  g.check();
  g.check();
  assert.equal(g.check(), 'lost');
  assert.equal(g.checksRemaining, 0);
  assert.equal(g.move(0, 2), false);
  assert.equal(g.check(), 'lost');
  assert.equal(g.checksRemaining, 0);
});

test('equal years are interchangeable; invalid moves do not change board', () => {
  const g = new TimelineGame([item(2000, 'a'), item(2000, 'b'), item(2001)], () => 0.999);
  assert.equal(g.move(0, 0), false);
  assert.equal(g.move(-1, 1), false);
  assert.equal(g.move(0, 999), false);
  assert.equal(g.move(0, 1), true);
  assert.equal(g.check(), 'won');
});

test('loss reveal fixes oldest wrong slot one swap at a time without moving correct slots', () => {
  const g = makeGame(4, 2, 5, 1, 3);
  assert.equal(g.revealNextSwap(), null);
  g.check();
  g.check();
  g.check();
  assert.deepEqual(g.revealNextSwap(), { from: 3, to: 0 });
  assert.deepEqual(years(g), [1, 2, 5, 4, 3]);
  assert.deepEqual(g.revealNextSwap(), { from: 4, to: 2 });
  assert.deepEqual(years(g), [1, 2, 3, 4, 5]);
  assert.deepEqual(feedback(g), Array(5).fill('correct'));
  assert.equal(g.revealNextSwap(), null);
  assert.equal(g.outcome, 'lost');
  assert.equal(g.checksRemaining, 0);
  assert.equal(g.move(0, 1), false);
});

test('loss reveal never moves a correct equal-year slot', () => {
  const g = new TimelineGame([item(2, 'a'), item(1, 'b'), item(1, 'c'), item(3)], () => .999);
  g.check();
  g.check();
  g.check();
  assert.deepEqual(g.revealNextSwap(), { from: 2, to: 0 });
  assert.deepEqual(g.slots.map(slot => slot.item.id), ['c', 'b', 'a', '3']);
  assert.equal(g.revealNextSwap(), null);
});

test('solution reveal is unavailable after a win', () => {
  const g = makeGame(1, 2, 3);
  g.check();
  assert.equal(g.outcome, 'won');
  assert.equal(g.revealNextSwap(), null);
});
