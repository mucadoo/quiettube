const MARKER_ATTR = 'data-qt-speed-panel';
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];

let active = false;
let preferredSpeed: number | null = null;
let observer: MutationObserver | null = null;
let boundVideo: HTMLVideoElement | null = null;

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function isSpeedMenu(menu: HTMLElement): boolean {
  const items = Array.from(menu.querySelectorAll<HTMLElement>('.ytp-menuitem[role="menuitemradio"]'));
  if (items.length < 4) return false;
  let numericMatches = 0;
  for (const item of items) {
    const text = (item.querySelector('.ytp-menuitem-label')?.textContent ?? '').trim();
    if (/^(0\.25|0\.5|0\.75|1\.25|1\.5|1\.75|2(\.0)?)$/.test(text)) {
      numericMatches++;
    }
  }
  return numericMatches >= 3;
}

function formatLabel(speed: number): string {
  return speed === 1 ? 'Normal' : String(speed);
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
  menu.querySelectorAll<HTMLElement>('.ytp-menuitem[data-qt-speed]').forEach((item) => {
    const val = Number(item.dataset.qtSpeed);
    const isCurrent = Math.abs(val - currentRate) < 0.01;
    item.setAttribute('aria-checked', String(isCurrent));
  });
}

function enhanceSpeedMenu(menu: HTMLElement): void {
  const video = getVideo();
  const currentRate = video ? video.playbackRate : (preferredSpeed ?? 1);

  if (menu.getAttribute(MARKER_ATTR) === 'true') {
    syncCheckedState(menu, currentRate);
    return;
  }

  menu.setAttribute(MARKER_ATTR, 'true');
  menu.innerHTML = '';

  for (const speed of SPEEDS) {
    const item = document.createElement('div');
    item.className = 'ytp-menuitem';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('tabindex', '0');
    item.dataset.qtSpeed = String(speed);
    item.setAttribute('aria-checked', String(Math.abs(speed - currentRate) < 0.01));

    const label = document.createElement('div');
    label.className = 'ytp-menuitem-label';
    label.textContent = formatLabel(speed);

    item.append(label);

    const select = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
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

  const panel = menu.closest<HTMLElement>('.ytp-panel');
  const settingsMenu = menu.closest<HTMLElement>('.ytp-settings-menu');
  if (panel && settingsMenu) {
    panel.style.height = 'auto';
    settingsMenu.style.maxHeight = '420px';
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
    if (menu.getAttribute(MARKER_ATTR) === 'true' || isSpeedMenu(menu)) {
      enhanceSpeedMenu(menu);
    }
  }
}

export function setSpeedControlEnabled(enabled: boolean): void {
  if (active === enabled) return;
  active = enabled;

  if (active) {
    scan();
    if (!observer) {
      observer = new MutationObserver(() => scan());
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    window.addEventListener('yt-navigate-finish', scan);
  } else {
    observer?.disconnect();
    observer = null;
    window.removeEventListener('yt-navigate-finish', scan);
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo = null;
    }
    preferredSpeed = null;
    document
      .querySelectorAll<HTMLElement>(`.ytp-panel-menu[${MARKER_ATTR}="true"]`)
      .forEach((m) => m.removeAttribute(MARKER_ATTR));
  }
}
