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
  // Feed & Home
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

  // Watch Page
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
    description: 'Remove end-screen video cards and info teasers',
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

  // Navigation & Chrome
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

  // Visual & Focus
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

export type Settings = Record<Feature, boolean> & {
  /** Master switch to quickly pause/resume all active rules */
  enabled: boolean;
  /** 0 = YouTube default, 1..8 = fixed items per row */
  itemsPerRow: number;
  /** 0 = remember last selected speed, >0 = fixed default playback speed */
  defaultSpeed: number;
  /** Last playback speed selected in the player */
  lastSpeed: number;
  /** Keyboard chord that decreases playback speed (e.g. "Shift+,") */
  speedDecreaseShortcut: string;
  /** Keyboard chord that increases playback speed (e.g. "Shift+.") */
  speedIncreaseShortcut: string;
};

export const FEATURE_KEYS = Object.keys(FEATURES) as Feature[];

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  home: false,
  shorts: false,
  chips: false,
  mixes: false,
  sponsored: false,
  sidebar: false,
  comments: false,
  liveChat: false,
  endscreen: false,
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
};

/** Serialize a KeyboardEvent into a stable chord string for storage / matching. */
export function serializeShortcut(e: KeyboardEvent): string | null {
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  if (e.shiftKey) parts.push('Shift');

  // Prefer punctuation characters for the classic YouTube chords
  if (e.key === '<' || e.key === ',') parts.push(',');
  else if (e.key === '>' || e.key === '.') parts.push('.');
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
    endscreen: true,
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
    merch: true,
    notifications: true,
  },
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored } as Settings;
}
