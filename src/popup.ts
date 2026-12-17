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
  type Settings,
  type ShortcutAction,
  type ShortcutSettingsKey,
} from './shared';
import {
  UI_LOCALES,
  isUiLocale,
  localeNativeName,
  setActiveLocale,
  t,
  type UiLocale,
} from './i18n';

type Mode = 'features' | 'shortcuts' | 'settings';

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
const defaultSpeedEl = document.getElementById('default-speed') as HTMLSelectElement;
const defaultSpeedLabelEl = document.getElementById('default-speed-label') as HTMLElement;
const featuresToolbarEl = document.getElementById('features-toolbar') as HTMLElement;
const shortcutsPrefsEl = document.getElementById('shortcuts-prefs') as HTMLElement;
const settingsPrefsEl = document.getElementById('settings-prefs') as HTMLElement;
const shortcutsHintEl = document.getElementById('shortcuts-hint') as HTMLElement;
const modeBarEl = document.getElementById('mode-bar') as HTMLElement;
const languageLabelEl = document.getElementById('language-label') as HTMLElement;
const uiLanguageEl = document.getElementById('ui-language') as HTMLSelectElement;

function categoryLabel(id: 'all' | Category): string {
  if (id === 'all') return t('tabAll');
  if (id === 'feed') return t('categoryFeed');
  if (id === 'watch') return t('categoryWatch');
  if (id === 'nav') return t('categoryNav');
  return t('categoryVisual');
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

  const rememberOpt = defaultSpeedEl.querySelector<HTMLOptionElement>('option[value="0"]');
  if (rememberOpt) rememberOpt.textContent = t('rememberLast');
  const normalOpt = defaultSpeedEl.querySelector<HTMLOptionElement>('option[value="1"]');
  if (normalOpt) normalOpt.textContent = t('normalSpeed');

  uiLanguageEl.innerHTML = '';
  for (const locale of UI_LOCALES) {
    const opt = document.createElement('option');
    opt.value = locale;
    opt.textContent = localeNativeName(locale);
    if (currentSettings.uiLanguage === locale) opt.selected = true;
    uiLanguageEl.append(opt);
  }
}

function syncChrome(): void {
  masterToggleEl.checked = currentSettings.enabled;
  listEl.classList.toggle('paused', !currentSettings.enabled && mode === 'features');
  defaultSpeedEl.value = String(currentSettings.defaultSpeed);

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

  const select = document.createElement('select');
  select.className = 'select';
  for (const [value, textLabel] of [
    [0, t('itemsPerRowDefault')],
    [1, '1'],
    [2, '2'],
    [3, '3'],
    [4, '4'],
    [5, '5'],
    [6, '6'],
    [7, '7'],
    [8, '8'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = String(value);
    opt.textContent = textLabel;
    if (currentSettings.itemsPerRow === value) opt.selected = true;
    select.append(opt);
  }

  select.addEventListener('change', () => {
    currentSettings.itemsPerRow = Number(select.value);
    void chrome.storage.sync.set({ itemsPerRow: currentSettings.itemsPerRow });
  });

  row.append(text, select);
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

  // Keep items-per-row with Feed options (first), not dumped at the end of the list.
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

async function init(): Promise<void> {
  currentSettings = await loadSettings();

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
    const uiLanguage = currentSettings.uiLanguage;
    currentSettings = { ...DEFAULT_SETTINGS, uiLanguage };
    listeningFor = null;
    void chrome.storage.sync.set(currentSettings);
    render();
  });

  defaultSpeedEl.addEventListener('change', () => {
    currentSettings.defaultSpeed = Number(defaultSpeedEl.value);
    void chrome.storage.sync.set({ defaultSpeed: currentSettings.defaultSpeed });
  });

  uiLanguageEl.addEventListener('change', () => {
    const next = uiLanguageEl.value;
    if (!isUiLocale(next)) return;
    const locale: UiLocale = next;
    currentSettings.uiLanguage = locale;
    setActiveLocale(locale);
    void chrome.storage.sync.set({ uiLanguage: locale });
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
