import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TimelineGame, shuffle } from '../src/game.ts';
import { isPuzzleYear, yearBounds, type PuzzleItem, type PuzzleYear } from '../src/puzzle.ts';

const item = (year: PuzzleYear, id = String(year)): PuzzleItem => ({ id, year, img: 'images/test.webp', label: id });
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

test('a green pair swaps with a two-slot footprint of separate tiles', () => {
  const g = makeGame(3, 4, 2, 1, 5);
  g.check();
  assert.deepEqual(g.swapTargetIndices(0, 2), [2, 3]);
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [2, 1, 3, 4, 5]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'adjacent', 'unchecked']);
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
  assert.deepEqual(g.relativeFeedback, Array(4).fill('adjacent'));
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

test('relative feedback grades adjacent, ordered non-adjacent, and reversed pairs', () => {
  const g = makeGame(3, 4, 1, 5, 2);
  assert.deepEqual(g.relativeFeedback, Array(4).fill('unchecked'));
  g.check();
  assert.deepEqual(g.relativeFeedback, ['adjacent', 'reversed', 'ordered', 'reversed']);
  assert.deepEqual(g.groupIndices(0), [0, 1]);
  assert.deepEqual(g.groupIndices(1), [0, 1]);
  assert.deepEqual(g.groupIndices(2), [2]);
  assert.deepEqual(g.swapTargetIndices(0, 1), [1, 2]);
  assert.equal(g.canSwap(0, 0), false);
});

test('green chains move together; other relative feedback clears only on affected pairs', () => {
  const g = makeGame(3, 4, 6, 5, 1, 2, 7, 8);
  g.check();
  assert.deepEqual(g.relativeFeedback, ['adjacent', 'ordered', 'reversed', 'reversed', 'adjacent', 'ordered', 'adjacent']);
  assert.equal(g.move(1, 3), true);
  assert.deepEqual(years(g), [6, 5, 3, 4, 1, 2, 7, 8]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'adjacent', 'unchecked', 'adjacent', 'ordered', 'adjacent']);
  assert.deepEqual(g.groupIndices(2), [2, 3]);
  assert.deepEqual(g.groupIndices(3), [2, 3]);
  assert.deepEqual(feedback(g), ['unchecked', 'unchecked', 'unchecked', 'unchecked', 'incorrect', 'incorrect', 'correct', 'correct']);
});

test('left, middle, or right grabbed card anchors the corresponding footprint', () => {
  for (const offset of [0, 1, 2]) {
    const g = makeGame(4, 5, 6, 3, 2, 1, 7, 8);
    g.check();
    assert.deepEqual(g.swapTargetIndices(offset, 3 + offset), [3, 4, 5]);
    assert.equal(g.move(offset, 3 + offset), true);
    assert.deepEqual(years(g), [3, 2, 1, 4, 5, 6, 7, 8]);
    assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'unchecked', 'adjacent', 'adjacent', 'unchecked', 'adjacent']);
  }
});

test('a group cannot be dropped into a footprint that hits a locked slot or the board edge', () => {
  const g = makeGame(4, 5, 3, 2, 1);
  g.check();
  const before = [...g.relativeFeedback];
  assert.equal(g.canSwap(0, 2), false);
  assert.equal(g.canSwap(0, 4), false);
  assert.equal(g.canSwap(1, 3), false);
  assert.equal(g.move(0, 2), false);
  assert.deepEqual(years(g), [4, 5, 3, 2, 1]);
  assert.deepEqual(g.relativeFeedback, before);
  assert.deepEqual(g.swapTargetIndices(0, 3), [3, 4]);
  assert.equal(g.move(0, 3), true);
  assert.deepEqual(years(g), [2, 1, 3, 4, 5]);
  assert.equal(g.slots[2].feedback, 'correct');
});

test('an adjacent unequal group swaps whole, never splitting either green chain', () => {
  const g = makeGame(4, 5, 1, 2, 3, 6);
  g.check();
  assert.deepEqual(g.groupIndices(3), [2, 3, 4]);
  assert.equal(g.canSwap(0, 1), false);
  assert.deepEqual(g.swapTargetIndices(0, 2), [3, 4]);
  assert.deepEqual(g.swapTargetIndices(0, 3), [3, 4]);
  assert.deepEqual(g.swapTargetIndices(2, 0), [0, 1, 2]);
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(g.relativeFeedback, ['adjacent', 'adjacent', 'unchecked', 'adjacent', 'unchecked']);
});

test('a pair can trade places with its adjacent singleton between two locked slots', () => {
  const g = makeGame(1, 3, 4, 2, 5);
  g.check();
  assert.deepEqual(feedback(g), ['correct', 'incorrect', 'incorrect', 'incorrect', 'correct']);
  assert.deepEqual(g.swapTargetIndices(1, 3), [2, 3]);
  assert.deepEqual(g.swapTargetIndices(2, 3), [2, 3]);
  assert.equal(g.move(1, 3), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5]);
  assert.deepEqual(feedback(g), ['correct', 'unchecked', 'unchecked', 'unchecked', 'correct']);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'adjacent', 'unchecked']);
});

test('a singleton can trade places with a neighboring triple on its right', () => {
  const g = makeGame(1, 5, 2, 3, 4, 6);
  g.check();
  assert.deepEqual(g.swapTargetIndices(1, 3), [4]);
  assert.equal(g.move(1, 3), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'adjacent', 'adjacent', 'unchecked', 'unchecked']);
});

test('a triple can move left over its adjacent singleton', () => {
  const g = makeGame(1, 5, 2, 3, 4, 6);
  g.check();
  assert.deepEqual(g.swapTargetIndices(4, 1), [1, 2, 3]);
  assert.equal(g.move(4, 1), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6]);
});

test('unequal non-adjacent groups cannot rotate or cut another chain', () => {
  const g = makeGame(5, 6, 4, 1, 2, 3, 7);
  g.check();
  assert.equal(g.canSwap(0, 3), false);
  assert.equal(g.canSwap(0, 4), false);
  // A normal anchored triple can still exchange with a pair plus singleton.
  assert.deepEqual(g.swapTargetIndices(3, 0), [0, 1, 2]);
  assert.equal(g.move(0, 3), false);
  assert.deepEqual(years(g), [5, 6, 4, 1, 2, 3, 7]);
});

test('a neighboring unequal group cannot rotate across a locked slot', () => {
  const g = makeGame(4, 5, 3, 1, 2, 6);
  g.check();
  assert.equal(g.canSwap(0, 2), false);
  assert.equal(g.canSwap(2, 0), false);
  assert.equal(g.move(0, 2), false);
  assert.deepEqual(years(g), [4, 5, 3, 1, 2, 6]);
});

test('equal-size groups can exchange across a locked slot without moving it', () => {
  const g = makeGame(4, 5, 3, 1, 2);
  g.check();
  assert.equal(g.canMove(2), false);
  assert.equal(g.canSwap(1, 4), true);
  assert.equal(g.move(1, 4), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5]);
  assert.deepEqual(g.relativeFeedback, ['adjacent', 'unchecked', 'unchecked', 'adjacent']);
  assert.equal(g.slots[2].feedback, 'correct');
  assert.equal(g.check(), 'won');
  assert.deepEqual(g.relativeFeedback, Array(4).fill('adjacent'));
});

test('selecting a member of a longer green chain moves the entire chain', () => {
  const g = makeGame(4, 5, 6, 1, 2, 3);
  g.check();
  assert.deepEqual(g.groupIndices(1), [0, 1, 2]);
  assert.deepEqual(g.groupIndices(4), [3, 4, 5]);
  assert.equal(g.move(1, 4), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(g.relativeFeedback, ['adjacent', 'adjacent', 'unchecked', 'adjacent', 'adjacent']);
});

test('ties use a consistent solution assignment without anchoring incorrect green chains', () => {
  const g = new TimelineGame([
    item(2, '2a'), item(2, '2b'), item(1), item(3),
  ], () => .999);
  g.check();
  assert.deepEqual(feedback(g), ['incorrect', 'correct', 'incorrect', 'correct']);
  assert.deepEqual(g.relativeFeedback, ['ordered', 'reversed', 'ordered']);
  // The already-correct 2 gets its own rank; the other 2 must stay movable.
  assert.equal(g.canMove(1), false);
  assert.equal(g.canMove(0), true);
  assert.equal(g.move(0, 2), true);
  assert.equal(g.check(), 'won');
});

test('hovering the second card with the first card of a pair shifts it right by one', () => {
  const g = makeGame(1, 3, 4, 2, 5);
  g.check();
  assert.deepEqual(g.swapTargetIndices(1, 2), [2, 3]);
  assert.equal(g.move(1, 2), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5]);
  assert.deepEqual(feedback(g), ['correct', 'unchecked', 'unchecked', 'unchecked', 'correct']);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'adjacent', 'unchecked']);
});

test('hovering the first card with the second card of a pair shifts it left by one', () => {
  const g = makeGame(1, 4, 2, 3, 5);
  g.check();
  assert.deepEqual(g.swapTargetIndices(3, 2), [1, 2]);
  assert.equal(g.move(3, 2), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'adjacent', 'unchecked', 'unchecked']);
});

test('a triple moves one slot using its middle card as the anchor', () => {
  const g = makeGame(1, 3, 4, 5, 2, 6);
  g.check();
  assert.deepEqual(g.swapTargetIndices(2, 3), [2, 3, 4]);
  assert.equal(g.move(2, 3), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'unchecked', 'adjacent', 'adjacent', 'unchecked']);
});

test('a triple can shift two slots over a whole green pair but not just one member', () => {
  const g = makeGame(1, 4, 5, 6, 2, 3, 7);
  g.check();
  assert.equal(g.canSwap(1, 2), false);
  assert.equal(g.canSwap(2, 2), false);
  assert.deepEqual(g.swapTargetIndices(1, 3), [3, 4, 5]);
  assert.equal(g.move(1, 3), true);
  assert.deepEqual(years(g), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(g.relativeFeedback, ['unchecked', 'adjacent', 'unchecked', 'adjacent', 'adjacent', 'unchecked']);
});

test('short shifts cannot enter a locked slot', () => {
  const g = makeGame(4, 5, 3, 1, 2);
  g.check();
  assert.deepEqual(g.swapTargetIndices(0, 1), []);
  assert.equal(g.move(0, 1), false);
  assert.deepEqual(years(g), [4, 5, 3, 1, 2]);
});

test('last check snapshot preserves order and both grading layers after a swap', () => {
  const g = makeGame(4, 2, 1, 3, 5);
  assert.equal(g.lastCheck, null);
  g.check();
  const snapshot = g.lastCheck!;
  const checkedYears = snapshot.slots.map(slot => slot.item.year);
  const checkedFeedback = snapshot.slots.map(slot => slot.feedback);
  const checkedPairs = [...snapshot.relativeFeedback];
  assert.equal(g.move(0, 2), true);
  assert.deepEqual(years(g), [1, 2, 4, 3, 5]);
  assert.notDeepEqual(g.relativeFeedback, checkedPairs);
  assert.deepEqual(g.lastCheck!.slots.map(slot => slot.item.year), checkedYears);
  assert.deepEqual(g.lastCheck!.slots.map(slot => slot.feedback), checkedFeedback);
  assert.deepEqual(g.lastCheck!.relativeFeedback, checkedPairs);
  assert.equal(g.checksRemaining, 2);
  g.check();
  assert.deepEqual(g.lastCheck!.slots.map(slot => slot.item.year), years(g));
  assert.deepEqual(g.lastCheck!.relativeFeedback, g.relativeFeedback);
});

test('last check snapshot remains unchanged during the loss solution reveal', () => {
  const g = makeGame(3, 2, 1);
  g.check();
  g.check();
  g.check();
  assert.equal(g.revealNextSwap() !== null, true);
  assert.deepEqual(years(g), [1, 2, 3]);
  assert.deepEqual(g.lastCheck!.slots.map(slot => slot.item.year), [3, 2, 1]);
});

test('alternate insertion preview does not change game state and commit shifts cards', () => {
  const g = makeGame(4, 2, 1, 3, 5);
  assert.deepEqual(g.insertionOrder(0, 2), [1, 2, 0, 3, 4]);
  assert.deepEqual(years(g), [4, 2, 1, 3, 5]);
  assert.equal(g.insert(0, 2), true);
  assert.deepEqual(years(g), [2, 1, 4, 3, 5]);
  assert.equal(g.insert(3, 1), true);
  assert.deepEqual(years(g), [2, 3, 1, 4, 5]);
  assert.equal(g.checksRemaining, 3);
  assert.equal(g.insert(0, 0), false);
  assert.equal(g.insert(0, -1), false);
});

test('insertion is permanently disabled by the first check; ordinary swaps remain available', () => {
  const g = makeGame(4, 2, 1, 3, 5);
  g.check();
  assert.equal(g.insertionOrder(0, 2), null);
  assert.equal(g.insert(0, 2), false);
  assert.deepEqual(years(g), [4, 2, 1, 3, 5]);
  assert.equal(g.move(0, 2), true);
});

test('puzzle years support integer dates and inclusive ordered ranges', () => {
  for (const valid of [1920, [1900, 1930], [1920, 1920], [-100, -50]]) {
    assert.equal(isPuzzleYear(valid), true);
  }
  for (const invalid of [[1930, 1900], [1900], [1900, 1920, 1930], [1900, 1920.5], ['1900', 1920], '1920', null]) {
    assert.equal(isPuzzleYear(invalid), false);
  }
  assert.deepEqual(yearBounds(1920), [1920, 1920]);
  assert.deepEqual(yearBounds([1900, 1930]), [1900, 1930]);
});

test('a point inside an inclusive range is correct in either order', () => {
  for (const dates of [[item(1920), item([1900, 1930])], [item([1900, 1930]), item(1920)]]) {
    const g = new TimelineGame([item(1800), ...dates, item(2000)], () => .999);
    assert.equal(g.check(), 'won');
    assert.deepEqual(g.relativeFeedback, ['adjacent', 'adjacent', 'adjacent']);
    assert.deepEqual(feedback(g), Array(4).fill('correct'));
  }
});

test('ranges sharing an endpoint or overlapping another range can appear in either order', () => {
  const a = item([1900, 1920]);
  const b = item([1920, 1940]);
  for (const dates of [[a, b], [b, a]]) {
    const g = new TimelineGame(dates, () => .999);
    assert.equal(g.check(), 'won');
  }
});

test('disjoint ranges must be in order', () => {
  const g = new TimelineGame([item([1940, 1950]), item([1900, 1920])], () => .999);
  assert.equal(g.check(), 'playing');
  assert.deepEqual(g.relativeFeedback, ['reversed']);
  assert.deepEqual(feedback(g), ['incorrect', 'incorrect']);
  assert.equal(g.move(0, 1), true);
  assert.equal(g.check(), 'won');
});

test('overlap is not transitive: chained overlapping neighbors cannot hide a reversed disjoint pair', () => {
  const a = item([1900, 1910], 'a');
  const b = item([1905, 1925], 'b');
  const c = item([1920, 1930], 'c');
  const g = new TimelineGame([c, b, a], () => .999);
  assert.equal(g.check(), 'playing');
  assert.deepEqual(feedback(g), ['incorrect', 'correct', 'incorrect']);
  assert.equal(g.move(0, 2), true);
  assert.equal(g.check(), 'won');
  assert.deepEqual(g.slots.map(slot => slot.item.id), ['a', 'b', 'c']);
});

test('range loss reveal reaches a consistent solution without moving locked slots', () => {
  const g = new TimelineGame([item(2000), item([1900, 1930]), item(1920), item(1800)], () => .999);
  g.check();
  const locked = g.slots.flatMap((slot, i) => slot.feedback === 'correct' ? [[i, slot.item.id] as const] : []);
  assert.deepEqual(locked, [[1, '1900,1930'], [2, '1920']]);
  g.check();
  assert.equal(g.check(), 'lost');
  while (g.revealNextSwap()) {}
  assert.deepEqual(g.slots.map(slot => slot.item.id), ['1800', '1900,1930', '1920', '2000']);
  assert.deepEqual(feedback(g), Array(4).fill('correct'));
  assert.deepEqual(g.relativeFeedback, Array(3).fill('adjacent'));
  for (const [i, id] of locked) assert.equal(g.slots[i].item.id, id);
});
