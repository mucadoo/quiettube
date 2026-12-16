const ITEM_ATTR = 'data-qt-speed';
const STYLE_ID = 'quiettube-speed-menu-style';
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
const SPEED_LABEL_RE =
  /^\s*(0[.,]25|0[.,]50?|0[.,]75|1[.,]25|1[.,]50?|1[.,]75|2(?:[.,]0+)?|2[.,]50?|3(?:[.,]0+)?|4(?:[.,]0+)?)\s*x?(?:\s|$)/i;

let active = false;
let preferredSpeed: number | null = null;
let observer: MutationObserver | null = null;
let boundVideo: HTMLVideoElement | null = null;

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.ytp-settings-menu .ytp-panel:has([${ITEM_ATTR}]) {
  height: auto !important;
  max-height: 360px !important;
  overflow-y: auto !important;
}
.ytp-settings-menu:has([${ITEM_ATTR}]) {
  height: auto !important;
  max-height: 360px !important;
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function isSpeedMenu(menu: HTMLElement): boolean {
  const items = Array.from(menu.querySelectorAll<HTMLElement>('.ytp-menuitem'));
  if (items.length < 4) return false;

  let matches = 0;
  for (const item of items) {
    const labelText = (
      item.querySelector('.ytp-menuitem-label')?.textContent ??
      item.textContent ??
      ''
    ).trim();
    if (SPEED_LABEL_RE.test(labelText)) {
      matches++;
    }
  }
  return matches >= 3;
}

function formatLabel(speed: number, useComma: boolean): string {
  if (speed === 1) return 'Normal';
  const str = String(speed);
  return useComma ? str.replace('.', ',') : str;
}

function detectCommaLocale(menu: HTMLElement): boolean {
  const text = menu.textContent ?? '';
  return /\b0,25\b|\b0,5\b|\b1,25\b|\b1,5\b/.test(text);
}

function applySpeed(speed: number): void {
  preferredSpeed = speed;
  const video = getVideo();
  if (video && Math.abs(video.playbackRate - speed) > 0.001) {
    video.playbackRate = speed;
  }
}

function closeSettingsMenu(): void {
  const settingsBtn = document.querySelector<HTMLButtonElement>('.ytp-settings-button');
  if (settingsBtn?.getAttribute('aria-expanded') === 'true') {
    settingsBtn.click();
  }
}

function syncCheckedState(menu: HTMLElement, currentRate: number): void {
  menu.querySelectorAll<HTMLElement>(`.ytp-menuitem[${ITEM_ATTR}]`).forEach((item) => {
    const val = Number(item.getAttribute(ITEM_ATTR));
    const isCurrent = Math.abs(val - currentRate) < 0.01;
    item.setAttribute('aria-checked', String(isCurrent));
  });
}

function enhanceSpeedMenu(menu: HTMLElement): void {
  ensureStyle();
  const video = getVideo();
  const currentRate = video ? video.playbackRate : (preferredSpeed ?? 1);

  if (menu.querySelector(`[${ITEM_ATTR}]`)) {
    syncCheckedState(menu, currentRate);
    return;
  }

  const useComma = detectCommaLocale(menu);
  menu.innerHTML = '';

  for (const speed of SPEEDS) {
    const item = document.createElement('div');
    item.className = 'ytp-menuitem';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('tabindex', '0');
    item.setAttribute(ITEM_ATTR, String(speed));
    item.setAttribute('aria-checked', String(Math.abs(speed - currentRate) < 0.01));

    const label = document.createElement('div');
    label.className = 'ytp-menuitem-label';
    label.textContent = formatLabel(speed, useComma);

    item.append(label);

    const select = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      applySpeed(speed);
      syncCheckedState(menu, speed);
      closeSettingsMenu();
    };

    item.addEventListener('click', select, true);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') select(e);
    });

    menu.append(item);
  }
}

function onLoadedMetadata(): void {
  const video = getVideo();
  if (!video || preferredSpeed === null) return;
  if (Math.abs(video.playbackRate - preferredSpeed) > 0.001) {
    video.playbackRate = preferredSpeed;
  }
}

function bindVideo(): void {
  const video = getVideo();
  if (boundVideo === video) return;
  if (boundVideo) {
    boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
  }
  boundVideo = video;
  if (boundVideo) {
    boundVideo.addEventListener('loadedmetadata', onLoadedMetadata);
    if (preferredSpeed !== null && Math.abs(boundVideo.playbackRate - preferredSpeed) > 0.001) {
      boundVideo.playbackRate = preferredSpeed;
    }
  }
}

function scan(): void {
  if (!active) return;
  bindVideo();

  const menus = document.querySelectorAll<HTMLElement>('.ytp-settings-menu .ytp-panel-menu');
  for (const menu of menus) {
    if (menu.querySelector(`[${ITEM_ATTR}]`) || isSpeedMenu(menu)) {
      enhanceSpeedMenu(menu);
    }
  }
}

function onDocumentClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.closest('.ytp-settings-menu, .ytp-settings-button')) {
    requestAnimationFrame(() => scan());
    setTimeout(() => scan(), 80);
  }
}

export function setSpeedControlEnabled(enabled: boolean): void {
  if (active === enabled) return;
  active = enabled;

  if (active) {
    ensureStyle();
    scan();
    if (!observer) {
      observer = new MutationObserver(() => scan());
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    window.addEventListener('yt-navigate-finish', scan);
    document.addEventListener('click', onDocumentClick, true);
  } else {
    observer?.disconnect();
    observer = null;
    window.removeEventListener('yt-navigate-finish', scan);
    document.removeEventListener('click', onDocumentClick, true);
    document.getElementById(STYLE_ID)?.remove();
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo = null;
    }
    preferredSpeed = null;
  }
}
