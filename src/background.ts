import {
  TIME_USAGE_KEY,
  clampTimeLimitMinutes,
  loadSettings,
  localDateKey,
  type TimeLimitState,
  type TimeUsage,
} from './shared';

const MAX_TICK_MS = 2000;

let usedMs = 0;
let usageDate = localDateKey();
let lastTickAt = 0;
let loaded = false;

function emptyUsage(date = localDateKey()): TimeUsage {
  return { date, usedMs: 0 };
}

async function readUsage(): Promise<TimeUsage> {
  const stored = await chrome.storage.local.get(TIME_USAGE_KEY);
  const raw = stored[TIME_USAGE_KEY] as TimeUsage | undefined;
  const today = localDateKey();
  if (!raw || raw.date !== today || !Number.isFinite(raw.usedMs)) return emptyUsage(today);
  return { date: today, usedMs: Math.max(0, raw.usedMs) };
}

async function persistUsage(): Promise<void> {
  await chrome.storage.local.set({
    [TIME_USAGE_KEY]: { date: usageDate, usedMs } satisfies TimeUsage,
  });
}

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  const usage = await readUsage();
  usageDate = usage.date;
  usedMs = usage.usedMs;
  loaded = true;
}

function rolloverIfNeeded(): void {
  const today = localDateKey();
  if (usageDate === today) return;
  usageDate = today;
  usedMs = 0;
  lastTickAt = 0;
}

async function currentState(): Promise<TimeLimitState> {
  await ensureLoaded();
  rolloverIfNeeded();
  const settings = await loadSettings();
  const limitMinutes = clampTimeLimitMinutes(settings.timeLimitMinutes);
  const enabled = Boolean(settings.enabled && settings.timeLimit);
  const limitMs = limitMinutes * 60_000;
  const remainingMs = Math.max(0, limitMs - usedMs);
  return {
    enabled,
    limitMinutes,
    usedMs,
    remainingMs,
    blocked: enabled && usedMs >= limitMs,
    date: usageDate,
  };
}

async function broadcast(state: TimeLimitState): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['*://*.youtube.com/*', '*://youtube.com/*'] });
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id == null) return;
      try {
        await chrome.tabs.sendMessage(tab.id, { type: 'quiettube.timeState', state });
      } catch {
        /* tab has no listener yet */
      }
    }),
  );
}

async function addVisibleTime(): Promise<TimeLimitState> {
  await ensureLoaded();
  rolloverIfNeeded();
  const now = Date.now();
  if (lastTickAt > 0) {
    const elapsed = now - lastTickAt;
    // Ignore long gaps (hidden tab / sleeping worker) so idle time is not counted.
    if (elapsed > 0 && elapsed <= MAX_TICK_MS + 500) usedMs += elapsed;
  }
  lastTickAt = now;
  const state = await currentState();
  await persistUsage();
  if (state.blocked) await broadcast(state);
  return state;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message && typeof message === 'object' ? (message as { type?: string }).type : '';
  if (type === 'quiettube.timeTick') {
    void addVisibleTime().then(sendResponse);
    return true;
  }
  if (type === 'quiettube.timeStatus') {
    void currentState().then(sendResponse);
    return true;
  }
  if (type === 'quiettube.timeResetToday') {
    void (async () => {
      await ensureLoaded();
      usageDate = localDateKey();
      usedMs = 0;
      lastTickAt = 0;
      await persistUsage();
      const state = await currentState();
      await broadcast(state);
      sendResponse(state);
    })();
    return true;
  }
  return false;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (!changes.enabled && !changes.timeLimit && !changes.timeLimitMinutes) return;
  void currentState().then(broadcast);
});
