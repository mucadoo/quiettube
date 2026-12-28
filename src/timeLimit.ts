import { ensureUiLanguage, setActiveLocale, t, isUiLocale } from './i18n';
import { loadSettings, type Settings, type TimeLimitState } from './shared';

const OVERLAY_ID = 'quiettube-time-limit-overlay';
const STYLE_ID = 'quiettube-time-limit-style';
const TICK_MS = 1000;
/** How long after the last input the user still counts as using the page. */
const IDLE_MS = 60_000;
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

let active = false;
let watchOnly = false;
let timer: number | null = null;
let blocked = false;
let lastActivityAt = Date.now();
let lastStatusAt = 0;
let wasCounting = false;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147483646;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 15, 15, 0.92);
  color: #f1f1f1;
  font-family: Roboto, Arial, sans-serif;
  text-align: center;
}
#${OVERLAY_ID} .quiettube-time-limit-card {
  max-width: 420px;
}
#${OVERLAY_ID} h1 {
  margin: 0 0 8px;
  font-size: 28px;
  font-weight: 700;
}
#${OVERLAY_ID} p {
  margin: 0;
  font-size: 15px;
  line-height: 1.45;
  color: #d0d0d0;
}
html.quiettube-time-blocked,
html.quiettube-time-blocked body {
  overflow: hidden !important;
}
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function pausePlayback(): void {
  document.querySelectorAll('video').forEach((video) => {
    try {
      video.pause();
    } catch {
      /* ignore */
    }
  });
}

function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return t('timeMinutes', { n: minutes });
  return t('timeHoursMinutes', { h: hours, m: minutes });
}

function showOverlay(state: TimeLimitState): void {
  ensureStyle();
  document.documentElement.classList.add('quiettube-time-blocked');
  let overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    document.documentElement.appendChild(overlay);
  }
  overlay.innerHTML = `
    <div class="quiettube-time-limit-card">
      <h1>${t('timeLimitReachedTitle')}</h1>
      <p>${t('timeLimitReachedBody', {
        used: formatDuration(state.usedMs),
        limit: formatDuration(state.limitMinutes * 60_000),
      })}</p>
    </div>
  `;
  pausePlayback();
}

function hideOverlay(): void {
  document.getElementById(OVERLAY_ID)?.remove();
  document.documentElement.classList.remove('quiettube-time-blocked');
}

function applyState(state: TimeLimitState | undefined): void {
  if (!state) return;
  blocked = Boolean(state.blocked);
  if (blocked) showOverlay(state);
  else hideOverlay();
}

function isPreviewVideo(video: Element): boolean {
  return Boolean(video.closest('ytd-video-preview, #inline-preview-player, #video-preview'));
}

function isVideoPlaying(): boolean {
  const pip = document.pictureInPictureElement;
  if (pip instanceof HTMLVideoElement && !pip.paused && !pip.ended && !isPreviewVideo(pip)) {
    return true;
  }
  // YouTube marks the real player as playing even when the video node is mid-frame.
  for (const player of document.querySelectorAll('#movie_player, .html5-video-player')) {
    if (isPreviewVideo(player) || player.id === 'inline-preview-player') continue;
    if (player.classList.contains('playing-mode') && !player.classList.contains('unstarted-mode')) {
      return true;
    }
  }
  for (const video of document.querySelectorAll('video')) {
    if (video.paused || video.ended || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) continue;
    // Hover previews in feeds are browsing, not watching.
    if (isPreviewVideo(video)) continue;
    if (video.getClientRects().length === 0 && !video.classList.contains('html5-main-video')) continue;
    return true;
  }
  return false;
}

function shouldCount(): boolean {
  // Opening the extension popup moves document focus off the page. The
  // background worker still requires this YouTube tab to be the active tab.
  if (blocked || document.visibilityState !== 'visible') return false;
  if (isVideoPlaying()) return true;
  if (watchOnly) return false;
  return Date.now() - lastActivityAt <= IDLE_MS;
}

async function sendTimeMessage(type: string): Promise<TimeLimitState | undefined> {
  try {
    return (await chrome.runtime.sendMessage({ type })) as TimeLimitState | undefined;
  } catch {
    return undefined;
  }
}

async function tick(): Promise<void> {
  if (!active) return;
  if (blocked) pausePlayback();
  watchChatActivity();
  const counting = shouldCount();
  if (!counting && wasCounting) {
    wasCounting = false;
    const paused = await sendTimeMessage('quiettube.timePause');
    if (active) applyState(paused);
  }
  // While idle, only check now and then so a new day still lifts the block.
  if (!counting && Date.now() - lastStatusAt < 5_000) return;
  lastStatusAt = Date.now();
  wasCounting = counting;
  const state = await sendTimeMessage(counting ? 'quiettube.timeTick' : 'quiettube.timeStatus');
  if (active) applyState(state);
}

function startTimer(): void {
  if (timer != null) return;
  timer = window.setInterval(() => {
    void tick();
  }, TICK_MS);
  void tick();
}

function stopTimer(): void {
  if (timer == null) return;
  window.clearInterval(timer);
  timer = null;
}

async function syncLocale(settings: Settings): Promise<void> {
  if (isUiLocale(settings.uiLanguage)) setActiveLocale(settings.uiLanguage);
  else await ensureUiLanguage(settings.uiLanguage);
}

export function configureTimeLimit(settings: Settings): void {
  const nextActive = Boolean(settings.enabled && settings.timeLimit);
  watchOnly = Boolean(settings.timeLimitWatchOnly);
  if (!nextActive) {
    active = false;
    blocked = false;
    wasCounting = false;
    stopTimer();
    hideOverlay();
    return;
  }
  active = true;
  startTimer();
  void syncLocale(settings).then(() => {
    if (!active) return;
    void sendTimeMessage('quiettube.timeStatus').then((state) => {
      if (active) applyState(state);
    });
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (!message || typeof message !== 'object') return;
  if ((message as { type?: string }).type !== 'quiettube.timeState') return;
  if (!active) return;
  applyState((message as { state?: TimeLimitState }).state);
});

function markActivity(event: Event): void {
  if (event.isTrusted) lastActivityAt = Date.now();
}

const watchedTargets = new WeakSet<EventTarget>();

function watchActivity(target: EventTarget): void {
  if (watchedTargets.has(target)) return;
  watchedTargets.add(target);
  for (const name of ACTIVITY_EVENTS) {
    target.addEventListener(name, markActivity, { capture: true, passive: true });
  }
}

/** Live chat runs in its own iframe, so its input never reaches the main page. */
function watchChatActivity(): void {
  try {
    const chat = document.querySelector<HTMLIFrameElement>('iframe#chatframe')?.contentDocument;
    if (chat) watchActivity(chat);
  } catch {
    /* cross-origin frame */
  }
}

watchActivity(window);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') {
    if (active && wasCounting) {
      wasCounting = false;
      void sendTimeMessage('quiettube.timePause');
    }
    return;
  }
  lastActivityAt = Date.now();
  if (active) void tick();
});

window.addEventListener('focus', () => {
  lastActivityAt = Date.now();
});

void loadSettings().then((settings) => configureTimeLimit(settings));
