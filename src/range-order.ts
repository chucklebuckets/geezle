import { yearBounds, type PuzzleItem } from './puzzle.ts';

interface RangeSlot {
  readonly item: PuzzleItem;
  readonly feedback: string;
}

/**
 * Select one valid chronological order, maximizing the number of items that
 * remain in their current slots and keeping previously confirmed slots fixed.
 * Only strictly disjoint intervals impose chronological precedence.
 */
export function chooseRangeSolution(board: readonly RangeSlot[]): PuzzleItem[] {
  const n = board.length;
  const bounds = board.map(slot => yearBounds(slot.item.year));
  const bits = board.map((_, i) => 1n << BigInt(i));
  const prerequisites = bounds.map(([start]) => bounds.reduce(
    (mask, [, end], i) => end < start ? mask | bits[i] : mask, 0n));
  const locked = board.map(slot => slot.feedback === 'correct');

  // Most importantly, an already valid timeline is always accepted as-is.
  let prefix = 0n;
  let valid = true;
  for (let i = 0; i < n; i++) {
    if ((prerequisites[i] & prefix) !== prerequisites[i]) valid = false;
    prefix |= bits[i];
  }
  if (valid) return board.map(slot => slot.item);

  // Dynamic programming over placed subsets. Each state is a valid prefix;
  // the remaining best score is independent of the route taken to reach it.
  // Used only when a puzzle has a range, and intended for small daily puzzles.
  const memo = new Map<bigint, { score: number; choice: number }>();
  function best(mask: bigint, position: number): number {
    if (position === n) return 0;
    const cached = memo.get(mask);
    if (cached) return cached.score;

    let score = -Infinity;
    let choice = -1;
    // Try the current item first, then others in board order for stable ties.
    const candidates = locked[position] ? [position] :
      [position, ...board.map((_, i) => i).filter(i => i !== position && !locked[i])];
    for (const i of candidates) {
      if ((mask & bits[i]) !== 0n || (mask & prerequisites[i]) !== prerequisites[i]) continue;
      const next = best(mask | bits[i], position + 1) + (i === position ? 1 : 0);
      if (next > score) {
        score = next;
        choice = i;
        if (score === n - position) break;
      }
    }
    memo.set(mask, { score, choice });
    return score;
  }

  if (!Number.isFinite(best(0n, 0))) {
    throw new Error('No chronological order satisfies the locked positions.');
  }

  const solution: PuzzleItem[] = [];
  let mask = 0n;
  for (let position = 0; position < n; position++) {
    const i = memo.get(mask)!.choice;
    solution.push(board[i].item);
    mask |= bits[i];
  }
  return solution;
}
