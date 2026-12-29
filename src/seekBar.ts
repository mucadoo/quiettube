const BAR_ID = 'quiettube-seek-bar';
const STYLE_ID = 'quiettube-seek-bar-style';
const ROOT_CLASS = 'quiettube-seek-bar';

let enabled = false;
let dragging = false;
let hovering = false;
let hoverRatio = 0;
let raf = 0;
let started = false;
let boundVideo: HTMLVideoElement | null = null;

function visiblePlayer(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 40 && rect.height > 40 ? el : null;
}

function getPlayer(): HTMLElement | null {
  const shorts = visiblePlayer(document.querySelector<HTMLElement>('#shorts-player'));
  if (shorts) return shorts;
  const movie = visiblePlayer(document.querySelector<HTMLElement>('#movie_player'));
  if (movie) return movie;
  for (const player of document.querySelectorAll<HTMLElement>('.html5-video-player')) {
    const visible = visiblePlayer(player);
    if (visible) return visible;
  }
  return null;
}

function getVideo(): HTMLVideoElement | null {
  const player = getPlayer();
  return (
    player?.querySelector<HTMLVideoElement>('video.html5-main-video, video') ??
    document.querySelector<HTMLVideoElement>('video.html5-main-video, video')
  );
}

function isAdShowing(): boolean {
  return Boolean(getPlayer()?.classList.contains('ad-showing'));
}

function mediaDuration(video: HTMLVideoElement): number {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  if (video.seekable.length > 0) return video.seekable.end(video.seekable.length - 1);
  return 0;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
html.${ROOT_CLASS}:not(.${ROOT_CLASS}-ad) .ytp-progress-bar-container,
html.${ROOT_CLASS}:not(.${ROOT_CLASS}-ad) yt-progress-bar,
html.${ROOT_CLASS}:not(.${ROOT_CLASS}-ad) .ytPlayerProgressBarHost {
  opacity: 0 !important;
  pointer-events: none !important;
}
#${BAR_ID} {
  position: fixed;
  z-index: 2147483646;
  height: 18px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
  user-select: none;
}
#${BAR_ID}[hidden] {
  display: none !important;
}
#${BAR_ID} .qt-seek-track {
  position: relative;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.28);
  overflow: visible;
}
#${BAR_ID}:hover .qt-seek-track,
#${BAR_ID}.qt-dragging .qt-seek-track {
  height: 6px;
}
#${BAR_ID} .qt-seek-loaded,
#${BAR_ID} .qt-seek-played {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: inherit;
}
#${BAR_ID} .qt-seek-loaded {
  background: rgba(255, 255, 255, 0.42);
}
#${BAR_ID} .qt-seek-played {
  background: #f03;
}
#${BAR_ID} .qt-seek-thumb {
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  margin-left: -6px;
  border-radius: 50%;
  background: #f03;
  transform: translateY(-50%) scale(0);
  transition: transform 0.12s ease;
}
#${BAR_ID}:hover .qt-seek-thumb,
#${BAR_ID}.qt-dragging .qt-seek-thumb {
  transform: translateY(-50%) scale(1);
}
#${BAR_ID} .qt-seek-time {
  position: absolute;
  bottom: 16px;
  transform: translateX(-50%);
  padding: 4px 7px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.78);
  color: #fff;
  font: 500 12px/1.2 "YouTube Noto", Roboto, Arial, sans-serif;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
}
#${BAR_ID}:hover .qt-seek-time,
#${BAR_ID}.qt-dragging .qt-seek-time {
  opacity: 1;
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function nativeBarRect(player: HTMLElement): DOMRect | null {
  const candidates = [
    ...player.querySelectorAll('.ytp-progress-bar-container, .ytp-progress-bar, yt-progress-bar, .ytPlayerProgressBarHost'),
    ...document.querySelectorAll('yt-progress-bar, .ytPlayerProgressBarHost'),
  ];
  for (const el of candidates) {
    if (!(el instanceof HTMLElement)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 40 && rect.height > 0) return rect;
  }
  return null;
}

function ensureBar(): HTMLElement | null {
  const player = getPlayer();
  if (!player) return null;
  let bar = document.getElementById(BAR_ID);
  if (!bar) {
    bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('role', 'slider');
    bar.innerHTML = `
      <div class="qt-seek-track">
        <div class="qt-seek-loaded"></div>
        <div class="qt-seek-played"></div>
        <div class="qt-seek-thumb"></div>
      </div>
      <div class="qt-seek-time"></div>
    `;
    bindBar(bar);
  }
  const host =
    document.fullscreenElement instanceof HTMLElement
      ? document.fullscreenElement
      : document.documentElement;
  if (bar.parentElement !== host) host.append(bar);
  return bar;
}

function ratioFromEvent(bar: HTMLElement, event: PointerEvent): number {
  const rect = bar.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
}

function seekToRatio(ratio: number): void {
  const video = getVideo();
  if (!video || isAdShowing()) return;
  const duration = mediaDuration(video);
  if (duration <= 0) return;
  const next = Math.min(duration, Math.max(0, ratio * duration));
  try {
    video.currentTime = next;
  } catch {
    /* ignore unseekable media */
  }
  paintBar(ratio, next, duration);
}

function paintBar(ratio?: number, time?: number, duration?: number): void {
  const bar = document.getElementById(BAR_ID);
  const video = getVideo();
  const player = getPlayer();
  if (!bar || !video || !player) return;

  const total = duration ?? mediaDuration(video);
  const current = time ?? video.currentTime;
  const played = ratio ?? (total > 0 ? Math.min(1, Math.max(0, current / total)) : 0);
  let loaded = 0;
  if (total > 0 && video.buffered.length > 0) {
    loaded = Math.min(1, video.buffered.end(video.buffered.length - 1) / total);
  }

  const playedEl = bar.querySelector<HTMLElement>('.qt-seek-played');
  const loadedEl = bar.querySelector<HTMLElement>('.qt-seek-loaded');
  const thumb = bar.querySelector<HTMLElement>('.qt-seek-thumb');
  const label = bar.querySelector<HTMLElement>('.qt-seek-time');
  if (playedEl) playedEl.style.width = `${played * 100}%`;
  if (loadedEl) loadedEl.style.width = `${loaded * 100}%`;
  if (thumb) thumb.style.left = `${played * 100}%`;
  if (label) {
    const preview = hovering && !dragging && total > 0;
    const shown = preview ? hoverRatio * total : current;
    const shownRatio = preview ? hoverRatio : played;
    label.textContent = formatTime(shown);
    label.style.left = `${shownRatio * 100}%`;
  }
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(Math.floor(total)));
  bar.setAttribute('aria-valuenow', String(Math.floor(current)));
  bar.setAttribute('aria-valuetext', formatTime(current));
}

function onVideoTick(): void {
  if (!enabled || dragging) return;
  paintBar();
}

function bindVideo(): void {
  const video = getVideo();
  if (video === boundVideo) return;
  if (boundVideo) {
    boundVideo.removeEventListener('timeupdate', onVideoTick);
    boundVideo.removeEventListener('seeked', onVideoTick);
    boundVideo.removeEventListener('durationchange', onVideoTick);
    boundVideo.removeEventListener('progress', onVideoTick);
  }
  boundVideo = video;
  if (!video) return;
  video.addEventListener('timeupdate', onVideoTick);
  video.addEventListener('seeked', onVideoTick);
  video.addEventListener('durationchange', onVideoTick);
  video.addEventListener('progress', onVideoTick);
}

function layoutBar(): void {
  const bar = ensureBar();
  const player = getPlayer();
  if (!bar || !player) return;
  bindVideo();
  if (isAdShowing()) {
    bar.hidden = true;
    document.documentElement.classList.add(`${ROOT_CLASS}-ad`);
    return;
  }
  document.documentElement.classList.remove(`${ROOT_CLASS}-ad`);
  bar.hidden = false;
  const playerRect = player.getBoundingClientRect();
  const native = nativeBarRect(player);
  const left = native ? native.left : playerRect.left + 12;
  const width = native ? native.width : Math.max(0, playerRect.width - 24);
  const centerY = native ? native.top + native.height / 2 : playerRect.bottom - 52;
  bar.style.left = `${Math.round(left)}px`;
  bar.style.width = `${Math.round(width)}px`;
  bar.style.top = `${Math.round(centerY - 9)}px`;
  if (!dragging) paintBar();
}

function bindBar(bar: HTMLElement): void {
  bar.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragging = true;
    bar.classList.add('qt-dragging');
    bar.setPointerCapture(event.pointerId);
    seekToRatio(ratioFromEvent(bar, event));
  });
  bar.addEventListener('pointerenter', (event) => {
    hovering = true;
    hoverRatio = ratioFromEvent(bar, event);
    paintBar();
  });
  bar.addEventListener('pointerleave', () => {
    if (dragging) return;
    hovering = false;
    paintBar();
  });
  bar.addEventListener('pointermove', (event) => {
    const ratio = ratioFromEvent(bar, event);
    hoverRatio = ratio;
    if (dragging) {
      event.preventDefault();
      seekToRatio(ratio);
      return;
    }
    hovering = true;
    paintBar();
  });
  const stop = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('qt-dragging');
    seekToRatio(ratioFromEvent(bar, event));
  };
  bar.addEventListener('pointerup', stop);
  bar.addEventListener('pointercancel', stop);
}

function tick(): void {
  if (!enabled) return;
  layoutBar();
  raf = window.requestAnimationFrame(tick);
}

function start(): void {
  ensureStyle();
  document.documentElement.classList.add(ROOT_CLASS);
  layoutBar();
  if (!raf) raf = window.requestAnimationFrame(tick);
  if (started) return;
  started = true;
  document.addEventListener('yt-navigate-finish', layoutBar);
  window.addEventListener('resize', layoutBar);
  document.addEventListener('fullscreenchange', layoutBar);
}

function stop(): void {
  enabled = false;
  dragging = false;
  hovering = false;
  document.documentElement.classList.remove(ROOT_CLASS, `${ROOT_CLASS}-ad`);
  document.getElementById(BAR_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  if (boundVideo) {
    boundVideo.removeEventListener('timeupdate', onVideoTick);
    boundVideo.removeEventListener('seeked', onVideoTick);
    boundVideo.removeEventListener('durationchange', onVideoTick);
    boundVideo.removeEventListener('progress', onVideoTick);
    boundVideo = null;
  }
  if (raf) {
    window.cancelAnimationFrame(raf);
    raf = 0;
  }
  started = false;
  document.removeEventListener('yt-navigate-finish', layoutBar);
  window.removeEventListener('resize', layoutBar);
  document.removeEventListener('fullscreenchange', layoutBar);
}

export function configureSeekBar(nextEnabled: boolean): void {
  if (!nextEnabled) {
    if (enabled) stop();
    return;
  }
  enabled = true;
  start();
}
