/**
 * Fill empty rich-grid slots with QuietTube skeleton cards.
 *
 * Cards are inserted as direct children of the grid #contents, immediately
 * before ytd-continuation-item-renderer. Empty-slot count comes from the
 * *visible* last row (getBoundingClientRect), not DOM modulo arithmetic.
 */

export interface GridGhostsConfig {
  enabled: boolean;
  count: number;
}

const CARD_ATTR = 'data-quiettube-skeleton';
const CARD_CLASS = 'quiettube-skeleton-card';
const ROW_Y_TOLERANCE_PX = 12;

let active = false;
let columns = 4;
let observer: MutationObserver | null = null;
let scanScheduled = false;

function isDisplayed(el: Element): boolean {
  return el instanceof HTMLElement && getComputedStyle(el).display !== 'none';
}

function createCard(): HTMLElement {
  const card = document.createElement('div');
  card.className = CARD_CLASS;
  card.setAttribute(CARD_ATTR, '1');
  card.setAttribute('aria-hidden', 'true');
  card.innerHTML = `
    <div class="${CARD_CLASS}__thumb"></div>
    <div class="${CARD_CLASS}__meta">
      <div class="${CARD_CLASS}__avatar"></div>
      <div class="${CARD_CLASS}__text">
        <div class="${CARD_CLASS}__line ${CARD_CLASS}__line--title"></div>
        <div class="${CARD_CLASS}__line ${CARD_CLASS}__line--sub"></div>
        <div class="${CARD_CLASS}__line ${CARD_CLASS}__line--sub ${CARD_CLASS}__line--short"></div>
      </div>
    </div>
  `;
  return card;
}

function removeSkeletonsIn(parent: Element): void {
  parent.querySelectorAll(`:scope > [${CARD_ATTR}]`).forEach((el) => el.remove());
}

function cleanupAll(): void {
  document.querySelectorAll(`[${CARD_ATTR}]`).forEach((el) => el.remove());
}

/** Visible video items before continuation, in DOM order (flattened rows). */
function collectVideosBefore(contents: Element, continuation: Element): HTMLElement[] {
  const items: HTMLElement[] = [];

  const pushItem = (el: Element): void => {
    if (el instanceof HTMLElement && isDisplayed(el)) items.push(el);
  };

  // After a full-width break, only keep items from the newest run.
  const reset = (): void => {
    items.length = 0;
  };

  for (const child of contents.children) {
    if (child === continuation) break;
    if (child.hasAttribute(CARD_ATTR)) continue;

    if (
      child.tagName === 'YTD-RICH-SECTION-RENDERER' ||
      child.tagName === 'YTD-RICH-GRID-GROUP' ||
      child.tagName === 'YTD-CONTINUATION-ITEM-RENDERER'
    ) {
      reset();
      continue;
    }

    if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
      pushItem(child);
      continue;
    }

    if (child.tagName === 'YTD-RICH-GRID-ROW') {
      const rowContents = child.querySelector(':scope > #contents');
      if (!rowContents) continue;
      for (const el of rowContents.children) {
        if (
          el.tagName === 'YTD-RICH-SECTION-RENDERER' ||
          el.tagName === 'YTD-RICH-GRID-GROUP'
        ) {
          reset();
        } else if (el.tagName === 'YTD-RICH-ITEM-RENDERER') {
          pushItem(el);
        }
      }
    }
  }

  return items;
}

/**
 * How many skeleton cards to place:
 * - If the last visible video row is incomplete → fill only its empty slots
 * - If it is already full → one complete skeleton row for loading
 */
function skeletonCount(contents: Element, continuation: Element): number {
  // Measure without our skeletons so they don't affect the last-row cluster.
  removeSkeletonsIn(contents);

  const videos = collectVideosBefore(contents, continuation);
  if (videos.length === 0) return columns;

  const tops = videos.map((el) => el.getBoundingClientRect().top);
  const lastTop = Math.max(...tops);
  // Unlaid-out nodes report 0,0 — fall back to modulo.
  const laidOut = tops.some((top) => top !== 0 || videos.some((v) => v.getBoundingClientRect().height > 0));

  let lastRowCount: number;
  if (!laidOut) {
    lastRowCount = videos.length % columns || columns;
  } else {
    lastRowCount = tops.filter((top) => Math.abs(top - lastTop) <= ROW_Y_TOLERANCE_PX).length;
  }

  lastRowCount = Math.max(0, Math.min(columns, lastRowCount));
  const gap = columns - lastRowCount;
  return gap === 0 ? columns : gap;
}

function ensureSkeletonsFor(continuation: Element): void {
  const contents = continuation.parentElement;
  if (!contents) return;

  const needed = skeletonCount(contents, continuation);
  const existing = [
    ...contents.querySelectorAll(`:scope > [${CARD_ATTR}]`),
  ] as HTMLElement[];

  const frag = document.createDocumentFragment();
  const cards: HTMLElement[] = existing.slice(0, needed);

  while (cards.length < needed) cards.push(createCard());
  for (const extra of existing.slice(needed)) extra.remove();

  for (const card of cards) frag.append(card);
  contents.insertBefore(frag, continuation);
}

function scanGrid(grid: Element): void {
  const contents = grid.querySelector(':scope > #contents');
  if (!contents) return;

  const continuations = [
    ...contents.querySelectorAll(':scope > ytd-continuation-item-renderer'),
  ];
  if (continuations.length === 0) {
    removeSkeletonsIn(contents);
    return;
  }

  const continuation = continuations[continuations.length - 1]!;
  ensureSkeletonsFor(continuation);
}

function scanAll(): void {
  document.querySelectorAll('ytd-rich-grid-renderer').forEach((grid) => scanGrid(grid));
}

function scheduleScan(): void {
  if (scanScheduled) return;
  scanScheduled = true;
  requestAnimationFrame(() => {
    // Second frame so YouTube's row layout has settled before we measure.
    requestAnimationFrame(() => {
      scanScheduled = false;
      if (active) scanAll();
    });
  });
}

function isGridRelated(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (
    tag === 'YTD-CONTINUATION-ITEM-RENDERER' ||
    tag === 'YTD-RICH-ITEM-RENDERER' ||
    tag === 'YTD-RICH-GRID-ROW' ||
    tag === 'YTD-RICH-GRID-RENDERER'
  ) {
    return true;
  }
  return Boolean(
    node.querySelector?.(
      'ytd-continuation-item-renderer, ytd-rich-item-renderer, ytd-rich-grid-renderer',
    ),
  );
}

function onMutations(mutations: MutationRecord[]): void {
  let shouldScan = false;

  for (const mutation of mutations) {
    for (const node of mutation.removedNodes) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.hasAttribute?.(CARD_ATTR)) continue;
      if (isGridRelated(node)) shouldScan = true;
    }
    for (const node of mutation.addedNodes) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.hasAttribute?.(CARD_ATTR)) continue;
      if (isGridRelated(node)) shouldScan = true;
    }
  }

  if (shouldScan) scheduleScan();
}

function startObserver(): void {
  if (observer) return;
  observer = new MutationObserver(onMutations);
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
}

export function configureGridGhosts(config: GridGhostsConfig): void {
  const next = config.enabled && config.count > 0;
  columns = Math.min(8, Math.max(1, Math.floor(config.count || 1)));

  if (!next) {
    active = false;
    stopObserver();
    cleanupAll();
    return;
  }

  active = true;
  startObserver();
  scheduleScan();
}

export function isGridGhostsActive(): boolean {
  return active;
}
