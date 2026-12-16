import type { Feature } from './shared';

/**
 * CSS selectors hidden for each feature. YouTube changes its DOM often,
 * so keep these in one place to make maintenance easy.
 */
export const SELECTORS: Record<Feature, string[]> = {
  home: ['ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'],
  sidebar: ['ytd-watch-flexy #related'],
  comments: ['ytd-watch-flexy #comments'],
  shorts: [
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-reel-shelf-renderer',
    'ytd-guide-entry-renderer:has(a[href="/shorts"])',
    'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
  ],
  endscreen: ['.ytp-endscreen-content', '.ytp-ce-element', '.ytp-cards-teaser'],
  premium: [
    'ytd-banner-promo-renderer',
    'ytd-statement-banner-renderer',
    'ytd-mealbar-promo-renderer',
    'yt-mealbar-promo-renderer',
    'tp-yt-paper-dialog:has(ytd-mealbar-promo-renderer, yt-mealbar-promo-renderer)',
    'ytd-guide-entry-renderer:has(a[href="/premium"])',
  ],
  shelves: [
    'ytd-rich-section-renderer:not(:has(ytd-rich-shelf-renderer[is-shorts]))',
    'ytd-brand-video-shelf-renderer',
    'ytd-brand-video-singleton-renderer',
  ],
};
