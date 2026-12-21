import { TimelineGame, type RelativeFeedback, type CheckSnapshot } from './game.ts';
import { loadPuzzle } from './puzzle.ts';

import { isPuzzleDate, loadArchive, localDateKey, selectedDate, setupArchive } from './archive.ts';

const timeline = document.querySelector<HTMLOListElement>('#timeline')!;
const gameSection = document.querySelector<HTMLElement>('#game')!;
const status = document.querySelector<HTMLElement>('#status')!;
const checks = document.querySelector<HTMLElement>('#checks')!;
const checkButton = document.querySelector<HTMLButtonElement>('#check')!;
const lastCheckButton = document.querySelector<HTMLButtonElement>('#last-check')!;
const altMouseButton = document.querySelector<HTMLButtonElement>('#alt-mouse')!;
const result = document.querySelector<HTMLElement>('#result')!;
const resultMessage = document.querySelector<HTMLElement>('#result-message')!;

let game: TimelineGame;
let altMouse = false;
let previewingLastCheck = false;
let transitioning = false;
let transitionSerial = 0;

const relativeDescription: Record<RelativeFeedback, string> = {
  unchecked: '',
  adjacent: 'next item is adjacent in the solution',
  ordered: 'next item is in order but not adjacent',
  reversed: 'next item is earlier',
};

function renderBoard(snapshot?: CheckSnapshot): void {
  timeline.replaceChildren();
  const board = snapshot ?? game;
  board.slots.forEach((slot, index) => {
    const tile = document.createElement('li');
    tile.className = `tile ${slot.feedback}`;
    tile.dataset.index = String(index);
    tile.dataset.itemId = slot.item.id;
    const before = board.relativeFeedback[index - 1] ?? 'unchecked';
    const after = board.relativeFeedback[index] ?? 'unchecked';
    tile.dataset.before = before;
    tile.dataset.after = after;
    tile.setAttribute(
      'aria-label',
      `Slot ${index + 1}: ${slot.item.label}${slot.feedback === 'correct' ? ', correct and locked' : slot.feedback === 'incorrect' ? ', incorrect' : ''}${after === 'unchecked' ? '' : ', ' + relativeDescription[after]}`,
    );
    if (!snapshot && game.canMove(index)) tile.classList.add('movable');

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
    if (before === 'adjacent' || after === 'adjacent') {
      const outline = document.createElement('span');
      outline.className = 'clump-outline';
      outline.setAttribute('aria-hidden', 'true');
      tile.append(outline);
    }
    timeline.append(tile);
  });
}

function updateControls(): void {
  checks.textContent = `${game.checksRemaining} checks remaining`;
  checkButton.disabled = game.outcome !== 'playing' || previewingLastCheck || transitioning;
  lastCheckButton.disabled = game.outcome !== 'playing' || !game.lastCheck;
  lastCheckButton.classList.toggle('viewing', previewingLastCheck);
  altMouse = altMouse && game.checksUsed === 0 && game.outcome === 'playing';
  altMouseButton.disabled = game.checksUsed > 0 || game.outcome !== 'playing';
  altMouseButton.setAttribute('aria-pressed', String(altMouse));
  status.textContent = altMouse
    ? 'Put the timeline in chronological order! Drag tiles to order them.'
    : game.checksUsed === 0
      ? 'Put the timeline in chronological order! Drag tiles to swap them.'
      : 'Put the timeline in chronological order! Drag tiles or green clumps to swap them. Correct slots are locked in.';

  if (game.outcome !== 'playing') {
    status.hidden = true;
    result.hidden = false;
    resultMessage.textContent = game.outcome === 'won' ? 'You win!!' : 'You lose';
  }
}

function render(): void {
  renderBoard();
  updateControls();
}

// Animate the solution reveal using the cards' previous screen positions.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function positions(): Map<string, DOMRect> {
  return new Map(
    Array.from(timeline.querySelectorAll<HTMLElement>('.tile'), (tile) => [
      tile.dataset.itemId!,
      tile.getBoundingClientRect(),
    ]),
  );
}

function animatePositions(
  before: Map<string, DOMRect>,
  duration: number,
  arc = false,
): Promise<void> {
  const animations: Promise<unknown>[] = [];
  for (const tile of timeline.querySelectorAll<HTMLElement>('.tile')) {
    tile.getAnimations().forEach((animation) => animation.cancel());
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
        transform: `translate(${x / 2 - (y / length) * lift}px, ${y / 2 + (x / length) * lift}px)`,
        offset: 0.5,
      });
    }
    keyframes.push({ transform: 'translate(0, 0)' });
    const animation = tile.animate(keyframes, {
      duration: reducedMotion.matches ? 0 : duration,
      easing: 'ease-in-out',
    });
    animations.push(animation.finished.catch(() => undefined));
  }
  return Promise.all(animations).then(() => undefined);
}

// Both preview directions start from the cards' current visual (possibly
// mid-animation) positions, so a quick enter/leave does not create jumps.
function animateBoardChange(before: Map<string, DOMRect>, duration = 250): void {
  const serial = ++transitionSerial;
  transitioning = true;
  updateControls();
  void animatePositions(before, duration).then(() => {
    if (serial !== transitionSerial) return;
    transitioning = false;
    updateControls();
  });
}

function viewLastCheck(show: boolean): void {
  if (
    !game ||
    game.outcome !== 'playing' ||
    drag ||
    !game.lastCheck ||
    show === previewingLastCheck
  )
    return;
  const before = positions();
  previewingLastCheck = show;
  timeline.classList.toggle('last-check-preview', show);
  timeline.setAttribute(
    'aria-label',
    show ? 'Timeline as of last check' : 'Timeline, oldest to newest',
  );
  renderBoard(show ? game.lastCheck : undefined);
  animateBoardChange(before);
}

lastCheckButton.addEventListener('pointerenter', () => viewLastCheck(true));
lastCheckButton.addEventListener('pointerleave', () => viewLastCheck(false));
lastCheckButton.addEventListener('focus', () => {
  if (lastCheckButton.matches(':focus-visible')) viewLastCheck(true);
});
lastCheckButton.addEventListener('blur', () => viewLastCheck(false));
lastCheckButton.addEventListener('pointerup', (event) => {
  if (event.pointerType === 'touch') viewLastCheck(false);
});
lastCheckButton.addEventListener('pointercancel', () => viewLastCheck(false));

altMouseButton.addEventListener('click', () => {
  if (!game || game.checksUsed || game.outcome !== 'playing' || drag || transitioning) return;
  altMouse = !altMouse;
  updateControls();
});

function lockedFeedback(tile: HTMLElement, pointerType: string): void {
  tile.classList.remove('locked-feedback');
  void tile.offsetWidth;
  tile.classList.add('locked-feedback');
  if (pointerType === 'touch') navigator.vibrate?.(30);
}

interface InsertionPreview {
  original: HTMLElement[];
  cells: { x: number; y: number; width: number; height: number }[];
  index: number;
}

interface Drag {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  tiles: HTMLElement[];
  ghost: HTMLElement | null;
  targets: HTMLElement[];
  insertion: InsertionPreview | null;
}
let drag: Drag | null = null;

function tileAt(x: number, y: number): HTMLElement | null {
  const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>('.tile');
  return tile && timeline.contains(tile) ? tile : null;
}

timeline.addEventListener('pointerdown', (event) => {
  if (drag || previewingLastCheck || transitioning || !event.isPrimary || event.button !== 0)
    return;
  const tile = (event.target as HTMLElement).closest<HTMLElement>('.tile');
  if (!tile) return;
  const index = Number(tile.dataset.index);
  if (!game.canMove(index)) {
    if (game.outcome === 'playing' && tile.classList.contains('correct'))
      lockedFeedback(tile, event.pointerType);
    return;
  }
  const original = Array.from(timeline.children) as HTMLElement[];
  const bounds = timeline.getBoundingClientRect();
  const insertion = altMouse
    ? {
        original,
        index,
        cells: original.map((card) => {
          const rect = card.getBoundingClientRect();
          return {
            x: rect.left - bounds.left,
            y: rect.top - bounds.top,
            width: rect.width,
            height: rect.height,
          };
        }),
      }
    : null;
  drag = {
    index,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    tiles: game.groupIndices(index).map((i) => timeline.children[i] as HTMLElement),
    ghost: null,
    targets: [],
    insertion,
  };
  timeline.setPointerCapture(event.pointerId);
});

function insertionIndex(active: Drag, x: number, y: number): number | null {
  const bounds = timeline.getBoundingClientRect();
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null;
  let closest = active.index;
  let distance = Infinity;
  active.insertion!.cells.forEach((cell, index) => {
    const d = Math.hypot(
      x - bounds.left - cell.x - cell.width / 2,
      y - bounds.top - cell.y - cell.height / 2,
    );
    if (d < distance) {
      distance = d;
      closest = index;
    }
  });
  return closest;
}

function previewInsertion(active: Drag, to: number): void {
  const preview = active.insertion!;
  if (preview.index === to) return;
  const before = positions();
  const order = game.insertionOrder(active.index, to) ?? preview.original.map((_, index) => index);
  timeline.append(...order.map((index) => preview.original[index]));
  preview.index = to;
  void animatePositions(before, 150);
}

timeline.addEventListener('pointermove', (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    const gap = 8;
    const width =
      drag.tiles.reduce((sum, tile) => sum + tile.offsetWidth, 0) + gap * (drag.tiles.length - 1);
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
    drag.tiles.forEach((tile) => {
      ghost.append(tile.cloneNode(true));
      tile.classList.add(drag!.insertion ? 'insertion-gap' : 'dragging');
    });
    document.body.append(ghost);
    drag.ghost = ghost;
  }
  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;

  if (drag.insertion) {
    previewInsertion(drag, insertionIndex(drag, event.clientX, event.clientY) ?? drag.index);
    return;
  }

  const target = tileAt(event.clientX, event.clientY);
  drag.targets.forEach((tile) => tile.classList.remove('drop-target'));
  const to = target ? Number(target.dataset.index) : -1;
  drag.targets = game
    .swapTargetIndices(drag.index, to)
    .map((index) => timeline.children[index] as HTMLElement);
  drag.targets.forEach((tile) => tile.classList.add('drop-target'));
});

function finishDrag(event: PointerEvent, commit: boolean): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const active = drag;
  drag = null;
  const target =
    commit && active.ghost && !active.insertion ? tileAt(event.clientX, event.clientY) : null;
  const insertTo =
    commit && active.ghost && active.insertion
      ? insertionIndex(active, event.clientX, event.clientY)
      : null;
  const before = active.insertion && active.ghost ? positions() : null;
  active.ghost?.remove();
  active.tiles.forEach((tile) => tile.classList.remove('dragging', 'insertion-gap'));
  active.targets.forEach((tile) => tile.classList.remove('drop-target'));
  if (timeline.hasPointerCapture(event.pointerId)) timeline.releasePointerCapture(event.pointerId);

  if (active.insertion && active.ghost) {
    if (insertTo !== null) game.insert(active.index, insertTo);
    render();
    if (before) animateBoardChange(before, 150);
  } else if (target && game.move(active.index, Number(target.dataset.index))) render();
}

timeline.addEventListener('pointerup', (event) => finishDrag(event, true));
timeline.addEventListener('pointercancel', (event) => finishDrag(event, false));
timeline.addEventListener('lostpointercapture', (event) => finishDrag(event, false));
window.addEventListener('resize', () => {
  if (drag?.insertion)
    finishDrag(new PointerEvent('pointercancel', { pointerId: drag.pointerId }), false);
});

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

async function revealSolution(): Promise<void> {
  // Give the player time to see the final check before moving any cards.
  await delay(600);
  while (true) {
    const before = positions();
    const swap = game.revealNextSwap();
    if (!swap) break;
    render();
    const pair = [swap.from, swap.to].map((index) => timeline.children[index] as HTMLElement);
    pair.forEach((tile) => tile.classList.add('reveal-moving'));
    timeline.classList.add('revealing');
    await animatePositions(before, 650, true);
    timeline.classList.remove('revealing');
    await delay(300);
    pair.forEach((tile) => tile.classList.remove('reveal-moving'));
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
    const date = slot.item.year;
    let description: string;
    if (typeof date === 'number') {
      year.textContent = String(date);
      description = `year ${date}`;
    } else {
      year.classList.add('year-range');
      const first = document.createElement('span');
      first.textContent = String(date[0]);
      const arrow = document.createElement('span');
      arrow.className = 'year-range-arrow';
      arrow.textContent = '↓';
      const last = document.createElement('span');
      last.textContent = String(date[1]);
      year.append(first, arrow, last);
      description = `years ${date[0]} to ${date[1]}`;
    }
    year.setAttribute('aria-hidden', 'true');
    imageBox.append(year);
    // The tile already has an accessible label; include the newly shown year.
    tile.setAttribute('aria-label', `${tile.getAttribute('aria-label')}, ${description}`);
    if (index < game.slots.length - 1) await delay(110);
  }
}

async function revealEndGame(outcome: 'won' | 'lost'): Promise<void> {
  if (outcome === 'lost') await revealSolution();
  await revealYears();

  // Wait for the year overlays to finish fading in before showing feedback.
  const yearAnimations = Array.from(timeline.querySelectorAll('.year-overlay')).flatMap((overlay) =>
    overlay.getAnimations(),
  );
  await Promise.all(yearAnimations.map((animation) => animation.finished.catch(() => undefined)));

  const feedbackButton = document.querySelector<HTMLButtonElement>('#feedback-result');
  if (feedbackButton) feedbackButton.hidden = false;
}

checkButton.addEventListener('click', () => {
  if (drag || previewingLastCheck || transitioning || game.outcome !== 'playing') return;
  const outcome = game.check();
  render();
  if (outcome !== 'playing') void revealEndGame(outcome);
});

async function start(): Promise<void> {
  try {
    const today = localDateKey();
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('puzzle');
    const draft = import.meta.env.DEV ? params.get('draft') : null;
    const dates = await loadArchive(today);
    const date = selectedDate(dates, today, requested);
    setupArchive(dates, today, draft === null ? date : null);

    let path: string;
    if (draft !== null) {
      if (!isPuzzleDate(draft)) throw new Error('Use a YYYY-MM-DD date for draft puzzles.');
      path = './drafts/' + draft + '/puzzle.json';
    } else {
      if (date === null) {
        status.textContent =
          requested === null
            ? 'No puzzle available for today (' + today + '). Choose a date from Archive.'
            : 'That puzzle is not available. Choose a date from Archive.';
        return;
      }
      path = './puzzles/' + date + '/puzzle.json';
    }

    game = new TimelineGame(await loadPuzzle(path));
    gameSection.hidden = false;
    render();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load puzzle.';
  }
}

void start();
