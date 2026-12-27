const ATTR = 'data-quiettube-collapse-live-chat';
const SCRIPT_ID = 'quiettube-page-live-chat';
const CACHE_KEY = 'quiettube-collapse-live-chat';

function ensurePageScript(): void {
  if (document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.src = chrome.runtime.getURL('pageLiveChat.js');
  script.async = false;
  (document.head ?? document.documentElement).appendChild(script);
}

function apply(enabled: boolean): void {
  document.documentElement.toggleAttribute(ATTR, enabled);
  if (enabled) ensurePageScript();
}

/** Start live streams with chat collapsed; viewers can still open it. */
export function configureLiveChat(enabled: boolean): void {
  apply(enabled);
  try {
    localStorage.setItem(CACHE_KEY, enabled ? '1' : '0');
  } catch {
    /* private mode / quota */
  }
}
