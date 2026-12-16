import type { Feature } from './shared';

/**
 * CSS selectors hidden with `display: none !important` for each feature.
 * Visual features (blur/grayscale) use dedicated CSS rules in VISUAL_RULES.
 */
export const HIDE_SELECTORS: Partial<Record<Feature, string[]>> = {
  home: ['ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'],
  shorts: [
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-reel-shelf-renderer',
    'ytd-guide-entry-renderer:has(a[href="/shorts"])',
    'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
  ],
  chips: [
    'ytd-feed-filter-chip-bar-renderer',
    '#chips-wrapper',
    // Custom feed editor panel that expands under the chip bar
    '#selected-chip-content',
    'ytd-feed-customization-form-view-model',
    '.ytdFeedCustomizationFormViewModelHost',
  ],
  mixes: [
    'ytd-rich-item-renderer:has(a[href*="start_radio=1"])',
    'ytd-compact-radio-renderer',
    'ytd-radio-renderer',
  ],
  sponsored: [
    'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)',
    'ytd-ad-slot-renderer',
    'ytd-in-feed-ad-layout-renderer',
    '#masthead-ad',
  ],
  featuredShelves: [
    // Branded home shelves: Premium upsells, "Top hyped videos", podcast promos, etc.
    'ytd-rich-section-renderer:has(ytd-brand-video-shelf-renderer)',
    'ytd-brand-video-shelf-renderer',
    'ytd-brand-video-singleton-renderer',
    'ytd-rich-section-renderer:has(a[href^="/premium"])',
    'ytd-banner-promo-renderer',
    'ytd-statement-banner-renderer',
    'ytd-mealbar-promo-renderer',
    'yt-mealbar-promo-renderer',
  ],
  sidebar: ['ytd-watch-flexy #related'],
  comments: ['ytd-watch-flexy #comments'],
  liveChat: ['ytd-live-chat-frame', '#chat-container', '#chat'],
  endscreen: [
    // Creator end cards / info teasers over the last seconds of a video
    '.ytp-ce-element',
    '.ytp-cards-teaser',
  ],
  endRecommendations: [
    // Suggested-video wall after the video ends (and fullscreen "More videos")
    '.ytp-endscreen-content',
    '.html5-endscreen',
    '.ytp-videowall-still',
    '.ytp-modern-videowall-still',
    '.ytp-suggestion-set',
    '.ytp-fullscreen-grid',
  ],
  merch: [
    'ytd-merch-shelf-renderer',
    'ytd-ticket-shelf-renderer',
    'ytd-metadata-row-container-renderer ytd-rich-metadata-row-renderer',
  ],
  description: ['ytd-watch-metadata #description', '#description-inline-expander'],
  notifications: ['ytd-notification-topbar-button-renderer'],
  createButton: [
    'ytd-topbar-menu-button-renderer:has(a[href*="upload"])',
    'ytd-button-renderer:has(button[aria-label="Create"])',
  ],
  voiceSearch: ['#voice-search-button'],
  exploreSidebar: [
    'ytd-guide-section-renderer:has(a[href="/feed/trending"])',
    'ytd-guide-section-renderer:has(a[href="/gaming"])',
    'ytd-guide-section-renderer:has(a[href="/premium"])',
  ],
};

export const VISUAL_RULES: Partial<Record<Feature, string>> = {
  chips: `#frosted-glass.with-chipbar {
  height: 56px !important;
  --ytd-chips-bar-dynamic-height: 0px !important;
}
ytd-feed-filter-chip-bar-renderer {
  --ytd-chips-bar-dynamic-height: 0px !important;
}
ytd-rich-grid-renderer > #header {
  display: none !important;
}
ytd-rich-grid-renderer > #contents {
  padding-top: 24px !important;
}`,
  blurThumbnails: `ytd-thumbnail img, yt-thumbnail-view-model img {
  filter: blur(10px) !important;
  transition: filter 0.2s ease !important;
}
ytd-thumbnail:hover img, yt-thumbnail-view-model:hover img {
  filter: blur(0) !important;
}`,
  grayscaleThumbnails: `ytd-thumbnail img, yt-thumbnail-view-model img {
  filter: grayscale(100%) !important;
}`,
};
