import {
  CATEGORIES,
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

type Mode = 'features' | 'shortcuts';

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let mode: Mode = 'features';
let activeCategory: 'all' | Category = 'all';
let searchQuery = '';
let listeningFor: ShortcutAction | null = null;

const listEl = document.getElementById('list') as HTMLElement;
const tabsEl = document.getElementById('tabs') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const masterToggleEl = document.getElementById('master-toggle') as HTMLInputElement;
const resetBtnEl = document.getElementById('reset-btn') as HTMLButtonElement;
const defaultSpeedEl = document.getElementById('default-speed') as HTMLSelectElement;
const featuresToolbarEl = document.getElementById('features-toolbar') as HTMLElement;
const shortcutsPrefsEl = document.getElementById('shortcuts-prefs') as HTMLElement;
const shortcutsHintEl = document.getElementById('shortcuts-hint') as HTMLElement;
const modeBarEl = document.getElementById('mode-bar') as HTMLElement;

function syncChrome(): void {
  masterToggleEl.checked = currentSettings.enabled;
  listEl.classList.toggle('paused', !currentSettings.enabled && mode === 'features');
  defaultSpeedEl.value = String(currentSettings.defaultSpeed);

  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  featuresToolbarEl.classList.toggle('hidden', mode !== 'features');
  shortcutsPrefsEl.classList.toggle('hidden', mode !== 'shortcuts');
  shortcutsHintEl.classList.toggle('hidden', mode !== 'shortcuts');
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
  const tabs: ['all' | Category, string][] = [
    ['all', 'All'],
    ...(Object.entries(CATEGORIES) as [Category, string][]),
  ];

  for (const [id, label] of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab${activeCategory === id ? ' active' : ''}`;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      activeCategory = id;
      render();
    });
    tabsEl.append(btn);
  }
}

function appendFeatureToggle(key: (typeof FEATURE_KEYS)[number]): void {
  const meta = FEATURES[key];
  const row = document.createElement('label');
  row.className = 'row';

  const text = document.createElement('div');
  text.className = 'row-text';

  const label = document.createElement('span');
  label.className = 'row-label';
  label.textContent = meta.label;

  const desc = document.createElement('span');
  desc.className = 'row-desc';
  desc.textContent = meta.description;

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
  label.textContent = 'Feed items per row';

  const desc = document.createElement('span');
  desc.className = 'row-desc';
  desc.textContent = 'How many videos appear per row on grid feeds';

  text.append(label, desc);

  const select = document.createElement('select');
  select.className = 'select';
  for (const [value, textLabel] of [
    [0, 'Default'],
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
  return (
    'feed items per row'.includes(query) ||
    'items per row'.includes(query) ||
    'grid'.includes(query)
  );
}

function renderFeatures(): void {
  const query = searchQuery.trim().toLowerCase();
  const matching = FEATURE_KEYS.filter((key) => {
    const meta = FEATURES[key];
    if (activeCategory !== 'all' && meta.category !== activeCategory) return false;
    if (!query) return true;
    return (
      meta.label.toLowerCase().includes(query) ||
      meta.description.toLowerCase().includes(query)
    );
  });

  const showItemsPerRow = shouldShowItemsPerRow(query);

  if (matching.length === 0 && !showItemsPerRow) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No matching options.';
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
    label.textContent = meta.label;

    const desc = document.createElement('span');
    desc.className = 'row-desc';
    desc.textContent = meta.description;

    text.append(label, desc);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shortcut-btn${listeningFor === action ? ' listening' : ''}`;
    btn.textContent = listeningFor === action ? 'Press a key…' : formatShortcutLabel(chord);
    btn.title = 'Click, then press a key combination';
    btn.addEventListener('click', () => startListening(action));

    row.append(text, btn);
    listEl.append(row);
  }
}

function render(): void {
  syncChrome();
  listEl.innerHTML = '';

  if (mode === 'features') {
    renderTabs();
    renderFeatures();
  } else {
    renderShortcuts();
  }
}

async function init(): Promise<void> {
  currentSettings = await loadSettings();

  modeBarEl.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = (btn.dataset.mode as Mode) ?? 'features';
      listeningFor = null;
      render();
    });
  });

  masterToggleEl.addEventListener('change', () => {
    currentSettings.enabled = masterToggleEl.checked;
    void chrome.storage.sync.set({ enabled: currentSettings.enabled });
    listEl.classList.toggle('paused', !currentSettings.enabled && mode === 'features');
  });

  resetBtnEl.addEventListener('click', () => {
    currentSettings = { ...DEFAULT_SETTINGS };
    listeningFor = null;
    void chrome.storage.sync.set(currentSettings);
    render();
  });

  defaultSpeedEl.addEventListener('change', () => {
    currentSettings.defaultSpeed = Number(defaultSpeedEl.value);
    void chrome.storage.sync.set({ defaultSpeed: currentSettings.defaultSpeed });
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
