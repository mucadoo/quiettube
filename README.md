# QuietTube

A Chrome extension that declutters YouTube. Hide the distractions and keep the videos you came for.

## Features

- Hide home feed recommendations
- Hide sidebar recommendations on watch pages
- Hide comments
- Hide Shorts (shelves and sidebar entries)
- Hide end screens and related cards
- Choose how many items per row the feed shows (Default, or 1 to 8)

Every feature has a toggle in the popup. Changes apply instantly, without a page reload.

## Tech stack

- TypeScript
- Vite with [@crxjs/vite-plugin](https://crxjs.dev/vite-plugin) (Manifest V3)
- Chrome `storage.sync` for settings

## Getting started

Requirements: Node.js 20+ and a Chromium-based browser (Chrome, Edge, Brave).

```bash
npm install
npm run build
```

To load the extension:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist` folder.

After each `npm run build`, click **Reload** on the extension card.

## Scripts

| Command             | Description                              |
| ------------------- | ---------------------------------------- |
| `npm run dev`       | Start the Vite dev server with HMR       |
| `npm run build`     | Typecheck and produce the `dist` folder  |
| `npm run typecheck` | Run TypeScript without emitting files    |

## Project structure

```
src/
  content.ts     Injects CSS into YouTube pages based on saved settings
  popup.html     Popup layout and styles
  popup.ts       Popup logic: renders toggles and the items-per-row picker
  selectors.ts   CSS selectors for each feature
  shared.ts      Feature list, default settings, and settings loader
manifest.config.ts  Extension manifest (source of truth for manifest.json)
vite.config.ts      Vite and CRXJS configuration
```

## How it works

Each feature maps to one or more CSS selectors in `src/selectors.ts`. The content script builds a single stylesheet from the enabled features and updates it whenever settings change. Because it relies on CSS rather than DOM mutation, it keeps working through YouTube's single-page navigation.

## Maintenance

YouTube changes its markup often. If a feature stops working, inspect the element in DevTools and update its selector in `src/selectors.ts`.

## License

MIT
