import type { PuzzleItem } from './puzzle.ts';

export type Feedback = 'unchecked' | 'correct' | 'incorrect';
export type Outcome = 'playing' | 'won' | 'lost';

export interface Slot {
  item: PuzzleItem;
  feedback: Feedback;
}

export const MAX_CHECKS = 3;

/** Fisher–Yates: every permutation has equal probability. */
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Pure game rules. No DOM, styling, or asset loading. */
export class TimelineGame {
  private readonly solution: number[];
  private board: Slot[];
  private used = 0;
  private result: Outcome = 'playing';

  constructor(items: readonly PuzzleItem[], random = Math.random) {
    if (!items.length) throw new Error('A puzzle cannot be empty.');
    this.solution = items.map(item => item.year).sort((a, b) => a - b);
    this.board = shuffle(items, random).map(item => ({ item, feedback: 'unchecked' }));
  }

  get slots(): readonly Readonly<Slot>[] { return this.board; }
  get checksUsed(): number { return this.used; }
  get checksRemaining(): number { return MAX_CHECKS - this.used; }
  get outcome(): Outcome { return this.result; }

  canMove(index: number): boolean {
    return this.result === 'playing' && Number.isInteger(index) &&
      index >= 0 && index < this.board.length && this.board[index].feedback !== 'correct';
  }

  move(from: number, to: number): boolean {
    if (from === to || !this.canMove(from) || !this.canMove(to)) return false;

    // Only the two unlocked items exchange places, even before the first check.
    const first = this.board[from].item;
    const second = this.board[to].item;
    this.board[from] = { item: second, feedback: 'unchecked' };
    this.board[to] = { item: first, feedback: 'unchecked' };
    return true;
  }

  /**
   * After a loss, fix the oldest incorrect position with one swap.
   * Equal years are interchangeable, so already-correct slots never move.
   * Returns the swapped indices, or null when no reveal step is available.
   */
  revealNextSwap(): { from: number; to: number } | null {
    if (this.result !== 'lost') return null;
    const to = this.board.findIndex((slot, index) => slot.item.year !== this.solution[index]);
    if (to === -1) return null;
    const from = this.board.findIndex((slot, index) =>
      index > to && slot.item.year === this.solution[to] && slot.item.year !== this.solution[index],
    );
    // The remaining items are a permutation of the remaining required years.
    if (from === -1) throw new Error('Could not find the next solution item.');

    const first = this.board[from].item;
    const second = this.board[to].item;
    this.board[to] = { item: first, feedback: 'correct' };
    this.board[from] = {
      item: second,
      feedback: second.year === this.solution[from] ? 'correct' : 'incorrect',
    };
    return { from, to };
  }

  check(): Outcome {
    if (this.result !== 'playing') return this.result;
    this.used++;
    this.board = this.board.map((slot, index) => ({
      item: slot.item,
      feedback: slot.item.year === this.solution[index] ? 'correct' : 'incorrect',
    }));

    if (this.board.every(slot => slot.feedback === 'correct')) {
      this.result = 'won';
    } else if (this.used === MAX_CHECKS) {
      this.result = 'lost';
    }
    return this.result;
  }
}
