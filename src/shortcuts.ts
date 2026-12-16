import {
  SHORTCUT_ACTIONS,
  eventMatchesShortcut,
  type ShortcutAction,
  type ShortcutSettingsKey,
} from './shared';
import { handleSpeedShortcut, isSpeedControlActive } from './speedControl';

export type ShortcutMap = Record<ShortcutSettingsKey, string>;

const CAPTION_STYLE_ID = 'quiettube-caption-size-style';
const CAPTION_SCALE_MIN = 0.5;
const CAPTION_SCALE_MAX = 2.5;
const CAPTION_SCALE_STEP = 0.1;

let active = false;
let captionScale = 1;
let chords: ShortcutMap = {
  speedDecreaseShortcut: SHORTCUT_ACTIONS.speedDecrease.defaultChord,
  speedIncreaseShortcut: SHORTCUT_ACTIONS.speedIncrease.defaultChord,
  captionsShortcut: SHORTCUT_ACTIONS.captions.defaultChord,
  captionSizeIncreaseShortcut: SHORTCUT_ACTIONS.captionSizeIncrease.defaultChord,
  captionSizeDecreaseShortcut: SHORTCUT_ACTIONS.captionSizeDecrease.defaultChord,
  nextVideoShortcut: SHORTCUT_ACTIONS.nextVideo.defaultChord,
  previousVideoShortcut: SHORTCUT_ACTIONS.previousVideo.defaultChord,
  seekBackwardShortcut: SHORTCUT_ACTIONS.seekBackward.defaultChord,
  seekForwardShortcut: SHORTCUT_ACTIONS.seekForward.defaultChord,
  muteShortcut: SHORTCUT_ACTIONS.mute.defaultChord,
  theaterShortcut: SHORTCUT_ACTIONS.theater.defaultChord,
  fullscreenShortcut: SHORTCUT_ACTIONS.fullscreen.defaultChord,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function clickPlayerControl(selectors: string[]): boolean {
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      el.click();
      return true;
    }
  }
  return false;
}

function seekBy(seconds: number): void {
  const video = document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
  if (!video) return;
  video.currentTime = Math.max(0, video.currentTime + seconds);
}

function applyCaptionScale(): void {
  let style = document.getElementById(CAPTION_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = CAPTION_STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }

  if (Math.abs(captionScale - 1) < 0.001) {
    style.textContent = '';
    return;
  }

  // Scale YouTube's caption window without fighting its own layout too hard.
  style.textContent = `
.caption-window, .ytp-caption-window-container .caption-window {
  transform: scale(${captionScale}) !important;
  transform-origin: bottom center !important;
}
`;
}

function adjustCaptionSize(delta: number): void {
  captionScale = Math.min(
    CAPTION_SCALE_MAX,
    Math.max(CAPTION_SCALE_MIN, Math.round((captionScale + delta) * 10) / 10),
  );
  applyCaptionScale();
}

function runAction(action: ShortcutAction): void {
  switch (action) {
    case 'speedDecrease':
      handleSpeedShortcut(-0.25);
      break;
    case 'speedIncrease':
      handleSpeedShortcut(0.25);
      break;
    case 'captions':
      clickPlayerControl([
        'button.ytp-subtitles-button',
        '.ytp-chrome-controls .ytp-subtitles-button',
      ]);
      break;
    case 'captionSizeIncrease':
      adjustCaptionSize(CAPTION_SCALE_STEP);
      break;
    case 'captionSizeDecrease':
      adjustCaptionSize(-CAPTION_SCALE_STEP);
      break;
    case 'nextVideo':
      if (
        !clickPlayerControl([
          'a.ytp-next-button',
          'button.ytp-next-button',
          '.ytp-chrome-controls .ytp-next-button',
        ])
      ) {
        // Fallback: playlist / autoplay next link on the page
        document.querySelector<HTMLElement>('.ytp-endscreen-content a, ytd-playlist-panel-video-renderer[selected] + ytd-playlist-panel-video-renderer a')?.click();
      }
      break;
    case 'previousVideo':
      clickPlayerControl([
        'a.ytp-prev-button',
        'button.ytp-prev-button',
        '.ytp-chrome-controls .ytp-prev-button',
      ]);
      break;
    case 'seekBackward':
      seekBy(-10);
      break;
    case 'seekForward':
      seekBy(10);
      break;
    case 'mute':
      clickPlayerControl(['button.ytp-mute-button', '.ytp-chrome-controls .ytp-mute-button']);
      break;
    case 'theater':
      clickPlayerControl([
        'button.ytp-size-button',
        '.ytp-chrome-controls .ytp-size-button',
      ]);
      break;
    case 'fullscreen':
      clickPlayerControl([
        'button.ytp-fullscreen-button',
        '.ytp-chrome-controls .ytp-fullscreen-button',
      ]);
      break;
  }
}

function matchingAction(e: KeyboardEvent): ShortcutAction | null {
  const speedUnlocked = isSpeedControlActive();

  for (const action of Object.keys(SHORTCUT_ACTIONS) as ShortcutAction[]) {
    if ((action === 'speedDecrease' || action === 'speedIncrease') && !speedUnlocked) {
      continue;
    }
    const key = SHORTCUT_ACTIONS[action].settingsKey;
    if (eventMatchesShortcut(e, chords[key])) return action;
  }

  // When unlocked, also take over YouTube's native speed chords (hard-capped at 2x).
  if (speedUnlocked) {
    if (eventMatchesShortcut(e, 'Shift+,')) return 'speedDecrease';
    if (eventMatchesShortcut(e, 'Shift+.')) return 'speedIncrease';
  }

  // YouTube accepts both =/+ and -/_ for caption sizing.
  if (eventMatchesShortcut(e, '=') || eventMatchesShortcut(e, '+')) return 'captionSizeIncrease';
  if (eventMatchesShortcut(e, '-') || eventMatchesShortcut(e, '_')) return 'captionSizeDecrease';

  return null;
}

function onKeyDown(e: KeyboardEvent): void {
  if (!active || isEditableTarget(e.target) || e.repeat) return;

  const action = matchingAction(e);
  if (!action) return;

  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  runAction(action);
}

export function configurePlayerShortcuts(config: {
  enabled: boolean;
  chords: ShortcutMap;
}): void {
  chords = { ...chords, ...config.chords };

  if (config.enabled) {
    if (!active) {
      active = true;
      document.addEventListener('keydown', onKeyDown, true);
    }
  } else if (active) {
    active = false;
    document.removeEventListener('keydown', onKeyDown, true);
  }
}
