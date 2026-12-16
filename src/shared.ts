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
    description: 'Remove Shorts shelves and sidebar navigation links',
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
    description: 'Remove branded shelves like Premium promos and “Top hyped videos”',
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

/** Remappable player actions (mostly YouTube’s multi-key chords + captions). */
export const SHORTCUT_ACTIONS = {
  speedDecrease: {
    label: 'Slower',
    description: 'Decrease playback speed by 0.25x',
    defaultChord: 'Shift+,',
    settingsKey: 'speedDecreaseShortcut',
  },
  speedIncrease: {
    label: 'Faster',
    description: 'Increase playback speed by 0.25x',
    defaultChord: 'Shift+.',
    settingsKey: 'speedIncreaseShortcut',
  },
  captions: {
    label: 'Captions / subtitles',
    description: 'Toggle captions on the current video',
    defaultChord: 'C',
    settingsKey: 'captionsShortcut',
  },
  captionSizeIncrease: {
    label: 'Larger captions',
    description: 'Increase caption font size (YouTube + / =)',
    defaultChord: '=',
    settingsKey: 'captionSizeIncreaseShortcut',
  },
  captionSizeDecrease: {
    label: 'Smaller captions',
    description: 'Decrease caption font size (YouTube − / _)',
    defaultChord: '-',
    settingsKey: 'captionSizeDecreaseShortcut',
  },
  nextVideo: {
    label: 'Next video',
    description: 'Jump to the next video in the queue / playlist',
    defaultChord: 'Shift+N',
    settingsKey: 'nextVideoShortcut',
  },
  previousVideo: {
    label: 'Previous video',
    description: 'Jump to the previous video in the queue / playlist',
    defaultChord: 'Shift+P',
    settingsKey: 'previousVideoShortcut',
  },
  seekBackward: {
    label: 'Seek backward',
    description: 'Skip backward 10 seconds (YouTube J)',
    defaultChord: 'J',
    settingsKey: 'seekBackwardShortcut',
  },
  seekForward: {
    label: 'Seek forward',
    description: 'Skip forward 10 seconds (YouTube L)',
    defaultChord: 'L',
    settingsKey: 'seekForwardShortcut',
  },
  mute: {
    label: 'Mute',
    description: 'Toggle mute on the player',
    defaultChord: 'M',
    settingsKey: 'muteShortcut',
  },
  theater: {
    label: 'Theater mode',
    description: 'Toggle theater mode',
    defaultChord: 'T',
    settingsKey: 'theaterShortcut',
  },
  fullscreen: {
    label: 'Fullscreen',
    description: 'Toggle fullscreen',
    defaultChord: 'F',
    settingsKey: 'fullscreenShortcut',
  },
} as const;

export type ShortcutAction = keyof typeof SHORTCUT_ACTIONS;
export type ShortcutSettingsKey = (typeof SHORTCUT_ACTIONS)[ShortcutAction]['settingsKey'];

export type Settings = Record<Feature, boolean> & {
  enabled: boolean;
  itemsPerRow: number;
  defaultSpeed: number;
  lastSpeed: number;
  speedDecreaseShortcut: string;
  speedIncreaseShortcut: string;
  captionsShortcut: string;
  captionSizeIncreaseShortcut: string;
  captionSizeDecreaseShortcut: string;
  nextVideoShortcut: string;
  previousVideoShortcut: string;
  seekBackwardShortcut: string;
  seekForwardShortcut: string;
  muteShortcut: string;
  theaterShortcut: string;
  fullscreenShortcut: string;
};

export const FEATURE_KEYS = Object.keys(FEATURES) as Feature[];
export const SHORTCUT_ACTION_KEYS = Object.keys(SHORTCUT_ACTIONS) as ShortcutAction[];

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  home: false,
  shorts: false,
  chips: false,
  hideCustomFeedEditor: false,
  mixes: false,
  sponsored: false,
  featuredShelves: false,
  sidebar: false,
  comments: false,
  liveChat: false,
  endscreen: false,
  endRecommendations: false,
  merch: false,
  description: false,
  speedControl: false,
  notifications: false,
  createButton: false,
  voiceSearch: false,
  exploreSidebar: false,
  blurThumbnails: false,
  grayscaleThumbnails: false,
  itemsPerRow: 0,
  defaultSpeed: 0,
  lastSpeed: 1,
  speedDecreaseShortcut: 'Shift+,',
  speedIncreaseShortcut: 'Shift+.',
  captionsShortcut: 'C',
  captionSizeIncreaseShortcut: '=',
  captionSizeDecreaseShortcut: '-',
  nextVideoShortcut: 'Shift+N',
  previousVideoShortcut: 'Shift+P',
  seekBackwardShortcut: 'J',
  seekForwardShortcut: 'L',
  muteShortcut: 'M',
  theaterShortcut: 'T',
  fullscreenShortcut: 'F',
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
  else parts.push(e.code);

  return parts.join('+');
}

export function eventMatchesShortcut(e: KeyboardEvent, chord: string): boolean {
  const serialized = serializeShortcut(e);
  return serialized !== null && serialized === chord;
}

export function formatShortcutLabel(chord: string): string {
  return chord
    .replace(/^Shift\+,$/, 'Shift + ,')
    .replace(/^Shift\+\.$/, 'Shift + .')
    .replace(/\+/g, ' + ');
}

export const PRESETS: Record<string, Partial<Settings>> = {
  clean: {
    enabled: true,
    shorts: true,
    sponsored: true,
    featuredShelves: true,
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
  return { ...DEFAULT_SETTINGS, ...stored } as Settings;
}
