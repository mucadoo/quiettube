/**
 * Fill empty rich-grid slots with QuietTube skeleton cards.
 * Inserted *before* the continuation sentinel so they share the same CSS grid
 * row as the last videos (continuation is full-width and would force a new row).
 */

export interface GridGhostsConfig {
  enabled: boolean;
  /** Items per row; used to size/fill skeleton slots. */
  count: number;
}

const ROW_ATTR = 'data-quiettube-skeleton-row';
const CARD_CLASS = 'quiettube-skeleton-card';

let active = false;
let columns = 4;
let observer: MutationObserver | null = null;
let scanScheduled = false;
const rowByContinuation = new WeakMap<Element, HTMLElement>();

function cleanupRow(continuation: Element): void {
  const row = rowByContinuation.get(continuation);
  if (row?.isConnected) row.remove();
  rowByContinuation.delete(continuation);
}

function cleanupAllRows(): void {
  document.querySelectorAll(`[${ROW_ATTR}]`).forEach((el) => el.remove());
}

function createCard(): HTMLElement {
  const card = document.createElement('div');
  card.className = CARD_CLASS;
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

function ensureSkeletonRow(continuation: Element): void {
  if (!continuation.parentElement) return;

  // One full row of skeletons placed before continuation: the first cards fill
  // empty slots on the last video row; the rest wrap onto the next row.
  const needed = columns;
  let row = rowByContinuation.get(continuation);

  if (!row || !row.isConnected) {
    row = document.createElement('div');
    row.setAttribute(ROW_ATTR, '1');
    continuation.insertAdjacentElement('beforebegin', row);
    rowByContinuation.set(continuation, row);
  } else if (row.nextElementSibling !== continuation) {
    continuation.insertAdjacentElement('beforebegin', row);
  }

  while (row.children.length < needed) row.append(createCard());
  while (row.children.length > needed) row.lastElementChild?.remove();
}

function scanGrid(grid: Element): void {
  const contents = grid.querySelector(':scope > #contents');
  if (!contents) return;

  contents.querySelectorAll(':scope > ytd-continuation-item-renderer').forEach((continuation) => {
    ensureSkeletonRow(continuation);
  });
}

function scanAll(): void {
  document.querySelectorAll('ytd-rich-grid-renderer').forEach((grid) => scanGrid(grid));
}

function scheduleScan(): void {
  if (scanScheduled) return;
  scanScheduled = true;
  requestAnimationFrame(() => {
    scanScheduled = false;
    if (active) scanAll();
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
      if (node.tagName === 'YTD-CONTINUATION-ITEM-RENDERER') cleanupRow(node);
      else if (isGridRelated(node)) shouldScan = true;
    }
    for (const node of mutation.addedNodes) {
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
    cleanupAllRows();
    return;
  }

  active = true;
  startObserver();
  scanAll();
}

export function isGridGhostsActive(): boolean {
  return active;
}
