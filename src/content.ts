import { loadSettings, type Feature, type Settings } from './shared';
import { VISUAL_RULES } from './selectors';
import { applyHideFeatureClasses } from './hideFeatures';
import { configureSpeedControl } from './speedControl';
import { configurePlayerShortcuts } from './shortcuts';
import { configureCustomFeedEditor } from './customFeedEditor';
import { configureCustomFeedLibrary } from './customFeedLibrary';
import { configurePlayerOverlays } from './playerOverlays';
import { configureGridGhosts } from './gridGhosts';
import { configureHideShortsChips } from './hideShortsChips';
import { configureTimeLimit } from './timeLimit';
import { configureLiveChat } from './liveChat';
import { configureSeekBar } from './seekBar';
// Declutter-style gated CSS (html.quiettube-hide-*); CRXJS injects as content CSS.
import './playerOverlays.css';

const STYLE_ID = 'quiettube-style';
const PAGE_SCRIPT_ID = 'quiettube-page-grid';
const ITEMS_ATTR = 'data-quiettube-items-per-row';

function buildItemsPerRowCss(count: number): string {
  return `
ytd-rich-grid-renderer,
html {
  --ytd-rich-grid-items-per-row: ${count} !important;
  --ytd-rich-grid-posts-per-row: ${count} !important;
}

/* Own the grid so rows fill completely instead of leaving a broken last row. */
ytd-rich-grid-renderer > #contents {
  display: grid !important;
  grid-template-columns: repeat(${count}, minmax(0, 1fr)) !important;
  column-gap: var(--ytd-rich-grid-item-margin, 16px) !important;
  row-gap: var(--ytd-rich-grid-row-margin, 32px) !important;
  align-items: start !important;
}

ytd-rich-grid-renderer > #contents > ytd-rich-grid-row,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-row > #contents {
  display: contents !important;
}

ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-row > #contents > ytd-rich-item-renderer {
  box-sizing: border-box !important;
  width: 100% !important;
  min-width: 0 !important;
  max-width: none !important;
  margin: 0 !important;
}

ytd-rich-grid-renderer > #contents > ytd-rich-section-renderer,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-group,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-row > #contents > ytd-rich-section-renderer,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-row > #contents > ytd-rich-grid-group {
  grid-column: 1 / -1 !important;
  width: 100% !important;
  max-width: none !important;
}

/*
 * Keep the continuation sentinel for infinite scroll as a full-width 1px bar
 * so it does not occupy a video column; QuietTube skeletons fill empty slots.
 */
ytd-rich-grid-renderer > #contents > ytd-continuation-item-renderer,
ytd-rich-grid-renderer > #contents > ytd-rich-grid-row > #contents > ytd-continuation-item-renderer {
  grid-column: 1 / -1 !important;
  width: 100% !important;
  max-width: none !important;
  height: 1px !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Hide native ghosts/spinner; we draw our own grid-fitting skeletons. */
ytd-continuation-item-renderer ytd-ghost-grid-renderer,
ytd-continuation-item-renderer .ghost-grid,
ytd-continuation-item-renderer tp-yt-paper-spinner,
ytd-continuation-item-renderer #spinner,
ytd-continuation-item-renderer yt-loading-icon {
  display: none !important;
}

/* Synthetic skeletons — direct grid children of #contents (same cells as videos). */
ytd-rich-grid-renderer > #contents > .quiettube-skeleton-card,
.quiettube-skeleton-card[data-quiettube-skeleton] {
  box-sizing: border-box !important;
  width: 100% !important;
  min-width: 0 !important;
  max-width: none !important;
  margin: 0 !important;
  align-self: start !important;
}

.quiettube-skeleton-card__thumb {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  background: var(--yt-spec-additive-background, rgba(255, 255, 255, 0.1));
  animation: quiettube-skeleton-pulse 1.4s ease-in-out infinite;
}

.quiettube-skeleton-card__meta {
  display: flex;
  gap: 12px;
  margin-top: 12px;
}

.quiettube-skeleton-card__avatar {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--yt-spec-additive-background, rgba(255, 255, 255, 0.1));
  animation: quiettube-skeleton-pulse 1.4s ease-in-out infinite;
}

.quiettube-skeleton-card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.quiettube-skeleton-card__line {
  height: 12px;
  border-radius: 4px;
  background: var(--yt-spec-additive-background, rgba(255, 255, 255, 0.1));
  animation: quiettube-skeleton-pulse 1.4s ease-in-out infinite;
}

.quiettube-skeleton-card__line--title {
  width: 92%;
  height: 14px;
}

.quiettube-skeleton-card__line--sub {
  width: 70%;
}

.quiettube-skeleton-card__line--short {
  width: 45%;
}

@keyframes quiettube-skeleton-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

/* Initial home skeleton must match the same column count. */
#home-page-skeleton #home-container-media {
  display: grid !important;
  grid-template-columns: repeat(${count}, minmax(0, 1fr)) !important;
  column-gap: 16px !important;
  row-gap: 32px !important;
}

#home-page-skeleton .rich-grid-media-skeleton,
#home-page-skeleton .rich-shelf-videos .rich-grid-media-skeleton,
#home-page-skeleton #home-container-media .rich-grid-media-skeleton {
  box-sizing: border-box !important;
  width: 100% !important;
  min-width: 0 !important;
  max-width: none !important;
  flex: none !important;
  margin: 0 !important;
}
`.trim();
}

function buildCss(settings: Settings): string {
  if (!settings.enabled) return '';

  const rules: string[] = [];

  // Display:none hide features are applied via earlyHide gated CSS + html classes
  // so they take effect before this bundle finishes loading.

  if (settings.blurThumbnails && settings.grayscaleThumbnails) {
    rules.push(`ytd-thumbnail img, yt-thumbnail-view-model img {
  filter: blur(10px) grayscale(100%) !important;
  transition: filter 0.2s ease !important;
}
ytd-thumbnail:hover img, yt-thumbnail-view-model:hover img {
  filter: blur(0) grayscale(100%) !important;
}`);
  } else {
    if (settings.blurThumbnails && VISUAL_RULES.blurThumbnails) {
      rules.push(VISUAL_RULES.blurThumbnails);
    }
    if (settings.grayscaleThumbnails && VISUAL_RULES.grayscaleThumbnails) {
      rules.push(VISUAL_RULES.grayscaleThumbnails);
    }
  }

  for (const feature of Object.keys(VISUAL_RULES) as Feature[]) {
    if (
      feature === 'blurThumbnails' ||
      feature === 'grayscaleThumbnails' ||
      feature === 'chips'
    ) {
      continue;
    }
    if (settings[feature] && VISUAL_RULES[feature]) {
      rules.push(VISUAL_RULES[feature]!);
    }
  }

  if (settings.itemsPerRow > 0) {
    const count = Math.min(8, Math.max(1, Math.floor(settings.itemsPerRow)));
    rules.push(buildItemsPerRowCss(count));
  }

  return rules.join('\n\n');
}

function applyCss(css: string): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }
  style.textContent = css;
}

function ensurePageGridScript(): void {
  if (document.getElementById(PAGE_SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = PAGE_SCRIPT_ID;
  script.src = chrome.runtime.getURL('pageGrid.js');
  script.async = false;
  (document.head ?? document.documentElement).appendChild(script);
}

function syncItemsPerRowAttr(settings: Settings): void {
  const enabled = settings.enabled && settings.itemsPerRow > 0;
  if (enabled) {
    const count = Math.min(8, Math.max(1, Math.floor(settings.itemsPerRow)));
    ensurePageGridScript();
    document.documentElement.setAttribute(ITEMS_ATTR, String(count));
  } else {
    document.documentElement.removeAttribute(ITEMS_ATTR);
  }
}

function applySettings(settings: Settings): void {
  applyHideFeatureClasses(settings);
  configureHideShortsChips(settings.enabled && settings.shorts);
  configureTimeLimit(settings);
  configureLiveChat({
    collapse: settings.enabled && settings.collapseLiveChat,
    hide: settings.enabled && settings.liveChat,
  });
  configureSeekBar(settings.enabled && settings.seekBar);
  applyCss(buildCss(settings));
  syncItemsPerRowAttr(settings);

  const itemsPerRowEnabled = settings.enabled && settings.itemsPerRow > 0;
  const count = itemsPerRowEnabled
    ? Math.min(8, Math.max(1, Math.floor(settings.itemsPerRow)))
    : 0;
  configureGridGhosts({ enabled: itemsPerRowEnabled, count });

  configureSpeedControl({
    enabled: settings.enabled && settings.speedControl,
    showBarButtons: settings.enabled && settings.speedBarButtons,
    defaultSpeed: settings.defaultSpeed,
    lastSpeed: settings.lastSpeed,
    speedDecreaseShortcut: settings.speedDecreaseShortcut,
    speedIncreaseShortcut: settings.speedIncreaseShortcut,
  });
  configurePlayerShortcuts({
    enabled: settings.enabled,
    chords: {
      playPauseShortcut: settings.playPauseShortcut,
      seekBackwardShortcut: settings.seekBackwardShortcut,
      seekForwardShortcut: settings.seekForwardShortcut,
      previousVideoShortcut: settings.previousVideoShortcut,
      nextVideoShortcut: settings.nextVideoShortcut,
      frameBackShortcut: settings.frameBackShortcut,
      frameForwardShortcut: settings.frameForwardShortcut,
      speedDecreaseShortcut: settings.speedDecreaseShortcut,
      speedIncreaseShortcut: settings.speedIncreaseShortcut,
      chapterPrevShortcut: settings.chapterPrevShortcut,
      chapterNextShortcut: settings.chapterNextShortcut,
      fullscreenShortcut: settings.fullscreenShortcut,
      theaterShortcut: settings.theaterShortcut,
      miniplayerShortcut: settings.miniplayerShortcut,
      muteShortcut: settings.muteShortcut,
      captionsShortcut: settings.captionsShortcut,
      captionSizeIncreaseShortcut: settings.captionSizeIncreaseShortcut,
      captionSizeDecreaseShortcut: settings.captionSizeDecreaseShortcut,
    },
  });
  configureCustomFeedEditor({
    enabled: settings.enabled,
    hideChips: settings.enabled && settings.chips,
    hideByDefault: settings.enabled && settings.hideCustomFeedEditor,
  });
  configureCustomFeedLibrary({
    enabled: settings.enabled && settings.customFeedLibrary,
    chipsHidden: settings.enabled && settings.chips,
  });
  configurePlayerOverlays({
    endscreen: settings.enabled && settings.endscreen,
    endRecommendations: settings.enabled && settings.endRecommendations,
  });
}

async function init(): Promise<void> {
  applySettings(await loadSettings());

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area !== 'sync') return;
    void loadSettings().then(applySettings);
  });

  // YouTube is an SPA — Unhook NG re-applies on navigate; do the same.
  document.addEventListener('yt-navigate-finish', () => {
    void loadSettings().then(applySettings);
  });
}

void init();
