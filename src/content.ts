import { loadSettings, type Feature, type Settings } from './shared';
import { HIDE_SELECTORS, VISUAL_RULES } from './selectors';
import { configureSpeedControl } from './speedControl';
import { configurePlayerShortcuts } from './shortcuts';
import { configureCustomFeedEditor } from './customFeedEditor';
import { configurePlayerOverlays } from './playerOverlays';
// Declutter-style gated CSS (html.quiettube-hide-*); CRXJS injects as content CSS.
import './playerOverlays.css';

const STYLE_ID = 'quiettube-style';

function buildCss(settings: Settings): string {
  if (!settings.enabled) return '';

  const rules: string[] = [];

  const selectors = (Object.keys(HIDE_SELECTORS) as Feature[])
    .filter((feature) => settings[feature])
    .flatMap((feature) => HIDE_SELECTORS[feature] ?? []);

  if (selectors.length > 0) {
    rules.push(`${selectors.join(',\n')} {\n  display: none !important;\n}`);
  }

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
    if (feature === 'blurThumbnails' || feature === 'grayscaleThumbnails') continue;
    if (settings[feature] && VISUAL_RULES[feature]) {
      rules.push(VISUAL_RULES[feature]!);
    }
  }

  if (settings.itemsPerRow > 0) {
    const count = Math.min(8, Math.max(1, Math.floor(settings.itemsPerRow)));
    rules.push(
      `ytd-rich-grid-renderer {\n  --ytd-rich-grid-items-per-row: ${count} !important;\n}`,
    );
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

function applySettings(settings: Settings): void {
  applyCss(buildCss(settings));
  configureSpeedControl({
    enabled: settings.enabled && settings.speedControl,
    showBarButtons: settings.enabled && settings.speedBarButtons,
    defaultSpeed: settings.defaultSpeed,
    lastSpeed: settings.lastSpeed,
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
