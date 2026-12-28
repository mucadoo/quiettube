import {
  TIME_USAGE_KEY,
  clampTimeLimitMinutes,
  loadSettings,
  localDateKey,
  type TimeLimitState,
  type TimeUsage,
} from './shared';

/** Allow delayed one-second ticks, but ignore long idle or sleep gaps. */
const MAX_TICK_MS = 10_000;

let usedMs = 0;
let usageDate = localDateKey();
let lastTickAt = 0;
let lastTickTabId: number | undefined;
let loading: Promise<void> | null = null;
let tickChain: Promise<unknown> = Promise.resolve();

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

function ensureLoaded(): Promise<void> {
  loading ??= readUsage().then((usage) => {
    usageDate = usage.date;
    usedMs = usage.usedMs;
  });
  return loading;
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

/** True only for the selected tab of the browser window the user is in. */
async function isActiveTab(tab: chrome.tabs.Tab | undefined): Promise<boolean> {
  if (tab?.id == null) return false;
  try {
    const current = await chrome.tabs.get(tab.id);
    if (!current.active) return false;
    const win = await chrome.windows.get(current.windowId);
    return Boolean(win.focused) && win.state !== 'minimized';
  } catch {
    return false;
  }
}

function enqueueTick<T>(work: () => Promise<T>): Promise<T> {
  const run = tickChain.then(work, work);
  tickChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function clearTickAnchor(): void {
  lastTickAt = 0;
  lastTickTabId = undefined;
}

async function addActiveTime(tab: chrome.tabs.Tab | undefined): Promise<TimeLimitState> {
  const before = await currentState();
  if (!before.enabled || before.blocked || !(await isActiveTab(tab))) {
    clearTickAnchor();
    if (before.blocked) await broadcast(before);
    return before;
  }

  const now = Date.now();
  if (lastTickAt > 0 && lastTickTabId === tab?.id) {
    const elapsed = now - lastTickAt;
    // Ignore long gaps (idle user / sleeping worker) so idle time is not counted.
    if (elapsed > 0 && elapsed <= MAX_TICK_MS) usedMs += elapsed;
  }
  lastTickAt = now;
  lastTickTabId = tab?.id;
  const state = await currentState();
  if (state.usedMs !== before.usedMs) await persistUsage();
  if (state.blocked) await broadcast(state);
  return state;
}

async function pauseActiveTime(tab: chrome.tabs.Tab | undefined): Promise<TimeLimitState> {
  if (tab?.id != null && tab.id === lastTickTabId) clearTickAnchor();
  const state = await currentState();
  if (state.blocked) await broadcast(state);
  return state;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message && typeof message === 'object' ? (message as { type?: string }).type : '';
  if (type === 'quiettube.timeTick') {
    void enqueueTick(() => addActiveTime(sender.tab)).then(sendResponse);
    return true;
  }
  if (type === 'quiettube.timePause') {
    void enqueueTick(() => pauseActiveTime(sender.tab)).then(sendResponse);
    return true;
  }
  if (type === 'quiettube.timeStatus') {
    void currentState().then(async (state) => {
      if (state.blocked) await broadcast(state);
      sendResponse(state);
    });
    return true;
  }
  if (type === 'quiettube.timeResetToday') {
    void (async () => {
      await ensureLoaded();
      usageDate = localDateKey();
      usedMs = 0;
      clearTickAnchor();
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
