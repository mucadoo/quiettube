/**
 * Local unlimited custom-feed prompt library. Applies into YouTube’s allowed
 * slots (create when under limit, else edit the oldest slot).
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

const PANEL_ID = 'quiettube-feed-library';
const STYLE_ID = 'quiettube-feed-library-style';
const TOAST_ID = 'quiettube-feed-library-toast';
const MSG_APPLY = 'quiettube.applyCustomFeed';
const MSG_SAVE_CURRENT = 'quiettube.saveCurrentCustomFeed';

let active = false;
let chipsHidden = false;
let panelOpen = false;
let applying = false;
let attachTimer: number | null = null;
let observer: MutationObserver | null = null;
let mountRaf: number | null = null;
let cachedEntries: CustomFeedEntry[] = [];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getChipBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>('ytd-feed-filter-chip-bar-renderer');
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
  if (!label) return true;
  if (label === 'All' || label === 'Custom feed') return true;
  return false;
}

function getAllChips(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      'ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer',
    ),
  ];
}

function getNamedCustomFeedChips(): HTMLElement[] {
  return getAllChips().filter((chip) => {
    const label = chipLabel(chip);
    if (isReservedChipLabel(label)) return false;
    if (isCreateCustomFeedChip(chip)) return false;
    return true;
  });
}

function findCreateChip(): HTMLElement | null {
  for (const chip of getAllChips()) {
    if (isCreateCustomFeedChip(chip)) return chip;
  }
  return null;
}

function findChipByName(name: string): HTMLElement | null {
  const needle = name.trim().toLowerCase();
  for (const chip of getNamedCustomFeedChips()) {
    if (chipLabel(chip).toLowerCase() === needle) return chip;
  }
  return null;
}

function isCreateAvailable(): boolean {
  const create = findCreateChip();
  if (!create) return false;
  if (create.hasAttribute('disabled') || create.getAttribute('aria-disabled') === 'true') {
    return false;
  }
  const btn = create.querySelector('button');
  if (btn?.disabled || btn?.getAttribute('aria-disabled') === 'true') return false;
  // YouTube may grey out / hide the create chip when at the slot limit.
  const style = window.getComputedStyle(create);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  return true;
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

function getFormFields(): {
  name: HTMLInputElement | HTMLTextAreaElement | null;
  prompt: HTMLInputElement | HTMLTextAreaElement | null;
} {
  const root = getForm() ?? getSelectedChipContent();
  if (!root) return { name: null, prompt: null };

  const fields = [
    ...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'textarea, input[type="text"], input:not([type]), input[type="search"]',
    ),
  ].filter((el) => {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type === 'hidden' || type === 'checkbox' || type === 'radio' || type === 'submit') {
      return false;
    }
    return true;
  });

  if (fields.length === 0) return { name: null, prompt: null };

  const textarea = fields.find((f) => f.tagName === 'TEXTAREA') ?? null;
  const inputs = fields.filter((f) => f.tagName === 'INPUT');

  // Typical layout: name input + prompt textarea (or two textareas).
  if (textarea && inputs.length >= 1) {
    return { name: inputs[0]!, prompt: textarea };
  }
  if (fields.length >= 2) {
    return { name: fields[0]!, prompt: fields[1]! };
  }
  return { name: fields[0]!, prompt: fields[0]! };
}

function readFormValues(): { name: string; prompt: string } | null {
  const { name, prompt } = getFormFields();
  if (!name && !prompt) return null;
  return {
    name: (name?.value ?? '').trim(),
    prompt: (prompt?.value ?? '').trim(),
  };
}

async function waitForForm(timeoutMs = 4000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { name, prompt } = getFormFields();
    if (name || prompt) return true;
    await sleep(100);
  }
  return false;
}

function findSubmitButton(): HTMLElement | null {
  const root = getForm() ?? getSelectedChipContent();
  if (!root) return null;
  const explicit = root.querySelector<HTMLElement>(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"], button[aria-label="Create feed"]',
  );
  if (explicit) return explicit;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button')];
  return (
    buttons.find((b) => /update|create|save|done/i.test(b.textContent || b.getAttribute('aria-label') || '')) ??
    null
  );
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
  window.setTimeout(() => {
    toast?.classList.remove('quiettube-feed-toast--show');
  }, 2800);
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
  return entry;
}

async function touchSlotOrder(name: string, previousName?: string): Promise<void> {
  let order = await loadCustomFeedSlotOrder();
  if (previousName && previousName !== name) {
    order = order.filter((n) => n !== previousName);
  }
  order = order.filter((n) => n !== name);
  order.push(name);
  // Drop names that no longer exist as chips (best-effort).
  const live = new Set(getNamedCustomFeedChips().map((c) => chipLabel(c)));
  order = order.filter((n) => live.has(n) || n === name);
  for (const chip of getNamedCustomFeedChips()) {
    const label = chipLabel(chip);
    if (!order.includes(label)) order.unshift(label);
  }
  await saveCustomFeedSlotOrder(order);
}

async function pickOldestSlotChip(): Promise<HTMLElement | null> {
  const chips = getNamedCustomFeedChips();
  if (chips.length === 0) return null;

  const order = await loadCustomFeedSlotOrder();
  for (const name of order) {
    const chip = findChipByName(name);
    if (chip) return chip;
  }
  // Fallback: first named chip (DOM order ≈ creation order).
  return chips[0] ?? null;
}

async function fillAndSubmit(name: string, prompt: string, previousChipName?: string): Promise<boolean> {
  const ready = await waitForForm();
  if (!ready) {
    showToast('Could not open YouTube’s custom feed form', true);
    return false;
  }

  const fields = getFormFields();
  if (!fields.name && !fields.prompt) {
    showToast('Could not find feed name/prompt fields', true);
    return false;
  }

  if (fields.name) setNativeValue(fields.name, name);
  if (fields.prompt) setNativeValue(fields.prompt, prompt);
  await sleep(80);

  const submit = findSubmitButton();
  if (!submit) {
    showToast('Could not find Create/Update button', true);
    return false;
  }

  submit.click();
  await upsertLibraryEntry(name, prompt);
  await touchSlotOrder(name, previousChipName);
  await sleep(350);
  return true;
}

export async function applyCustomFeed(entry: CustomFeedEntry): Promise<boolean> {
  if (applying) {
    showToast('Already applying a feed…');
    return false;
  }
  if (!getChipBar()) {
    showToast('Open YouTube Home to apply a custom feed', true);
    return false;
  }

  applying = true;
  setCustomFeedLibraryApplying(true);
  try {
    const createOk = isCreateAvailable();
    if (createOk) {
      const create = findCreateChip();
      create?.click();
      expandCustomFeedEditor();
      await sleep(200);
      const ok = await fillAndSubmit(entry.name, entry.prompt);
      if (ok) showToast(`Applied “${entry.name}”`);
      return ok;
    }

    const oldest = await pickOldestSlotChip();
    if (!oldest) {
      showToast('No custom feed slot available to replace', true);
      return false;
    }
    const previousName = chipLabel(oldest);
    oldest.click();
    expandCustomFeedEditor();
    await sleep(250);
    // Re-click selected chip to ensure editor opens if collapsed.
    if (!getFormFields().name && !getFormFields().prompt) {
      oldest.click();
      expandCustomFeedEditor();
      await sleep(250);
    }
    const ok = await fillAndSubmit(entry.name, entry.prompt, previousName);
    if (ok) {
      showToast(
        previousName === entry.name
          ? `Updated “${entry.name}”`
          : `Replaced “${previousName}” → “${entry.name}”`,
      );
    }
    return ok;
  } catch (err) {
    console.warn('[QuietTube] applyCustomFeed failed', err);
    showToast('Failed to apply custom feed', true);
    return false;
  } finally {
    applying = false;
    setCustomFeedLibraryApplying(false);
    void refreshPanelList();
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
    // Prefer open form; else select a named chip and expand.
    let values = readFormValues();
    if (!values?.name && !values?.prompt) {
      const named = getNamedCustomFeedChips().find(
        (c) =>
          c.hasAttribute('selected') || c.classList.contains('iron-selected'),
      ) ?? getNamedCustomFeedChips()[0];
      if (!named) {
        showToast('Select a custom feed chip first', true);
        return null;
      }
      named.click();
      expandCustomFeedEditor();
      await sleep(300);
      values = readFormValues();
    }

    if (!values || (!values.name && !values.prompt)) {
      showToast('Could not read the current feed prompt', true);
      return null;
    }
    if (!values.name) values.name = 'Untitled feed';
    const entry = await upsertLibraryEntry(values.name, values.prompt);
    await touchSlotOrder(values.name);
    showToast(`Saved “${entry.name}” to library`);
    void refreshPanelList();
    return entry;
  } finally {
    setCustomFeedLibraryApplying(false);
  }
}

function onDocumentClickCapture(e: MouseEvent): void {
  if (!active) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;

  const submit = target.closest(
    '.ytdFeedCustomizationFormViewModelSubmitButtonContainer button, button[aria-label="Update feed"], button[aria-label="Create feed"]',
  );
  if (!submit || applying) return;

  // Capture YouTube create/update into the local library.
  const values = readFormValues();
  if (!values || (!values.name && !values.prompt)) return;
  const name = values.name || 'Untitled feed';
  const prompt = values.prompt;
  void (async () => {
    await upsertLibraryEntry(name, prompt);
    await touchSlotOrder(name);
    void refreshPanelList();
  })();
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${PANEL_ID} {
  position: relative;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  font-family: "YouTube Sans", "Roboto", Arial, sans-serif;
  font-size: 13px;
  color: var(--yt-spec-text-primary, #0f0f0f);
}
#${PANEL_ID}.quiettube-feed-lib--floating {
  position: fixed;
  top: 64px;
  right: 16px;
  z-index: 2200;
  margin: 0;
  background: var(--yt-spec-raised-background, #fff);
  border: 1px solid var(--yt-spec-10-percent-layer, rgba(0,0,0,.1));
  border-radius: 12px;
  padding: 4px;
  box-shadow: 0 2px 8px rgba(0,0,0,.12);
}
#${PANEL_ID} .quiettube-feed-lib__toggle {
  appearance: none;
  border: 1px solid var(--yt-spec-10-percent-layer, rgba(0,0,0,.1));
  background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.05));
  color: inherit;
  border-radius: 18px;
  padding: 6px 12px;
  cursor: pointer;
  font: inherit;
  white-space: nowrap;
}
#${PANEL_ID} .quiettube-feed-lib__toggle:hover {
  background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.08));
}
#${PANEL_ID} .quiettube-feed-lib__menu {
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 260px;
  max-width: min(360px, 90vw);
  max-height: 320px;
  overflow: auto;
  background: var(--yt-spec-menu-background, var(--yt-spec-raised-background, #fff));
  border: 1px solid var(--yt-spec-10-percent-layer, rgba(0,0,0,.1));
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0,0,0,.18);
  padding: 8px;
}
#${PANEL_ID}.quiettube-feed-lib--open .quiettube-feed-lib__menu {
  display: block;
}
#${PANEL_ID}.quiettube-feed-lib--floating .quiettube-feed-lib__menu {
  left: auto;
  right: 0;
}
#${PANEL_ID} .quiettube-feed-lib__actions {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}
#${PANEL_ID} .quiettube-feed-lib__actions button {
  appearance: none;
  border: 0;
  border-radius: 16px;
  padding: 6px 10px;
  cursor: pointer;
  font: inherit;
  background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.05));
  color: inherit;
}
#${PANEL_ID} .quiettube-feed-lib__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
#${PANEL_ID} .quiettube-feed-lib__item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 4px;
  border-radius: 8px;
}
#${PANEL_ID} .quiettube-feed-lib__item:hover {
  background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.05));
}
#${PANEL_ID} .quiettube-feed-lib__meta {
  flex: 1;
  min-width: 0;
}
#${PANEL_ID} .quiettube-feed-lib__name {
  font-weight: 500;
  line-height: 1.3;
}
#${PANEL_ID} .quiettube-feed-lib__prompt {
  opacity: 0.7;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${PANEL_ID} .quiettube-feed-lib__apply {
  appearance: none;
  border: 0;
  border-radius: 14px;
  padding: 4px 10px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  background: var(--yt-spec-brand-button-background, #065fd4);
  color: var(--yt-spec-static-brand-white, #fff);
  flex-shrink: 0;
}
#${PANEL_ID} .quiettube-feed-lib__empty {
  opacity: 0.7;
  padding: 8px 4px;
  font-size: 12px;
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
`;
  (document.head ?? document.documentElement).appendChild(style);
}

function truncate(text: string, max = 72): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

async function refreshPanelList(): Promise<void> {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  cachedEntries = await loadCustomFeedLibrary();
  const list = panel.querySelector('.quiettube-feed-lib__list');
  if (!list) return;
  list.replaceChildren();

  if (cachedEntries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'quiettube-feed-lib__empty';
    empty.textContent = 'No saved feeds yet. Save the current one or add from the popup.';
    list.append(empty);
    return;
  }

  for (const entry of cachedEntries) {
    const row = document.createElement('div');
    row.className = 'quiettube-feed-lib__item';

    const meta = document.createElement('div');
    meta.className = 'quiettube-feed-lib__meta';

    const name = document.createElement('div');
    name.className = 'quiettube-feed-lib__name';
    name.textContent = entry.name;

    const prompt = document.createElement('div');
    prompt.className = 'quiettube-feed-lib__prompt';
    prompt.textContent = truncate(entry.prompt) || '(empty prompt)';
    prompt.title = entry.prompt;

    meta.append(name, prompt);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'quiettube-feed-lib__apply';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      void applyCustomFeed(entry);
    });

    row.append(meta, applyBtn);
    list.append(row);
  }
}

function buildPanel(): HTMLElement {
  const root = document.createElement('div');
  root.id = PANEL_ID;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'quiettube-feed-lib__toggle';
  toggle.textContent = 'Feed library';
  toggle.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    panelOpen = !panelOpen;
    root.classList.toggle('quiettube-feed-lib--open', panelOpen);
    if (panelOpen) void refreshPanelList();
  });

  const menu = document.createElement('div');
  menu.className = 'quiettube-feed-lib__menu';

  const actions = document.createElement('div');
  actions.className = 'quiettube-feed-lib__actions';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save current';
  saveBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    void saveCurrentCustomFeed();
  });

  actions.append(saveBtn);

  const list = document.createElement('div');
  list.className = 'quiettube-feed-lib__list';

  menu.append(actions, list);
  root.append(toggle, menu);
  return root;
}

function mountPanel(): void {
  ensureStyle();
  let panel = document.getElementById(PANEL_ID) as HTMLElement | null;
  if (!panel) panel = buildPanel();

  panel.classList.toggle('quiettube-feed-lib--open', panelOpen);

  if (chipsHidden) {
    panel.classList.add('quiettube-feed-lib--floating');
    if (panel.parentElement !== document.documentElement && panel.parentElement !== document.body) {
      (document.body ?? document.documentElement).appendChild(panel);
    } else if (!panel.isConnected) {
      (document.body ?? document.documentElement).appendChild(panel);
    }
    return;
  }

  panel.classList.remove('quiettube-feed-lib--floating');
  const bar = getChipBar();
  const chipsWrapper =
    bar?.querySelector<HTMLElement>('#chips-wrapper') ??
    bar?.querySelector<HTMLElement>('#chips-content') ??
    bar;
  if (!chipsWrapper) {
    // Chip bar not ready — float until it appears.
    panel.classList.add('quiettube-feed-lib--floating');
    if (!panel.isConnected) {
      (document.body ?? document.documentElement).appendChild(panel);
    }
    return;
  }

  if (panel.parentElement !== chipsWrapper) {
    chipsWrapper.appendChild(panel);
  }
}

function ensureMounted(): void {
  if (!active) return;
  mountPanel();
}

function ensureAttachLoop(): void {
  if (attachTimer !== null) return;
  attachTimer = window.setInterval(() => {
    if (!active) return;
    ensureMounted();
  }, 1200);
}

function stopAttachLoop(): void {
  if (attachTimer !== null) {
    window.clearInterval(attachTimer);
    attachTimer = null;
  }
}

function scheduleMount(): void {
  if (!active || mountRaf !== null) return;
  mountRaf = window.requestAnimationFrame(() => {
    mountRaf = null;
    ensureMounted();
  });
}

function ensureObserver(): void {
  if (observer) return;
  observer = new MutationObserver(() => {
    if (!active) return;
    scheduleMount();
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

function onOutsideClick(e: MouseEvent): void {
  if (!panelOpen) return;
  const panel = document.getElementById(PANEL_ID);
  const target = e.target as Node | null;
  if (panel && target && panel.contains(target)) return;
  panelOpen = false;
  panel?.classList.remove('quiettube-feed-lib--open');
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
      document.addEventListener('click', onOutsideClick, false);
      chrome.runtime.onMessage.addListener(onMessage);
      ensureObserver();
      ensureAttachLoop();
      void loadCustomFeedLibrary().then((entries) => {
        cachedEntries = entries;
      });
    }
    ensureMounted();
  } else if (active) {
    active = false;
    panelOpen = false;
    document.removeEventListener('click', onDocumentClickCapture, true);
    document.removeEventListener('click', onOutsideClick, false);
    chrome.runtime.onMessage.removeListener(onMessage);
    stopObserver();
    stopAttachLoop();
    document.getElementById(PANEL_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(TOAST_ID)?.remove();
  }
}
