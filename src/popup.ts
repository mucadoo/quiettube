import {
  CATEGORIES,
  DEFAULT_SETTINGS,
  FEATURE_KEYS,
  FEATURES,
  loadSettings,
  type Category,
  type Settings,
} from './shared';

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let activeCategory: 'all' | Category = 'all';
let searchQuery = '';

const listEl = document.getElementById('list') as HTMLElement;
const tabsEl = document.getElementById('tabs') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const masterToggleEl = document.getElementById('master-toggle') as HTMLInputElement;
const resetBtnEl = document.getElementById('reset-btn') as HTMLButtonElement;
const itemsPerRowEl = document.getElementById('items-per-row') as HTMLSelectElement;
const defaultSpeedEl = document.getElementById('default-speed') as HTMLSelectElement;

function syncState(): void {
  masterToggleEl.checked = currentSettings.enabled;
  listEl.classList.toggle('paused', !currentSettings.enabled);
  itemsPerRowEl.value = String(currentSettings.itemsPerRow);
  defaultSpeedEl.value = String(currentSettings.defaultSpeed);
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
      renderTabs();
      renderList();
    });
    tabsEl.append(btn);
  }
}

function renderList(): void {
  listEl.innerHTML = '';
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

  if (matching.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No matching options.';
    listEl.append(empty);
    return;
  }

  for (const key of matching) {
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
}

async function init(): Promise<void> {
  currentSettings = await loadSettings();

  masterToggleEl.addEventListener('change', () => {
    currentSettings.enabled = masterToggleEl.checked;
    void chrome.storage.sync.set({ enabled: currentSettings.enabled });
    listEl.classList.toggle('paused', !currentSettings.enabled);
  });

  resetBtnEl.addEventListener('click', () => {
    currentSettings = { ...DEFAULT_SETTINGS };
    void chrome.storage.sync.set(currentSettings);
    syncState();
    renderList();
  });

  defaultSpeedEl.addEventListener('change', () => {
    currentSettings.defaultSpeed = Number(defaultSpeedEl.value);
    void chrome.storage.sync.set({ defaultSpeed: currentSettings.defaultSpeed });
  });

  itemsPerRowEl.addEventListener('change', () => {
    currentSettings.itemsPerRow = Number(itemsPerRowEl.value);
    void chrome.storage.sync.set({ itemsPerRow: currentSettings.itemsPerRow });
  });

  searchEl.addEventListener('input', () => {
    searchQuery = searchEl.value;
    renderList();
  });

  syncState();
  renderTabs();
  renderList();
}

void init();
