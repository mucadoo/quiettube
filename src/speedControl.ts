const CONTROL_ID = 'quiettube-speed-control';
const STYLE_ID = 'quiettube-speed-style';
const MIN_SPEED = 0.25;
const MAX_SPEED = 4.0;
const STEP = 0.25;

let active = false;
let preferredSpeed = 1.0;
let observer: MutationObserver | null = null;
let boundVideo: HTMLVideoElement | null = null;

function clampSpeed(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, rounded));
}

function formatSpeed(value: number): string {
  return `${Number(value.toFixed(2))}x`;
}

function getVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${CONTROL_ID} {
  display: inline-flex;
  align-items: center;
  height: 100%;
  margin-right: 4px;
  vertical-align: top;
  font-family: "YouTube Sans", Roboto, Arial, sans-serif;
  user-select: none;
}
#${CONTROL_ID} .qt-spd-btn {
  background: transparent;
  border: none;
  color: #eee;
  cursor: pointer;
  height: 100%;
  padding: 0 5px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  opacity: 0.9;
  transition: opacity 0.12s ease, color 0.12s ease;
}
#${CONTROL_ID} .qt-spd-btn:hover {
  opacity: 1;
  color: #fff;
}
#${CONTROL_ID} .qt-spd-val {
  min-width: 36px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function updateDisplay(rate: number): void {
  const valBtn = document.querySelector<HTMLButtonElement>(`#${CONTROL_ID} .qt-spd-val`);
  if (valBtn) valBtn.textContent = formatSpeed(rate);
}

function setSpeed(next: number): void {
  const clamped = clampSpeed(next);
  preferredSpeed = clamped;
  const video = getVideo();
  if (video && video.playbackRate !== clamped) {
    video.playbackRate = clamped;
  }
  updateDisplay(clamped);
}

function onRateChange(): void {
  const video = getVideo();
  if (!video) return;
  preferredSpeed = clampSpeed(video.playbackRate);
  updateDisplay(preferredSpeed);
}

function onLoadedMetadata(): void {
  const video = getVideo();
  if (!video) return;
  if (Math.abs(video.playbackRate - preferredSpeed) > 0.001) {
    video.playbackRate = preferredSpeed;
  }
  updateDisplay(video.playbackRate);
}

function bindVideo(video: HTMLVideoElement | null): void {
  if (boundVideo === video) return;
  if (boundVideo) {
    boundVideo.removeEventListener('ratechange', onRateChange);
    boundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
  }
  boundVideo = video;
  if (boundVideo) {
    boundVideo.addEventListener('ratechange', onRateChange);
    boundVideo.addEventListener('loadedmetadata', onLoadedMetadata);
    if (Math.abs(boundVideo.playbackRate - preferredSpeed) > 0.001) {
      boundVideo.playbackRate = preferredSpeed;
    }
    updateDisplay(boundVideo.playbackRate);
  }
}

function mountControl(): void {
  if (!active) return;
  const rightControls = document.querySelector('.ytp-right-controls');
  if (!rightControls) return;

  ensureStyle();
  const video = getVideo();
  bindVideo(video);

  if (document.getElementById(CONTROL_ID)) {
    updateDisplay(video ? video.playbackRate : preferredSpeed);
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.id = CONTROL_ID;
  wrapper.className = 'ytp-button';
  wrapper.style.width = 'auto';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'qt-spd-btn';
  decBtn.textContent = '−';
  decBtn.title = 'Decrease playback speed';
  decBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed;
    setSpeed(cur - STEP);
  });

  const valBtn = document.createElement('button');
  valBtn.type = 'button';
  valBtn.className = 'qt-spd-btn qt-spd-val';
  valBtn.textContent = formatSpeed(video ? video.playbackRate : preferredSpeed);
  valBtn.title = 'Click to reset speed to 1x (scroll to fine-tune)';
  valBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setSpeed(1.0);
  });

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'qt-spd-btn';
  incBtn.textContent = '+';
  incBtn.title = 'Increase playback speed';
  incBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = getVideo()?.playbackRate ?? preferredSpeed;
    setSpeed(cur + STEP);
  });

  wrapper.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cur = getVideo()?.playbackRate ?? preferredSpeed;
      setSpeed(cur + (e.deltaY < 0 ? 0.1 : -0.1));
    },
    { passive: false },
  );

  wrapper.append(decBtn, valBtn, incBtn);
  rightControls.prepend(wrapper);
}

function unmountControl(): void {
  document.getElementById(CONTROL_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  bindVideo(null);
}

export function setSpeedControlEnabled(enabled: boolean): void {
  if (active === enabled) return;
  active = enabled;

  if (active) {
    mountControl();
    if (!observer) {
      observer = new MutationObserver(() => mountControl());
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    window.addEventListener('yt-navigate-finish', mountControl);
  } else {
    observer?.disconnect();
    observer = null;
    window.removeEventListener('yt-navigate-finish', mountControl);
    unmountControl();
  }
}
