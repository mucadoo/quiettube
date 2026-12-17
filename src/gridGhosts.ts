/**
 * Fill empty rich-grid slots with QuietTube skeleton cards.
 *
 * Cards are inserted as *direct* children of the grid #contents (no wrapper),
 * immediately before ytd-continuation-item-renderer, so they participate in the
 * same CSS grid as videos and fill trailing empty columns.
 */

export interface GridGhostsConfig {
  enabled: boolean;
  count: number;
}

const CARD_ATTR = 'data-quiettube-skeleton';
const CARD_CLASS = 'quiettube-skeleton-card';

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

/** Visible videos in the current grid run (after the last full-width break). */
function countVideosInCurrentRun(contents: Element, continuation: Element): number {
  let total = 0;

  const reset = (): void => {
    total = 0;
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
      if (isDisplayed(child)) total += 1;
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
        } else if (el.tagName === 'YTD-RICH-ITEM-RENDERER' && isDisplayed(el)) {
          total += 1;
        }
      }
    }
  }

  return total;
}

/**
 * Fill empty slots on the last video row only. If that row is already full,
 * show exactly one complete skeleton row while more results load — never a
 * trailing partial row (gap + columns was wrapping a leftover card).
 */
function skeletonCount(contents: Element, continuation: Element): number {
  const videos = countVideosInCurrentRun(contents, continuation);
  const rem = videos % columns;
  const gap = rem === 0 ? 0 : columns - rem;
  return gap === 0 ? columns : gap;
}

function ensureSkeletonsFor(continuation: Element): void {
  const contents = continuation.parentElement;
  if (!contents) return;

  const needed = skeletonCount(contents, continuation);
  const existing = [
    ...contents.querySelectorAll(`:scope > [${CARD_ATTR}]`),
  ] as HTMLElement[];

  // Keep cards packed immediately before this continuation.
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

  // Drop orphans, then rebuild for each continuation.
  const continuations = [
    ...contents.querySelectorAll(':scope > ytd-continuation-item-renderer'),
  ];
  if (continuations.length === 0) {
    removeSkeletonsIn(contents);
    return;
  }

  // One skeleton pack before the last continuation (feed loading marker).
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
      // Ignore our own skeleton churn.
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
  scanAll();
}

export function isGridGhostsActive(): boolean {
  return active;
}
