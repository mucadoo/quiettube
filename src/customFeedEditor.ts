/**
 * When a custom feed chip is selected, YouTube leaves the editor expanded and
 * often re-opens it on scroll. Collapse in place, keep the feed, free the
 * reserved chip-bar height, and re-apply if YouTube resurrects the panel.
 */

const STYLE_ID = 'quiettube-custom-feed-style';
const COLLAPSED_CLASS = 'quiettube-custom-feed-collapsed';

let active = false;
let hideChips = false;
let hideByDefault = false;
/** User dismissed the editor for the current custom-feed selection. */
let userCollapsed = false;
/** User explicitly re-opened the editor; don't auto-hide until they leave/collapse. */
let allowExpand = false;
let observer: MutationObserver | null = null;
let applying = false;
let attachTimer: number | null = null;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function getChipBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>('ytd-feed-filter-chip-bar-renderer');
}

function getSelectedChipContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    'ytd-feed-filter-chip-bar-renderer #selected-chip-content',
  );
}

function getForm(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '#selected-chip-content ytd-feed-customization-form-view-model, #selected-chip-content .ytdFeedCustomizationFormViewModelHost',
  );
}

function hasCustomFeedEditor(): boolean {
  return Boolean(getForm() || getSelectedChipContent()?.childElementCount);
}

function isEditorVisiblyExpanded(): boolean {
  if (document.documentElement.classList.contains(COLLAPSED_CLASS)) return false;
  const selected = getSelectedChipContent();
  if (!selected) return false;
  if (selected.getClientRects().length === 0) return false;
  const expanded = selected.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelExpandedContent',
  );
  if (!expanded) return selected.getBoundingClientRect().height > 8;
  if (expanded.classList.contains('ytdFeedCustomizationFormViewModelNotShown')) {
    return false;
  }
  return expanded.getClientRects().length > 0;
}

function chipRowHeight(): number {
  const chips = getChipBar()?.querySelector<HTMLElement>('#chips-content');
  const h = chips?.getBoundingClientRect().height ?? 0;
  return h > 0 ? Math.round(h) : 56;
}

function ensureStyle(): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }

  if (hideChips) {
    style.textContent = `
#selected-chip-content,
ytd-feed-customization-form-view-model,
.ytdFeedCustomizationFormViewModelHost,
yt-chip-content-loader-view-model {
  display: none !important;
  height: 0 !important;
  max-height: 0 !important;
  overflow: hidden !important;
  pointer-events: none !important;
  margin: 0 !important;
  padding: 0 !important;
}
ytd-feed-filter-chip-bar-renderer,
#frosted-glass.with-chipbar {
  --ytd-chips-bar-dynamic-height: 0px !important;
}
`;
    return;
  }

  style.textContent = `
html.${COLLAPSED_CLASS} #selected-chip-content,
html.${COLLAPSED_CLASS} ytd-feed-customization-form-view-model,
html.${COLLAPSED_CLASS} .ytdFeedCustomizationFormViewModelHost,
html.${COLLAPSED_CLASS} yt-chip-content-loader-view-model {
  display: none !important;
  height: 0 !important;
  max-height: 0 !important;
  min-height: 0 !important;
  overflow: hidden !important;
  pointer-events: none !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
}
html.${COLLAPSED_CLASS} ytd-feed-filter-chip-bar-renderer,
html.${COLLAPSED_CLASS} #frosted-glass.with-chipbar {
  --ytd-chips-bar-dynamic-height: var(--quiettube-chips-bar-height, 56px) !important;
}
html.${COLLAPSED_CLASS} #frosted-glass.with-chipbar {
  height: var(--quiettube-chips-bar-height, 56px) !important;
}
`;
}

function applyCollapsedLayout(): void {
  if (applying) return;
  applying = true;
  try {
    const root = document.documentElement;
    const bar = getChipBar();
    const height = `${chipRowHeight()}px`;

    root.style.setProperty('--quiettube-chips-bar-height', height);

    if (userCollapsed && !hideChips) {
      root.classList.add(COLLAPSED_CLASS);
      if (bar) {
        bar.removeAttribute('has-selected-chip-content');
        bar.style.setProperty('--ytd-chips-bar-dynamic-height', height);
      }
      root.style.setProperty('--ytd-chips-bar-dynamic-height', height);
      const glass = document.querySelector<HTMLElement>('#frosted-glass.with-chipbar');
      glass?.style.setProperty('--ytd-chips-bar-dynamic-height', height);

      const activeEl = document.activeElement;
      const selected = getSelectedChipContent();
      if (activeEl instanceof HTMLElement && selected?.contains(activeEl)) {
        activeEl.blur();
      }
    } else {
      root.classList.remove(COLLAPSED_CLASS);
      if (!hideChips && bar) {
        bar.style.removeProperty('--ytd-chips-bar-dynamic-height');
      }
    }
  } finally {
    applying = false;
  }
}

function collapseCustomFeedEditor(): boolean {
  if (!hasCustomFeedEditor() && !isEditorVisiblyExpanded()) return false;
  allowExpand = false;
  userCollapsed = true;
  ensureStyle();
  applyCollapsedLayout();
  window.setTimeout(() => {
    if (userCollapsed) applyCollapsedLayout();
  }, 50);
  window.setTimeout(() => {
    if (userCollapsed) applyCollapsedLayout();
  }, 250);
  return true;
}

function expandCustomFeedEditor(): void {
  allowExpand = true;
  userCollapsed = false;
  applyCollapsedLayout();
}

function maybeAutoCollapse(): void {
  if (!active || hideChips || !hideByDefault || allowExpand) return;
  if (hasCustomFeedEditor() || isEditorVisiblyExpanded()) {
    collapseCustomFeedEditor();
  }
}

function resetIfLeftCustomFeed(): void {
  if (hasCustomFeedEditor()) {
    if (userCollapsed) applyCollapsedLayout();
    else maybeAutoCollapse();
    return;
  }
  allowExpand = false;
  if (!userCollapsed) return;
  userCollapsed = false;
  applyCollapsedLayout();
}

function observeChipBar(bar: HTMLElement): void {
  if (!observer) {
    observer = new MutationObserver(() => {
      if (!active || applying) return;
      if (userCollapsed) {
        applyCollapsedLayout();
        return;
      }
      maybeAutoCollapse();
      resetIfLeftCustomFeed();
    });
  }
  observer.disconnect();
  observer.observe(bar, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['has-selected-chip-content', 'class'],
  });
}

function ensureObserver(): void {
  const bar = getChipBar();
  if (bar) {
    observeChipBar(bar);
    if (attachTimer !== null) {
      window.clearInterval(attachTimer);
      attachTimer = null;
    }
    return;
  }
  if (attachTimer !== null) return;
  attachTimer = window.setInterval(() => {
    if (!active) return;
    const found = getChipBar();
    if (found) {
      observeChipBar(found);
      if (attachTimer !== null) {
        window.clearInterval(attachTimer);
        attachTimer = null;
      }
      if (userCollapsed) applyCollapsedLayout();
      else maybeAutoCollapse();
    }
  }, 1000);
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
  if (attachTimer !== null) {
    window.clearInterval(attachTimer);
    attachTimer = null;
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if (!active || e.key !== 'Escape' || e.repeat) return;

  const inEditor = Boolean(
    (e.target as HTMLElement | null)?.closest?.(
      '#selected-chip-content, ytd-feed-customization-form-view-model, .ytdFeedCustomizationFormViewModelHost',
    ),
  );

  if (isEditableTarget(e.target) && !inEditor) return;
  if (userCollapsed || !isEditorVisiblyExpanded()) return;

  if (collapseCustomFeedEditor()) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function onDocumentClick(e: MouseEvent): void {
  if (!active || hideChips) return;

  const target = e.target as HTMLElement | null;
  if (!target) return;

  const submit = target.closest(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"]',
  );
  if (submit) {
    window.setTimeout(() => collapseCustomFeedEditor(), 150);
    return;
  }

  const chip = target.closest('yt-chip-cloud-chip-renderer');
  if (chip) {
    const selected =
      chip.hasAttribute('selected') || chip.classList.contains('iron-selected');
    const more = target.closest('button[aria-label="More actions"]');

    if (selected && !more) {
      if (userCollapsed) {
        expandCustomFeedEditor();
        return;
      }
      if (isEditorVisiblyExpanded() || hasCustomFeedEditor()) {
        window.setTimeout(() => collapseCustomFeedEditor(), 0);
        return;
      }
    }

    if (!selected) {
      window.setTimeout(resetIfLeftCustomFeed, 150);
    } else {
      window.setTimeout(maybeAutoCollapse, 150);
    }
    window.setTimeout(ensureObserver, 300);
    return;
  }

  if (userCollapsed) return;
  if (!isEditorVisiblyExpanded()) return;
  if (target.closest('#selected-chip-content')) return;

  if (target.closest('ytd-rich-grid-renderer #contents, ytd-browse #contents')) {
    collapseCustomFeedEditor();
  }
}

function onScroll(): void {
  if (!active || applying) return;
  if (userCollapsed) {
    applyCollapsedLayout();
    return;
  }
  maybeAutoCollapse();
}

export function configureCustomFeedEditor(config: {
  enabled: boolean;
  hideChips: boolean;
  hideByDefault: boolean;
}): void {
  hideChips = config.hideChips;
  hideByDefault = config.hideByDefault;
  ensureStyle();

  if (config.hideChips) {
    allowExpand = false;
    userCollapsed = false;
    document.documentElement.classList.remove(COLLAPSED_CLASS);
  }

  if (config.enabled) {
    if (!active) {
      active = true;
      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('click', onDocumentClick, true);
      document.addEventListener('scroll', onScroll, true);
      ensureObserver();
    }
    if (userCollapsed) applyCollapsedLayout();
    else maybeAutoCollapse();
  } else if (active) {
    active = false;
    allowExpand = false;
    userCollapsed = false;
    hideByDefault = false;
    document.documentElement.classList.remove(COLLAPSED_CLASS);
    document.documentElement.style.removeProperty('--quiettube-chips-bar-height');
    document.documentElement.style.removeProperty('--ytd-chips-bar-dynamic-height');
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onDocumentClick, true);
    document.removeEventListener('scroll', onScroll, true);
    stopObserver();
    document.getElementById(STYLE_ID)?.remove();
  }
}
