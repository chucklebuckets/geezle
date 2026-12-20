import { TimelineGame, type RelativeFeedback } from './game.ts';
import { loadPuzzle } from './puzzle.ts';

// Temporary sample puzzle navigation. A page reload gives each selection
// a clean game state, including any in-progress solution animation.
const PUZZLE_PATHS = {
  '1': './puzzles/sample-1/puzzle.json',
  '2': './puzzles/sample-2/puzzle.json',
  '3': './puzzles/sample-3/puzzle.json',
} as const;
const requestedPuzzle = new URLSearchParams(window.location.search).get('puzzle');
const selectedPuzzle = requestedPuzzle === '2' || requestedPuzzle === '3' ? requestedPuzzle : '1';
const PUZZLE_PATH = PUZZLE_PATHS[selectedPuzzle];
document.querySelectorAll<HTMLButtonElement>('.puzzle-select button').forEach(button => {
  button.setAttribute('aria-pressed', String(button.value === selectedPuzzle));
});

const timeline = document.querySelector<HTMLOListElement>('#timeline')!;
const gameSection = document.querySelector<HTMLElement>('#game')!;
const status = document.querySelector<HTMLElement>('#status')!;
const checks = document.querySelector<HTMLElement>('#checks')!;
const checkButton = document.querySelector<HTMLButtonElement>('#check')!;
const result = document.querySelector<HTMLElement>('#result')!;
const resultMessage = document.querySelector<HTMLElement>('#result-message')!;

let game: TimelineGame;

const relativeDescription: Record<RelativeFeedback, string> = {
  unchecked: '',
  adjacent: 'next item is adjacent in the solution',
  ordered: 'next item is in order but not adjacent',
  reversed: 'next item is earlier',
};

function render(): void {
  timeline.replaceChildren();
  game.slots.forEach((slot, index) => {
    const tile = document.createElement('li');
    tile.className = `tile ${slot.feedback}`;
    tile.dataset.index = String(index);
    tile.dataset.itemId = slot.item.id;
    const before = game.relativeFeedback[index - 1] ?? 'unchecked';
    const after = game.relativeFeedback[index] ?? 'unchecked';
    tile.dataset.before = before;
    tile.dataset.after = after;
    tile.setAttribute('aria-label', `Slot ${index + 1}: ${slot.item.label}${slot.feedback === 'correct' ? ', correct and locked' : slot.feedback === 'incorrect' ? ', incorrect' : ''}${after === 'unchecked' ? '' : ', ' + relativeDescription[after]}`);
    if (game.canMove(index)) tile.classList.add('movable');

    const imageBox = document.createElement('div');
    imageBox.className = 'image-box';
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    const placeholder = document.createElement('span');
    placeholder.className = 'missing-image';
    placeholder.textContent = 'Image placeholder';
    placeholder.hidden = true;
    image.addEventListener('error', () => {
      image.hidden = true;
      placeholder.hidden = false;
    });
    image.src = slot.item.img;
    imageBox.append(image, placeholder);

    const label = document.createElement('div');
    label.className = 'tile-label';
    label.textContent = slot.item.label;
    tile.append(imageBox, label);
    timeline.append(tile);
  });

  checks.textContent = `${game.checksRemaining} checks remaining`;
  checkButton.disabled = game.outcome !== 'playing';
  status.textContent = game.checksUsed === 0
    ? 'Drag one tile onto another to swap their positions.'
    : 'Drag tiles or green-linked groups to swap them. Correct slots are locked.';

  if (game.outcome !== 'playing') {
    status.hidden = true;
    result.hidden = false;
    resultMessage.textContent = game.outcome === 'won' ? 'You win!!' : 'You lose';
  }
}

// Animate the solution reveal using the cards' previous screen positions.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function positions(): Map<string, DOMRect> {
  return new Map(Array.from(timeline.querySelectorAll<HTMLElement>('.tile'),
    tile => [tile.dataset.itemId!, tile.getBoundingClientRect()]));
}

function animatePositions(before: Map<string, DOMRect>, duration: number, arc = false): Promise<void> {
  const animations: Promise<unknown>[] = [];
  for (const tile of timeline.querySelectorAll<HTMLElement>('.tile')) {
    tile.getAnimations().forEach(animation => animation.cancel());
    const previous = before.get(tile.dataset.itemId!);
    if (!previous) continue;
    const next = tile.getBoundingClientRect();
    const x = previous.left - next.left;
    const y = previous.top - next.top;
    if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
    const keyframes: Keyframe[] = [{ transform: `translate(${x}px, ${y}px)` }];
    if (arc) {
      // Opposite arcs separate the two cards as they pass each other.
      const length = Math.hypot(x, y);
      const lift = Math.min(34, length / 4);
      keyframes.push({
        transform: `translate(${x / 2 - y / length * lift}px, ${y / 2 + x / length * lift}px)`,
        offset: .5,
      });
    }
    keyframes.push({ transform: 'translate(0, 0)' });
    const animation = tile.animate(keyframes,
      { duration: reducedMotion.matches ? 0 : duration, easing: 'ease-in-out' });
    animations.push(animation.finished.catch(() => undefined));
  }
  return Promise.all(animations).then(() => undefined);
}

interface Drag {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  tiles: HTMLElement[];
  ghost: HTMLElement | null;
  targets: HTMLElement[];
}
let drag: Drag | null = null;

function tileAt(x: number, y: number): HTMLElement | null {
  const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>('.tile');
  return tile && timeline.contains(tile) ? tile : null;
}

timeline.addEventListener('pointerdown', event => {
  if (drag || !event.isPrimary || event.button !== 0) return;
  const tile = (event.target as HTMLElement).closest<HTMLElement>('.tile');
  if (!tile) return;
  const index = Number(tile.dataset.index);
  if (!game.canMove(index)) return;
  drag = {
    index, pointerId: event.pointerId,
    startX: event.clientX, startY: event.clientY,
    tiles: game.groupIndices(index).map(i => timeline.children[i] as HTMLElement),
    ghost: null, targets: [],
  };
  timeline.setPointerCapture(event.pointerId);
});

timeline.addEventListener('pointermove', event => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    const gap = 8;
    const width = drag.tiles.reduce((sum, tile) => sum + tile.offsetWidth, 0) +
      gap * (drag.tiles.length - 1);
    ghost.style.width = `${Math.min(width, window.innerWidth - 16)}px`;
    ghost.style.gridTemplateColumns = `repeat(${drag.tiles.length}, minmax(0, 1fr))`;
    // Keep the grabbed member, not the middle of the whole chain, under
    // the pointer. A neighboring unequal-group exchange may instead shift
    // the group into an overlapping footprint, shown by the hover outline.
    const grabbedOffset = drag.index - Number(drag.tiles[0].dataset.index);
    const ghostWidth = Math.min(width, window.innerWidth - 16);
    const cardWidth = (ghostWidth - gap * (drag.tiles.length - 1)) / drag.tiles.length;
    const anchorX = grabbedOffset * (cardWidth + gap) + cardWidth / 2;
    ghost.style.transform = `translate(-${anchorX}px, -50%)`;
    drag.tiles.forEach(tile => {
      ghost.append(tile.cloneNode(true));
      tile.classList.add('dragging');
    });
    document.body.append(ghost);
    drag.ghost = ghost;
  }
  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;

  const target = tileAt(event.clientX, event.clientY);
  drag.targets.forEach(tile => tile.classList.remove('drop-target'));
  const to = target ? Number(target.dataset.index) : -1;
  drag.targets = game.swapTargetIndices(drag.index, to)
    .map(index => timeline.children[index] as HTMLElement);
  drag.targets.forEach(tile => tile.classList.add('drop-target'));
});

function finishDrag(event: PointerEvent, commit: boolean): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const active = drag;
  drag = null;
  const target = commit && active.ghost ? tileAt(event.clientX, event.clientY) : null;
  active.ghost?.remove();
  active.tiles.forEach(tile => tile.classList.remove('dragging'));
  active.targets.forEach(tile => tile.classList.remove('drop-target'));
  if (timeline.hasPointerCapture(event.pointerId)) timeline.releasePointerCapture(event.pointerId);
  // The same swap planner drives the hover footprint and the committed move.
  // Invalid drops and canceled drags leave the board untouched.
  if (target && game.move(active.index, Number(target.dataset.index))) render();
}

timeline.addEventListener('pointerup', event => finishDrag(event, true));
timeline.addEventListener('pointercancel', event => finishDrag(event, false));
timeline.addEventListener('lostpointercapture', event => finishDrag(event, false));

const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

async function revealSolution(): Promise<void> {
  // Give the player time to see the final check before moving any cards.
  await delay(600);
  while (true) {
    const before = positions();
    const swap = game.revealNextSwap();
    if (!swap) break;
    render();
    const pair = [swap.from, swap.to].map(index => timeline.children[index] as HTMLElement);
    pair.forEach(tile => tile.classList.add('reveal-moving'));
    timeline.classList.add('revealing');
    await animatePositions(before, 650, true);
    timeline.classList.remove('revealing');
    await delay(300);
    pair.forEach(tile => tile.classList.remove('reveal-moving'));
  }
}

// Revealed only once the board is in its final chronological order.
async function revealYears(): Promise<void> {
  await delay(400);
  for (const [index, slot] of game.slots.entries()) {
    const tile = timeline.children[index] as HTMLElement;
    const imageBox = tile.querySelector<HTMLElement>('.image-box')!;
    const year = document.createElement('span');
    year.className = 'year-overlay';
    year.textContent = String(slot.item.year);
    year.setAttribute('aria-hidden', 'true');
    imageBox.append(year);
    // The tile already has an accessible label; include the newly shown year.
    tile.setAttribute('aria-label', `${tile.getAttribute('aria-label')}, year ${slot.item.year}`);
    if (index < game.slots.length - 1) await delay(110);
  }
}

async function revealEndGame(outcome: 'won' | 'lost'): Promise<void> {
  if (outcome === 'lost') await revealSolution();
  await revealYears();
}

checkButton.addEventListener('click', () => {
  if (drag || game.outcome !== 'playing') return;
  const outcome = game.check();
  render();
  if (outcome !== 'playing') void revealEndGame(outcome);
});

async function start(): Promise<void> {
  try {
    game = new TimelineGame(await loadPuzzle(PUZZLE_PATH));
    gameSection.hidden = false;
    render();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load puzzle.';
  }
}

void start();
