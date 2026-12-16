import { defineManifest } from '@crxjs/vite-plugin';

export default defineManifest({
  manifest_version: 3,
  name: 'QuietTube',
  version: '0.1.0',
  description: 'Declutter YouTube: hide recommendations, comments, Shorts and end screens.',
  permissions: ['storage'],
  host_permissions: ['*://*.youtube.com/*'],
  content_scripts: [
    {
      matches: ['*://*.youtube.com/*'],
      js: ['src/content.ts'],
      run_at: 'document_start',
    },
  ],
  action: {
    default_title: 'QuietTube',
    default_popup: 'src/popup.html',
  },
});
