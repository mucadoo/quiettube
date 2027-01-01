import { ensureUiLanguage } from './i18n';

export type Category = 'feed' | 'watch' | 'nav' | 'visual';

export interface FeatureMeta {
  label: string;
  description: string;
  category: Category;
}

export const CATEGORIES: Record<Category, string> = {
  feed: 'Feed',
  watch: 'Watch',
  nav: 'Nav',
  visual: 'Visual',
};

export const FEATURES = {
  home: {
    label: 'Hide home feed',
    description: 'Clear algorithmic recommendations on the homepage',
    category: 'feed',
  },
  shorts: {
    label: 'Hide Shorts',
    description: 'Remove Shorts shelves, search results, and sidebar links',
    category: 'feed',
  },
  chips: {
    label: 'Hide category chips',
    description: 'Remove the topic filter pills above the feed',
    category: 'feed',
  },
  hideCustomFeedEditor: {
    label: 'Hide custom feed editor',
    description: 'Collapse the custom feed prompt panel by default',
    category: 'feed',
  },
  customFeedLibrary: {
    label: 'Custom feed library',
    description: 'Save unlimited feed prompts locally and swap them into YouTube’s slots',
    category: 'feed',
  },
  mixes: {
    label: 'Hide Mixes & playlists',
    description: 'Hide auto-generated Mixes in feeds and sidebars',
    category: 'feed',
  },
  sponsored: {
    label: 'Hide sponsored cards',
    description: 'Remove promoted video cards and ad slots in feeds',
    category: 'feed',
  },
  featuredShelves: {
    label: 'Hide featured / Premium shelves',
    description: 'Remove branded shelves like Premium promos, Playables, and “Top hyped videos”',
    category: 'feed',
  },
  surveys: {
    label: 'Hide feedback surveys',
    description: 'Remove in-feed prompts like “What did you think of this video?”',
    category: 'feed',
  },
  sidebar: {
    label: 'Hide sidebar recommendations',
    description: 'Remove "Up next" and related videos on watch pages',
    category: 'watch',
  },
  comments: {
    label: 'Hide comments',
    description: 'Hide the entire comments section below videos',
    category: 'watch',
  },
  liveChat: {
    label: 'Hide live chat',
    description: 'Hide live chat and chat replay panels',
    category: 'watch',
  },
  collapseLiveChat: {
    label: 'Keep live chat closed',
    description: 'Open live streams with chat collapsed until you show it',
    category: 'watch',
  },
  endscreen: {
    label: 'Hide end screens & cards',
    description: 'Remove creator end-screen cards and info teasers over the video',
    category: 'watch',
  },
  endRecommendations: {
    label: 'Hide end recommendations',
    description: 'Hide the suggested-video wall inside the player when a video ends',
    category: 'watch',
  },
  merch: {
    label: 'Hide merch & offers',
    description: 'Hide creator merch, tickets, and product shelves',
    category: 'watch',
  },
  description: {
    label: 'Hide video description',
    description: 'Hide the description box below the player',
    category: 'watch',
  },
  speedControl: {
    label: 'Unlock playback speeds',
    description: 'Unlock 0.25x–4x inside YouTube’s native Playback speed menu',
    category: 'watch',
  },
  speedBarButtons: {
    label: 'Speed buttons on player bar',
    description: 'Add decrease / increase speed controls to the bottom player bar',
    category: 'watch',
  },
  seekBar: {
    label: 'Clickable time bar',
    description: 'Click or drag the time bar to jump to an exact time',
    category: 'watch',
  },
  notifications: {
    label: 'Hide notifications bell',
    description: 'Remove the notification icon from the top bar',
    category: 'nav',
  },
  createButton: {
    label: 'Hide Create button',
    description: 'Remove the Create (+) button from the top bar',
    category: 'nav',
  },
  voiceSearch: {
    label: 'Hide voice search',
    description: 'Remove the microphone button next to the search bar',
    category: 'nav',
  },
  exploreSidebar: {
    label: 'Hide Explore & More',
    description: 'Remove Explore and More from YouTube sidebar sections',
    category: 'nav',
  },
  blurThumbnails: {
    label: 'Blur thumbnails',
    description: 'Softly blur video thumbnails until you hover',
    category: 'visual',
  },
  grayscaleThumbnails: {
    label: 'Grayscale thumbnails',
    description: 'Desaturate thumbnails to reduce clickbait pull',
    category: 'visual',
  },
} as const satisfies Record<string, FeatureMeta>;

export type Feature = keyof typeof FEATURES;

/** Remappable player actions — defaults match YouTube’s official shortcuts. */
export const SHORTCUT_ACTIONS = {
  playPause: {
    label: 'Play / pause',
    description: 'Toggle play/pause (YouTube K)',
    defaultChord: 'K',
    settingsKey: 'playPauseShortcut',
  },
  seekBackward: {
    label: 'Rewind 10 seconds',
    description: 'Skip backward 10 seconds (YouTube J)',
    defaultChord: 'J',
    settingsKey: 'seekBackwardShortcut',
  },
  seekForward: {
    label: 'Fast forward 10 seconds',
    description: 'Skip forward 10 seconds (YouTube L)',
    defaultChord: 'L',
    settingsKey: 'seekForwardShortcut',
  },
  previousVideo: {
    label: 'Previous video',
    description: 'Previous video (YouTube Shift+P)',
    defaultChord: 'Shift+P',
    settingsKey: 'previousVideoShortcut',
  },
  nextVideo: {
    label: 'Next video',
    description: 'Next video (YouTube Shift+N)',
    defaultChord: 'Shift+N',
    settingsKey: 'nextVideoShortcut',
  },
  frameBack: {
    label: 'Previous frame',
    description: 'Step one frame back while paused (YouTube ,)',
    defaultChord: ',',
    settingsKey: 'frameBackShortcut',
  },
  frameForward: {
    label: 'Next frame',
    description: 'Step one frame forward while paused (YouTube .)',
    defaultChord: '.',
    settingsKey: 'frameForwardShortcut',
  },
  speedDecrease: {
    label: 'Decrease playback rate',
    description: 'Slower by 0.25x (YouTube Shift+,)',
    defaultChord: 'Shift+,',
    settingsKey: 'speedDecreaseShortcut',
  },
  speedIncrease: {
    label: 'Increase playback rate',
    description: 'Faster by 0.25x (YouTube Shift+.)',
    defaultChord: 'Shift+.',
    settingsKey: 'speedIncreaseShortcut',
  },
  chapterPrev: {
    label: 'Previous chapter',
    description: 'Seek to previous chapter (YouTube Ctrl+←)',
    defaultChord: 'Ctrl+ArrowLeft',
    settingsKey: 'chapterPrevShortcut',
  },
  chapterNext: {
    label: 'Next chapter',
    description: 'Seek to next chapter (YouTube Ctrl+→)',
    defaultChord: 'Ctrl+ArrowRight',
    settingsKey: 'chapterNextShortcut',
  },
  fullscreen: {
    label: 'Fullscreen',
    description: 'Toggle full screen (YouTube F)',
    defaultChord: 'F',
    settingsKey: 'fullscreenShortcut',
  },
  theater: {
    label: 'Theater mode',
    description: 'Toggle theater mode (YouTube T)',
    defaultChord: 'T',
    settingsKey: 'theaterShortcut',
  },
  miniplayer: {
    label: 'Miniplayer',
    description: 'Toggle miniplayer (YouTube I)',
    defaultChord: 'I',
    settingsKey: 'miniplayerShortcut',
  },
  mute: {
    label: 'Mute',
    description: 'Toggle mute (YouTube M)',
    defaultChord: 'M',
    settingsKey: 'muteShortcut',
  },
  captions: {
    label: 'Captions / subtitles',
    description: 'Toggle captions on/off (YouTube C)',
    defaultChord: 'C',
    settingsKey: 'captionsShortcut',
  },
  captionSizeIncrease: {
    label: 'Larger captions',
    description: 'Increase caption font size (YouTube +)',
    defaultChord: '+',
    settingsKey: 'captionSizeIncreaseShortcut',
  },
  captionSizeDecrease: {
    label: 'Smaller captions',
    description: 'Decrease caption font size (YouTube −)',
    defaultChord: '-',
    settingsKey: 'captionSizeDecreaseShortcut',
  },
} as const;

export type ShortcutAction = keyof typeof SHORTCUT_ACTIONS;
export type ShortcutSettingsKey = (typeof SHORTCUT_ACTIONS)[ShortcutAction]['settingsKey'];

export type UiTheme = 'system' | 'light' | 'dark';
export type PopupSize = 'compact' | 'comfortable' | 'roomy';

/** Local-only custom feed prompts (chrome.storage.local). */
export interface CustomFeedEntry {
  id: string;
  name: string;
  prompt: string;
  updatedAt: number;
}

export const CUSTOM_FEED_LIBRARY_KEY = 'customFeedLibrary';
export const CUSTOM_FEED_SLOT_ORDER_KEY = 'customFeedSlotOrder';

export const TIME_USAGE_KEY = 'quiettubeTimeUsage';
export const TIME_LIMIT_MINUTE_OPTIONS = [10, 15, 30, 45, 60, 90, 120, 180] as const;

export interface TimeUsage {
  date: string;
  usedMs: number;
}

export interface TimeLimitState {
  enabled: boolean;
  limitMinutes: number;
  usedMs: number;
  remainingMs: number;
  blocked: boolean;
  date: string;
}

export function localDateKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function clampTimeLimitMinutes(value: number): number {
  if (!Number.isFinite(value)) return 60;
  return Math.min(24 * 60, Math.max(1, Math.round(value)));
}

export type Settings = Record<Feature, boolean> & {
  enabled: boolean;
  /** Empty until first launch; then a concrete locale (en, pt_BR, es, it, fr). */
  uiLanguage: string;
  /** Appearance: follow OS by default, or force light/dark. */
  uiTheme: UiTheme;
  /** Popup density; compact is the default. */
  popupSize: PopupSize;
  itemsPerRow: number;
  /** Daily YouTube time limit. Off by default. */
  timeLimit: boolean;
  /** Daily limit in minutes. */
  timeLimitMinutes: number;
  /** Count only time spent with a video playing. */
  timeLimitWatchOnly: boolean;
  defaultSpeed: number;
  lastSpeed: number;
  playPauseShortcut: string;
  seekBackwardShortcut: string;
  seekForwardShortcut: string;
  previousVideoShortcut: string;
  nextVideoShortcut: string;
  frameBackShortcut: string;
  frameForwardShortcut: string;
  speedDecreaseShortcut: string;
  speedIncreaseShortcut: string;
  chapterPrevShortcut: string;
  chapterNextShortcut: string;
  fullscreenShortcut: string;
  theaterShortcut: string;
  miniplayerShortcut: string;
  muteShortcut: string;
  captionsShortcut: string;
  captionSizeIncreaseShortcut: string;
  captionSizeDecreaseShortcut: string;
};

export const FEATURE_KEYS = Object.keys(FEATURES) as Feature[];
export const SHORTCUT_ACTION_KEYS = Object.keys(SHORTCUT_ACTIONS) as ShortcutAction[];

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  uiLanguage: '',
  uiTheme: 'system',
  popupSize: 'compact',
  home: false,
  shorts: false,
  chips: false,
  hideCustomFeedEditor: false,
  customFeedLibrary: false,
  mixes: false,
  sponsored: false,
  featuredShelves: false,
  surveys: false,
  sidebar: false,
  comments: false,
  liveChat: false,
  collapseLiveChat: false,
  endscreen: false,
  endRecommendations: false,
  merch: false,
  description: false,
  speedControl: false,
  speedBarButtons: false,
  seekBar: false,
  notifications: false,
  createButton: false,
  voiceSearch: false,
  exploreSidebar: false,
  blurThumbnails: false,
  grayscaleThumbnails: false,
  itemsPerRow: 0,
  timeLimit: false,
  timeLimitMinutes: 60,
  timeLimitWatchOnly: false,
  defaultSpeed: 0,
  lastSpeed: 1,
  playPauseShortcut: 'K',
  seekBackwardShortcut: 'J',
  seekForwardShortcut: 'L',
  previousVideoShortcut: 'Shift+P',
  nextVideoShortcut: 'Shift+N',
  frameBackShortcut: ',',
  frameForwardShortcut: '.',
  speedDecreaseShortcut: 'Shift+,',
  speedIncreaseShortcut: 'Shift+.',
  chapterPrevShortcut: 'Ctrl+ArrowLeft',
  chapterNextShortcut: 'Ctrl+ArrowRight',
  fullscreenShortcut: 'F',
  theaterShortcut: 'T',
  miniplayerShortcut: 'I',
  muteShortcut: 'M',
  captionsShortcut: 'C',
  captionSizeIncreaseShortcut: '+',
  captionSizeDecreaseShortcut: '-',
};

/** Serialize a KeyboardEvent into a stable chord string for storage / matching. */
export function serializeShortcut(e: KeyboardEvent): string | null {
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  if (e.shiftKey) parts.push('Shift');

  if (e.key === '<' || e.key === ',') parts.push(',');
  else if (e.key === '>' || e.key === '.') parts.push('.');
  // Keep caption-size punctuation as YouTube emits it (= / + / - / _)
  else if (e.key === '=' || e.key === '+' || e.key === '-' || e.key === '_') parts.push(e.key);
  else if (e.key.length === 1) parts.push(e.key.toUpperCase());
  else if (e.key.startsWith('Arrow')) parts.push(e.key);
  else parts.push(e.code);

  return parts.join('+');
}

export function eventMatchesShortcut(e: KeyboardEvent, chord: string): boolean {
  const serialized = serializeShortcut(e);
  if (serialized !== null && serialized === chord) return true;
  // Caption size: YouTube accepts both =/+ and -/_ on the same physical keys.
  if (chord === '+' && serialized === '=') return true;
  if (chord === '=' && serialized === '+') return true;
  if (chord === '-' && serialized === '_') return true;
  if (chord === '_' && serialized === '-') return true;
  return false;
}

export function formatShortcutLabel(chord: string): string {
  return chord
    .replace(/^Shift\+,$/, 'Shift + ,')
    .replace(/^Shift\+\.$/, 'Shift + .')
    .replace(/ArrowLeft/g, '←')
    .replace(/ArrowRight/g, '→')
    .replace(/ArrowUp/g, '↑')
    .replace(/ArrowDown/g, '↓')
    .replace(/\+/g, ' + ');
}

export const PRESETS: Record<string, Partial<Settings>> = {
  clean: {
    enabled: true,
    shorts: true,
    sponsored: true,
    featuredShelves: true,
    surveys: true,
    endscreen: true,
    endRecommendations: true,
    merch: true,
  },
  focus: {
    enabled: true,
    home: true,
    shorts: true,
    chips: true,
    sponsored: true,
    surveys: true,
    sidebar: true,
    comments: true,
    liveChat: true,
    endscreen: true,
    endRecommendations: true,
    merch: true,
    notifications: true,
  },
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...stored } as Settings;
  settings.uiLanguage = await ensureUiLanguage(settings.uiLanguage);
  return settings;
}

export async function loadCustomFeedLibrary(): Promise<CustomFeedEntry[]> {
  const stored = await chrome.storage.local.get(CUSTOM_FEED_LIBRARY_KEY);
  const raw = stored[CUSTOM_FEED_LIBRARY_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is CustomFeedEntry =>
      Boolean(e) &&
      typeof e === 'object' &&
      typeof (e as CustomFeedEntry).id === 'string' &&
      typeof (e as CustomFeedEntry).name === 'string' &&
      typeof (e as CustomFeedEntry).prompt === 'string',
  );
}

export async function saveCustomFeedLibrary(entries: CustomFeedEntry[]): Promise<void> {
  await chrome.storage.local.set({ [CUSTOM_FEED_LIBRARY_KEY]: entries });
}

export async function loadCustomFeedSlotOrder(): Promise<string[]> {
  const stored = await chrome.storage.local.get(CUSTOM_FEED_SLOT_ORDER_KEY);
  const raw = stored[CUSTOM_FEED_SLOT_ORDER_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((n): n is string => typeof n === 'string' && n.length > 0);
}

export async function saveCustomFeedSlotOrder(names: string[]): Promise<void> {
  await chrome.storage.local.set({ [CUSTOM_FEED_SLOT_ORDER_KEY]: names });
}

export function newCustomFeedId(): string {
  return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
