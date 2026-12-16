import { loadSettings, type Feature, type Settings } from './shared';
import { SELECTORS } from './selectors';

const STYLE_ID = 'quiettube-style';

function buildCss(settings: Settings): string {
  const rules: string[] = [];

  const selectors = (Object.keys(SELECTORS) as Feature[])
    .filter((feature) => settings[feature])
    .flatMap((feature) => SELECTORS[feature]);

  if (selectors.length > 0) {
    rules.push(`${selectors.join(',\n')} {\n  display: none !important;\n}`);
  }

  if (settings.itemsPerRow > 0) {
    const count = Math.min(8, Math.max(1, Math.floor(settings.itemsPerRow)));
    rules.push(
      `ytd-rich-grid-renderer {\n  --ytd-rich-grid-items-per-row: ${count} !important;\n}`,
    );
  }

  return rules.join('\n\n');
}

function applyCss(css: string): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }
  style.textContent = css;
}

async function init(): Promise<void> {
  applyCss(buildCss(await loadSettings()));

  // Pure CSS means YouTube's SPA navigation needs no re-injection.
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area !== 'sync') return;
    void loadSettings().then((settings) => applyCss(buildCss(settings)));
  });
}

void init();
