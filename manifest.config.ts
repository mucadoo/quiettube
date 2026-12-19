import { defineManifest } from '@crxjs/vite-plugin';

export default defineManifest({
  manifest_version: 3,
  name: '__MSG_extName__',
  version: '0.1.0',
  default_locale: 'en',
  description: '__MSG_extDescription__',
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  permissions: ['storage'],
  host_permissions: ['*://*.youtube.com/*'],
  content_scripts: [
    {
      // Sync boot: cached html hide classes + gated CSS (no dynamic import).
      matches: ['*://*.youtube.com/*'],
      js: ['public/earlyHideBoot.js'],
      // File lives in public/; Vite copies it to dist root (do not use public/ prefix).
      css: ['hideFeatures.css'],
      run_at: 'document_start',
    },
    {
      // Confirm classes from chrome.storage + keep them updated.
      matches: ['*://*.youtube.com/*'],
      js: ['src/earlyHide.ts'],
      run_at: 'document_start',
    },
    {
      matches: ['*://*.youtube.com/*'],
      js: ['src/content.ts'],
      run_at: 'document_start',
    },
  ],
  web_accessible_resources: [
    {
      resources: ['pageGrid.js', 'pageFeedBridge.js', 'earlyHideBoot.js', 'hideFeatures.css'],
      matches: ['*://*.youtube.com/*'],
    },
  ],
  action: {
    default_title: '__MSG_actionTitle__',
    default_popup: 'src/popup.html',
    default_icon: {
      16: 'icons/icon16.png',
      32: 'icons/icon32.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
  },
});
