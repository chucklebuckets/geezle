import { TimelineGame } from './game.ts';
import { loadPuzzle } from './puzzle.ts';

// Change this path to select another handcrafted puzzle.
const PUZZLE_PATH = './puzzles/sample/puzzle.json';

const timeline = document.querySelector<HTMLOListElement>('#timeline')!;
const gameSection = document.querySelector<HTMLElement>('#game')!;
const status = document.querySelector<HTMLElement>('#status')!;
const checks = document.querySelector<HTMLElement>('#checks')!;
const checkButton = document.querySelector<HTMLButtonElement>('#check')!;
const result = document.querySelector<HTMLElement>('#result')!;
const resultMessage = document.querySelector<HTMLElement>('#result-message')!;

let game: TimelineGame;

function render(): void {
  timeline.replaceChildren();
  game.slots.forEach((slot, index) => {
    const tile = document.createElement('li');
    tile.className = `tile ${slot.feedback}`;
    tile.dataset.index = String(index);
    tile.dataset.itemId = slot.item.id;
    tile.setAttribute('aria-label', `Slot ${index + 1}: ${slot.item.label}${slot.feedback === 'correct' ? ', correct and locked' : slot.feedback === 'incorrect' ? ', incorrect' : ''}`);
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
  status.textContent = 'Drag one tile onto another to swap their positions.';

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
  tile: HTMLElement;
  ghost: HTMLElement | null;
  target: HTMLElement | null;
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
    tile, ghost: null, target: null,
  };
  timeline.setPointerCapture(event.pointerId);
});

timeline.addEventListener('pointermove', event => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    const ghost = drag.tile.cloneNode(true) as HTMLElement;
    ghost.classList.add('drag-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${drag.tile.offsetWidth}px`;
    document.body.append(ghost);
    drag.ghost = ghost;
    drag.tile.classList.add('dragging');
  }
  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;

  const target = tileAt(event.clientX, event.clientY);
  drag.target?.classList.remove('drop-target');
  const to = target ? Number(target.dataset.index) : -1;
  drag.target = target && to !== drag.index && game.canMove(to) ? target : null;
  drag.target?.classList.add('drop-target');
});

function finishDrag(event: PointerEvent, commit: boolean): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const active = drag;
  drag = null;
  const target = commit && active.ghost ? tileAt(event.clientX, event.clientY) : null;
  active.ghost?.remove();
  active.tile.classList.remove('dragging');
  active.target?.classList.remove('drop-target');
  if (timeline.hasPointerCapture(event.pointerId)) timeline.releasePointerCapture(event.pointerId);
  // A drop onto an unlocked tile exchanges exactly those two items.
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
    await animatePositions(before, 650, true);
    await delay(300);
    pair.forEach(tile => tile.classList.remove('reveal-moving'));
  }
}

checkButton.addEventListener('click', () => {
  if (drag || game.outcome !== 'playing') return;
  const outcome = game.check();
  render();
  if (outcome === 'lost') void revealSolution();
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
