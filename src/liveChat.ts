const COLLAPSE_ATTR = 'data-quiettube-collapse-live-chat';
const HIDE_ATTR = 'data-quiettube-hide-live-chat';
const SCRIPT_ID = 'quiettube-page-live-chat';
const COLLAPSE_CACHE_KEY = 'quiettube-collapse-live-chat';
const HIDE_CACHE_KEY = 'quiettube-hide-live-chat';

function ensurePageScript(): void {
  if (document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.src = chrome.runtime.getURL('pageLiveChat.js');
  script.async = false;
  (document.head ?? document.documentElement).appendChild(script);
}

function apply(collapse: boolean, hide: boolean): void {
  const root = document.documentElement;
  root.toggleAttribute(COLLAPSE_ATTR, collapse);
  root.toggleAttribute(HIDE_ATTR, hide);
  if (collapse || hide) ensurePageScript();
}

/**
 * Hide live chat by collapsing it the way YouTube's own button does, so the
 * player expands. Collapse-only keeps chat closed until the viewer opens it.
 */
export function configureLiveChat(options: { collapse: boolean; hide: boolean }): void {
  apply(options.collapse, options.hide);
  try {
    localStorage.setItem(COLLAPSE_CACHE_KEY, options.collapse ? '1' : '0');
    localStorage.setItem(HIDE_CACHE_KEY, options.hide ? '1' : '0');
  } catch {
    /* private mode / quota */
  }
}
