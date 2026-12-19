const CHIP_SELECTOR =
  'ytd-search-header-renderer yt-chip-cloud-chip-renderer, ytd-search yt-chip-cloud-chip-renderer';
const HIDDEN_ATTR = 'data-quiettube-hide-shorts-chip';

let enabled = false;
let observer: MutationObserver | null = null;
let scheduled = false;

function chipLabel(chip: Element): string {
  const labeled =
    chip.querySelector('.ytChipShapeText')?.textContent ??
    chip.querySelector('yt-formatted-string')?.textContent ??
    chip.textContent ??
    '';
  return labeled.replace(/\s+/g, ' ').trim();
}

function syncChips(): void {
  document.querySelectorAll(CHIP_SELECTOR).forEach((chip) => {
    const isShorts = /^shorts$/i.test(chipLabel(chip));
    if (enabled && isShorts) chip.setAttribute(HIDDEN_ATTR, '');
    else chip.removeAttribute(HIDDEN_ATTR);
  });
}

function scheduleSync(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    syncChips();
  });
}

function ensureObserver(): void {
  if (observer) return;
  observer = new MutationObserver(scheduleSync);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

/** Hide the search “Shorts” type chip; current YouTube markup has no title attr. */
export function configureHideShortsChips(nextEnabled: boolean): void {
  enabled = nextEnabled;
  ensureObserver();
  syncChips();
}
