/**
 * When a custom feed chip is selected, YouTube often leaves the editor
 * (#selected-chip-content textarea + suggestion chips) expanded with no way
 * to collapse it without switching chips. Collapse in place; keep the feed.
 */

const STYLE_ID = 'quiettube-custom-feed-style';
const NOT_SHOWN = 'ytdFeedCustomizationFormViewModelNotShown';

let active = false;
let hideChips = false;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function getChipBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>('ytd-feed-filter-chip-bar-renderer');
}

function getForm(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '#selected-chip-content ytd-feed-customization-form-view-model, #selected-chip-content .ytdFeedCustomizationFormViewModelHost',
  );
}

function isEditorExpanded(): boolean {
  const form = getForm();
  if (!form) return false;
  const expanded = form.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelExpandedContent',
  );
  if (!expanded) return false;
  if (expanded.classList.contains(NOT_SHOWN)) return false;
  return expanded.getClientRects().length > 0 || expanded.offsetParent !== null;
}

function syncChipBarHeight(): void {
  const bar = getChipBar();
  if (!bar) return;

  if (hideChips) {
    bar.style.setProperty('--ytd-chips-bar-dynamic-height', '0px');
    document.documentElement.style.setProperty('--ytd-chips-bar-dynamic-height', '0px');
    return;
  }

  const selected = bar.querySelector<HTMLElement>('#selected-chip-content');
  const chips = bar.querySelector<HTMLElement>('#chips-content');
  const chipsH = chips?.getBoundingClientRect().height ?? 56;
  const selectedH =
    selected && getComputedStyle(selected).display !== 'none'
      ? selected.getBoundingClientRect().height
      : 0;
  const height = Math.max(56, Math.round(chipsH + selectedH));
  bar.style.setProperty('--ytd-chips-bar-dynamic-height', `${height}px`);
  document.documentElement.style.setProperty('--ytd-chips-bar-dynamic-height', `${height}px`);
}

/** Collapse expanded editor; keep the custom feed chip selected. */
function collapseCustomFeedEditor(): boolean {
  const form = getForm();
  if (!form || !isEditorExpanded()) return false;

  const expanded = form.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelExpandedContent',
  );
  const collapsed = form.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelCollapsedContent',
  );

  expanded?.classList.add(NOT_SHOWN);
  if (collapsed) {
    collapsed.classList.remove(NOT_SHOWN);
    // Ensure collapsed prompt is visible so the user can reopen by clicking it.
    collapsed.style.removeProperty('display');
  }

  // Blur the textarea so focus isn't trapped in a hidden field.
  const activeEl = document.activeElement;
  if (activeEl instanceof HTMLElement && form.contains(activeEl)) {
    activeEl.blur();
  }

  requestAnimationFrame(syncChipBarHeight);
  return true;
}

function ensureHideChipsStyle(): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }

  if (!hideChips) {
    style.textContent = '';
    return;
  }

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
}
ytd-feed-filter-chip-bar-renderer,
#frosted-glass.with-chipbar {
  --ytd-chips-bar-dynamic-height: 0px !important;
}
`;
}

function onKeyDown(e: KeyboardEvent): void {
  if (!active || e.key !== 'Escape' || e.repeat) return;

  const inEditor = Boolean(
    (e.target as HTMLElement | null)?.closest?.(
      '#selected-chip-content, ytd-feed-customization-form-view-model, .ytdFeedCustomizationFormViewModelHost',
    ),
  );

  if (isEditableTarget(e.target) && !inEditor) return;
  if (!isEditorExpanded()) return;

  if (collapseCustomFeedEditor()) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function onDocumentClick(e: MouseEvent): void {
  if (!active || hideChips || !isEditorExpanded()) return;

  const target = e.target as HTMLElement | null;
  if (!target) return;

  // Update / submit should collapse after YouTube applies the feed.
  const submit = target.closest(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"]',
  );
  if (submit) {
    window.setTimeout(() => collapseCustomFeedEditor(), 150);
    return;
  }

  // Clicking the already-selected custom feed chip collapses the editor.
  const chip = target.closest('yt-chip-cloud-chip-renderer');
  if (chip?.hasAttribute('selected') || chip?.classList.contains('iron-selected')) {
    const isCustomSelected = Boolean(getForm());
    if (isCustomSelected && !target.closest('button[aria-label="More actions"]')) {
      // Let the click land, then collapse if still expanded.
      window.setTimeout(() => collapseCustomFeedEditor(), 0);
      return;
    }
  }

  // Clicks inside the expanded editor keep it open (typing / suggestion chips).
  if (target.closest('#selected-chip-content')) return;

  // Clicking the rest of the home feed collapses without leaving the custom feed.
  if (target.closest('ytd-rich-grid-renderer #contents, ytd-browse #contents')) {
    collapseCustomFeedEditor();
  }
}

export function configureCustomFeedEditor(config: {
  enabled: boolean;
  hideChips: boolean;
}): void {
  hideChips = config.hideChips;
  ensureHideChipsStyle();

  if (config.hideChips) {
    syncChipBarHeight();
  }

  if (config.enabled) {
    if (!active) {
      active = true;
      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('click', onDocumentClick, true);
    }
  } else if (active) {
    active = false;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onDocumentClick, true);
    document.getElementById(STYLE_ID)?.remove();
  }
}
