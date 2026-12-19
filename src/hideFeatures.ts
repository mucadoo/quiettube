import { DEFAULT_SETTINGS, type Feature, type Settings } from './shared';

/** html.* class toggled for each CSS-hide feature (injected at document_start). */
export const HIDE_FEATURE_CLASS: Partial<Record<Feature, string>> = {
  home: 'quiettube-hide-home',
  shorts: 'quiettube-hide-shorts',
  chips: 'quiettube-hide-chips',
  mixes: 'quiettube-hide-mixes',
  sponsored: 'quiettube-hide-sponsored',
  featuredShelves: 'quiettube-hide-featured-shelves',
  surveys: 'quiettube-hide-surveys',
  sidebar: 'quiettube-hide-sidebar',
  comments: 'quiettube-hide-comments',
  liveChat: 'quiettube-hide-live-chat',
  merch: 'quiettube-hide-merch',
  description: 'quiettube-hide-description',
  notifications: 'quiettube-hide-notifications',
  createButton: 'quiettube-hide-create-button',
  voiceSearch: 'quiettube-hide-voice-search',
  exploreSidebar: 'quiettube-hide-explore-sidebar',
};

const CACHE_KEY = 'quiettube-hide-classes';

function readCachedClasses(): string[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeCachedClasses(classes: string[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(classes));
  } catch {
    /* private mode / quota */
  }
}

function activeHideClasses(settings: Settings): string[] {
  const out: string[] = [];
  for (const feature of Object.keys(HIDE_FEATURE_CLASS) as Feature[]) {
    const cls = HIDE_FEATURE_CLASS[feature];
    if (!cls) continue;
    if (settings.enabled && settings[feature]) out.push(cls);
  }
  return out;
}

export function applyHideFeatureClasses(settings: Settings): void {
  const root = document.documentElement;
  const active = new Set(activeHideClasses(settings));
  for (const cls of Object.values(HIDE_FEATURE_CLASS)) {
    if (!cls) continue;
    root.classList.toggle(cls, active.has(cls));
  }
  writeCachedClasses([...active]);
}

/** Apply last-known classes synchronously (no storage round-trip). */
export function applyCachedHideClasses(): void {
  const root = document.documentElement;
  const cached = new Set(readCachedClasses());
  for (const cls of Object.values(HIDE_FEATURE_CLASS)) {
    if (!cls) continue;
    root.classList.toggle(cls, cached.has(cls));
  }
}

/** Fast path: sync cache first, then confirm from chrome.storage. */
export function bootstrapHideFeaturesFromStorage(): void {
  applyCachedHideClasses();
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    applyHideFeatureClasses({ ...DEFAULT_SETTINGS, ...stored } as Settings);
  });
}
