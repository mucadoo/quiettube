/**
 * YouTube keeps loading skeletons inside ytd-continuation-item-renderer, which
 * cannot participate in a flattened CSS grid. Clone .ghost-grid next to the
 * continuation so cards flow into empty slots (Control Panel for YouTube approach).
 */

export interface GridGhostsConfig {
  enabled: boolean;
  /** Items per row; used to show one full skeleton row. */
  count: number;
}

const CLONE_ATTR = 'data-quiettube-ghost-clone';

let active = false;
let columns = 4;
let observer: MutationObserver | null = null;
const cloneByContinuation = new WeakMap<Element, HTMLElement>();

function cleanupClone(continuation: Element): void {
  const clone = cloneByContinuation.get(continuation);
  if (clone?.isConnected) clone.remove();
  cloneByContinuation.delete(continuation);
}

function cleanupAllClones(): void {
  document.querySelectorAll(`[${CLONE_ATTR}]`).forEach((el) => el.remove());
}

function cloneGhostsFor(continuation: Element): void {
  cleanupClone(continuation);

  const source = continuation.querySelector<HTMLElement>(
    '.ghost-grid.ytd-ghost-grid-renderer, .ghost-grid',
  );
  if (!source) return;

  const clone = source.cloneNode(true) as HTMLElement;
  clone.setAttribute(CLONE_ATTR, '1');

  const existing = [...clone.querySelectorAll<HTMLElement>('.ghost-card')];
  if (existing.length === 0) return;

  // Pad to one full row so every empty slot in the last row gets a skeleton.
  const template = existing[0]!;
  while (clone.querySelectorAll('.ghost-card').length < columns) {
    clone.append(template.cloneNode(true));
  }
  clone.querySelectorAll<HTMLElement>('.ghost-card').forEach((card, index) => {
    card.style.display = index < columns ? '' : 'none';
  });

  continuation.insertAdjacentElement('afterend', clone);
  cloneByContinuation.set(continuation, clone);
}

function scanGrid(grid: Element): void {
  const contents = grid.querySelector(':scope > #contents');
  if (!contents) return;

  contents.querySelectorAll(':scope > ytd-continuation-item-renderer').forEach((continuation) => {
    cloneGhostsFor(continuation);
  });
}

function scanAll(): void {
  document.querySelectorAll('ytd-rich-grid-renderer').forEach((grid) => scanGrid(grid));
}

function onMutations(mutations: MutationRecord[]): void {
  for (const mutation of mutations) {
    for (const node of mutation.removedNodes) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.tagName === 'YTD-CONTINUATION-ITEM-RENDERER') cleanupClone(node);
    }
    for (const node of mutation.addedNodes) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.tagName === 'YTD-CONTINUATION-ITEM-RENDERER') {
        cloneGhostsFor(node);
      } else if (node.tagName === 'YTD-RICH-GRID-RENDERER') {
        scanGrid(node);
      } else {
        node.querySelectorAll?.('ytd-continuation-item-renderer').forEach((el) => cloneGhostsFor(el));
        node.querySelectorAll?.('ytd-rich-grid-renderer').forEach((el) => scanGrid(el));
      }
    }
  }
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
    cleanupAllClones();
    return;
  }

  active = true;
  startObserver();
  scanAll();
}

export function isGridGhostsActive(): boolean {
  return active;
}
