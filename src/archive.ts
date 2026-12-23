/** Calendar dates are deliberately local, not UTC. */
export function localDateKey(date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

export function isPuzzleDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function puzzleDates(manifest: unknown): string[] {
  if (!Array.isArray(manifest) || !manifest.every(isPuzzleDate)) {
    throw new Error('Invalid puzzle archive.');
  }
  return [...new Set(manifest)].sort().reverse();
}

export function releasedDates(manifest: unknown, today: string): string[] {
  return puzzleDates(manifest).filter(date => date <= today);
}

export function selectedDate(dates: string[], today: string, requested: string | null): string | null {
  const date = requested ?? today;
  return isPuzzleDate(date) && dates.includes(date) ? date : null;
}

export async function loadPuzzleDates(): Promise<string[]> {
  const response = await fetch(new URL('./puzzles/index.json', document.baseURI), { cache: 'no-cache' });
  if (!response.ok) throw new Error('Could not load puzzle archive (' + response.status + ').');
  return puzzleDates(await response.json());
}

function puzzleLink(date: string | null): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('puzzle');
  if (date !== null) url.searchParams.set('puzzle', date);
  return url.href;
}

export function setupArchive(dates: string[], today: string, current: string | null): void {
  const open = document.querySelector<HTMLButtonElement>('#archive-open')!;
  const dialog = document.querySelector<HTMLDialogElement>('#archive')!;
  const todayContainer = document.querySelector<HTMLElement>('#archive-today')!;
  const list = document.querySelector<HTMLOListElement>('#archive-list')!;
  const empty = document.querySelector<HTMLElement>('#archive-empty')!;

  const makeLink = (label: string, date: string | null, active: boolean): HTMLAnchorElement => {
    const link = document.createElement('a');
    link.textContent = label;
    link.href = puzzleLink(date);
    if (active) link.setAttribute('aria-current', 'date');
    return link;
  };

  if (dates.includes(today)) {
    todayContainer.replaceChildren(makeLink('Today · ' + today, null, current === today));
  } else {
    todayContainer.textContent = 'No puzzle released today.';
  }

  const previous = dates.filter(date => date < today);
  list.replaceChildren(...previous.map(date => {
    const item = document.createElement('li');
    item.append(makeLink(date, date, current === date));
    return item;
  }));
  empty.hidden = previous.length > 0;
  open.disabled = false;
  open.addEventListener('click', () => dialog.showModal());
}
