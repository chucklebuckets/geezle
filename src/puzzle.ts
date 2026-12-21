/** A single year or an inclusive [first year, last year] range. */
export type PuzzleYear = number | readonly [number, number];

export function yearBounds(year: PuzzleYear): readonly [number, number] {
  return typeof year === 'number' ? [year, year] : year;
}

export function isPuzzleYear(value: unknown): value is PuzzleYear {
  if (typeof value === 'number') return Number.isInteger(value);
  return Array.isArray(value) && value.length === 2 &&
    typeof value[0] === 'number' && Number.isInteger(value[0]) &&
    typeof value[1] === 'number' && Number.isInteger(value[1]) && value[0] <= value[1];
}

export interface PuzzleItem {
  id: string;
  year: PuzzleYear;
  img: string;
  label: string;
  funFact?: string;
  category?: string;
}

/** JSON image paths are relative to the puzzle JSON, not the site root. */
export async function loadPuzzle(path: string): Promise<PuzzleItem[]> {
  const url = new URL(path, document.baseURI);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load puzzle (${response.status}).`);

  const data: unknown = await response.json();
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Puzzle must contain at least one item.');
  }

  const ids = new Set<string>();
  return data.map((item: unknown) => {
    if (!isPuzzleItem(item) || ids.has(item.id)) {
      throw new Error('Puzzle items must have unique IDs, integer years or ordered [start, end] ranges, labels, and image paths.');
    }
    ids.add(item.id);
    return { ...item, img: new URL(item.img, url).href };
  });
}

function isPuzzleItem(item: unknown): item is PuzzleItem {
  if (typeof item !== 'object' || item === null) return false;
  const value = item as Record<string, unknown>;
  return (
    typeof value.id === 'string' && value.id.length > 0 &&
    isPuzzleYear(value.year) &&
    typeof value.img === 'string' && value.img.length > 0 &&
    typeof value.label === 'string' && value.label.length > 0 &&
    (value.funFact === undefined || typeof value.funFact === 'string') &&
    (value.category === undefined || typeof value.category === 'string')
  );
}
