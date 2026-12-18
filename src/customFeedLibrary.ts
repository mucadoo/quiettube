/**
 * Local unlimited custom-feed prompt library. Applies into YouTube’s allowed
 * slots (create when under limit, else edit the oldest slot).
 * On-page: interactive chips injected into #chips alongside YouTube’s chips.
 */

import {
  loadCustomFeedLibrary,
  loadCustomFeedSlotOrder,
  newCustomFeedId,
  saveCustomFeedLibrary,
  saveCustomFeedSlotOrder,
  type CustomFeedEntry,
} from './shared';
import {
  expandCustomFeedEditor,
  setCustomFeedLibraryApplying,
} from './customFeedEditor';

const CHIPS_HOST_ID = 'quiettube-library-chips';
const STYLE_ID = 'quiettube-feed-library-style';
const TOAST_ID = 'quiettube-feed-library-toast';
const LIMIT_HINT_ID = 'quiettube-feed-limit-hint';
const REPLACE_BTN_ID = 'quiettube-replace-oldest-btn';
const MSG_APPLY = 'quiettube.applyCustomFeed';
const MSG_SAVE_CURRENT = 'quiettube.saveCurrentCustomFeed';
const CHIP_ATTR = 'data-quiettube-feed-id';

let active = false;
let chipsHidden = false;
let applying = false;
/** When set, the next custom-feed chip click is the replace target. */
let pendingReplaceEntry: CustomFeedEntry | null = null;
let attachTimer: number | null = null;
let observer: MutationObserver | null = null;
let mountRaf: number | null = null;
let cachedEntries: CustomFeedEntry[] = [];
/** Chip labels confirmed as YouTube custom feeds (not topic filters). */
let knownCustomFeedNames = new Set<string>();
let discovering = false;
let autoSwapping = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getChipBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>('ytd-feed-filter-chip-bar-renderer');
}

function getChipsSelector(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    'ytd-feed-filter-chip-bar-renderer #chips, ytd-feed-filter-chip-bar-renderer iron-selector#chips',
  );
}

function getSelectedChipContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    'ytd-feed-filter-chip-bar-renderer #selected-chip-content',
  );
}

function getForm(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '#selected-chip-content ytd-feed-customization-form-view-model, #selected-chip-content .ytdFeedCustomizationFormViewModelHost',
  );
}

function chipLabel(chip: Element): string {
  return chip.querySelector('.ytChipShapeText')?.textContent?.trim() ?? '';
}

function isCreateCustomFeedChip(chip: Element): boolean {
  const label = chipLabel(chip);
  if (label === 'Custom feed') return true;
  return chip.hasAttribute('has-icon') && /custom\s*feed/i.test(label || 'custom feed');
}

function isReservedChipLabel(label: string): boolean {
  return !label || label === 'All' || label === 'Custom feed';
}

function getAllNativeChips(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      'ytd-feed-filter-chip-bar-renderer #chips > yt-chip-cloud-chip-renderer',
    ),
  ];
}

function findCreateChip(): HTMLElement | null {
  return getAllNativeChips().find((chip) => isCreateCustomFeedChip(chip)) ?? null;
}

function findNativeChipByName(name: string): HTMLElement | null {
  const needle = name.trim().toLowerCase();
  for (const chip of getAllNativeChips()) {
    if (isCreateCustomFeedChip(chip)) continue;
    if (chipLabel(chip).toLowerCase() === needle) return chip;
  }
  return null;
}

function hasFeedLimitBanner(): boolean {
  const root = getSelectedChipContent();
  if (!root) return false;
  const text = root.textContent ?? '';
  return /reached your feed limit/i.test(text) || /delete a feed to make room/i.test(text);
}

function getPromptTextarea(): HTMLTextAreaElement | null {
  const root = getForm() ?? getSelectedChipContent();
  if (!root) return null;
  return (
    root.querySelector<HTMLTextAreaElement>(
      'textarea.ytdFeedCustomizationFormViewModelInputField, textarea.ytdFeedCustomizationFormViewModelTextArea, textarea[aria-label*="Describe"], textarea[placeholder*="Describe"], textarea',
    ) ?? null
  );
}

function findSubmitButton(): HTMLButtonElement | null {
  const root = getForm() ?? getSelectedChipContent();
  if (!root) return null;
  const explicit = root.querySelector<HTMLButtonElement>(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"], button[aria-label="Create feed"]',
  );
  return explicit;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  desc?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function clickChip(chip: HTMLElement): void {
  const btn = chip.querySelector<HTMLElement>('button.ytChipShapeButtonReset, button[role="tab"], button');
  (btn ?? chip).click();
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await sleep(80);
  }
  return false;
}

function getSelectedNativeChip(): HTMLElement | null {
  return (
    getAllNativeChips().find(
      (c) => c.hasAttribute('selected') || c.classList.contains('iron-selected'),
    ) ?? null
  );
}

/** Wait through YouTube’s “This might take a few seconds” loader for the prompt field. */
async function waitForCustomFeedEditor(
  timeoutMs = 8000,
): Promise<'form' | 'limit' | 'none'> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (hasFeedLimitBanner()) return 'limit';
    if (getPromptTextarea()) return 'form';
    await sleep(100);
  }
  if (hasFeedLimitBanner()) return 'limit';
  if (getPromptTextarea()) return 'form';
  return 'none';
}


function showToast(message: string, isError = false): void {
  let toast = document.getElementById(TOAST_ID) as HTMLElement | null;
  if (!toast) {
    toast = document.createElement('div');
    toast.id = TOAST_ID;
    document.documentElement.appendChild(toast);
  }
  toast.className = `quiettube-feed-toast${isError ? ' quiettube-feed-toast--error' : ''}`;
  toast.textContent = message;
  toast.classList.add('quiettube-feed-toast--show');
  window.setTimeout(() => toast?.classList.remove('quiettube-feed-toast--show'), 3200);
}

function rememberCustomFeedName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed || isReservedChipLabel(trimmed)) return;
  knownCustomFeedNames.add(trimmed);
}

async function upsertLibraryEntry(name: string, prompt: string): Promise<CustomFeedEntry> {
  const entries = await loadCustomFeedLibrary();
  const existing = entries.find(
    (e) => e.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  const entry: CustomFeedEntry = existing
    ? { ...existing, name, prompt, updatedAt: Date.now() }
    : { id: newCustomFeedId(), name, prompt, updatedAt: Date.now() };
  const next = existing
    ? entries.map((e) => (e.id === entry.id ? entry : e))
    : [entry, ...entries];
  await saveCustomFeedLibrary(next);
  cachedEntries = next;
  rememberCustomFeedName(name);
  return entry;
}

async function touchSlotOrder(name: string, previousName?: string): Promise<void> {
  rememberCustomFeedName(name);
  let order = await loadCustomFeedSlotOrder();
  if (previousName && previousName !== name) {
    const idx = order.findIndex((n) => n === previousName);
    if (idx >= 0) {
      order[idx] = name;
      order = order.filter((n, i) => n !== name || i === idx);
    } else {
      order = order.filter((n) => n !== previousName && n !== name);
      order.push(name);
    }
  } else {
    order = order.filter((n) => n !== name);
    order.push(name);
  }
  // Keep at most YouTube’s free-tier/premium style slot list; do not re-add
  // displaced names just because the DOM chip label hasn’t renamed yet.
  const unique: string[] = [];
  for (const n of order) {
    if (n && !unique.includes(n)) unique.push(n);
  }
  await saveCustomFeedSlotOrder(unique.slice(0, 8));
}

function liveCustomFeedChips(): HTMLElement[] {
  const chips = getAllNativeChips().filter((chip) => {
    const label = chipLabel(chip);
    if (isCreateCustomFeedChip(chip) || isReservedChipLabel(label)) return false;
    if (knownCustomFeedNames.has(label)) return true;
    if (cachedEntries.some((e) => e.name.trim().toLowerCase() === label.toLowerCase())) {
      return true;
    }
    return false;
  });
  return chips;
}

type OldestSlot = {
  chip: HTMLElement;
  /** Library/slot-order name for this occupant (may differ from visible chip label). */
  slotName: string;
  /** Current YouTube chip label used for Innertube lookup. */
  youtubeLabel: string;
};

async function pickOldestSlotChip(): Promise<OldestSlot | null> {
  const live = liveCustomFeedChips();
  const order = await loadCustomFeedSlotOrder();
  const oldestSlotName = order[0] || '';

  if (oldestSlotName) {
    const byName =
      live.find((c) => chipLabel(c) === oldestSlotName) ?? findNativeChipByName(oldestSlotName);
    if (byName) {
      return {
        chip: byName,
        slotName: oldestSlotName,
        youtubeLabel: chipLabel(byName),
      };
    }
    // DOM still shows the previous title after a silent prompt swap — use position.
    if (live[0]) {
      return {
        chip: live[0],
        slotName: oldestSlotName,
        youtubeLabel: chipLabel(live[0]),
      };
    }
  }

  if (live[0]) {
    const label = chipLabel(live[0]);
    return { chip: live[0], slotName: label, youtubeLabel: label };
  }

  const after = chipsAfterAll();
  const named = after.find((c) => {
    const label = chipLabel(c);
    return (
      knownCustomFeedNames.has(label) ||
      cachedEntries.some((e) => e.name.trim().toLowerCase() === label.toLowerCase())
    );
  });
  if (named) {
    const label = chipLabel(named);
    return { chip: named, slotName: label, youtubeLabel: label };
  }
  if (after[0]) {
    const label = chipLabel(after[0]);
    return { chip: after[0], slotName: label, youtubeLabel: label };
  }
  return null;
}

/** Paint QuietTube slot titles onto YouTube’s custom chips (Polymer may reset; we re-apply). */
function syncSlotTitlesToNativeChips(order: string[]): void {
  const live = liveCustomFeedChips();
  for (let i = 0; i < Math.min(live.length, order.length); i++) {
    const desired = order[i]?.trim();
    if (!desired) continue;
    const textEl = live[i].querySelector('.ytChipShapeText');
    if (textEl && textEl.textContent?.trim() !== desired) {
      textEl.textContent = desired;
    }
    const btn = live[i].querySelector('button');
    if (btn) {
      const aria = btn.getAttribute('aria-label');
      if (aria && aria !== desired) btn.setAttribute('aria-label', desired);
    }
  }
}

function chipsAfterAll(): HTMLElement[] {
  const chips = getAllNativeChips().filter((c) => !isCreateCustomFeedChip(c));
  const allIdx = chips.findIndex((c) => chipLabel(c) === 'All');
  const rest = allIdx >= 0 ? chips.slice(allIdx + 1) : chips;
  return rest.filter((c) => !isReservedChipLabel(chipLabel(c)));
}


function isCreateChipSelected(): boolean {
  const selected = getAllNativeChips().find(
    (c) => c.hasAttribute('selected') || c.classList.contains('iron-selected'),
  );
  return Boolean(selected && isCreateCustomFeedChip(selected));
}

function observeSelectedCustomFeed(): void {
  // Don't race with discovery / apply automation — it mis-attributes prompts.
  if (discovering || applying || autoSwapping) return;
  const selected = getSelectedNativeChip();
  if (!selected || isCreateCustomFeedChip(selected)) return;
  const label = chipLabel(selected);
  if (isReservedChipLabel(label)) return;
  if (!getChipBar()?.hasAttribute('has-selected-chip-content')) return;
  if (!getPromptTextarea()) return;
  if (hasFeedLimitBanner()) return;
  // Form open on a named chip ⇒ this is a YouTube custom feed (not a topic chip).
  rememberCustomFeedName(label);
  const prompt = getPromptTextarea()?.value?.trim() ?? '';
  void (async () => {
    await touchSlotOrder(label);
    if (prompt) {
      const existing = cachedEntries.find(
        (e) => e.name.trim().toLowerCase() === label.toLowerCase(),
      );
      if (!existing || existing.prompt !== prompt) {
        await upsertLibraryEntry(label, prompt);
        void refreshLibraryChips();
      }
    } else if (!cachedEntries.some((e) => e.name.trim().toLowerCase() === label.toLowerCase())) {
      await upsertLibraryEntry(label, '');
      void refreshLibraryChips();
    }
  })();
}

/** Read a Polymer/Lit element’s bound data if the page attached it on the node. */
function elementData(el: Element | null): unknown {
  if (!el) return null;
  const node = el as HTMLElement & {
    data?: unknown;
    __data?: { data?: unknown };
    chips?: unknown;
  };
  return node.data ?? node.__data?.data ?? node.chips ?? null;
}

function walkForChipRenderers(value: unknown, out: Array<Record<string, unknown>>, depth = 0): void {
  if (value == null || depth > 12) return;
  if (Array.isArray(value)) {
    for (const item of value) walkForChipRenderers(item, out, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  const obj = value as Record<string, unknown>;
  if (obj.chipCloudChipRenderer && typeof obj.chipCloudChipRenderer === 'object') {
    out.push(obj.chipCloudChipRenderer as Record<string, unknown>);
  }
  for (const v of Object.values(obj)) walkForChipRenderers(v, out, depth + 1);
}

function chipRendererLabel(renderer: Record<string, unknown>): string {
  const text = renderer.text as Record<string, unknown> | string | undefined;
  if (typeof text === 'string') return text.trim();
  if (text && typeof text === 'object') {
    if (typeof text.simpleText === 'string') return text.simpleText.trim();
    const runs = text.runs;
    if (Array.isArray(runs)) {
      return runs
        .map((r) => (r && typeof r === 'object' && typeof (r as { text?: string }).text === 'string' ? (r as { text: string }).text : ''))
        .join('')
        .trim();
    }
  }
  return '';
}

function chipRendererLooksCustom(renderer: Record<string, unknown>): boolean {
  const label = chipRendererLabel(renderer);
  if (!label || isReservedChipLabel(label) || /^custom\s*feed$/i.test(label)) return false;
  // Custom feeds usually expose a long-press / overflow menu for edit+delete.
  if (renderer.onLongPressCommand || renderer.menu || renderer.menuRequestEndpoint) return true;
  const keys = Object.keys(renderer).join(' ').toLowerCase();
  if (/custom.?feed|feed.?custom|user.?feed|managedbyuser|iscustom/.test(keys)) return true;
  // Nested endpoint hints
  const blob = JSON.stringify(renderer).toLowerCase();
  if (blob.includes('feedcustomization') || blob.includes('customfeed')) return true;
  return false;
}

/** Silent: pull custom-feed names (and prompts if present) from chip-bar model / ytInitialData. */
async function syncFromPageDataSilent(): Promise<void> {
  const renderers: Array<Record<string, unknown>> = [];
  walkForChipRenderers(elementData(getChipBar()), renderers);

  // ytInitialData may exist as a script global inaccessible from isolated world;
  // still try common script JSON blobs in the DOM.
  for (const script of document.querySelectorAll('script')) {
    const t = script.textContent || '';
    if (!t.includes('chipCloudChipRenderer')) continue;
    if (t.length > 2_000_000) continue;
    try {
      const m = t.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});/);
      if (m) walkForChipRenderers(JSON.parse(m[1]!), renderers);
    } catch {
      /* ignore parse failures */
    }
  }

  const seen = new Set<string>();
  const order = await loadCustomFeedSlotOrder();
  const managed = order.length > 0;
  const discovered: string[] = [];
  for (const renderer of renderers) {
    if (!chipRendererLooksCustom(renderer)) continue;
    const label = chipRendererLabel(renderer);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    rememberCustomFeedName(label);
    discovered.push(label);

    const blob = JSON.stringify(renderer);
    const promptMatch =
      blob.match(/"prompt(?:Text)?"\s*:\s*"((?:\\.|[^"\\])*)"/i) ||
      blob.match(/"query"\s*:\s*"((?:\\.|[^"\\])*)"/i);
    let prompt = '';
    if (promptMatch) {
      try {
        prompt = JSON.parse(`"${promptMatch[1]}"`) as string;
      } catch {
        prompt = promptMatch[1] || '';
      }
    }

    if (managed) {
      // QuietTube already owns slot occupants — update by position, don't clobber strays.
      const idx = discovered.length - 1;
      const slotName = order[idx];
      if (slotName) {
        const existing = cachedEntries.find(
          (e) => e.name.trim().toLowerCase() === slotName.toLowerCase(),
        );
        if (prompt && (!existing || !existing.prompt.trim())) {
          await upsertLibraryEntry(slotName, prompt);
        }
      }
      continue;
    }

    const existing = cachedEntries.find(
      (e) => e.name.trim().toLowerCase() === label.toLowerCase(),
    );
    if (!existing) {
      await upsertLibraryEntry(label, prompt);
    } else if (prompt && !existing.prompt.trim()) {
      await upsertLibraryEntry(label, prompt);
    }
  }

  if (!managed && discovered.length) {
    await saveCustomFeedSlotOrder(discovered.slice(0, 8));
  }
}

const FEED_BRIDGE_ID = 'quiettube-page-feed-bridge';
const FEED_BRIDGE_SOURCE = 'quiettube-feed-bridge';
let bridgeListening = false;
let bridgeSyncRequested = false;

function ensureFeedBridgeScript(): void {
  if (document.getElementById(FEED_BRIDGE_ID)) return;
  const script = document.createElement('script');
  script.id = FEED_BRIDGE_ID;
  script.src = chrome.runtime.getURL('pageFeedBridge.js');
  script.async = false;
  (document.head ?? document.documentElement).appendChild(script);
}

function requestFeedBridgeSync(): void {
  ensureFeedBridgeScript();
  bridgeSyncRequested = true;
  window.postMessage({ source: 'quiettube-feed-bridge-request', type: 'sync' }, '*');
  // Chip-bar polymer data is often late — retry a few times.
  window.setTimeout(() => {
    if (!active) return;
    window.postMessage({ source: 'quiettube-feed-bridge-request', type: 'sync' }, '*');
  }, 2500);
  window.setTimeout(() => {
    if (!active) return;
    window.postMessage({ source: 'quiettube-feed-bridge-request', type: 'sync' }, '*');
  }, 6000);
}

async function ingestBridgeFeed(name: string, prompt: string): Promise<void> {
  const trimmedName = name.trim();
  const trimmedPrompt = prompt.trim();
  if (!trimmedName && !trimmedPrompt) return;
  const finalName = trimmedName || trimmedPrompt.slice(0, 40) || 'Untitled feed';

  // If QuietTube already tracks slot occupants by library name, map this YouTube
  // chip (possibly still showing an old title) onto that slot instead of
  // overwriting the displaced stray entry.
  const order = await loadCustomFeedSlotOrder();
  const live = liveCustomFeedChips();
  const chipIdx = live.findIndex((c) => chipLabel(c) === finalName);
  if (chipIdx >= 0 && order[chipIdx]) {
    const slotName = order[chipIdx];
    rememberCustomFeedName(slotName);
    const existing = cachedEntries.find(
      (e) => e.name.trim().toLowerCase() === slotName.toLowerCase(),
    );
    if (!existing || (trimmedPrompt && existing.prompt !== trimmedPrompt)) {
      await upsertLibraryEntry(slotName, trimmedPrompt || existing?.prompt || '');
    }
    void refreshLibraryChips();
    return;
  }

  rememberCustomFeedName(finalName);
  const existing = cachedEntries.find(
    (e) => e.name.trim().toLowerCase() === finalName.toLowerCase(),
  );
  if (!existing || (trimmedPrompt && existing.prompt !== trimmedPrompt)) {
    await upsertLibraryEntry(finalName, trimmedPrompt || existing?.prompt || '');
  }
  // Only claim a slot when this label is actually on the bar and we don't already
  // have a full QuietTube-managed occupancy list.
  if (live.some((c) => chipLabel(c) === finalName) && order.length < Math.max(live.length, 1)) {
    await touchSlotOrder(finalName);
  }
  void refreshLibraryChips();
}

function onBridgeMessage(event: MessageEvent): void {
  if (event.source !== window) return;
  const data = event.data as {
    source?: string;
    type?: string;
    name?: string;
    prompt?: string;
    feeds?: Array<{ name?: string; prompt?: string }>;
    status?: string;
    count?: number;
    ok?: boolean;
    error?: string;
    oldestName?: string;
  } | null;
  if (!data || data.source !== FEED_BRIDGE_SOURCE) return;

  if (data.type === 'ready') {
    if (bridgeSyncRequested || active) requestFeedBridgeSync();
    return;
  }

  if (data.type === 'feed' && (data.name || data.prompt)) {
    void ingestBridgeFeed(data.name || '', data.prompt || '');
    return;
  }

  if (data.type === 'feeds' && Array.isArray(data.feeds)) {
    void (async () => {
      for (const feed of data.feeds!) {
        await ingestBridgeFeed(feed.name || '', feed.prompt || '');
      }
      scheduleMount();
    })();
    return;
  }

  if (data.type === 'sync-status' && data.status === 'done' && (data.count ?? 0) > 0) {
    showToast(
      data.count === 1
        ? 'Synced 1 custom feed in the background'
        : `Synced ${data.count} custom feeds in the background`,
    );
  }

  if (data.type === 'replace-result' && data.ok === false) {
    console.warn('[QuietTube] replace failed', data);
  }
}

function ensureBridgeListener(): void {
  if (bridgeListening) return;
  bridgeListening = true;
  window.addEventListener('message', onBridgeMessage);
}

/** Load library from storage + silent page data. Never clicks chips. */
async function hydrateLibraryState(): Promise<void> {
  cachedEntries = await loadCustomFeedLibrary();
  const order = await loadCustomFeedSlotOrder();
  for (const name of order) rememberCustomFeedName(name);
  for (const e of cachedEntries) rememberCustomFeedName(e.name);

  for (const chip of chipsAfterAll()) {
    const label = chipLabel(chip);
    if (
      cachedEntries.some((e) => e.name.trim().toLowerCase() === label.toLowerCase()) ||
      order.includes(label)
    ) {
      rememberCustomFeedName(label);
    }
  }

  try {
    await syncFromPageDataSilent();
  } catch (err) {
    console.warn('[QuietTube] silent custom-feed sync failed', err);
  }
}

async function bootstrapLibrary(): Promise<void> {
  if (!active) return;
  ensureBridgeListener();
  ensureFeedBridgeScript();
  await hydrateLibraryState();
  scheduleMount();
  requestFeedBridgeSync();
}

let limitHintShown = false;

function clearLimitAffordances(): void {
  document.getElementById(LIMIT_HINT_ID)?.remove();
  document.getElementById(REPLACE_BTN_ID)?.remove();
  document.documentElement.classList.remove('quiettube-hide-yt-feed-limit');
}

async function mountLimitAffordances(oldestName: string): Promise<void> {
  ensureStyle();
  document.documentElement.classList.add('quiettube-hide-yt-feed-limit');
  expandCustomFeedEditor();

  const form =
    getForm() ||
    getSelectedChipContent()?.querySelector<HTMLElement>(
      '.ytdFeedCustomizationFormViewModelInputContainer, .ytdFeedCustomizationFormViewModelBodyContainer',
    );
  const host = form || getSelectedChipContent();
  if (!host) return;

  let hint = document.getElementById(LIMIT_HINT_ID);
  if (!hint) {
    hint = document.createElement('div');
    hint.id = LIMIT_HINT_ID;
    host.insertBefore(hint, host.firstChild);
  }
  hint.textContent = oldestName
    ? `You’ve hit YouTube’s 3-feed cap. Submitting will replace “${oldestName}”.`
    : 'You’ve hit YouTube’s 3-feed cap. Submitting will replace your oldest custom feed.';

  const submitRow = getSelectedChipContent()?.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer',
  );
  let btn = document.getElementById(REPLACE_BTN_ID) as HTMLButtonElement | null;
  if (!btn) {
    btn = document.createElement('button');
    btn.id = REPLACE_BTN_ID;
    btn.type = 'button';
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      void submitDraftByReplacingOldest();
    });
    if (submitRow?.parentElement) {
      submitRow.parentElement.insertBefore(btn, submitRow.nextSibling);
    } else {
      host.appendChild(btn);
    }
  }
  btn.textContent = oldestName ? `Replace “${oldestName}”` : 'Replace oldest feed';
}

/** Stay on YouTube’s create UI; hide YT Premium upsell and offer QuietTube replace. */
async function maybeHintCreateAtLimit(): Promise<void> {
  if (!active || applying || discovering || autoSwapping) return;
  if (!isCreateChipSelected()) {
    clearLimitAffordances();
    return;
  }
  if (!hasFeedLimitBanner()) {
    const ready = await waitFor(() => hasFeedLimitBanner() || !isCreateChipSelected(), 2500);
    if (!ready || !hasFeedLimitBanner() || !isCreateChipSelected()) {
      if (!hasFeedLimitBanner()) clearLimitAffordances();
      return;
    }
  }
  if (liveCustomFeedChips().length === 0) {
    for (const chip of chipsAfterAll().slice(0, 3)) {
      rememberCustomFeedName(chipLabel(chip));
    }
  }
  const oldest = await pickOldestSlotChip();
  const oldestName = oldest?.slotName || oldest?.youtubeLabel || '';
  await mountLimitAffordances(oldestName);
  if (!limitHintShown) {
    limitHintShown = true;
    showToast(
      oldestName
        ? `Write a prompt, then replace “${oldestName}”`
        : 'Write a prompt, then replace your oldest feed',
    );
  }
}

type BridgeReplaceResult = { ok: boolean; oldPrompt?: string };

function requestBridgeReplace(oldestName: string, prompt: string): Promise<BridgeReplaceResult> {
  ensureFeedBridgeScript();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMsg);
      resolve({ ok: false });
    }, 25000);

    function onMsg(event: MessageEvent): void {
      if (event.source !== window) return;
      const data = event.data as {
        source?: string;
        type?: string;
        ok?: boolean;
        oldPrompt?: string;
      } | null;
      if (!data || data.source !== FEED_BRIDGE_SOURCE) return;
      if (data.type !== 'replace-result') return;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMsg);
      resolve({ ok: Boolean(data.ok), oldPrompt: data.oldPrompt || '' });
    }

    window.addEventListener('message', onMsg);
    window.postMessage(
      {
        source: 'quiettube-feed-bridge-request',
        type: 'replace-oldest',
        oldestName,
        prompt,
      },
      '*',
    );
  });
}

function requestBridgeCreate(prompt: string, name?: string): Promise<boolean> {
  ensureFeedBridgeScript();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMsg);
      resolve(false);
    }, 25000);

    function onMsg(event: MessageEvent): void {
      if (event.source !== window) return;
      const data = event.data as { source?: string; type?: string; ok?: boolean } | null;
      if (!data || data.source !== FEED_BRIDGE_SOURCE) return;
      if (data.type !== 'create-result') return;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMsg);
      resolve(Boolean(data.ok));
    }

    window.addEventListener('message', onMsg);
    window.postMessage(
      {
        source: 'quiettube-feed-bridge-request',
        type: 'create-feed',
        prompt,
        name: name || '',
      },
      '*',
    );
  });
}

/** Capture the create-form draft, then replace the oldest slot via page-world Update. */
async function submitDraftByReplacingOldest(): Promise<boolean> {
  if (applying || discovering || autoSwapping) return false;
  // Capture draft BEFORE leaving the create panel.
  const draft = getPromptTextarea()?.value?.trim() ?? '';
  if (!draft) {
    showToast('Type a prompt first', true);
    return false;
  }

  applying = true;
  autoSwapping = true;
  setCustomFeedLibraryApplying(true);
  try {
    if (liveCustomFeedChips().length === 0) {
      for (const chip of chipsAfterAll().slice(0, 3)) {
        rememberCustomFeedName(chipLabel(chip));
      }
    }
    const oldest = await pickOldestSlotChip();
    if (!oldest) {
      showToast('Could not find a feed to replace', true);
      return false;
    }
    const previousName = oldest.slotName || oldest.youtubeLabel;
    const youtubeLabel = oldest.youtubeLabel;
    const displacedPrompt =
      cachedEntries.find((e) => e.name.trim().toLowerCase() === previousName.toLowerCase())
        ?.prompt || '';
    clearLimitAffordances();
    showToast(`Replacing “${previousName}”…`);

    const replaced = await requestBridgeReplace(youtubeLabel, draft);
    if (!replaced.ok) {
      showToast('Background replace failed', true);
      return false;
    }

    const name = draft.slice(0, 40) || previousName;
    const oldPrompt = replaced.oldPrompt?.trim() || displacedPrompt;
    if (oldPrompt) await upsertLibraryEntry(previousName, oldPrompt);
    await upsertLibraryEntry(name, draft);
    await touchSlotOrder(name, previousName);
    rememberCustomFeedName(previousName);
    syncSlotTitlesToNativeChips(await loadCustomFeedSlotOrder());
    await sleep(500);
    observeSelectedCustomFeed();
    showToast(`Replaced “${previousName}”`);
    void refreshLibraryChips();
    return true;
  } finally {
    applying = false;
    autoSwapping = false;
    setCustomFeedLibraryApplying(false);
    limitHintShown = false;
  }
}

async function fillPromptAndSubmit(prompt: string): Promise<boolean> {
  const state = await waitForCustomFeedEditor(8000);
  if (state === 'limit') return false;
  if (state !== 'form') {
    showToast('Could not open YouTube’s custom feed form', true);
    return false;
  }
  const textarea = getPromptTextarea();
  if (!textarea) {
    showToast('Could not find the prompt field', true);
    return false;
  }

  setNativeValue(textarea, prompt);
  // YouTube enables submit after input; wait for it.
  await waitFor(() => {
    const btn = findSubmitButton();
    return Boolean(btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true');
  }, 2000);

  const submit = findSubmitButton();
  if (!submit || submit.disabled || submit.getAttribute('aria-disabled') === 'true') {
    showToast('Update button stayed disabled — check the prompt', true);
    return false;
  }
  submit.click();
  return true;
}

async function openCreateForm(): Promise<'ok' | 'limit' | 'fail'> {
  const create = findCreateChip();
  if (!create) return 'fail';
  clickChip(create);
  expandCustomFeedEditor();
  const state = await waitForCustomFeedEditor(8000);
  if (state === 'limit') return 'limit';
  if (state === 'form') return 'ok';
  // Limit banner can appear without a usable textarea.
  if (hasFeedLimitBanner()) return 'limit';
  return 'fail';
}

async function openEditForm(chip: HTMLElement): Promise<boolean> {
  clickChip(chip);
  expandCustomFeedEditor();
  await sleep(200);
  let state = await waitForCustomFeedEditor(8000);
  if (state === 'form') return true;
  // Second click / expand if YouTube kept the panel collapsed or still loading.
  clickChip(chip);
  expandCustomFeedEditor();
  state = await waitForCustomFeedEditor(8000);
  return state === 'form';
}

function countLiveCustomSlots(): number {
  const live = liveCustomFeedChips();
  if (live.length) return live.length;
  // Only count chips we know are custom feeds — never topic chips after All.
  return chipsAfterAll().filter((c) => {
    const label = chipLabel(c);
    return (
      knownCustomFeedNames.has(label) ||
      cachedEntries.some((e) => e.name.trim().toLowerCase() === label.toLowerCase())
    );
  }).length;
}

async function replaceSlotWithPrompt(
  youtubeLabel: string,
  prompt: string,
): Promise<BridgeReplaceResult> {
  // Silent Innertube path in pageFeedBridge (same idea as startup sync).
  return requestBridgeReplace(youtubeLabel, prompt);
}

/** Apply a saved library feed into a YouTube slot (update in place, create, or replace oldest). */
export async function applyCustomFeed(entry: CustomFeedEntry): Promise<boolean> {
  if (applying) {
    showToast('Already applying a feed…');
    return false;
  }
  if (!entry.prompt.trim()) {
    showToast('That saved feed has no prompt yet', true);
    return false;
  }

  applying = true;
  autoSwapping = true;
  pendingReplaceEntry = null;
  setCustomFeedLibraryApplying(true);
  showToast(`Applying “${entry.name}” in the background…`);
  try {
    // Home chip bar can lag behind SPA navigation.
    const barReady = await waitFor(() => Boolean(getChipBar() && getChipsSelector()), 8000);
    if (!barReady || !getChipBar()) {
      showToast('Open YouTube Home to apply a custom feed', true);
      return false;
    }

    ensureFeedBridgeScript();
    // Give the page-world bridge a moment to install if it was just injected.
    await sleep(100);

    const order = await loadCustomFeedSlotOrder();
    const inSlot = order.some(
      (n) => n.trim().toLowerCase() === entry.name.trim().toLowerCase(),
    );
    // Prefer updating the live chip with the same name (or same slot occupant).
    const existing = findNativeChipByName(entry.name);
    if (
      inSlot ||
      (existing &&
        (knownCustomFeedNames.has(entry.name) ||
          liveCustomFeedChips().some((c) => c === existing)))
    ) {
      const youtubeLabel = existing ? chipLabel(existing) : entry.name;
      showToast(`Updating “${entry.name}” in the background…`);
      const updated = await replaceSlotWithPrompt(youtubeLabel, entry.prompt);
      if (!updated.ok) {
        showToast('Could not update that feed in the background', true);
        return false;
      }
      await upsertLibraryEntry(entry.name, entry.prompt);
      await touchSlotOrder(entry.name);
      syncSlotTitlesToNativeChips(await loadCustomFeedSlotOrder());
      showToast(`Updated “${entry.name}”`);
      return true;
    }

    const slots = Math.max(countLiveCustomSlots(), order.length);
    const atLimit = slots >= 3 || hasFeedLimitBanner();

    if (!atLimit) {
      showToast(`Creating “${entry.name}” in the background…`);
      const created = await requestBridgeCreate(entry.prompt, entry.name);
      if (created) {
        await upsertLibraryEntry(entry.name, entry.prompt);
        await touchSlotOrder(entry.name);
        syncSlotTitlesToNativeChips(await loadCustomFeedSlotOrder());
        showToast(`Applied “${entry.name}”`);
        return true;
      }
      showToast('Could not create that feed — you’re not at the 3-feed limit yet, so nothing was replaced', true);
      return false;
    }

    const oldest = await pickOldestSlotChip();
    if (!oldest) {
      pendingReplaceEntry = entry;
      void refreshLibraryChips();
      showToast('At feed limit — click which YouTube feed to replace');
      return false;
    }
    const previousName = oldest.slotName || oldest.youtubeLabel;
    const youtubeLabel = oldest.youtubeLabel;
    const displacedPrompt =
      cachedEntries.find((e) => e.name.trim().toLowerCase() === previousName.toLowerCase())
        ?.prompt || '';
    rememberCustomFeedName(previousName);
    showToast(`Replacing “${previousName}” with “${entry.name}” in the background…`);
    const replaced = await replaceSlotWithPrompt(youtubeLabel, entry.prompt);
    if (!replaced.ok) {
      showToast('Background replace failed — open that feed once so QuietTube can sync it, then retry', true);
      return false;
    }
    // Keep the displaced feed in the library as a stray chip.
    const oldPrompt = replaced.oldPrompt?.trim() || displacedPrompt;
    if (previousName && oldPrompt) {
      await upsertLibraryEntry(previousName, oldPrompt);
    } else if (previousName && previousName !== entry.name) {
      // Ensure the old name remains a library entry even if prompt was empty.
      const existingOld = cachedEntries.find(
        (e) => e.name.trim().toLowerCase() === previousName.toLowerCase(),
      );
      if (existingOld) await upsertLibraryEntry(previousName, existingOld.prompt);
    }
    await upsertLibraryEntry(entry.name, entry.prompt);
    await touchSlotOrder(entry.name, previousName);
    syncSlotTitlesToNativeChips(await loadCustomFeedSlotOrder());
    showToast(`Replaced “${previousName}” → “${entry.name}”`);
    return true;
  } catch (err) {
    console.warn('[QuietTube] applyCustomFeed failed', err);
    showToast('Failed to apply custom feed', true);
    return false;
  } finally {
    applying = false;
    autoSwapping = false;
    setCustomFeedLibraryApplying(false);
    void refreshLibraryChips();
  }
}

export async function applyCustomFeedById(id: string): Promise<boolean> {
  const entries = await loadCustomFeedLibrary();
  const entry = entries.find((e) => e.id === id);
  if (!entry) {
    showToast('Saved feed not found', true);
    return false;
  }
  return applyCustomFeed(entry);
}

export async function saveCurrentCustomFeed(): Promise<CustomFeedEntry | null> {
  setCustomFeedLibraryApplying(true);
  try {
    observeSelectedCustomFeed();
    const textarea = getPromptTextarea();
    let prompt = textarea?.value?.trim() ?? '';
    const selected = getAllNativeChips().find(
      (c) => c.hasAttribute('selected') || c.classList.contains('iron-selected'),
    );
    let name =
      selected && !isCreateCustomFeedChip(selected) && chipLabel(selected) !== 'All'
        ? chipLabel(selected)
        : '';

    if (!prompt) {
      showToast('Open a custom feed (or the editor) to save its prompt', true);
      return null;
    }
    if (!name) name = prompt.slice(0, 40) || 'Untitled feed';
    const entry = await upsertLibraryEntry(name, prompt);
    await touchSlotOrder(name);
    showToast(`Saved “${entry.name}” to library`);
    void refreshLibraryChips();
    return entry;
  } finally {
    setCustomFeedLibraryApplying(false);
  }
}

function onCreateLimitKeyDown(e: KeyboardEvent): void {
  if (!active || applying || autoSwapping) return;
  if (e.key !== 'Enter' || e.shiftKey) return;
  if (!hasFeedLimitBanner() && !isCreateChipSelected()) return;
  const textarea = getPromptTextarea();
  if (!textarea || e.target !== textarea) return;
  if (!textarea.value.trim()) return;
  e.preventDefault();
  e.stopPropagation();
  void submitDraftByReplacingOldest();
}

function onDocumentClickCapture(e: MouseEvent): void {
  if (!active) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;

  // QuietTube library chip (capture backup; primary handler is on the button)
  const libChip = target.closest<HTMLElement>(`[${CHIP_ATTR}]`);
  if (libChip) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    const id = libChip.getAttribute(CHIP_ATTR);
    if (id) void applyCustomFeedById(id);
    return;
  }

  const nativeChip = target.closest<HTMLElement>('yt-chip-cloud-chip-renderer');
  if (nativeChip && pendingReplaceEntry && !isCreateCustomFeedChip(nativeChip)) {
    const label = chipLabel(nativeChip);
    if (!isReservedChipLabel(label)) {
      const entry = pendingReplaceEntry;
      pendingReplaceEntry = null;
      rememberCustomFeedName(label);
      e.preventDefault();
      e.stopPropagation();
      void (async () => {
        applying = true;
        autoSwapping = true;
        setCustomFeedLibraryApplying(true);
        try {
          const displacedPrompt =
            cachedEntries.find((e) => e.name.trim().toLowerCase() === label.toLowerCase())
              ?.prompt || '';
          showToast(`Replacing “${label}” with “${entry.name}”…`);
          const replaced = await replaceSlotWithPrompt(label, entry.prompt);
          if (!replaced.ok) {
            showToast('Replace failed — try opening that feed once, then retry', true);
            return;
          }
          const oldPrompt = replaced.oldPrompt?.trim() || displacedPrompt;
          if (oldPrompt) await upsertLibraryEntry(label, oldPrompt);
          await upsertLibraryEntry(entry.name, entry.prompt);
          await touchSlotOrder(entry.name, label);
          syncSlotTitlesToNativeChips(await loadCustomFeedSlotOrder());
          showToast(`Replaced “${label}” → “${entry.name}”`);
          void refreshLibraryChips();
        } finally {
          applying = false;
          autoSwapping = false;
          setCustomFeedLibraryApplying(false);
        }
      })();
      return;
    }
  }

  if (nativeChip && isCreateCustomFeedChip(nativeChip)) {
    if (discovering || applying || autoSwapping) return;
    limitHintShown = false;
    expandCustomFeedEditor();
    window.setTimeout(() => {
      void maybeHintCreateAtLimit();
    }, 400);
    return;
  }

  if (nativeChip && !isCreateCustomFeedChip(nativeChip)) {
    window.setTimeout(observeSelectedCustomFeed, 250);
  }

  // At feed limit the Create/Update control stays disabled — intercept the container click.
  const submitZone = target.closest(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer, button[aria-label="Update feed"], button[aria-label="Create feed"]',
  );
  if (submitZone && !applying && (hasFeedLimitBanner() || isCreateChipSelected())) {
    const submitBtn =
      submitZone instanceof HTMLButtonElement
        ? submitZone
        : submitZone.querySelector<HTMLButtonElement>('button');
    const blocked =
      !submitBtn ||
      submitBtn.disabled ||
      submitBtn.getAttribute('aria-disabled') === 'true' ||
      hasFeedLimitBanner();
    if (blocked && getPromptTextarea()?.value?.trim()) {
      e.preventDefault();
      e.stopPropagation();
      void submitDraftByReplacingOldest();
      return;
    }
  }

  const submit = target.closest(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"], button[aria-label="Create feed"]',
  );
  if (!submit || applying) return;

  const prompt = getPromptTextarea()?.value?.trim() ?? '';
  if (!prompt) return;
  window.setTimeout(() => {
    observeSelectedCustomFeed();
    const selected = getAllNativeChips().find(
      (c) => c.hasAttribute('selected') || c.classList.contains('iron-selected'),
    );
    const name =
      selected && !isCreateCustomFeedChip(selected) && chipLabel(selected) !== 'All'
        ? chipLabel(selected)
        : prompt.slice(0, 40) || 'Untitled feed';
    void (async () => {
      await upsertLibraryEntry(name, prompt);
      await touchSlotOrder(name);
      void refreshLibraryChips();
    })();
  }, 400);
}

function ensureStyle(): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(style);
  }
  style.textContent = `
.quiettube-library-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  margin: 0 12px 0 0;
  vertical-align: middle;
}
.quiettube-library-chip button {
  appearance: none;
  border: 0;
  margin: 0;
  cursor: pointer;
  font-family: "Roboto", "Arial", sans-serif;
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  padding: 0 12px;
  height: 32px;
  border-radius: 8px;
  color: var(--yt-spec-text-primary, #0f0f0f);
  background: var(--yt-spec-badge-chip-background, rgba(0, 0, 0, 0.05));
  white-space: nowrap;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
}
html[dark] .quiettube-library-chip button,
html[darker-dark-theme] .quiettube-library-chip button {
  background: var(--yt-spec-badge-chip-background, rgba(255, 255, 255, 0.1));
  color: var(--yt-spec-text-primary, #f1f1f1);
}
.quiettube-library-chip button:hover {
  background: var(--yt-spec-interactive-hover, rgba(0, 0, 0, 0.1));
}
.quiettube-library-chip--pending button {
  outline: 2px solid var(--yt-spec-brand-button-background, #065fd4);
  outline-offset: 1px;
}
#${CHIPS_HOST_ID}.quiettube-library-chips--floating {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  position: fixed;
  top: 64px;
  right: 16px;
  z-index: 2200;
  max-width: min(420px, 90vw);
  padding: 8px;
  border-radius: 12px;
  background: var(--yt-spec-raised-background, #fff);
  border: 1px solid var(--yt-spec-10-percent-layer, rgba(0, 0, 0, 0.1));
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}
#${CHIPS_HOST_ID}.quiettube-library-chips--floating .quiettube-library-chip {
  margin: 0;
}
/* Keep library chips aligned with YouTube’s chip row inside #chips / scroll-container. */
ytd-feed-filter-chip-bar-renderer #scroll-container > #${CHIPS_HOST_ID},
ytd-feed-filter-chip-bar-renderer #chips-content > #${CHIPS_HOST_ID} {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  flex-shrink: 0;
  vertical-align: middle;
  pointer-events: auto;
}
#${TOAST_ID} {
  position: fixed;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%) translateY(20px);
  z-index: 10000;
  max-width: min(420px, 90vw);
  padding: 10px 16px;
  border-radius: 10px;
  background: rgba(15, 15, 15, 0.92);
  color: #fff;
  font: 13px/1.35 "YouTube Sans", "Roboto", Arial, sans-serif;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
}
#${TOAST_ID}.quiettube-feed-toast--show {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
#${TOAST_ID}.quiettube-feed-toast--error {
  background: rgba(176, 0, 32, 0.94);
}

/* Hide YouTube’s native feed-limit / Premium upsell; QuietTube handles replace. */
html.quiettube-hide-yt-feed-limit #selected-chip-content .ytdAiResponseBoxViewModelAlertBanner,
html.quiettube-hide-yt-feed-limit #selected-chip-content yt-alert-banner-view-model,
html.quiettube-hide-yt-feed-limit #selected-chip-content .ytAlertBannerViewModelHost,
html.quiettube-hide-yt-feed-limit #selected-chip-content a[aria-label="Get Premium"],
html.quiettube-hide-yt-feed-limit #selected-chip-content .ytdAiResponseBoxViewModelAiResponseBoxContent {
  display: none !important;
}

#${LIMIT_HINT_ID} {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 10px;
  font: 13px/1.4 "YouTube Sans", "Roboto", Arial, sans-serif;
  color: var(--yt-spec-text-primary, #0f0f0f);
  background: var(--yt-spec-badge-chip-background, rgba(0, 0, 0, 0.05));
}
html[dark] #${LIMIT_HINT_ID},
html[darker-dark-theme] #${LIMIT_HINT_ID} {
  color: var(--yt-spec-text-primary, #f1f1f1);
  background: var(--yt-spec-badge-chip-background, rgba(255, 255, 255, 0.08));
}

#${REPLACE_BTN_ID} {
  appearance: none;
  border: 0;
  margin: 12px 0 0;
  padding: 10px 16px;
  border-radius: 18px;
  cursor: pointer;
  font: 14px/1.2 "Roboto", "Arial", sans-serif;
  font-weight: 500;
  background: var(--yt-spec-brand-button-background, #065fd4);
  color: var(--yt-spec-static-brand-white, #fff);
}
#${REPLACE_BTN_ID}:hover {
  filter: brightness(1.05);
}
`;
}

function truncate(text: string, max = 28): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function clearMountedLibraryChips(): void {
  document.querySelectorAll(`[${CHIP_ATTR}]`).forEach((el) => el.remove());
  document.getElementById(CHIPS_HOST_ID)?.remove();
}

function ensureChipsHost(): HTMLElement {
  let host = document.getElementById(CHIPS_HOST_ID) as HTMLElement | null;
  if (!host) {
    host = document.createElement('div');
    host.id = CHIPS_HOST_ID;
  }
  return host;
}

function onLibraryChipActivate(ev: Event, entryId: string): void {
  ev.preventDefault();
  ev.stopPropagation();
  if (typeof (ev as MouseEvent).stopImmediatePropagation === 'function') {
    (ev as MouseEvent).stopImmediatePropagation();
  }
  void applyCustomFeedById(entryId);
}

function buildLibraryChip(entry: CustomFeedEntry): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'quiettube-library-chip';
  wrap.setAttribute(CHIP_ATTR, entry.id);
  if (pendingReplaceEntry?.id === entry.id) wrap.classList.add('quiettube-library-chip--pending');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = truncate(entry.name);
  btn.title = entry.prompt
    ? `${entry.name}\n${entry.prompt}\nClick to apply (replaces oldest YouTube slot if full)`
    : `${entry.name}\nClick to apply`;
  btn.setAttribute('aria-label', `Apply saved feed ${entry.name}`);
  // Direct handlers — YouTube’s iron-selector can eat bubbled document clicks.
  btn.addEventListener('click', (ev) => onLibraryChipActivate(ev, entry.id));
  btn.addEventListener('mousedown', (ev) => {
    ev.stopPropagation();
    if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
  });
  wrap.append(btn);
  return wrap;
}

function libraryInsertAfter(): Element | null {
  const live = liveCustomFeedChips();
  return (
    live[live.length - 1] ??
    findCreateChip() ??
    getAllNativeChips().find((c) => chipLabel(c) === 'All') ??
    null
  );
}

async function refreshLibraryChips(): Promise<void> {
  if (!active) return;
  cachedEntries = await loadCustomFeedLibrary();
  const order = await loadCustomFeedSlotOrder();
  for (const name of order) rememberCustomFeedName(name);

  ensureStyle();
  // Slot order is the source of truth for which library feeds occupy YouTube’s
  // 3 slots — so a displaced feed becomes a stray even if the DOM chip title
  // hasn’t renamed yet.
  const liveSlotNames = new Set(order.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const extras = cachedEntries.filter(
    (entry) => !liveSlotNames.has(entry.name.trim().toLowerCase()),
  );

  syncSlotTitlesToNativeChips(order);

  // Avoid remount flicker when nothing changed and chips are still in the bar.
  const mounted = [
    ...document.querySelectorAll<HTMLElement>(`#chips [${CHIP_ATTR}], #${CHIPS_HOST_ID} [${CHIP_ATTR}]`),
  ];
  const mountedIds = mounted.map((el) => el.getAttribute(CHIP_ATTR)).filter(Boolean) as string[];
  const nextIds = extras.map((e) => e.id);
  const same =
    mountedIds.length === nextIds.length && nextIds.every((id, i) => mountedIds[i] === id);
  if (same && extras.length > 0 && mounted.every((el) => el.isConnected)) {
    return;
  }

  clearMountedLibraryChips();
  if (extras.length === 0) return;

  const chips = extras.map((entry) => buildLibraryChip(entry));
  const chipsEl = getChipsSelector();
  if (!chipsEl) {
    const host = ensureChipsHost();
    host.classList.add('quiettube-library-chips--floating');
    for (const chip of chips) host.append(chip);
    (document.body ?? document.documentElement).appendChild(host);
    return;
  }

  // Inject into the visible chip row (#chips). Direct button handlers keep clicks working.
  let after = libraryInsertAfter();
  for (const chip of chips) {
    if (after && after.parentElement === chipsEl) {
      after.insertAdjacentElement('afterend', chip);
    } else {
      chipsEl.appendChild(chip);
    }
    after = chip;
  }
}

function scheduleMount(): void {
  if (!active || mountRaf !== null) return;
  mountRaf = window.requestAnimationFrame(() => {
    mountRaf = null;
    void refreshLibraryChips();
  });
}

function ensureAttachLoop(): void {
  if (attachTimer !== null) return;
  attachTimer = window.setInterval(() => {
    if (!active) return;
    scheduleMount();
    observeSelectedCustomFeed();
    if (hasFeedLimitBanner() && isCreateChipSelected()) {
      void maybeHintCreateAtLimit();
    }
  }, 1500);
}

function stopAttachLoop(): void {
  if (attachTimer !== null) {
    window.clearInterval(attachTimer);
    attachTimer = null;
  }
}

function ensureObserver(): void {
  if (observer) return;
  observer = new MutationObserver(() => {
    if (!active) return;
    scheduleMount();
    if (hasFeedLimitBanner() && isCreateChipSelected()) {
      void maybeHintCreateAtLimit();
    }
  });
  const bar = getChipBar();
  observer.observe(bar ?? document.documentElement, { childList: true, subtree: true });
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
  if (mountRaf !== null) {
    window.cancelAnimationFrame(mountRaf);
    mountRaf = null;
  }
}

function onMessage(
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean {
  if (!message || typeof message !== 'object') return false;
  const msg = message as { type?: string; id?: string };
  if (msg.type === MSG_APPLY && typeof msg.id === 'string') {
    void applyCustomFeedById(msg.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (msg.type === MSG_SAVE_CURRENT) {
    void saveCurrentCustomFeed().then((entry) => sendResponse({ ok: Boolean(entry), entry }));
    return true;
  }
  return false;
}

export function configureCustomFeedLibrary(config: {
  enabled: boolean;
  chipsHidden: boolean;
}): void {
  chipsHidden = config.chipsHidden;
  ensureStyle();

  if (config.enabled) {
    if (!active) {
      active = true;
      document.addEventListener('click', onDocumentClickCapture, true);
      document.addEventListener('keydown', onCreateLimitKeyDown, true);
      chrome.runtime.onMessage.addListener(onMessage);
      void bootstrapLibrary();
      ensureObserver();
      ensureAttachLoop();
    } else {
      scheduleMount();
      void hydrateLibraryState().then(() => scheduleMount());
    }
  } else if (active) {
    active = false;
    pendingReplaceEntry = null;
    bridgeSyncRequested = false;
    document.removeEventListener('click', onDocumentClickCapture, true);
    document.removeEventListener('keydown', onCreateLimitKeyDown, true);
    chrome.runtime.onMessage.removeListener(onMessage);
    stopObserver();
    stopAttachLoop();
    clearLimitAffordances();
    limitHintShown = false;
    document.getElementById(CHIPS_HOST_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(TOAST_ID)?.remove();
    document.getElementById(FEED_BRIDGE_ID)?.remove();
  }
}
