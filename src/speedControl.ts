import { t } from './i18n';

const PANEL_ID = 'quiettube-speed-panel';
const STYLE_ID = 'quiettube-speed-menu-style';
const BEZEL_ID = 'quiettube-speed-bezel';
const BAR_ID = 'quiettube-speed-bar';
const TOOLTIP_ID = 'quiettube-speed-tooltip';
const PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;
const BAR_STEP = 0.25;

const SPEED_TITLE_RE = /playback\s*speed|velocidade|velocidad|vitesse|wiedergabegeschwindigkeit/i;

export interface SpeedConfig {
  enabled: boolean;
  /** Inject − / + controls into the bottom chrome bar. */
  showBarButtons: boolean;
  defaultSpeed: number; // 0 = remember lastSpeed, >0 = fixed default
  lastSpeed: number;
  speedDecreaseShortcut: string;
  speedIncreaseShortcut: string;
}

const LIVE_SPEED_SCRIPT_ID = 'quiettube-page-live-speed';
const LIVE_HEAD_ATTR = 'data-quiettube-live-head';
const LIVE_ATTR = 'data-quiettube-is-live';
const LIVE_HEAD_QUERY = 'quiettube-query-live-head';

let active = false;
let showBarButtons = false;
let currentDefaultSpeed = 0;
let preferredSpeed = 1;
let decreaseShortcut = 'Shift+,';
let increaseShortcut = 'Shift+.';
let tooltipAnchor: HTMLElement | null = null;
let boundVideo: HTMLVideoElement | null = null;
let rootPanel: HTMLElement | null = null;
let savedMenuWidth = '';
let savedMenuHeight = '';
let closeTimer: number | null = null;
let saveTimer: number | null = null;
let bezelTimer: number | null = null;
let liveEdgeResetting = false;
let liveOpenResetPending = false;
let liveDetectUntil = 0;
let barObserver: MutationObserver | null = null;
let barInjectTimer: number | null = null;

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
#${BAR_ID}.ytp-button {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  gap: 2px;
  flex: 0 0 auto;
  width: auto !important;
  min-width: 0 !important;
  padding: 0 2px !important;
  float: left;
  vertical-align: top;
  background: transparent !important;
  overflow: visible !important;
}
/* YouTube draws a centered hover pill on every .ytp-button; each control here has its own. */
#${BAR_ID}.ytp-button::before,
#${BAR_ID}.ytp-button::after {
  content: none !important;
  display: none !important;
}
#${BAR_ID} .qt-speed-bar-btn {
  box-sizing: border-box !important;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 32px;
  width: 32px !important;
  min-width: 32px !important;
  height: 32px !important;
  max-height: 100%;
  margin: 0 !important;
  padding: 0 !important;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #fff;
  cursor: pointer;
  opacity: 0.9;
  overflow: hidden;
  transition: opacity 0.1s ease, background 0.1s ease;
}
#${BAR_ID} .qt-speed-bar-btn:hover,
#${BAR_ID} .qt-speed-bar-btn:focus-visible {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}
#${BAR_ID} .qt-speed-bar-btn:active {
  background: rgba(255, 255, 255, 0.2);
}
#${BAR_ID} .qt-speed-bar-btn svg {
  box-sizing: border-box !important;
  flex: 0 0 auto;
  width: 28px !important;
  height: 28px !important;
  margin: 0 !important;
  padding: 0 !important;
  display: block !important;
  pointer-events: none;
  overflow: hidden;
}
#${BAR_ID} .qt-speed-bar-btn svg path {
  fill: #fff !important;
  fill-opacity: 1 !important;
}
#${BAR_ID} .qt-speed-bar-readout {
  box-sizing: border-box !important;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: auto !important;
  min-width: 36px !important;
  height: 32px !important;
  max-height: 100%;
  margin: 0 !important;
  padding: 0 6px !important;
  white-space: nowrap;
  border: none;
  border-radius: 16px;
  background: transparent;
  font-family: "YouTube Sans", "Roboto", Arial, sans-serif;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  color: #fff;
  opacity: 0.95;
  cursor: pointer;
  user-select: none;
  transition: opacity 0.1s ease, background 0.1s ease;
}
#${BAR_ID} .qt-speed-bar-readout:hover,
#${BAR_ID} .qt-speed-bar-readout:focus-visible {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}
#${BAR_ID} .qt-speed-bar-readout:active {
  background: rgba(255, 255, 255, 0.2);
}
#${TOOLTIP_ID} {
  position: absolute;
  z-index: 72;
  display: none;
  pointer-events: none;
}
#${TOOLTIP_ID}.qt-show {
  display: block;
}
#${TOOLTIP_ID} .qt-speed-tip {
  display: flex;
  align-items: center;
  padding: 5px 9px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.3);
  color: #eee;
  font: 500 13px/15px "YouTube Noto", Roboto, Arial, Helvetica, sans-serif;
  white-space: nowrap;
}
#${TOOLTIP_ID} .qt-speed-tip-key {
  display: flex;
  align-items: center;
  margin-left: 4px;
  padding: 0 2px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  color: #fff;
  line-height: 15px;
}
#${TOOLTIP_ID} .qt-speed-tip-key[hidden] {
  display: none;
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

/** Matches YouTube chrome icon weight (36×36 viewBox). */
const ICON_DECREASE = 'M12 17h12v2H12z';
const ICON_INCREASE = 'M17 12h2v5h5v2h-5v5h-2v-5h-5v-2h5z';
const BAR_ATTR = 'data-quiettube-speed-bar';
let barRetryTimers: number[] = [];

function createChromeIcon(pathD: string): SVGSVGElement {
  // createElementNS — innerHTML SVGs often end up with no painted fill under YT chrome CSS.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', pathD);
  path.setAttribute('fill', '#fff');
  path.setAttribute('fill-opacity', '1');
  // YouTube paints many chrome icons via this class.
  path.setAttribute('class', 'ytp-svg-fill');
  path.style.fill = '#fff';
  path.style.fillOpacity = '1';

  svg.append(path);
  return svg;
}

function formatBarReadout(speed: number): string {
  const rounded = Math.round(speed * 100) / 100;
  if (rounded === 1) return '1x';
  return Number.isInteger(rounded) ? `${rounded}x` : `${rounded.toFixed(2)}x`;
}

function currentTargetSpeed(): number {
  return currentDefaultSpeed > 0 ? currentDefaultSpeed : preferredSpeed;
}

/** Bar label: ignore the transient 1x reset browsers apply while a new source loads. */
function speedForBarDisplay(): number {
  const target = currentTargetSpeed();
  const video = getVideo();
  if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) {
    return target;
  }
  // Live videos open at 1x, even when the remembered speed is faster.
  if (isLivePlayback(video) && Math.abs(video.playbackRate - 1) < 0.001) {
    return 1;
  }
  // Metadata can be ready while the element is still at the load-time 1x reset.
  if (Math.abs(video.playbackRate - 1) < 0.001 && Math.abs(target - 1) > 0.001) {
    return target;
  }
  return video.playbackRate;
}

function updateSpeedBar(): void {
  const readout = document.querySelector<HTMLElement>(`#${BAR_ID} .qt-speed-bar-readout`);
  if (!readout) return;
  readout.textContent = formatBarReadout(speedForBarDisplay());
}

function stepBarSpeed(delta: number): void {
  bindVideo();
  const cur = getVideo()?.playbackRate ?? preferredSpeed;
  const next = clampSpeed(cur + delta);
  applySpeed(next);
  showSpeedBezel(next);
  updateSpeedBar();
}

function resetBarSpeed(): void {
  bindVideo();
  applySpeed(1);
  showSpeedBezel(1);
  updateSpeedBar();
}

function clearBarRetries(): void {
  for (const id of barRetryTimers) window.clearTimeout(id);
  barRetryTimers = [];
  if (barInjectTimer !== null) {
    window.clearTimeout(barInjectTimer);
    barInjectTimer = null;
  }
}

function removeSpeedBar(): void {
  hideSpeedTooltip();
  document.getElementById(TOOLTIP_ID)?.remove();
  document.getElementById(BAR_ID)?.remove();
  document.querySelectorAll(`[${BAR_ATTR}]`).forEach((el) => el.remove());
  barObserver?.disconnect();
  barObserver = null;
  clearBarRetries();
}

function getSpeedBarHost(): HTMLElement | null {
  const roots: Array<ParentNode> = [document];
  const player =
    document.querySelector('#movie_player') ??
    document.querySelector('.html5-video-player') ??
    document.querySelector('ytd-player');
  if (player) {
    roots.unshift(player);
    if (player instanceof Element && player.shadowRoot) roots.unshift(player.shadowRoot);
  }

  // Prefer the left slot of the right controls (first extras), then whole right bar.
  const selectors = [
    '.ytp-right-controls-left',
    '.ytp-chrome-controls .ytp-right-controls',
    '.ytp-right-controls',
    '.ytp-right-controls-right',
  ];

  for (const root of roots) {
    for (const sel of selectors) {
      const el = root.querySelector<HTMLElement>(sel);
      if (el) return el;
    }
  }
  return document.querySelector<HTMLElement>(selectors.join(', '));
}

function formatTooltipShortcut(chord: string): string {
  return chord
    .replace(/ArrowLeft/g, '←')
    .replace(/ArrowRight/g, '→')
    .replace(/ArrowUp/g, '↑')
    .replace(/ArrowDown/g, '↓')
    .toUpperCase();
}

function controlAria(label: string, shortcut?: string): string {
  return shortcut ? `${label} (${formatTooltipShortcut(shortcut)})` : label;
}

function getTooltipHost(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('#movie_player') ??
    document.querySelector<HTMLElement>('.html5-video-player')
  );
}

function hideSpeedTooltip(): void {
  tooltipAnchor = null;
  document.getElementById(TOOLTIP_ID)?.classList.remove('qt-show');
}

function ensureSpeedTooltip(): HTMLElement | null {
  const host = getTooltipHost();
  if (!host) return null;
  let tip = document.getElementById(TOOLTIP_ID);
  if (!tip) {
    tip = document.createElement('div');
    tip.id = TOOLTIP_ID;
    tip.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'qt-speed-tip';
    const text = document.createElement('span');
    text.className = 'qt-speed-tip-text';
    const key = document.createElement('span');
    key.className = 'qt-speed-tip-key';
    body.append(text, key);
    tip.append(body);
  }
  if (tip.parentElement !== host) host.append(tip);
  return tip;
}

function positionSpeedTooltip(tip: HTMLElement, anchor: HTMLElement): void {
  const host = tip.parentElement;
  if (!host) return;
  const hostRect = host.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let left = anchorRect.left - hostRect.left + anchorRect.width / 2 - tipRect.width / 2;
  left = Math.min(Math.max(8, left), Math.max(8, hostRect.width - tipRect.width - 8));
  // Native control tooltips sit above the whole chrome bar, not tight against the button.
  const chrome = host.querySelector('.ytp-chrome-bottom') ?? host.querySelector('.ytp-chrome-controls');
  const chromeRect = chrome?.getBoundingClientRect();
  const top = chromeRect
    ? chromeRect.top - hostRect.top - tipRect.height - 11
    : anchorRect.top - hostRect.top - tipRect.height - 22;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function showSpeedTooltip(anchor: HTMLElement, label: string, shortcut?: string): void {
  const tip = ensureSpeedTooltip();
  if (!tip) return;
  const text = tip.querySelector('.qt-speed-tip-text');
  const key = tip.querySelector<HTMLElement>('.qt-speed-tip-key');
  if (text) text.textContent = label;
  if (key) {
    if (shortcut) {
      key.hidden = false;
      key.textContent = formatTooltipShortcut(shortcut);
    } else {
      key.hidden = true;
      key.textContent = '';
    }
  }
  tooltipAnchor = anchor;
  tip.classList.add('qt-show');
  positionSpeedTooltip(tip, anchor);
}

function bindSpeedTooltip(anchor: HTMLElement, label: string, shortcut?: string): void {
  anchor.setAttribute('aria-label', controlAria(label, shortcut));
  anchor.removeAttribute('title');
  const show = (): void => showSpeedTooltip(anchor, label, shortcut);
  anchor.addEventListener('mouseenter', show);
  anchor.addEventListener('focus', show);
  anchor.addEventListener('mouseleave', hideSpeedTooltip);
  anchor.addEventListener('blur', hideSpeedTooltip);
}

function refreshSpeedBarLabels(): void {
  const dec = document.querySelector<HTMLElement>(`#${BAR_ID} .qt-speed-bar-btn`);
  const buttons = document.querySelectorAll<HTMLElement>(`#${BAR_ID} .qt-speed-bar-btn`);
  const readout = document.querySelector<HTMLElement>(`#${BAR_ID} .qt-speed-bar-readout`);
  const inc = buttons[1] ?? null;
  if (dec) dec.setAttribute('aria-label', controlAria(t('speedDecreaseAria'), decreaseShortcut));
  if (inc) inc.setAttribute('aria-label', controlAria(t('speedIncreaseAria'), increaseShortcut));
  if (readout) readout.setAttribute('aria-label', t('speedResetAria'));
  if (tooltipAnchor && document.getElementById(BAR_ID)?.contains(tooltipAnchor)) {
    const shortcut =
      tooltipAnchor === readout ? undefined : tooltipAnchor === inc ? increaseShortcut : decreaseShortcut;
    const label =
      tooltipAnchor === readout
        ? t('speedResetAria')
        : tooltipAnchor === inc
          ? t('speedIncreaseAria')
          : t('speedDecreaseAria');
    showSpeedTooltip(tooltipAnchor, label, shortcut);
  }
}

function createSpeedBarCluster(): HTMLElement {
  const cluster = document.createElement('div');
  cluster.id = BAR_ID;
  cluster.className = 'ytp-button';
  cluster.setAttribute(BAR_ATTR, 'cluster');
  cluster.setAttribute('aria-label', t('playbackSpeedAria'));

  const dec = document.createElement('button');
  dec.type = 'button';
  dec.className = 'qt-speed-bar-btn';
  bindSpeedTooltip(dec, t('speedDecreaseAria'), decreaseShortcut);
  dec.append(createChromeIcon(ICON_DECREASE));
  dec.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    stepBarSpeed(-BAR_STEP);
  });

  const readout = document.createElement('button');
  readout.type = 'button';
  readout.className = 'qt-speed-bar-readout';
  bindSpeedTooltip(readout, t('speedResetAria'));
  readout.textContent = formatBarReadout(preferredSpeed);
  readout.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    resetBarSpeed();
  });

  const inc = document.createElement('button');
  inc.type = 'button';
  inc.className = 'qt-speed-bar-btn';
  bindSpeedTooltip(inc, t('speedIncreaseAria'), increaseShortcut);
  inc.append(createChromeIcon(ICON_INCREASE));
  inc.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    stepBarSpeed(BAR_STEP);
  });

  cluster.append(dec, readout, inc);
  return cluster;
}

function injectSpeedBar(): boolean {
  if (!showBarButtons) {
    removeSpeedBar();
    return false;
  }
  ensureStyle();

  if (document.getElementById(BAR_ID)) {
    updateSpeedBar();
    refreshSpeedBarLabels();
    return true;
  }

  const host = getSpeedBarHost();
  if (!host) return false;

  const cluster = createSpeedBarCluster();
  // First control in the right bar group (before autoplay / captions / settings).
  host.insertBefore(cluster, host.firstChild);

  updateSpeedBar();
  return true;
}

function scheduleInjectSpeedBar(): void {
  if (!showBarButtons) return;
  if (barInjectTimer !== null) return;
  barInjectTimer = window.setTimeout(() => {
    barInjectTimer = null;
    if (!injectSpeedBar()) {
      // Controls not ready / rebuilt — keep trying briefly.
      ensureBarRetries();
    }
  }, 50);
}

function ensureBarRetries(): void {
  if (!showBarButtons || barRetryTimers.length > 0) return;
  for (const ms of [200, 500, 1000, 2000, 3500, 5000]) {
    barRetryTimers.push(
      window.setTimeout(() => {
        if (!showBarButtons) return;
        if (document.getElementById(BAR_ID)) return;
        injectSpeedBar();
      }, ms),
    );
  }
}

function ensureBarObserver(): void {
  if (barObserver || !showBarButtons) return;
  barObserver = new MutationObserver(() => {
    if (!showBarButtons) return;
    if (!document.getElementById(BAR_ID)) scheduleInjectSpeedBar();
  });
  barObserver.observe(document.documentElement, { childList: true, subtree: true });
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
  updateSpeedBar();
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
  updateSpeedBar();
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

function ensureLiveSpeedScript(): void {
  if (document.getElementById(LIVE_SPEED_SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = LIVE_SPEED_SCRIPT_ID;
  script.src = chrome.runtime.getURL('pageLiveSpeed.js');
  script.async = false;
  (document.head ?? document.documentElement).appendChild(script);
}

/**
 * Ask YouTube's player whether playback is at the live head.
 * `video.seekable` on live streams extends far past the real live head, so it can't be used.
 */
function queryLiveState(player: HTMLElement): { live: boolean | null; atHead: boolean | null } {
  player.removeAttribute(LIVE_HEAD_ATTR);
  player.removeAttribute(LIVE_ATTR);
  player.dispatchEvent(new Event(LIVE_HEAD_QUERY));
  const head = player.getAttribute(LIVE_HEAD_ATTR);
  const live = player.getAttribute(LIVE_ATTR);
  player.removeAttribute(LIVE_HEAD_ATTR);
  player.removeAttribute(LIVE_ATTR);
  return {
    live: live === '1' ? true : live === '0' ? false : null,
    atHead: head === '1' ? true : head === '0' ? false : null,
  };
}

function isLivePlayback(video: HTMLVideoElement): boolean {
  if (video.ended) return false;
  const player = video.closest<HTMLElement>('.html5-video-player');
  if (!player) return false;
  if (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')) {
    return false;
  }
  const queried = queryLiveState(player);
  if (queried.live !== null) return queried.live;
  if (player.classList.contains('ytp-live')) return true;
  return video.duration === Infinity;
}

function liveStateKnown(video: HTMLVideoElement): boolean {
  const player = video.closest<HTMLElement>('.html5-video-player');
  if (!player) return false;
  const queried = queryLiveState(player);
  if (queried.live !== null) return true;
  if (player.classList.contains('ytp-live') || video.duration === Infinity) return true;
  return false;
}

function markLiveOpenReset(): void {
  liveOpenResetPending = true;
  liveDetectUntil = Date.now() + 4000;
}

function isAtLiveEdge(video: HTMLVideoElement): boolean {
  if (video.ended) return false;
  const player = video.closest<HTMLElement>('.html5-video-player');
  if (!player) return false;
  if (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')) {
    return false;
  }

  const queried = queryLiveState(player);
  if (queried.atHead !== null) return queried.atHead;

  const badge = player.querySelector<HTMLElement>('.ytp-live-badge.ytp-live-badge-is-livehead');
  return Boolean(badge && getComputedStyle(badge).display !== 'none');
}

/** Native YouTube opens livestreams at 1x. Keep the remembered speed for later videos. */
function resetLiveOpenSpeed(video: HTMLVideoElement): void {
  liveEdgeResetting = true;
  try {
    if (Math.abs(video.playbackRate - 1) > 0.001) {
      video.playbackRate = 1;
    }
    updateRootMenuReadout();
    updateSpeedBar();
  } finally {
    liveEdgeResetting = false;
  }
}

/**
 * Native YouTube resets playback speed to 1x once a livestream catch-up hits the live edge.
 * QuietTube sets `video.playbackRate` directly, which the native reset doesn't track, so mirror it.
 * Silent — no bezel (that flash looked like a bug when a normal video ended).
 */
function maybeResetSpeedAtLiveEdge(): void {
  const video = boundVideo;
  if (!video || !(active || showBarButtons) || liveEdgeResetting) return;
  if (liveOpenResetPending) {
    if (isLivePlayback(video)) {
      resetLiveOpenSpeed(video);
      liveOpenResetPending = false;
      return;
    }
    if (liveStateKnown(video) && Date.now() > liveDetectUntil) {
      liveOpenResetPending = false;
    }
  }
  if (video.playbackRate <= 1.001) return;
  if (!isAtLiveEdge(video)) return;

  resetLiveOpenSpeed(video);
}

function onLoadedMetadata(): void {
  const video = boundVideo;
  if (!video) return;
  if (isLivePlayback(video)) {
    if (liveOpenResetPending) resetLiveOpenSpeed(video);
    liveOpenResetPending = false;
    return;
  }
  if (!liveOpenResetPending || liveStateKnown(video) || Date.now() > liveDetectUntil) {
    liveOpenResetPending = false;
  }
  const target = currentTargetSpeed();
  if (Math.abs(video.playbackRate - target) > 0.001) {
    video.playbackRate = target;
  }
  updateRootMenuReadout();
  updateSpeedBar();
}

// Tracks speed changes made outside QuietTube's UI (YouTube's < / > shortcuts or the native player).
function onRateChange(): void {
  const video = boundVideo;
  // Ignore resets during source loading (browsers reset the rate to 1 on load)
  if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
  if (liveEdgeResetting) {
    updateSpeedBar();
    return;
  }
  // A fixed default speed is not "last selected", so only track in "Remember last" mode
  if (currentDefaultSpeed > 0) {
    updateSpeedBar();
    return;
  }

  const rate = clampSpeed(video.playbackRate);
  if (Math.abs(rate - preferredSpeed) >= 0.001) {
    preferredSpeed = rate;
    syncPanelUI(rate);
    updateRootMenuReadout();
    persistLastSpeed(rate);
  }
  updateSpeedBar();
}

function onLoadStart(): void {
  updateSpeedBar();
}

function onTimeUpdate(): void {
  maybeResetSpeedAtLiveEdge();
}

function bindVideo(): void {
  const video = getVideo();
  if (boundVideo === video) return;
  if (boundVideo) {
    boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
    boundVideo.removeEventListener('loadstart', onLoadStart);
    boundVideo.removeEventListener('ratechange', onRateChange);
    boundVideo.removeEventListener('timeupdate', onTimeUpdate);
  }
  boundVideo = video;
  if (boundVideo) {
    boundVideo.addEventListener('loadedmetadata', onLoadedMetadata);
    boundVideo.addEventListener('loadstart', onLoadStart);
    boundVideo.addEventListener('ratechange', onRateChange);
    boundVideo.addEventListener('timeupdate', onTimeUpdate);
    if (isLivePlayback(boundVideo)) {
      resetLiveOpenSpeed(boundVideo);
      liveOpenResetPending = false;
    } else if (!liveOpenResetPending || Date.now() > liveDetectUntil) {
      const target = currentTargetSpeed();
      if (Math.abs(boundVideo.playbackRate - target) > 0.001) {
        boundVideo.playbackRate = target;
      }
    }
    updateSpeedBar();
  }
}

export function isSpeedControlActive(): boolean {
  return active;
}

/** Called by the shared shortcuts module when a speed chord is pressed. */
export function handleSpeedShortcut(delta: number): void {
  if (!active) return;
  bindVideo();
  const cur = getVideo()?.playbackRate ?? preferredSpeed;
  const next = clampSpeed(cur + delta);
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
  markLiveOpenReset();
  bindVideo();
  // Re-apply even when YouTube reuses the same <video> (bindVideo returns early).
  if (boundVideo) onLoadedMetadata();
  updateSpeedBar();
  scheduleInjectSpeedBar();
}

function startSpeedEngine(targetSpeed: number): void {
  ensureStyle();
  ensureLiveSpeedScript();
  preferredSpeed = targetSpeed;
  markLiveOpenReset();
  bindVideo();
  window.addEventListener('yt-navigate-finish', onNavigate);
  document.addEventListener('click', onDocumentClick, true);
  if (boundVideo && isLivePlayback(boundVideo)) resetLiveOpenSpeed(boundVideo);
  else applySpeed(targetSpeed, false);
}

function stopSpeedEngine(): void {
  window.removeEventListener('yt-navigate-finish', onNavigate);
  document.removeEventListener('click', onDocumentClick, true);
  cleanupImmediately();
  removeSpeedBar();
  document.getElementById(BEZEL_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  if (bezelTimer !== null) {
    window.clearTimeout(bezelTimer);
    bezelTimer = null;
  }
  if (boundVideo) {
    boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
    boundVideo.removeEventListener('loadstart', onLoadStart);
    boundVideo.removeEventListener('ratechange', onRateChange);
    boundVideo.removeEventListener('timeupdate', onTimeUpdate);
    boundVideo = null;
  }
}

export function configureSpeedControl(config: SpeedConfig): void {
  const prevDefault = currentDefaultSpeed;
  const wasMenuActive = active;
  const wasBar = showBarButtons;
  const engineWasRunning = wasMenuActive || wasBar;

  currentDefaultSpeed = config.defaultSpeed;
  showBarButtons = config.showBarButtons;
  active = config.enabled;
  decreaseShortcut = config.speedDecreaseShortcut || 'Shift+,';
  increaseShortcut = config.speedIncreaseShortcut || 'Shift+.';

  const targetSpeed = clampSpeed(config.defaultSpeed > 0 ? config.defaultSpeed : config.lastSpeed);
  const needEngine = config.enabled || config.showBarButtons;

  if (needEngine && !engineWasRunning) {
    startSpeedEngine(targetSpeed);
  } else if (needEngine && engineWasRunning) {
    preferredSpeed = targetSpeed;
    ensureStyle();
    bindVideo();
    if (boundVideo) onLoadedMetadata();
    else updateSpeedBar();
    if (config.enabled && prevDefault !== config.defaultSpeed && config.defaultSpeed > 0) {
      applySpeed(config.defaultSpeed, false);
    }
  } else if (!needEngine && engineWasRunning) {
    stopSpeedEngine();
    return;
  }

  if (config.showBarButtons) {
    ensureBarObserver();
    clearBarRetries();
    if (!injectSpeedBar()) ensureBarRetries();
  } else {
    removeSpeedBar();
  }
}
