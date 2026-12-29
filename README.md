<div align="center">

# QuietTube

**Take back your YouTube.**  
A lightweight, zero-bloat Manifest V3 Chrome extension that strips away algorithmic noise and lets you watch what you actually came for.

[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite + CRXJS](https://img.shields.io/badge/Built%20with-Vite%20%2B%20CRXJS-646CFF?style=flat-square&logo=vite&logoColor=white)](https://crxjs.dev/vite-plugin)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](https://opensource.org/licenses/MIT)

[Features](#features) · [Quick Start](#quick-start) · [How It Works](#how-it-works) · [Development](#development) · [Customizing Selectors](#customizing-selectors)

</div>

---

## Why QuietTube?

YouTube is engineered to keep you scrolling—endless home feeds, sidebar rabbit holes, Shorts shelves, comment wars, and end-screen cards competing for your attention.

**QuietTube** removes the clutter with **pure CSS injection at `document_start`**:

- **Zero flicker** — rules apply before YouTube paints the page.
- **Zero DOM polling** — no `MutationObserver` loops burning CPU; works seamlessly across YouTube's SPA navigation.
- **Instant toggles** — flip any switch in the popup and watch the page update live.
- **Synced everywhere** — preferences are stored in `chrome.storage.sync`.
- **Multilingual** — English, Português, Español, Italiano, and Français; browser language on first launch, then remembers your choice.
- **Privacy-first** — no analytics, no telemetry, no remote requests, minimal permissions (`storage` only).

---

## Features

| Feature | What it does | Default |
| --- | --- | :---: |
| **Hide home feed** | Clears algorithmic recommendations on the YouTube homepage | Off |
| **Hide Shorts** | Strips Shorts shelves and Shorts navigation links | Off |
| **Hide category chips** | Removes the topic filter pills above the feed | Off |
| **Hide custom feed editor** | Collapses the custom feed prompt panel by default | Off |
| **Hide Mixes & playlists** | Hides auto-generated Mixes in feeds and sidebars | Off |
| **Hide sponsored cards** | Removes promoted video cards and ad slots in feeds | Off |
| **Hide feedback surveys** | Removes in-feed prompts like “What did you think of this video?” | Off |
| **Hide sidebar** | Removes "Up next" and related videos on watch pages | Off |
| **Hide comments** | Hides the entire comments section below videos | Off |
| **Hide live chat** | Hides live chat and chat replay panels | Off |
| **Keep live chat closed** | Opens live streams with chat collapsed until you show it | Off |
| **Hide end screens & cards** | Removes creator end-screen cards and info teasers over the video | Off |
| **Hide end recommendations** | Hides the suggested-video wall inside the player when a video ends | Off |
| **Hide merch & offers** | Hides creator merch, tickets, and product shelves | Off |
| **Hide description** | Hides the video description box below the player | Off |
| **Unlock playback speeds** | Unlocks `0.25x`–`4x` directly inside YouTube's native Playback speed menu (no Premium lock) | Off |
| **Speed buttons on player bar** | Adds decrease / increase speed controls to the bottom player bar | Off |
| **Clickable time bar** | Click or drag the time bar to jump to an exact time in the video | Off |
| **Hide notifications bell** | Removes the notification icon from the top bar | Off |
| **Hide Create button** | Removes the Create (+) button from the top bar | Off |
| **Hide voice search** | Removes the microphone button next to search | Off |
| **Hide Explore & More** | Removes Explore and More from YouTube sidebar sections | Off |
| **Blur thumbnails** | Softly blurs thumbnails until you hover | Off |
| **Grayscale thumbnails** | Desaturates thumbnails to reduce clickbait pull | Off |
| **Items per row** | Controls how many videos appear per row on grid feeds (`Default`, or `1`–`8`) | `Default` |
| **Daily time limit** | Tracks active YouTube use, or only watching time, and pauses the site when the daily limit is reached. Choose a preset or enter a custom number of minutes | Off |

---

## Quick Start

### Prerequisites

- **Node.js 20+**
- Any Chromium-based browser (**Chrome**, **Brave**, **Edge**, **Arc**, **Vivaldi**)

### Build & Load

```bash
git clone https://github.com/mucadoo/quiettube.git
cd quiettube
npm install
npm run build
```

1. Open `chrome://extensions` in your browser.
2. Toggle **Developer mode** on (top right).
3. Click **Load unpacked** and select the generated `dist/` folder.
4. Pin **QuietTube** to your toolbar and toggle features on any YouTube tab.

> After rebuilding with `npm run build`, click the **Reload** icon on the QuietTube card in `chrome://extensions`.

---

## How It Works

```text
  Popup (src/popup.ts)
        │
        │  chrome.storage.sync.set(...)
        ▼
  Chrome Sync Storage
        │
        │  chrome.storage.onChanged
        ▼
  Content Script (src/content.ts)  ──▶  Injects <style id="quiettube-style">
        ▲                               at document_start
        │
  src/selectors.ts (single source of truth for YouTube DOM selectors)
```

- Boolean toggles compile into a single `display: none !important` rule block.
- **Items per row** owns the rich grid layout (CSS grid + Polymer `calcElementsPerRow` patch) so loaded rows and the home skeleton stay aligned, without broken bottom skeleton rows.
- Because everything lives in one `<style>` tag, YouTube's client-side route transitions require no re-injection.

---

## Development

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server with CRXJS HMR |
| `npm run build` | Typecheck with `tsc --noEmit` and build `dist/` |
| `npm run typecheck` | Run strict TypeScript checks without emitting |

### Project Structure

```text
quiettube/
├── manifest.config.ts   # Manifest V3 definition (source of truth)
├── vite.config.ts       # Vite + @crxjs/vite-plugin config
├── tsconfig.json        # Strict TypeScript config
├── public/_locales/     # en, pt_BR, es, it, fr message catalogs
└── src/
    ├── shared.ts        # Feature registry, types, default settings & storage loader
    ├── i18n.ts          # Locale detect / persist + t() helper
    ├── selectors.ts     # All YouTube CSS selectors in one place
    ├── content.ts       # Builds & injects the stylesheet, listens for live changes
    ├── popup.html       # Popup markup & styles
    └── popup.ts         # Renders toggles and the items-per-row selector
```

---

## Customizing Selectors

YouTube updates its DOM periodically. All selectors are isolated in [`src/selectors.ts`](src/selectors.ts) so fixes take seconds:

```ts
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
};
```

If something slips through, inspect the element in DevTools, update its selector in `src/selectors.ts`, and run `npm run build`.

---

## License

MIT © [mucadoo](https://github.com/mucadoo)
