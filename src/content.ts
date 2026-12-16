import { loadSettings, type Settings } from './shared';
import { SELECTORS } from './selectors';

const STYLE_ID = 'quiettube-style';

function buildCss(settings: Settings): string {
  const selectors = (Object.keys(SELECTORS) as (keyof Settings)[])
    .filter((feature) => settings[feature])
    .flatMap((feature) => SELECTORS[feature]);

  if (selectors.length === 0) return '';
  return `${selectors.join(',\n')} {\n  display: none !important;\n}`;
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
