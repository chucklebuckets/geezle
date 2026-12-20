import type { PuzzleItem } from './puzzle.ts';

export type Feedback = 'unchecked' | 'correct' | 'incorrect';
export type RelativeFeedback = 'unchecked' | 'adjacent' | 'ordered' | 'reversed';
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
  private pairs: RelativeFeedback[];
  private used = 0;
  private result: Outcome = 'playing';

  constructor(items: readonly PuzzleItem[], random = Math.random) {
    if (!items.length) throw new Error('A puzzle cannot be empty.');
    this.solution = items.map(item => item.year).sort((a, b) => a - b);
    this.board = shuffle(items, random).map(item => ({ item, feedback: 'unchecked' }));
    this.pairs = Array(this.board.length - 1).fill('unchecked');
  }

  get slots(): readonly Readonly<Slot>[] { return this.board; }
  get relativeFeedback(): readonly RelativeFeedback[] { return this.pairs; }
  get checksUsed(): number { return this.used; }
  get checksRemaining(): number { return MAX_CHECKS - this.used; }
  get outcome(): Outcome { return this.result; }

  private validIndex(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < this.board.length;
  }

  /** All indices belonging to the confirmed green chain containing this slot. */
  groupIndices(index: number): number[] {
    if (!this.validIndex(index)) return [];
    let start = index;
    let end = index;
    while (start > 0 && this.pairs[start - 1] === 'adjacent') start--;
    while (end < this.board.length - 1 && this.pairs[end] === 'adjacent') end++;
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  canMove(index: number): boolean {
    return this.result === 'playing' && this.validIndex(index) &&
      this.groupIndices(index).every(i => this.board[i].feedback !== 'correct');
  }

  /**
   * Anchor the grabbed member of a green group at the hovered index. The
   * destination must fit the entire group. It may overlap the source for
   * short shifts, but cannot consume only part of any other green group.
   */
  private anchoredTargetIndices(from: number, to: number): number[] {
    if (from === to || !this.canMove(from) || !this.validIndex(to)) return [];
    const source = this.groupIndices(from);
    const offset = from - source[0];
    const start = to - offset;
    const end = start + source.length - 1;
    if (!this.validIndex(start) || !this.validIndex(end)) return [];
    // Boundaries inside the moving group are allowed during a short shift.
    // Boundaries in any other green chain would split that chain.
    if (!source.includes(start) && this.pairs[start - 1] === 'adjacent') return [];
    if (!source.includes(end) && this.pairs[end] === 'adjacent') return [];
    const target = Array.from({ length: source.length }, (_, i) => start + i);
    if (target.some(i => this.board[i].feedback === 'correct')) return [];
    return target;
  }

  /** Provide a single plan used by both the hover preview and the actual move. */
  private swapPlan(from: number, to: number): { order: number[]; destination: number[] } | null {
    if (!this.canMove(from) || !this.canMove(to)) return null;
    const source = this.groupIndices(from);
    const target = this.anchoredTargetIndices(from, to);
    const order = Array.from({ length: this.board.length }, (_, i) => i);

    if (target.length) {
      const entering = target.filter(index => !source.includes(index));
      if (entering.length < source.length) {
        // Overlapping footprints rotate the newly entered slots around the
        // intact source group, shifting the anchor exactly as requested.
        const start = Math.min(source[0], target[0]);
        const combined = target[0] > source[0]
          ? [...entering, ...source]
          : [...source, ...entering];
        order.splice(start, combined.length, ...combined);
      } else {
        // Preserve ordinary disjoint block swaps whenever the footprint fits.
        source.forEach((index, i) => {
          order[index] = target[i];
          order[target[i]] = index;
        });
      }
      return { order, destination: target };
    }

    // If the anchored footprint cannot fit, allow two immediately neighboring
    // groups of unequal sizes to exchange places inside their combined slots.
    // Neither group may contain a locked card; no other card changes position.
    const neighbor = this.groupIndices(to);
    if (neighbor.length === source.length) return null;
    const sourceOnLeft = source[source.length - 1] + 1 === neighbor[0];
    const sourceOnRight = neighbor[neighbor.length - 1] + 1 === source[0];
    if (!sourceOnLeft && !sourceOnRight) return null;
    const start = Math.min(source[0], neighbor[0]);
    const combined = sourceOnLeft ? [...neighbor, ...source] : [...source, ...neighbor];
    order.splice(start, combined.length, ...combined);
    const destinationStart = sourceOnLeft ? start + neighbor.length : start;
    const destination = source.map((_, offset) => destinationStart + offset);
    return { order, destination };
  }

  /** Exact slots the selected group would occupy after a valid drop. */
  swapTargetIndices(from: number, to: number): number[] {
    return this.swapPlan(from, to)?.destination ?? [];
  }

  canSwap(from: number, to: number): boolean {
    return this.swapPlan(from, to) !== null;
  }

  move(from: number, to: number): boolean {
    const plan = this.swapPlan(from, to);
    if (!plan) return false;
    const { order } = plan;

    const oldBoard = this.board;
    const oldPairs = this.pairs;
    this.board = order.map((oldIndex, newIndex) => oldIndex === newIndex
      ? oldBoard[oldIndex]
      : { item: oldBoard[oldIndex].item, feedback: 'unchecked' });
    this.pairs = order.slice(0, -1).map((left, index) => {
      const right = order[index + 1];
      if (right !== left + 1) return 'unchecked';
      const previous = oldPairs[left];
      // Confirmed green links travel with their group. Other feedback stays
      // only if both cards are still in their previous absolute positions.
      return previous === 'adjacent' || left === index ? previous : 'unchecked';
    });
    return true;
  }

  private gradePairs(): void {
    // Resolve equal years into an interchangeable matching solution, giving
    // already-correct absolute slots priority so a green group cannot be
    // accidentally anchored by only one correct tile.
    const ranks = new Map<number, number>();
    const available = new Map<number, number[]>();
    const usedRanks = new Set<number>();
    this.board.forEach((slot, index) => {
      if (slot.item.year === this.solution[index]) {
        ranks.set(index, index);
        usedRanks.add(index);
      }
    });
    this.solution.forEach((year, index) => {
      if (usedRanks.has(index)) return;
      const list = available.get(year) ?? [];
      list.push(index);
      available.set(year, list);
    });
    this.board.forEach((slot, index) => {
      if (!ranks.has(index)) ranks.set(index, available.get(slot.item.year)!.shift()!);
    });
    this.pairs = this.board.slice(0, -1).map((slot, index) => {
      const next = this.board[index + 1];
      if (slot.item.year > next.item.year) return 'reversed';
      return ranks.get(index + 1)! === ranks.get(index)! + 1 ? 'adjacent' : 'ordered';
    });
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
    this.gradePairs();
    return { from, to };
  }

  check(): Outcome {
    if (this.result !== 'playing') return this.result;
    this.used++;
    this.board = this.board.map((slot, index) => ({
      item: slot.item,
      feedback: slot.item.year === this.solution[index] ? 'correct' : 'incorrect',
    }));

    this.gradePairs();

    if (this.board.every(slot => slot.feedback === 'correct')) {
      this.result = 'won';
    } else if (this.used === MAX_CHECKS) {
      this.result = 'lost';
    }
    return this.result;
  }
}
