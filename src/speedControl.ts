const PANEL_ID = 'quiettube-speed-panel';
const STYLE_ID = 'quiettube-speed-menu-style';
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const SPEED_TITLE_RE = /playback\s*speed|velocidade|velocidad|vitesse|wiedergabegeschwindigkeit/i;

let active = false;
let preferredSpeed: number | null = null;
let boundVideo: HTMLVideoElement | null = null;
let rootPanel: HTMLElement | null = null;
let savedMenuWidth = '';
let savedMenuHeight = '';
let closeTimer: number | null = null;

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function clampSpeed(value: number): number {
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(value * 100) / 100));
}

function formatReadout(speed: number): string {
  return speed === 1 ? 'Normal' : String(Number(speed.toFixed(2)));
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.ytp-settings-menu:has(#${PANEL_ID}) .ytp-popup-content {
  position: relative;
  height: 100%;
  overflow: hidden;
}
.qt-slide-panel {
  transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
  will-change: transform, opacity;
}
.qt-slide-out-left {
  transform: translateX(-100%) !important;
  opacity: 0 !important;
  pointer-events: none !important;
}
#${PANEL_ID} {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  display: flex;
  flex-direction: column;
  transform: translateX(100%);
  opacity: 0;
  transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  will-change: transform, opacity;
}
#${PANEL_ID}.qt-enter {
  transform: translateX(0);
  opacity: 1;
}
#${PANEL_ID} .ytp-panel-menu {
  overflow-y: auto;
  flex: 1;
}
#${PANEL_ID} .qt-custom-wrap {
  padding: 18px 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
#${PANEL_ID} .qt-custom-readout {
  text-align: center;
  font-size: 16px;
  font-weight: 500;
  color: #fff;
  font-variant-numeric: tabular-nums;
}
#${PANEL_ID} .qt-custom-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.3);
  outline: none;
  cursor: pointer;
}
#${PANEL_ID} .qt-custom-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}
#${PANEL_ID} .qt-custom-ticks {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.65);
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function isSpeedMenuItem(item: HTMLElement): boolean {
  const label = item.querySelector('.ytp-menuitem-label')?.textContent?.trim() ?? '';
  if (SPEED_TITLE_RE.test(label)) return true;
  const pathD = item.querySelector('.ytp-menuitem-icon svg path')?.getAttribute('d') ?? '';
  return pathD.includes('7.08 6.25') || pathD.includes('12 1c1.44');
}

function updateRootMenuReadout(): void {
  const video = getVideo();
  const rate = video ? video.playbackRate : preferredSpeed;
  if (rate === null) return;

  const nextText = formatReadout(rate);
  const items = document.querySelectorAll<HTMLElement>(
    '.ytp-settings-menu .ytp-menuitem[aria-haspopup="true"]',
  );
  for (const item of items) {
    if (isSpeedMenuItem(item)) {
      const content = item.querySelector<HTMLElement>('.ytp-menuitem-content');
      if (content && content.textContent !== nextText) {
        content.textContent = nextText;
      }
    }
  }
}

function applySpeed(speed: number): void {
  const clamped = clampSpeed(speed);
  preferredSpeed = clamped;
  const video = getVideo();
  if (video && Math.abs(video.playbackRate - clamped) > 0.001) {
    video.playbackRate = clamped;
  }
  updateRootMenuReadout();
}

function closeSettingsPopup(): void {
  const settingsBtn = document.querySelector<HTMLButtonElement>('.ytp-settings-button');
  if (settingsBtn?.getAttribute('aria-expanded') === 'true') {
    settingsBtn.click();
  }
}

function cleanupImmediately(): void {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
  const panel = document.getElementById(PANEL_ID);
  const settingsMenu = panel?.closest<HTMLElement>('.ytp-settings-menu') ?? null;
  panel?.remove();

  if (rootPanel) {
    rootPanel.classList.remove('qt-slide-out-left', 'qt-slide-panel');
    rootPanel = null;
  }
  if (settingsMenu) {
    if (savedMenuWidth) settingsMenu.style.width = savedMenuWidth;
    if (savedMenuHeight) settingsMenu.style.height = savedMenuHeight;
  }
  savedMenuWidth = '';
  savedMenuHeight = '';
  updateRootMenuReadout();
}

function closeSpeedPanelAnimated(): void {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const settingsMenu = panel.closest<HTMLElement>('.ytp-settings-menu');

  // Slide speed panel out to right and root panel back in from left
  panel.classList.remove('qt-enter');
  if (rootPanel) {
    rootPanel.classList.remove('qt-slide-out-left');
  }
  if (settingsMenu) {
    if (savedMenuWidth) settingsMenu.style.width = savedMenuWidth;
    if (savedMenuHeight) settingsMenu.style.height = savedMenuHeight;
  }
  updateRootMenuReadout();

  if (closeTimer !== null) window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    panel.remove();
    if (rootPanel) {
      rootPanel.classList.remove('qt-slide-panel');
      rootPanel = null;
    }
    savedMenuWidth = '';
    savedMenuHeight = '';
  }, 210);
}

function buildListContent(
  menu: HTMLElement,
  currentRate: number,
  onSelect: (speed: number) => void,
): void {
  menu.innerHTML = '';
  for (const speed of SPEEDS) {
    const item = document.createElement('div');
    item.className = 'ytp-menuitem';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('tabindex', '0');
    item.setAttribute('aria-checked', String(Math.abs(speed - currentRate) < 0.01));

    const label = document.createElement('div');
    label.className = 'ytp-menuitem-label';
    label.textContent = formatReadout(speed);

    item.append(label);

    const handle = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      onSelect(speed);
    };

    item.addEventListener('click', handle);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') handle(e);
    });

    menu.append(item);
  }
}

function buildCustomContent(menu: HTMLElement, currentRate: number): void {
  menu.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'qt-custom-wrap';

  const readout = document.createElement('div');
  readout.className = 'qt-custom-readout';
  readout.textContent = `${Number(currentRate.toFixed(2))}x`;

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'qt-custom-slider';
  slider.min = String(MIN_SPEED);
  slider.max = String(MAX_SPEED);
  slider.step = '0.05';
  slider.value = String(currentRate);
  slider.addEventListener('input', (e) => {
    e.stopPropagation();
    const val = Number(slider.value);
    applySpeed(val);
    readout.textContent = `${Number(val.toFixed(2))}x`;
  });
  slider.addEventListener('click', (e) => e.stopPropagation());

  const ticks = document.createElement('div');
  ticks.className = 'qt-custom-ticks';
  ticks.innerHTML = '<span>0.25x</span><span>1x</span><span>2x</span><span>3x</span><span>4x</span>';

  wrap.append(readout, slider, ticks);
  menu.append(wrap);
}

function openSpeedPanel(settingsMenu: HTMLElement, titleText: string): void {
  ensureStyle();
  bindVideo();

  const popupContent = settingsMenu.querySelector<HTMLElement>('.ytp-popup-content');
  if (!popupContent) return;

  cleanupImmediately();

  rootPanel = popupContent.querySelector<HTMLElement>('.ytp-panel');
  savedMenuWidth = settingsMenu.style.width;
  savedMenuHeight = settingsMenu.style.height;

  const video = getVideo();
  const currentRate = clampSpeed(video ? video.playbackRate : (preferredSpeed ?? 1));

  let customMode = false;

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.className = 'ytp-panel';

  // Native YouTube header structure (.ytp-panel-header / .ytp-panel-back-button / .ytp-panel-title / .ytp-panel-options)
  const header = document.createElement('div');
  header.className = 'ytp-panel-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'ytp-button ytp-panel-back-button';
  backBtn.setAttribute('aria-label', 'Back');

  const titleEl = document.createElement('span');
  titleEl.className = 'ytp-panel-title';
  titleEl.textContent = titleText || 'Playback speed';

  const customBtn = document.createElement('button');
  customBtn.type = 'button';
  customBtn.className = 'ytp-button ytp-panel-options';
  customBtn.textContent = 'Custom';

  const menu = document.createElement('div');
  menu.className = 'ytp-panel-menu';
  menu.setAttribute('role', 'menu');

  const listHeight = 360;
  const customHeight = 160;
  const panelWidth = 251;

  const renderList = (): void => {
    customMode = false;
    titleEl.textContent = titleText || 'Playback speed';
    customBtn.style.display = '';
    const rate = clampSpeed(getVideo()?.playbackRate ?? preferredSpeed ?? 1);
    buildListContent(menu, rate, (speed) => {
      applySpeed(speed);
      cleanupImmediately();
      closeSettingsPopup();
    });
    settingsMenu.style.width = `${panelWidth}px`;
    settingsMenu.style.height = `${listHeight}px`;
  };

  const renderCustom = (): void => {
    customMode = true;
    titleEl.textContent = 'Custom';
    customBtn.style.display = 'none';
    const rate = clampSpeed(getVideo()?.playbackRate ?? preferredSpeed ?? 1);
    buildCustomContent(menu, rate);
    settingsMenu.style.width = '280px';
    settingsMenu.style.height = `${customHeight}px`;
  };

  backBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (customMode) {
      renderList();
    } else {
      closeSpeedPanelAnimated();
    }
  });

  customBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    renderCustom();
  });

  header.append(backBtn, titleEl, customBtn);
  panel.append(header, menu);
  popupContent.append(panel);

  if (rootPanel) {
    rootPanel.classList.add('qt-slide-panel');
  }

  // Trigger native-like horizontal slide + smooth container resize on next frame
  requestAnimationFrame(() => {
    renderList();
    if (rootPanel) {
      rootPanel.classList.add('qt-slide-out-left');
    }
    panel.classList.add('qt-enter');
  });
}

function onLoadedMetadata(): void {
  const video = getVideo();
  if (!video || preferredSpeed === null) return;
  if (Math.abs(video.playbackRate - preferredSpeed) > 0.001) {
    video.playbackRate = preferredSpeed;
  }
  updateRootMenuReadout();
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

function onDocumentClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (!target) return;

  if (target.closest(`#${PANEL_ID}`)) return;

  const menuItem = target.closest<HTMLElement>('.ytp-settings-menu .ytp-menuitem');
  if (menuItem && isSpeedMenuItem(menuItem)) {
    const settingsMenu = menuItem.closest<HTMLElement>('.ytp-settings-menu');
    if (settingsMenu) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const titleText =
        menuItem.querySelector('.ytp-menuitem-label')?.textContent?.trim() ?? 'Playback speed';
      openSpeedPanel(settingsMenu, titleText);
      return;
    }
  }

  if (target.closest('.ytp-settings-button') || !target.closest('.ytp-settings-menu')) {
    if (document.getElementById(PANEL_ID)) {
      cleanupImmediately();
    } else if (target.closest('.ytp-settings-button')) {
      requestAnimationFrame(() => updateRootMenuReadout());
    }
  }
}

function onNavigate(): void {
  cleanupImmediately();
  bindVideo();
}

export function setSpeedControlEnabled(enabled: boolean): void {
  if (active === enabled) return;
  active = enabled;

  if (active) {
    ensureStyle();
    bindVideo();
    window.addEventListener('yt-navigate-finish', onNavigate);
    document.addEventListener('click', onDocumentClick, true);
  } else {
    window.removeEventListener('yt-navigate-finish', onNavigate);
    document.removeEventListener('click', onDocumentClick, true);
    cleanupImmediately();
    document.getElementById(STYLE_ID)?.remove();
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo = null;
    }
    preferredSpeed = null;
  }
}
