import {
  CUSTOM_FEED_LIBRARY_KEY,
  DEFAULT_SETTINGS,
  FEATURE_KEYS,
  FEATURES,
  loadCustomFeedLibrary,
  newCustomFeedId,
  saveCustomFeedLibrary,
  SHORTCUT_ACTIONS,
  SHORTCUT_ACTION_KEYS,
  TIME_LIMIT_MINUTE_OPTIONS,
  TIME_USAGE_KEY,
  clampTimeLimitMinutes,
  formatShortcutLabel,
  loadSettings,
  serializeShortcut,
  type Category,
  type CustomFeedEntry,
  type PopupSize,
  type Settings,
  type ShortcutAction,
  type ShortcutSettingsKey,
  type TimeLimitState,
  type UiTheme,
} from './shared';
import {
  UI_LOCALES,
  isUiLocale,
  localeNativeName,
  setActiveLocale,
  t,
  type UiLocale,
} from './i18n';
import { createYtSelect, type YtSelectHandle } from './ytSelect';

type Mode = 'features' | 'time' | 'shortcuts' | 'settings';

const UI_THEMES: UiTheme[] = ['system', 'light', 'dark'];
const POPUP_SIZES: PopupSize[] = ['compact', 'comfortable', 'roomy'];

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let mode: Mode = 'features';
let previousMode: Exclude<Mode, 'settings'> = 'features';
let activeCategory: 'all' | Category = 'all';
let searchQuery = '';
let listeningFor: ShortcutAction | null = null;
let feedLibrary: CustomFeedEntry[] = [];
let feedLibraryEditingId: string | null = null;
let feedLibraryAdding = false;
let feedLibraryStatus = '';
let timeState: TimeLimitState | null = null;
let timeStatusTimer: number | null = null;
let timeLimitCustomOpen = false;
let timeLimitCustomFocus = false;

const listEl = document.getElementById('list') as HTMLElement;
const tabsEl = document.getElementById('tabs') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const masterToggleEl = document.getElementById('master-toggle') as HTMLInputElement;
const masterToggleLabelEl = document.getElementById('master-toggle-label') as HTMLElement;
const resetBtnEl = document.getElementById('reset-btn') as HTMLButtonElement;
const settingsBtnEl = document.getElementById('settings-btn') as HTMLButtonElement;
const defaultSpeedHost = document.getElementById('default-speed') as HTMLElement;
const defaultSpeedLabelEl = document.getElementById('default-speed-label') as HTMLElement;
const featuresToolbarEl = document.getElementById('features-toolbar') as HTMLElement;
const shortcutsPrefsEl = document.getElementById('shortcuts-prefs') as HTMLElement;
const settingsPrefsEl = document.getElementById('settings-prefs') as HTMLElement;
const shortcutsHintEl = document.getElementById('shortcuts-hint') as HTMLElement;
const modeBarEl = document.getElementById('mode-bar') as HTMLElement;
const languageLabelEl = document.getElementById('language-label') as HTMLElement;
const uiLanguageHost = document.getElementById('ui-language') as HTMLElement;
const themeLabelEl = document.getElementById('theme-label') as HTMLElement;
const uiThemeHost = document.getElementById('ui-theme') as HTMLElement;
const popupSizeLabelEl = document.getElementById('popup-size-label') as HTMLElement;
const popupSizeHost = document.getElementById('popup-size') as HTMLElement;

let languageSelect: YtSelectHandle;
let themeSelect: YtSelectHandle;
let sizeSelect: YtSelectHandle;
let speedSelect: YtSelectHandle;

function isUiTheme(value: string): value is UiTheme {
  return (UI_THEMES as string[]).includes(value);
}

function isPopupSize(value: string): value is PopupSize {
  return (POPUP_SIZES as string[]).includes(value);
}

function applyChromeAppearance(): void {
  const theme = isUiTheme(currentSettings.uiTheme) ? currentSettings.uiTheme : 'system';
  const size = isPopupSize(currentSettings.popupSize) ? currentSettings.popupSize : 'compact';
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.size = size;
}

function categoryLabel(id: 'all' | Category): string {
  if (id === 'all') return t('tabAll');
  if (id === 'feed') return t('categoryFeed');
  if (id === 'watch') return t('categoryWatch');
  if (id === 'nav') return t('categoryNav');
  return t('categoryVisual');
}

function speedOptions() {
  return [
    { value: '0', label: t('rememberLast') },
    { value: '0.5', label: '0.5x' },
    { value: '0.75', label: '0.75x' },
    { value: '1', label: t('normalSpeed') },
    { value: '1.25', label: '1.25x' },
    { value: '1.5', label: '1.5x' },
    { value: '1.75', label: '1.75x' },
    { value: '2', label: '2x' },
    { value: '2.5', label: '2.5x' },
    { value: '3', label: '3x' },
    { value: '3.5', label: '3.5x' },
    { value: '4', label: '4x' },
  ];
}

function syncSelectOptions(): void {
  languageSelect.setOptions(
    UI_LOCALES.map((locale) => ({ value: locale, label: localeNativeName(locale) })),
  );
  languageSelect.setValue(
    isUiLocale(currentSettings.uiLanguage) ? currentSettings.uiLanguage : 'en',
  );

  themeSelect.setOptions([
    { value: 'system', label: t('themeSystem') },
    { value: 'light', label: t('themeLight') },
    { value: 'dark', label: t('themeDark') },
  ]);
  themeSelect.setValue(isUiTheme(currentSettings.uiTheme) ? currentSettings.uiTheme : 'system');

  sizeSelect.setOptions([
    { value: 'compact', label: t('popupSizeCompact') },
    { value: 'comfortable', label: t('popupSizeComfortable') },
    { value: 'roomy', label: t('popupSizeRoomy') },
  ]);
  sizeSelect.setValue(isPopupSize(currentSettings.popupSize) ? currentSettings.popupSize : 'compact');

  speedSelect.setOptions(speedOptions());
  speedSelect.setValue(String(currentSettings.defaultSpeed));
}

function applyStaticI18n(): void {
  document.documentElement.lang = currentSettings.uiLanguage.replace('_', '-') || 'en';
  resetBtnEl.textContent = t('reset');
  masterToggleLabelEl.title = t('masterToggleTitle');
  settingsBtnEl.title = t('settingsBtnTitle');
  settingsBtnEl.setAttribute('aria-label', t('settingsBtnTitle'));
  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    const modeName = btn.dataset.mode;
    const key =
      modeName === 'shortcuts' ? 'modeShortcuts' : modeName === 'time' ? 'modeTime' : 'modeFeatures';
    btn.textContent = t(key);
  });
  searchEl.placeholder = t('searchPlaceholder');
  shortcutsHintEl.textContent = t('shortcutsHint');
  defaultSpeedLabelEl.textContent = t('defaultSpeed');
  languageLabelEl.textContent = t('languageLabel');
  themeLabelEl.textContent = t('themeLabel');
  popupSizeLabelEl.textContent = t('popupSizeLabel');
  syncSelectOptions();
}

function syncChrome(): void {
  applyChromeAppearance();
  masterToggleEl.checked = currentSettings.enabled;
  listEl.classList.toggle(
    'paused',
    !currentSettings.enabled && (mode === 'features' || mode === 'time'),
  );

  const inSettings = mode === 'settings';
  settingsBtnEl.classList.toggle('active', inSettings);
  modeBarEl.classList.toggle('hidden', inSettings);

  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', !inSettings && btn.dataset.mode === mode);
  });

  featuresToolbarEl.classList.toggle('hidden', mode !== 'features');
  shortcutsPrefsEl.classList.toggle('hidden', mode !== 'shortcuts');
  shortcutsHintEl.classList.toggle('hidden', mode !== 'shortcuts');
  settingsPrefsEl.classList.toggle('hidden', mode !== 'settings');
  listEl.classList.toggle('hidden', mode === 'settings');
}

function stopListening(): void {
  listeningFor = null;
  render();
}

function startListening(action: ShortcutAction): void {
  listeningFor = action;
  render();
}

function renderTabs(): void {
  tabsEl.innerHTML = '';
  const tabs: Array<'all' | Category> = ['all', 'feed', 'watch', 'nav', 'visual'];

  for (const id of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab${activeCategory === id ? ' active' : ''}`;
    btn.textContent = categoryLabel(id);
    btn.addEventListener('click', () => {
      activeCategory = id;
      render();
    });
    tabsEl.append(btn);
  }
}

function appendFeatureToggle(key: (typeof FEATURE_KEYS)[number]): void {
  const row = document.createElement('label');
  row.className = 'row';

  const text = document.createElement('div');
  text.className = 'row-text';

  const label = document.createElement('span');
  label.className = 'row-label';
  label.textContent = t(`feature_${key}_label`);

  const desc = document.createElement('span');
  desc.className = 'row-desc';
  desc.textContent = t(`feature_${key}_description`);

  text.append(label, desc);

  const sw = document.createElement('span');
  sw.className = 'switch';

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = currentSettings[key];
  input.addEventListener('change', () => {
    currentSettings[key] = input.checked;
    void chrome.storage.sync.set({ [key]: input.checked });
    if (key === 'customFeedLibrary') render();
  });

  const track = document.createElement('span');
  track.className = 'track';

  sw.append(input, track);
  row.append(text, sw);
  listEl.append(row);
}

function appendItemsPerRowRow(): void {
  const row = document.createElement('div');
  row.className = 'row';
  row.style.cursor = 'default';

  const text = document.createElement('div');
  text.className = 'row-text';

  const label = document.createElement('span');
  label.className = 'row-label';
  label.textContent = t('itemsPerRowLabel');

  const desc = document.createElement('span');
  desc.className = 'row-desc';
  desc.textContent = t('itemsPerRowDesc');

  text.append(label, desc);

  const options = [
    [0, t('itemsPerRowDefault')],
    [1, '1'],
    [2, '2'],
    [3, '3'],
    [4, '4'],
    [5, '5'],
    [6, '6'],
    [7, '7'],
    [8, '8'],
  ] as const;

  const select = createYtSelect({
    value: String(currentSettings.itemsPerRow),
    options: options.map(([value, label]) => ({ value: String(value), label })),
    onChange: (next) => {
      currentSettings.itemsPerRow = Number(next);
      void chrome.storage.sync.set({ itemsPerRow: currentSettings.itemsPerRow });
    },
  });

  row.append(text, select.root);
  listEl.append(row);
}

function shouldShowItemsPerRow(query: string): boolean {
  if (activeCategory !== 'all' && activeCategory !== 'feed') return false;
  if (!query) return true;
  const haystack = `${t('itemsPerRowLabel')} ${t('itemsPerRowDesc')}`.toLowerCase();
  return haystack.includes(query) || 'items per row'.includes(query) || 'grid'.includes(query);
}

function shouldShowFeedLibrary(query: string): boolean {
  if (!currentSettings.customFeedLibrary) return false;
  if (activeCategory !== 'all' && activeCategory !== 'feed') return false;
  if (!query) return true;
  const haystack = `${t('feedLibraryTitle')} ${t('feature_customFeedLibrary_label')}`.toLowerCase();
  return haystack.includes(query) || 'custom feed'.includes(query) || 'library'.includes(query);
}

function truncatePrompt(text: string, max = 80): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1)}…`;
}

async function persistFeedLibrary(next: CustomFeedEntry[]): Promise<void> {
  feedLibrary = next;
  await saveCustomFeedLibrary(next);
}

async function applyFeedOnYoutube(id: string): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['*://*.youtube.com/*', '*://youtube.com/*'] });
  const active = tabs.find((tab) => tab.active && tab.id != null) ?? tabs.find((tab) => tab.id != null);
  if (!active?.id) {
    feedLibraryStatus = t('feedLibraryApplyNeedYoutube');
    render();
    return;
  }
  feedLibraryStatus = t('feedLibraryApplySent');
  render();
  try {
    await chrome.tabs.sendMessage(active.id, { type: 'quiettube.applyCustomFeed', id });
  } catch {
    feedLibraryStatus = t('feedLibraryApplyNeedYoutube');
    render();
  }
}

function appendFeedLibraryEditor(
  host: HTMLElement,
  initial: { name: string; prompt: string },
  onSave: (name: string, prompt: string) => void,
  onCancel: () => void,
): void {
  const form = document.createElement('div');
  form.className = 'feed-library__form';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = t('feedLibraryNamePlaceholder');
  nameInput.value = initial.name;

  const promptInput = document.createElement('textarea');
  promptInput.placeholder = t('feedLibraryPromptPlaceholder');
  promptInput.value = initial.prompt;

  const actions = document.createElement('div');
  actions.className = 'feed-library__actions';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'feed-library__btn feed-library__btn--primary';
  saveBtn.textContent = t('feedLibrarySave');
  saveBtn.addEventListener('click', () => {
    const name = nameInput.value.trim() || 'Untitled feed';
    const prompt = promptInput.value.trim();
    onSave(name, prompt);
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'feed-library__btn';
  cancelBtn.textContent = t('feedLibraryCancel');
  cancelBtn.addEventListener('click', onCancel);

  actions.append(saveBtn, cancelBtn);
  form.append(nameInput, promptInput, actions);
  host.append(form);
}

function appendFeedLibrarySection(): void {
  const section = document.createElement('div');
  section.className = 'feed-library';

  const header = document.createElement('div');
  header.className = 'feed-library__header';

  const title = document.createElement('div');
  title.className = 'feed-library__title';
  title.textContent = t('feedLibraryTitle');

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'feed-library__btn feed-library__btn--primary';
  addBtn.textContent = t('feedLibraryAdd');
  addBtn.addEventListener('click', () => {
    feedLibraryAdding = true;
    feedLibraryEditingId = null;
    feedLibraryStatus = '';
    render();
  });

  header.append(title, addBtn);
  section.append(header);

  if (feedLibraryStatus) {
    const status = document.createElement('div');
    status.className = 'feed-library__status';
    status.textContent = feedLibraryStatus;
    section.append(status);
  }

  if (feedLibraryAdding) {
    appendFeedLibraryEditor(
      section,
      { name: '', prompt: '' },
      (name, prompt) => {
        const entry: CustomFeedEntry = {
          id: newCustomFeedId(),
          name,
          prompt,
          updatedAt: Date.now(),
        };
        feedLibraryAdding = false;
        void persistFeedLibrary([entry, ...feedLibrary]).then(render);
      },
      () => {
        feedLibraryAdding = false;
        render();
      },
    );
  }

  if (feedLibrary.length === 0 && !feedLibraryAdding) {
    const empty = document.createElement('div');
    empty.className = 'feed-library__empty';
    empty.textContent = t('feedLibraryEmpty');
    section.append(empty);
  }

  for (const entry of feedLibrary) {
    const item = document.createElement('div');
    item.className = 'feed-library__item';

    if (feedLibraryEditingId === entry.id) {
      appendFeedLibraryEditor(
        item,
        { name: entry.name, prompt: entry.prompt },
        (name, prompt) => {
          feedLibraryEditingId = null;
          const next = feedLibrary.map((e) =>
            e.id === entry.id ? { ...e, name, prompt, updatedAt: Date.now() } : e,
          );
          void persistFeedLibrary(next).then(render);
        },
        () => {
          feedLibraryEditingId = null;
          render();
        },
      );
      section.append(item);
      continue;
    }

    const name = document.createElement('div');
    name.className = 'feed-library__name';
    name.textContent = entry.name;

    const prompt = document.createElement('div');
    prompt.className = 'feed-library__prompt';
    prompt.textContent = truncatePrompt(entry.prompt) || '—';
    prompt.title = entry.prompt;

    const actions = document.createElement('div');
    actions.className = 'feed-library__actions';

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'feed-library__btn feed-library__btn--primary';
    applyBtn.textContent = t('feedLibraryApply');
    applyBtn.addEventListener('click', () => {
      void applyFeedOnYoutube(entry.id);
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'feed-library__btn';
    editBtn.textContent = t('feedLibraryEdit');
    editBtn.addEventListener('click', () => {
      feedLibraryEditingId = entry.id;
      feedLibraryAdding = false;
      feedLibraryStatus = '';
      render();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'feed-library__btn feed-library__btn--danger';
    deleteBtn.textContent = t('feedLibraryDelete');
    deleteBtn.addEventListener('click', () => {
      void persistFeedLibrary(feedLibrary.filter((e) => e.id !== entry.id)).then(render);
    });

    actions.append(applyBtn, editBtn, deleteBtn);
    item.append(name, prompt, actions);
    section.append(item);
  }

  listEl.append(section);
}

function renderFeatures(): void {
  const query = searchQuery.trim().toLowerCase();
  const matching = FEATURE_KEYS.filter((key) => {
    const meta = FEATURES[key];
    if (activeCategory !== 'all' && meta.category !== activeCategory) return false;
    if (!query) return true;
    const label = t(`feature_${key}_label`).toLowerCase();
    const description = t(`feature_${key}_description`).toLowerCase();
    return label.includes(query) || description.includes(query);
  });

  const showItemsPerRow = shouldShowItemsPerRow(query);
  const showFeedLibrary = shouldShowFeedLibrary(query);

  if (matching.length === 0 && !showItemsPerRow && !showFeedLibrary) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = t('noMatchingOptions');
    listEl.append(empty);
    return;
  }

  let insertedItemsPerRow = false;
  for (const key of matching) {
    if (
      showItemsPerRow &&
      !insertedItemsPerRow &&
      (activeCategory === 'feed' || FEATURES[key].category === 'feed')
    ) {
      appendItemsPerRowRow();
      insertedItemsPerRow = true;
    }
    appendFeatureToggle(key);
  }

  if (showItemsPerRow && !insertedItemsPerRow) {
    appendItemsPerRowRow();
  }

  if (showFeedLibrary) {
    appendFeedLibrarySection();
  }
}

function renderShortcuts(): void {
  for (const action of SHORTCUT_ACTION_KEYS) {
    const meta = SHORTCUT_ACTIONS[action];
    const settingsKey = meta.settingsKey as ShortcutSettingsKey;
    const chord = currentSettings[settingsKey];

    const row = document.createElement('div');
    row.className = 'row';
    row.style.cursor = 'default';

    const text = document.createElement('div');
    text.className = 'row-text';

    const label = document.createElement('span');
    label.className = 'row-label';
    label.textContent = t(`shortcut_${action}_label`);

    const desc = document.createElement('span');
    desc.className = 'row-desc';
    desc.textContent = t(`shortcut_${action}_description`);

    text.append(label, desc);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shortcut-btn${listeningFor === action ? ' listening' : ''}`;
    btn.textContent = listeningFor === action ? t('pressAKey') : formatShortcutLabel(chord);
    btn.title = t('shortcutBtnTitle');
    btn.addEventListener('click', () => startListening(action));

    row.append(text, btn);
    listEl.append(row);
  }
}

function formatTimeMs(ms: number, mode: 'used' | 'remaining' = 'used'): string {
  const safeMs = Math.max(0, ms);
  if (mode === 'remaining' && safeMs > 0 && safeMs < 60_000) {
    return t('timeSeconds', { n: Math.max(1, Math.ceil(safeMs / 1000)) });
  }
  const totalMinutes =
    mode === 'remaining' ? Math.ceil(safeMs / 60_000) : Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return t('timeMinutes', { n: minutes });
  return t('timeHoursMinutes', { h: hours, m: minutes });
}

async function refreshTimeState(): Promise<void> {
  try {
    timeState = (await chrome.runtime.sendMessage({ type: 'quiettube.timeStatus' })) as TimeLimitState;
  } catch {
    timeState = null;
  }
}

function fillTimeStatus(status: HTMLElement): void {
  status.replaceChildren();
  const heading = document.createElement('strong');
  const minutes = clampTimeLimitMinutes(currentSettings.timeLimitMinutes);
  if (!currentSettings.enabled || !currentSettings.timeLimit) {
    heading.textContent = t('timeLimitOff');
    status.append(heading);
  } else if (timeState?.blocked || (timeState?.enabled && timeState.remainingMs <= 0)) {
    heading.textContent = t('timeLimitReachedTitle');
    const detail = document.createElement('div');
    detail.textContent = t('timeUsedTodayValue', {
      used: formatTimeMs(timeState.usedMs),
      limit: formatTimeMs(timeState.limitMinutes * 60_000),
    });
    status.append(heading, detail);
  } else {
    heading.textContent = t('timeRemainingValue', {
      remaining: formatTimeMs(timeState?.remainingMs ?? minutes * 60_000, 'remaining'),
    });
    const detail = document.createElement('div');
    detail.textContent = t('timeUsedTodayValue', {
      used: formatTimeMs(timeState?.usedMs ?? 0),
      limit: formatTimeMs(minutes * 60_000),
    });
    status.append(heading, detail);
  }
  const hint = document.createElement('div');
  hint.textContent = t(currentSettings.timeLimitWatchOnly ? 'timeLimitWatchOnlyHint' : 'timeLimitHint');
  status.append(hint);
}

function startTimeStatusTimer(): void {
  if (timeStatusTimer != null) return;
  timeStatusTimer = window.setInterval(() => {
    if (mode !== 'time') return;
    void refreshTimeState().then(() => {
      if (mode !== 'time') return;
      const status = listEl.querySelector('.time-status');
      if (status instanceof HTMLElement) fillTimeStatus(status);
    });
  }, 1000);
}

function stopTimeStatusTimer(): void {
  if (timeStatusTimer == null) return;
  window.clearInterval(timeStatusTimer);
  timeStatusTimer = null;
}

function renderTime(): void {
  const toggleRow = document.createElement('label');
  toggleRow.className = 'row';

  const toggleText = document.createElement('div');
  toggleText.className = 'row-text';
  const toggleLabel = document.createElement('span');
  toggleLabel.className = 'row-label';
  toggleLabel.textContent = t('timeLimitLabel');
  const toggleDesc = document.createElement('span');
  toggleDesc.className = 'row-desc';
  toggleDesc.textContent = t('timeLimitDesc');
  toggleText.append(toggleLabel, toggleDesc);

  const sw = document.createElement('span');
  sw.className = 'switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = currentSettings.timeLimit;
  input.addEventListener('change', () => {
    currentSettings.timeLimit = input.checked;
    void chrome.storage.sync.set({ timeLimit: input.checked });
    render();
  });
  const track = document.createElement('span');
  track.className = 'track';
  sw.append(input, track);
  toggleRow.append(toggleText, sw);
  listEl.append(toggleRow);

  const limitRow = document.createElement('div');
  limitRow.className = 'row';
  limitRow.style.cursor = 'default';
  const limitText = document.createElement('div');
  limitText.className = 'row-text';
  const limitLabel = document.createElement('span');
  limitLabel.className = 'row-label';
  limitLabel.textContent = t('timeLimitMinutes');
  const limitDesc = document.createElement('span');
  limitDesc.className = 'row-desc';
  limitDesc.textContent = t('timeLimitMinutesDesc');
  limitText.append(limitLabel, limitDesc);

  const minutes = clampTimeLimitMinutes(currentSettings.timeLimitMinutes);
  const preset = TIME_LIMIT_MINUTE_OPTIONS.includes(minutes as (typeof TIME_LIMIT_MINUTE_OPTIONS)[number]);
  const showCustom = timeLimitCustomOpen || !preset;
  const options = TIME_LIMIT_MINUTE_OPTIONS.map((value) => ({
    value: String(value),
    label: t('timeMinutes', { n: value }),
  }));
  if (!preset) {
    options.unshift({ value: String(minutes), label: t('timeMinutes', { n: minutes }) });
  }
  options.push({ value: 'custom', label: t('timeLimitCustom') });
  const select = createYtSelect({
    value: showCustom && timeLimitCustomOpen && preset ? 'custom' : String(minutes),
    options,
    onChange: (next) => {
      if (next === 'custom') {
        timeLimitCustomOpen = true;
        timeLimitCustomFocus = true;
        render();
        return;
      }
      timeLimitCustomOpen = false;
      timeLimitCustomFocus = false;
      currentSettings.timeLimitMinutes = clampTimeLimitMinutes(Number(next));
      void chrome.storage.sync.set({ timeLimitMinutes: currentSettings.timeLimitMinutes });
      void refreshTimeState().then(render);
    },
  });
  limitRow.append(limitText, select.root);
  listEl.append(limitRow);

  if (showCustom) {
    const customRow = document.createElement('div');
    customRow.className = 'row';
    customRow.style.cursor = 'default';
    const customText = document.createElement('div');
    customText.className = 'row-text';
    const customLabel = document.createElement('span');
    customLabel.className = 'row-label';
    customLabel.textContent = t('timeLimitCustomLabel');
    const customDesc = document.createElement('span');
    customDesc.className = 'row-desc';
    customDesc.textContent = t('timeLimitCustomDesc');
    customText.append(customLabel, customDesc);

    const customField = document.createElement('label');
    customField.className = 'time-custom';
    const customInput = document.createElement('input');
    customInput.type = 'number';
    customInput.className = 'time-custom-input';
    customInput.min = '1';
    customInput.max = String(24 * 60);
    customInput.step = '1';
    customInput.inputMode = 'numeric';
    customInput.value = String(minutes);
    customInput.setAttribute('aria-label', t('timeLimitCustomAria'));
    const customUnit = document.createElement('span');
    customUnit.className = 'time-custom-unit';
    customUnit.textContent = t('timeLimitCustomUnit');

    const commitCustom = (): void => {
      const parsed = Number(customInput.value);
      if (customInput.value.trim() === '' || !Number.isFinite(parsed)) {
        customInput.value = String(clampTimeLimitMinutes(currentSettings.timeLimitMinutes));
        return;
      }
      const next = clampTimeLimitMinutes(parsed);
      customInput.value = String(next);
      timeLimitCustomOpen = !TIME_LIMIT_MINUTE_OPTIONS.includes(
        next as (typeof TIME_LIMIT_MINUTE_OPTIONS)[number],
      );
      timeLimitCustomFocus = false;
      if (next === currentSettings.timeLimitMinutes) {
        if (!timeLimitCustomOpen) render();
        return;
      }
      currentSettings.timeLimitMinutes = next;
      void chrome.storage.sync.set({ timeLimitMinutes: next });
      void refreshTimeState().then(render);
    };
    customInput.addEventListener('change', commitCustom);
    customInput.addEventListener('blur', commitCustom);
    customInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        customInput.blur();
      }
    });
    customField.append(customInput, customUnit);
    customRow.append(customText, customField);
    listEl.append(customRow);
    if (timeLimitCustomFocus) {
      timeLimitCustomFocus = false;
      queueMicrotask(() => {
        customInput.focus();
        customInput.select();
      });
    }
  }

  const watchRow = document.createElement('label');
  watchRow.className = 'row';
  const watchText = document.createElement('div');
  watchText.className = 'row-text';
  const watchLabel = document.createElement('span');
  watchLabel.className = 'row-label';
  watchLabel.textContent = t('timeLimitWatchOnlyLabel');
  const watchDesc = document.createElement('span');
  watchDesc.className = 'row-desc';
  watchDesc.textContent = t('timeLimitWatchOnlyDesc');
  watchText.append(watchLabel, watchDesc);
  const watchSwitch = document.createElement('span');
  watchSwitch.className = 'switch';
  const watchInput = document.createElement('input');
  watchInput.type = 'checkbox';
  watchInput.checked = currentSettings.timeLimitWatchOnly;
  watchInput.addEventListener('change', () => {
    currentSettings.timeLimitWatchOnly = watchInput.checked;
    void chrome.storage.sync.set({ timeLimitWatchOnly: watchInput.checked });
    render();
  });
  const watchTrack = document.createElement('span');
  watchTrack.className = 'track';
  watchSwitch.append(watchInput, watchTrack);
  watchRow.append(watchText, watchSwitch);
  listEl.append(watchRow);

  const status = document.createElement('div');
  status.className = 'time-status';
  fillTimeStatus(status);
  listEl.append(status);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'text-btn time-reset';
  reset.textContent = t('timeResetToday');
  reset.addEventListener('click', () => {
    void chrome.runtime.sendMessage({ type: 'quiettube.timeResetToday' }).then((state) => {
      timeState = state as TimeLimitState;
      render();
    });
  });
  listEl.append(reset);
}

function render(): void {
  applyStaticI18n();
  syncChrome();
  listEl.innerHTML = '';

  if (mode === 'features') {
    stopTimeStatusTimer();
    renderTabs();
    renderFeatures();
  } else if (mode === 'shortcuts') {
    stopTimeStatusTimer();
    renderShortcuts();
  } else if (mode === 'time') {
    startTimeStatusTimer();
    renderTime();
  } else {
    stopTimeStatusTimer();
  }
}

function mountSelects(): void {
  languageSelect = createYtSelect({
    value: 'en',
    options: UI_LOCALES.map((locale) => ({ value: locale, label: localeNativeName(locale) })),
    onChange: (next) => {
      if (!isUiLocale(next)) return;
      currentSettings.uiLanguage = next;
      setActiveLocale(next);
      void chrome.storage.sync.set({ uiLanguage: next });
      render();
    },
  });
  uiLanguageHost.replaceChildren(languageSelect.root);

  themeSelect = createYtSelect({
    value: 'system',
    options: [
      { value: 'system', label: t('themeSystem') },
      { value: 'light', label: t('themeLight') },
      { value: 'dark', label: t('themeDark') },
    ],
    onChange: (next) => {
      if (!isUiTheme(next)) return;
      currentSettings.uiTheme = next;
      void chrome.storage.sync.set({ uiTheme: next });
      render();
    },
  });
  uiThemeHost.replaceChildren(themeSelect.root);

  sizeSelect = createYtSelect({
    value: 'compact',
    options: [
      { value: 'compact', label: t('popupSizeCompact') },
      { value: 'comfortable', label: t('popupSizeComfortable') },
      { value: 'roomy', label: t('popupSizeRoomy') },
    ],
    onChange: (next) => {
      if (!isPopupSize(next)) return;
      currentSettings.popupSize = next;
      void chrome.storage.sync.set({ popupSize: next });
      render();
    },
  });
  popupSizeHost.replaceChildren(sizeSelect.root);

  speedSelect = createYtSelect({
    value: '0',
    options: speedOptions(),
    onChange: (next) => {
      currentSettings.defaultSpeed = Number(next);
      void chrome.storage.sync.set({ defaultSpeed: currentSettings.defaultSpeed });
    },
  });
  defaultSpeedHost.replaceChildren(speedSelect.root);
}

async function init(): Promise<void> {
  currentSettings = await loadSettings();
  feedLibrary = await loadCustomFeedLibrary();
  await refreshTimeState();
  applyChromeAppearance();
  mountSelects();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[CUSTOM_FEED_LIBRARY_KEY]) {
      void loadCustomFeedLibrary().then((entries) => {
        feedLibrary = entries;
        if (mode === 'features') render();
      });
    }
    if (area === 'local' && changes[TIME_USAGE_KEY] && mode === 'time') {
      void refreshTimeState().then(() => {
        const status = listEl.querySelector('.time-status');
        if (status instanceof HTMLElement) fillTimeStatus(status);
      });
    }
    if (area === 'sync') {
      void loadSettings().then((settings) => {
        currentSettings = settings;
        const editingCustom =
          mode === 'time' &&
          document.activeElement instanceof HTMLInputElement &&
          document.activeElement.classList.contains('time-custom-input');
        if (editingCustom) return;
        if (mode === 'features' || mode === 'time') render();
      });
    }
  });

  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = (btn.dataset.mode as Exclude<Mode, 'settings'>) ?? 'features';
      mode = next;
      previousMode = next;
      listeningFor = null;
      if (mode === 'time') void refreshTimeState().then(render);
      else render();
    });
  });

  settingsBtnEl.addEventListener('click', () => {
    if (mode === 'settings') {
      mode = previousMode;
    } else {
      if (mode === 'features' || mode === 'shortcuts' || mode === 'time') previousMode = mode;
      listeningFor = null;
      mode = 'settings';
    }
    render();
  });

  masterToggleEl.addEventListener('change', () => {
    currentSettings.enabled = masterToggleEl.checked;
    void chrome.storage.sync.set({ enabled: currentSettings.enabled });
    listEl.classList.toggle(
      'paused',
      !currentSettings.enabled && (mode === 'features' || mode === 'time'),
    );
  });

  resetBtnEl.addEventListener('click', () => {
    const { uiLanguage, uiTheme, popupSize } = currentSettings;
    currentSettings = { ...DEFAULT_SETTINGS, uiLanguage, uiTheme, popupSize };
    listeningFor = null;
    void chrome.storage.sync.set(currentSettings);
    render();
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (!listeningFor) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        stopListening();
        return;
      }

      const chord = serializeShortcut(e);
      if (!chord) return;

      const settingsKey = SHORTCUT_ACTIONS[listeningFor].settingsKey as ShortcutSettingsKey;
      currentSettings[settingsKey] = chord;
      void chrome.storage.sync.set({ [settingsKey]: chord });
      stopListening();
    },
    true,
  );

  searchEl.addEventListener('input', () => {
    searchQuery = searchEl.value;
    render();
  });

  render();
}

void init();
