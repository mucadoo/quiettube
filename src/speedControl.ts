import { eventMatchesShortcut } from './shared';

const PANEL_ID = 'quiettube-speed-panel';
const STYLE_ID = 'quiettube-speed-menu-style';
const BEZEL_ID = 'quiettube-speed-bezel';
const PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const SPEED_TITLE_RE = /playback\s*speed|velocidade|velocidad|vitesse|wiedergabegeschwindigkeit/i;

export interface SpeedConfig {
  enabled: boolean;
  defaultSpeed: number; // 0 = remember lastSpeed, >0 = fixed default
  lastSpeed: number;
  decreaseShortcut: string;
  increaseShortcut: string;
}

let active = false;
let currentDefaultSpeed = 0;
let preferredSpeed = 1;
let decreaseShortcut = 'Shift+,';
let increaseShortcut = 'Shift+.';
let boundVideo: HTMLVideoElement | null = null;
let rootPanel: HTMLElement | null = null;
let savedMenuWidth = '';
let savedMenuHeight = '';
let closeTimer: number | null = null;
let saveTimer: number | null = null;
let bezelTimer: number | null = null;

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function clampSpeed(value: number): number {
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(value * 100) / 100));
}

function formatReadout(speed: number): string {
  return speed === 1 ? 'Normal' : `${Number(speed.toFixed(2))}x`;
}

function formatSliderLabel(speed: number): string {
  return `${speed.toFixed(2)}x`;
}

function formatPill(speed: number): string {
  return speed === 1 ? '1.0' : String(speed);
}

function sliderPercent(speed: number): number {
  return ((speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)) * 100;
}

function persistLastSpeed(speed: number): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void chrome.storage.sync.set({ lastSpeed: speed });
  }, 150);
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.ytp-settings-menu:has(#${PANEL_ID}) {
  transition: width 0.25s cubic-bezier(0.05, 0, 0, 1), height 0.25s cubic-bezier(0.05, 0, 0, 1) !important;
}
.ytp-settings-menu:has(#${PANEL_ID}) .ytp-popup-content {
  position: relative;
  height: 100%;
  overflow: hidden;
}
.qt-slide-panel {
  transition: transform 0.25s cubic-bezier(0.05, 0, 0, 1), opacity 0.25s cubic-bezier(0.05, 0, 0, 1) !important;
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
  transition: transform 0.25s cubic-bezier(0.05, 0, 0, 1), opacity 0.25s cubic-bezier(0.05, 0, 0, 1);
  will-change: transform, opacity;
  user-select: none;
}
#${PANEL_ID}.qt-enter {
  transform: translateX(0);
  opacity: 1;
}
#${PANEL_ID} .qt-body {
  padding: 14px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
#${PANEL_ID} .qt-readout {
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: #fff;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}
#${PANEL_ID} .qt-slider-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
#${PANEL_ID} .qt-circle-btn {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 50%;
  border: none;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s ease;
}
#${PANEL_ID} .qt-circle-btn:hover {
  background: rgba(255, 255, 255, 0.24);
}
#${PANEL_ID} .qt-slider {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.28);
  outline: none;
  cursor: pointer;
}
#${PANEL_ID} .qt-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  transition: transform 0.12s ease;
}
#${PANEL_ID} .qt-slider::-webkit-slider-thumb:hover {
  transform: scale(1.15);
}
#${PANEL_ID} .qt-pills {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}
#${PANEL_ID} .qt-pill {
  background: rgba(255, 255, 255, 0.1);
  border: none;
  border-radius: 16px;
  color: #f1f1f1;
  padding: 6px 0;
  font-size: 12px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  transition: background 0.15s ease, color 0.15s ease;
}
#${PANEL_ID} .qt-pill:hover {
  background: rgba(255, 255, 255, 0.2);
}
#${PANEL_ID} .qt-pill[aria-checked="true"] {
  background: #fff;
  color: #0f0f0f;
  font-weight: 600;
}
#${BEZEL_ID} {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 70;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
}
#${BEZEL_ID}.qt-show {
  opacity: 1;
}
#${BEZEL_ID} .qt-bezel-chip {
  min-width: 72px;
  padding: 10px 16px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.72);
  color: #fff;
  font-family: "YouTube Sans", Roboto, Arial, sans-serif;
  font-size: 18px;
  font-weight: 600;
  text-align: center;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function showSpeedBezel(speed: number): void {
  ensureStyle();
  const player =
    document.querySelector<HTMLElement>('.html5-video-player') ??
    document.querySelector<HTMLElement>('#movie_player');
  if (!player) return;

  let bezel = document.getElementById(BEZEL_ID) as HTMLElement | null;
  if (!bezel) {
    bezel = document.createElement('div');
    bezel.id = BEZEL_ID;
    const chip = document.createElement('div');
    chip.className = 'qt-bezel-chip';
    bezel.append(chip);
    player.append(bezel);
  }

  const chip = bezel.querySelector<HTMLElement>('.qt-bezel-chip');
  if (chip) chip.textContent = formatSliderLabel(speed);

  bezel.classList.add('qt-show');
  if (bezelTimer !== null) window.clearTimeout(bezelTimer);
  bezelTimer = window.setTimeout(() => {
    bezelTimer = null;
    bezel?.classList.remove('qt-show');
  }, 700);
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

function updateSliderTrack(slider: HTMLInputElement, rate: number): void {
  const pct = sliderPercent(rate);
  slider.style.background = `linear-gradient(to right, #fff 0%, #fff ${pct}%, rgba(255,255,255,0.28) ${pct}%, rgba(255,255,255,0.28) 100%)`;
}

function syncPanelUI(rate: number): void {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;

  const readout = panel.querySelector<HTMLElement>('.qt-readout');
  if (readout) readout.textContent = formatSliderLabel(rate);

  const slider = panel.querySelector<HTMLInputElement>('.qt-slider');
  if (slider) {
    slider.value = String(rate);
    updateSliderTrack(slider, rate);
  }

  panel.querySelectorAll<HTMLButtonElement>('.qt-pill').forEach((btn) => {
    const val = Number(btn.dataset.speed);
    btn.setAttribute('aria-checked', String(Math.abs(val - rate) < 0.01));
  });
}

function applySpeed(speed: number, save = true): void {
  const clamped = clampSpeed(speed);
  preferredSpeed = clamped;
  const video = getVideo();
  if (video && Math.abs(video.playbackRate - clamped) > 0.001) {
    video.playbackRate = clamped;
  }
  syncPanelUI(clamped);
  updateRootMenuReadout();
  if (save) persistLastSpeed(clamped);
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
  }, 260);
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
  const currentRate = clampSpeed(video ? video.playbackRate : preferredSpeed);

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.className = 'ytp-panel';

  const header = document.createElement('div');
  header.className = 'ytp-panel-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'ytp-button ytp-panel-back-button';
  backBtn.setAttribute('aria-label', 'Back');
  backBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeSpeedPanelAnimated();
  });

  const titleEl = document.createElement('span');
  titleEl.className = 'ytp-panel-title';
  titleEl.textContent = titleText || 'Playback speed';

  header.append(backBtn, titleEl);

  const body = document.createElement('div');
  body.className = 'qt-body';

  const readout = document.createElement('div');
  readout.className = 'qt-readout';
  readout.textContent = formatSliderLabel(currentRate);

  const sliderRow = document.createElement('div');
  sliderRow.className = 'qt-slider-row';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'qt-circle-btn';
  decBtn.textContent = '−';
  decBtn.title = 'Decrease by 0.05x';
  decBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed;
    applySpeed(cur - 0.05);
  });

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'qt-slider';
  slider.min = String(MIN_SPEED);
  slider.max = String(MAX_SPEED);
  slider.step = '0.05';
  slider.value = String(currentRate);
  updateSliderTrack(slider, currentRate);
  slider.addEventListener('input', (e) => {
    e.stopPropagation();
    applySpeed(Number(slider.value));
  });
  slider.addEventListener('click', (e) => e.stopPropagation());

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'qt-circle-btn';
  incBtn.textContent = '+';
  incBtn.title = 'Increase by 0.05x';
  incBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed;
    applySpeed(cur + 0.05);
  });

  sliderRow.append(decBtn, slider, incBtn);

  const pills = document.createElement('div');
  pills.className = 'qt-pills';

  for (const speed of PRESETS) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'qt-pill';
    pill.dataset.speed = String(speed);
    pill.textContent = formatPill(speed);
    pill.setAttribute('aria-checked', String(Math.abs(speed - currentRate) < 0.01));
    pill.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      applySpeed(speed);
    });
    pills.append(pill);
  }

  body.append(readout, sliderRow, pills);
  panel.append(header, body);
  popupContent.append(panel);

  if (rootPanel) {
    rootPanel.classList.add('qt-slide-panel');
  }

  requestAnimationFrame(() => {
    settingsMenu.style.width = '330px';
    settingsMenu.style.height = '226px';
    if (rootPanel) {
      rootPanel.classList.add('qt-slide-out-left');
    }
    panel.classList.add('qt-enter');
  });
}

function currentTargetSpeed(): number {
  return currentDefaultSpeed > 0 ? currentDefaultSpeed : preferredSpeed;
}

function onLoadedMetadata(): void {
  const video = boundVideo;
  if (!video) return;
  const target = currentTargetSpeed();
  if (Math.abs(video.playbackRate - target) > 0.001) {
    video.playbackRate = target;
  }
  updateRootMenuReadout();
}

// Tracks speed changes made outside QuietTube's UI (YouTube's < / > shortcuts or the native player).
function onRateChange(): void {
  const video = boundVideo;
  // Ignore resets during source loading (browsers reset the rate to 1 on load)
  if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
  // A fixed default speed is not "last selected", so only track in "Remember last" mode
  if (currentDefaultSpeed > 0) return;

  const rate = clampSpeed(video.playbackRate);
  if (Math.abs(rate - preferredSpeed) < 0.001) return;

  preferredSpeed = rate;
  syncPanelUI(rate);
  updateRootMenuReadout();
  persistLastSpeed(rate);
}

function bindVideo(): void {
  const video = getVideo();
  if (boundVideo === video) return;
  if (boundVideo) {
    boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
    boundVideo.removeEventListener('ratechange', onRateChange);
  }
  boundVideo = video;
  if (boundVideo) {
    boundVideo.addEventListener('loadedmetadata', onLoadedMetadata);
    boundVideo.addEventListener('ratechange', onRateChange);
    const target = currentTargetSpeed();
    if (Math.abs(boundVideo.playbackRate - target) > 0.001) {
      boundVideo.playbackRate = target;
    }
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Intercept configured speed shortcuts so QuietTube can step through the unlocked
 * 0.25x–4x range (YouTube's native Shift+, / Shift+. hard-cap at 2x).
 */
function onKeyDown(e: KeyboardEvent): void {
  if (!active || isEditableTarget(e.target) || e.repeat) return;

  const decrease = eventMatchesShortcut(e, decreaseShortcut);
  const increase = eventMatchesShortcut(e, increaseShortcut);
  if (!decrease && !increase) return;

  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  bindVideo();
  const cur = getVideo()?.playbackRate ?? preferredSpeed;
  const next = clampSpeed(cur + (increase ? 0.25 : -0.25));
  applySpeed(next);
  showSpeedBezel(next);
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

export function configureSpeedControl(config: SpeedConfig): void {
  const prevDefault = currentDefaultSpeed;
  currentDefaultSpeed = config.defaultSpeed;
  decreaseShortcut = config.decreaseShortcut || 'Shift+,';
  increaseShortcut = config.increaseShortcut || 'Shift+.';
  const targetSpeed = clampSpeed(config.defaultSpeed > 0 ? config.defaultSpeed : config.lastSpeed);

  if (config.enabled) {
    const wasActive = active;
    active = true;
    ensureStyle();

    if (!wasActive) {
      preferredSpeed = targetSpeed;
      bindVideo();
      window.addEventListener('yt-navigate-finish', onNavigate);
      document.addEventListener('click', onDocumentClick, true);
      document.addEventListener('keydown', onKeyDown, true);
      applySpeed(targetSpeed, false);
    } else if (prevDefault !== config.defaultSpeed && config.defaultSpeed > 0) {
      // User explicitly changed Default speed in the popup -> apply immediately
      applySpeed(config.defaultSpeed, false);
    } else {
      preferredSpeed = targetSpeed;
    }
  } else if (active) {
    active = false;
    window.removeEventListener('yt-navigate-finish', onNavigate);
    document.removeEventListener('click', onDocumentClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    cleanupImmediately();
    document.getElementById(BEZEL_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    if (bezelTimer !== null) {
      window.clearTimeout(bezelTimer);
      bezelTimer = null;
    }
    if (boundVideo) {
      boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      boundVideo.removeEventListener('ratechange', onRateChange);
      boundVideo = null;
    }
  }
}
