/**
 * YouTube's custom-feed editor (#selected-chip-content) can stick open after create/edit,
 * and QuietTube's "Hide category chips" can leave its expanded height behind.
 * This module dismisses the editor (Esc / click "All") and collapses leftover layout.
 */

const STYLE_ID = 'quiettube-custom-feed-style';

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

function isCustomFeedEditorOpen(): boolean {
  const selected = document.querySelector<HTMLElement>('#selected-chip-content');
  if (!selected) return false;
  if (selected.offsetParent === null && selected.getClientRects().length === 0) return false;
  return Boolean(
    selected.querySelector(
      'ytd-feed-customization-form-view-model, .ytdFeedCustomizationFormViewModelHost',
    ),
  );
}

function clickAllChip(): boolean {
  const chips = document.querySelectorAll<HTMLElement>(
    'ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer',
  );
  for (const chip of chips) {
    const text = chip.querySelector('.ytChipShapeText')?.textContent?.trim() ?? '';
    if (text !== 'All') continue;
    const btn = chip.querySelector<HTMLElement>('button.ytChipShapeButtonReset, button');
    (btn ?? chip).click();
    return true;
  }
  return false;
}

function forceCollapseChipBarHeight(): void {
  const bar = getChipBar();
  if (bar) {
    bar.style.setProperty('--ytd-chips-bar-dynamic-height', hideChips ? '0px' : '56px');
    bar.removeAttribute('has-selected-chip-content');
  }
  document.documentElement.style.setProperty(
    '--ytd-chips-bar-dynamic-height',
    hideChips ? '0px' : '56px',
  );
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

  // When chips are hidden, also kill the expanded custom-feed editor + its reserved height.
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

function dismissCustomFeedEditor(): boolean {
  if (!isCustomFeedEditorOpen() && !hideChips) return false;
  const clicked = clickAllChip();
  forceCollapseChipBarHeight();
  return clicked || hideChips;
}

function onKeyDown(e: KeyboardEvent): void {
  if (!active || e.key !== 'Escape' || e.repeat) return;

  const inEditor = Boolean(
    (e.target as HTMLElement | null)?.closest?.(
      '#selected-chip-content, ytd-feed-customization-form-view-model, .ytdFeedCustomizationFormViewModelHost',
    ),
  );

  // Esc inside the custom-feed textarea should close the editor (YouTube leaves it open).
  // Elsewhere, don't steal Esc from normal inputs.
  if (isEditableTarget(e.target) && !inEditor) return;
  if (!inEditor && !isCustomFeedEditorOpen()) return;

  if (dismissCustomFeedEditor()) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function onDocumentClick(e: MouseEvent): void {
  if (!active || hideChips) return;
  if (!isCustomFeedEditorOpen()) return;

  const target = e.target as HTMLElement | null;
  if (!target) return;

  // Clicks inside the chip bar / editor should not auto-dismiss.
  if (target.closest('ytd-feed-filter-chip-bar-renderer, #selected-chip-content')) return;

  // Clicking the feed grid dismisses the stuck editor, same idea as leaving the panel.
  if (target.closest('ytd-rich-grid-renderer, ytd-browse')) {
    dismissCustomFeedEditor();
  }
}

export function configureCustomFeedEditor(config: {
  enabled: boolean;
  hideChips: boolean;
}): void {
  hideChips = config.hideChips;
  ensureHideChipsStyle();

  if (config.hideChips) {
    forceCollapseChipBarHeight();
    // Best-effort: leave the custom feed by selecting All before the bar is fully hidden.
    clickAllChip();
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
