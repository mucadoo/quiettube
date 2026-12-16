export const FEATURES = {
  home: 'Hide home feed recommendations',
  sidebar: 'Hide sidebar recommendations',
  comments: 'Hide comments',
  shorts: 'Hide Shorts',
  endscreen: 'Hide end screens and related cards',
  premium: 'Hide YouTube Premium banners',
  shelves: 'Hide feed shelves (music, news, playables, posts)',
} as const;

export type Feature = keyof typeof FEATURES;
export type Settings = Record<Feature, boolean> & {
  /** 0 = YouTube default, 1..8 = fixed items per row */
  itemsPerRow: number;
};

export const DEFAULT_SETTINGS: Settings = {
  home: true,
  sidebar: true,
  comments: true,
  shorts: true,
  endscreen: true,
  premium: true,
  shelves: true,
  itemsPerRow: 0,
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored } as Settings;
}
