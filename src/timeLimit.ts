import { ensureUiLanguage, setActiveLocale, t, isUiLocale } from './i18n';
import { loadSettings, type Settings, type TimeLimitState } from './shared';

const OVERLAY_ID = 'quiettube-time-limit-overlay';
const STYLE_ID = 'quiettube-time-limit-style';
const TICK_MS = 1000;

let active = false;
let timer: number | null = null;
let blocked = false;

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

async function tick(): Promise<void> {
  if (!active) return;
  if (blocked) pausePlayback();
  if (document.visibilityState !== 'visible') return;
  try {
    const state = (await chrome.runtime.sendMessage({ type: 'quiettube.timeTick' })) as
      | TimeLimitState
      | undefined;
    applyState(state);
  } catch {
    /* background sleeping or reloading */
  }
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
  void syncLocale(settings).then(() => {
    if (!nextActive) {
      active = false;
      blocked = false;
      stopTimer();
      hideOverlay();
      return;
    }
    active = true;
    startTimer();
    void chrome.runtime
      .sendMessage({ type: 'quiettube.timeStatus' })
      .then((state) => applyState(state as TimeLimitState))
      .catch(() => undefined);
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (!message || typeof message !== 'object') return;
  if ((message as { type?: string }).type !== 'quiettube.timeState') return;
  if (!active) return;
  applyState((message as { state?: TimeLimitState }).state);
});

document.addEventListener('visibilitychange', () => {
  if (active && document.visibilityState === 'visible') void tick();
});

void loadSettings().then((settings) => configureTimeLimit(settings));
