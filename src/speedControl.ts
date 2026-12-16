const PANEL_ID = 'quiettube-speed-panel';
const STYLE_ID = 'quiettube-speed-menu-style';
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const SPEED_TITLE_RE = /playback\s*speed|velocidade|velocidad|vitesse|wiedergabegeschwindigkeit/i;

let active = false;
let preferredSpeed: number | null = null;
let waitingForSpeedPanel = false;
let observer: MutationObserver | null = null;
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
  height: auto !important;
  max-height: 380px !important;
  width: 300px !important;
}
.ytp-settings-menu .ytp-panel:has(#${PANEL_ID}) {
  height: auto !important;
  width: 100% !important;
}
.ytp-settings-menu .ytp-panel-menu:has(#${PANEL_ID}) {
  height: auto !important;
  padding: 0 !important;
}
#${PANEL_ID} {
  padding: 12px 16px 14px;
  color: #fff;
  font-family: "YouTube Sans", Roboto, Arial, sans-serif;
  box-sizing: border-box;
  user-select: none;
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
  transition: background 0.12s ease, border-color 0.12s ease;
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
  // Fallback: YouTube speedometer icon path signature
  const pathD = item.querySelector('.ytp-menuitem-icon svg path')?.getAttribute('d') ?? '';
  return pathD.includes('7.08 6.25') || pathD.includes('12 1c1.44');
}

function isSpeedSubPanel(panel: HTMLElement): boolean {
  const header = panel.querySelector('.ytp-panel-header');
  if (!header) return false;

  const title = header.querySelector('.ytp-panel-title')?.textContent?.trim() ?? '';
  if (SPEED_TITLE_RE.test(title)) return true;

  if (waitingForSpeedPanel) return true;

  // Content heuristic: panel contains typical playback speed labels (e.g. 0.5, 1.5, 2, 3)
  const text = panel.querySelector('.ytp-panel-menu')?.textContent ?? '';
  const hasLow = /\b0[.,]5\b|\b0[.,]25\b/.test(text);
  const hasMid = /\b1[.,]25\b|\b1[.,]5\b/.test(text);
  const hasHigh = /\b2(?:[.,]0)?\b/.test(text);
  return hasLow && hasMid && hasHigh;
}

function updateRootMenuReadout(): void {
  const video = getVideo();
  const rate = video ? video.playbackRate : preferredSpeed;
  if (rate === null) return;

  const items = document.querySelectorAll<HTMLElement>(
    '.ytp-settings-menu .ytp-menuitem[aria-haspopup="true"]',
  );
  for (const item of items) {
    if (isSpeedMenuItem(item)) {
      const content = item.querySelector<HTMLElement>('.ytp-menuitem-content');
      if (content) content.textContent = formatReadout(rate);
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
  syncPanelUI(clamped);
  updateRootMenuReadout();
}

function syncPanelUI(rate: number): void {
  const container = document.getElementById(PANEL_ID);
  if (!container) return;

  const valEl = container.querySelector<HTMLElement>('.qt-value');
  if (valEl) valEl.textContent = formatReadout(rate);

  const slider = container.querySelector<HTMLInputElement>('.qt-slider');
  if (slider) slider.value = String(rate);

  container.querySelectorAll<HTMLButtonElement>('.qt-chip').forEach((btn) => {
    const val = Number(btn.dataset.speed);
    btn.setAttribute('aria-checked', String(Math.abs(val - rate) < 0.01));
  });
}

function mountSpeedPanel(panel: HTMLElement): void {
  ensureStyle();
  const menu = panel.querySelector<HTMLElement>('.ytp-panel-menu');
  if (!menu) return;

  const video = getVideo();
  const currentRate = clampSpeed(video ? video.playbackRate : (preferredSpeed ?? 1));

  // Hide YouTube's "Custom" button in the header since our slider is already built in
  const headerOptions = panel.querySelector<HTMLElement>('.ytp-panel-options');
  if (headerOptions) headerOptions.style.display = 'none';

  if (menu.querySelector(`#${PANEL_ID}`)) {
    syncPanelUI(currentRate);
    return;
  }

  menu.innerHTML = '';

  const container = document.createElement('div');
  container.id = PANEL_ID;

  // Top bar: current speed + fine −/+ steppers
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

  // Smooth range slider (0.25x to 4x, unlocked)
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

  // Preset speed grid (0.25x through 4x, zero Premium locks)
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

  container.append(top, slider, grid);
  menu.append(container);
  waitingForSpeedPanel = false;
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

function scan(): void {
  if (!active) return;
  bindVideo();
  updateRootMenuReadout();

  const panels = document.querySelectorAll<HTMLElement>('.ytp-settings-menu .ytp-panel');
  for (const panel of panels) {
    if (panel.querySelector(`#${PANEL_ID}`) || isSpeedSubPanel(panel)) {
      mountSpeedPanel(panel);
    }
  }
}

function onDocumentClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (!target) return;

  const menuItem = target.closest<HTMLElement>('.ytp-settings-menu .ytp-menuitem');
  if (menuItem && isSpeedMenuItem(menuItem)) {
    waitingForSpeedPanel = true;
    requestAnimationFrame(() => scan());
    setTimeout(() => scan(), 50);
    setTimeout(() => scan(), 150);
    return;
  }

  if (target.closest('.ytp-panel-back-button, .ytp-settings-button')) {
    waitingForSpeedPanel = false;
    requestAnimationFrame(() => updateRootMenuReadout());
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
    document.getElementById(PANEL_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    waitingForSpeedPanel = false;
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo = null;
    }
    preferredSpeed = null;
  }
}
