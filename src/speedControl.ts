const PANEL_ID = 'quiettube-speed-panel';
const STYLE_ID = 'quiettube-speed-menu-style';
const HIDDEN_ATTR = 'data-qt-hidden-panel';
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const SPEED_TITLE_RE = /playback\s*speed|velocidade|velocidad|vitesse|wiedergabegeschwindigkeit/i;

let active = false;
let preferredSpeed: number | null = null;
let boundVideo: HTMLVideoElement | null = null;

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function clampSpeed(value: number): number {
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(value * 100) / 100));
}

function formatReadout(speed: number): string {
  return speed === 1 ? 'Normal' : `${Number(speed.toFixed(2))}x`;
}

function formatChip(speed: number): string {
  return speed === 1 ? '1x' : `${Number(speed.toFixed(2))}x`;
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.ytp-settings-menu:has(#${PANEL_ID}) {
  width: 300px !important;
  height: auto !important;
  max-height: 400px !important;
}
[${HIDDEN_ATTR}="true"] {
  display: none !important;
}
#${PANEL_ID} {
  position: relative !important;
  width: 100% !important;
  height: auto !important;
  color: #fff;
  font-family: "YouTube Sans", Roboto, Arial, sans-serif;
  box-sizing: border-box;
  user-select: none;
}
#${PANEL_ID} .qt-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
}
#${PANEL_ID} .qt-back {
  background: transparent;
  border: none;
  color: #fff;
  cursor: pointer;
  padding: 4px;
  margin: -4px 0 -4px -4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}
#${PANEL_ID} .qt-back:hover {
  background: rgba(255, 255, 255, 0.14);
}
#${PANEL_ID} .qt-title {
  font-size: 13px;
  font-weight: 500;
}
#${PANEL_ID} .qt-body {
  padding: 12px 16px 14px;
}
#${PANEL_ID} .qt-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
#${PANEL_ID} .qt-value {
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
#${PANEL_ID} .qt-steppers {
  display: flex;
  gap: 6px;
}
#${PANEL_ID} .qt-step-btn {
  background: rgba(255, 255, 255, 0.12);
  border: none;
  border-radius: 6px;
  color: #fff;
  width: 28px;
  height: 26px;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
#${PANEL_ID} .qt-step-btn:hover {
  background: rgba(255, 255, 255, 0.22);
}
#${PANEL_ID} .qt-slider {
  width: 100%;
  margin: 0 0 14px;
  accent-color: #f43f5e;
  cursor: pointer;
}
#${PANEL_ID} .qt-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
#${PANEL_ID} .qt-chip {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid transparent;
  border-radius: 8px;
  color: #f1f1f1;
  padding: 7px 4px;
  font-size: 12.5px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  transition: background 0.12s ease;
}
#${PANEL_ID} .qt-chip:hover {
  background: rgba(255, 255, 255, 0.2);
}
#${PANEL_ID} .qt-chip[aria-checked="true"] {
  background: #fff;
  color: #0f0f0f;
  font-weight: 600;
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

function syncPanelUI(rate: number): void {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;

  const nextText = formatReadout(rate);
  const valEl = panel.querySelector<HTMLElement>('.qt-value');
  if (valEl && valEl.textContent !== nextText) valEl.textContent = nextText;

  const slider = panel.querySelector<HTMLInputElement>('.qt-slider');
  if (slider && slider.value !== String(rate)) slider.value = String(rate);

  panel.querySelectorAll<HTMLButtonElement>('.qt-chip').forEach((btn) => {
    const val = Number(btn.dataset.speed);
    const checked = String(Math.abs(val - rate) < 0.01);
    if (btn.getAttribute('aria-checked') !== checked) {
      btn.setAttribute('aria-checked', checked);
    }
  });
}

function applySpeed(speed: number): void {
  const clamped = clampSpeed(speed);
  preferredSpeed = clamped;
  const video = getVideo();
  if (video && Math.abs(video.playbackRate - clamped) > 0.001) {
    video.playbackRate = clamped;
  }
  syncPanelUI(clamped);
  updateRootMenuReadout();
}

function closeSpeedPanel(): void {
  document.getElementById(PANEL_ID)?.remove();
  document
    .querySelectorAll<HTMLElement>(`[${HIDDEN_ATTR}="true"]`)
    .forEach((el) => el.removeAttribute(HIDDEN_ATTR));
  updateRootMenuReadout();
}

function openSpeedPanel(settingsMenu: HTMLElement, titleText: string): void {
  ensureStyle();
  bindVideo();

  const popupContent = settingsMenu.querySelector<HTMLElement>('.ytp-popup-content');
  if (!popupContent) return;

  closeSpeedPanel();

  // Hide YouTube's existing panel(s) cleanly while our unlocked speed panel is open
  for (const child of Array.from(popupContent.children) as HTMLElement[]) {
    if (child.id !== PANEL_ID) {
      child.setAttribute(HIDDEN_ATTR, 'true');
    }
  }

  const video = getVideo();
  const currentRate = clampSpeed(video ? video.playbackRate : (preferredSpeed ?? 1));

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.className = 'ytp-panel';

  // Native-style header with Back arrow
  const header = document.createElement('div');
  header.className = 'qt-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'qt-back';
  backBtn.title = 'Back';
  backBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>';
  backBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeSpeedPanel();
  });

  const title = document.createElement('span');
  title.className = 'qt-title';
  title.textContent = titleText || 'Playback speed';

  header.append(backBtn, title);

  const body = document.createElement('div');
  body.className = 'qt-body';

  const top = document.createElement('div');
  top.className = 'qt-top';

  const valueEl = document.createElement('span');
  valueEl.className = 'qt-value';
  valueEl.textContent = formatReadout(currentRate);

  const steppers = document.createElement('div');
  steppers.className = 'qt-steppers';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'qt-step-btn';
  decBtn.textContent = '−';
  decBtn.title = 'Decrease by 0.05x';
  decBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed ?? 1;
    applySpeed(cur - 0.05);
  });

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'qt-step-btn';
  incBtn.textContent = '+';
  incBtn.title = 'Increase by 0.05x';
  incBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed ?? 1;
    applySpeed(cur + 0.05);
  });

  steppers.append(decBtn, incBtn);
  top.append(valueEl, steppers);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'qt-slider';
  slider.min = String(MIN_SPEED);
  slider.max = String(MAX_SPEED);
  slider.step = '0.05';
  slider.value = String(currentRate);
  slider.addEventListener('input', (e) => {
    e.stopPropagation();
    applySpeed(Number(slider.value));
  });
  slider.addEventListener('click', (e) => e.stopPropagation());

  const grid = document.createElement('div');
  grid.className = 'qt-grid';

  for (const speed of SPEEDS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'qt-chip';
    chip.dataset.speed = String(speed);
    chip.textContent = formatChip(speed);
    chip.setAttribute('aria-checked', String(Math.abs(speed - currentRate) < 0.01));
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      applySpeed(speed);
    });
    grid.append(chip);
  }

  body.append(top, slider, grid);
  panel.append(header, body);
  popupContent.append(panel);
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

  // Clicking inside our custom panel shouldn't close it
  if (target.closest(`#${PANEL_ID}`)) return;

  // Intercept clicking YouTube's "Playback speed" menuitem inside .ytp-settings-menu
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

  // Clicking the gear button or anywhere outside the settings menu resets back to the root panel
  if (target.closest('.ytp-settings-button') || !target.closest('.ytp-settings-menu')) {
    if (document.getElementById(PANEL_ID)) {
      closeSpeedPanel();
    } else if (target.closest('.ytp-settings-button')) {
      requestAnimationFrame(() => updateRootMenuReadout());
    }
  }
}

function onNavigate(): void {
  closeSpeedPanel();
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
    closeSpeedPanel();
    document.getElementById(STYLE_ID)?.remove();
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo = null;
    }
    preferredSpeed = null;
  }
}
