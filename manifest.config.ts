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
  background: {
    service_worker: 'src/background.ts',
    type: 'module',
  },
  content_scripts: [
    {
      // Sync boot: inlines hide CSS + cached html classes before first paint.
      // Do not rely on content_scripts.css — that channel can lag paint.
      matches: ['*://*.youtube.com/*'],
      js: ['public/earlyHideBoot.js'],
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
      resources: ['pageGrid.js', 'pageFeedBridge.js', 'pageLiveChat.js', 'pageLiveSpeed.js', 'earlyHideBoot.js'],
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
