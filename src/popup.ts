import {
  DEFAULT_SETTINGS,
  FEATURE_KEYS,
  FEATURES,
  SHORTCUT_ACTIONS,
  SHORTCUT_ACTION_KEYS,
  formatShortcutLabel,
  loadSettings,
  serializeShortcut,
  type Category,
  type PopupSize,
  type Settings,
  type ShortcutAction,
  type ShortcutSettingsKey,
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

type Mode = 'features' | 'shortcuts' | 'settings';

const UI_THEMES: UiTheme[] = ['system', 'light', 'dark'];
const POPUP_SIZES: PopupSize[] = ['compact', 'comfortable', 'roomy'];

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let mode: Mode = 'features';
let previousMode: Exclude<Mode, 'settings'> = 'features';
let activeCategory: 'all' | Category = 'all';
let searchQuery = '';
let listeningFor: ShortcutAction | null = null;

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
    const key = btn.dataset.mode === 'shortcuts' ? 'modeShortcuts' : 'modeFeatures';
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
  listEl.classList.toggle('paused', !currentSettings.enabled && mode === 'features');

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

  if (matching.length === 0 && !showItemsPerRow) {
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

function render(): void {
  applyStaticI18n();
  syncChrome();
  listEl.innerHTML = '';

  if (mode === 'features') {
    renderTabs();
    renderFeatures();
  } else if (mode === 'shortcuts') {
    renderShortcuts();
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
  applyChromeAppearance();
  mountSelects();

  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = (btn.dataset.mode as Exclude<Mode, 'settings'>) ?? 'features';
      mode = next;
      previousMode = next;
      listeningFor = null;
      render();
    });
  });

  settingsBtnEl.addEventListener('click', () => {
    if (mode === 'settings') {
      mode = previousMode;
    } else {
      if (mode === 'features' || mode === 'shortcuts') previousMode = mode;
      listeningFor = null;
      mode = 'settings';
    }
    render();
  });

  masterToggleEl.addEventListener('change', () => {
    currentSettings.enabled = masterToggleEl.checked;
    void chrome.storage.sync.set({ enabled: currentSettings.enabled });
    listEl.classList.toggle('paused', !currentSettings.enabled && mode === 'features');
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
