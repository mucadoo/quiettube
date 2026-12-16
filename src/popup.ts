import {
  CATEGORIES,
  DEFAULT_SETTINGS,
  FEATURE_KEYS,
  FEATURES,
  PRESETS,
  loadSettings,
  type Category,
  type Feature,
  type Settings,
} from './shared';

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let activeCategory: 'all' | Category = 'all';
let searchQuery = '';

const listEl = document.getElementById('list') as HTMLElement;
const tabsEl = document.getElementById('tabs') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const masterToggleEl = document.getElementById('master-toggle') as HTMLInputElement;
const activeCountEl = document.getElementById('active-count') as HTMLElement;
const statusTextEl = document.getElementById('status-text') as HTMLElement;
const itemsPerRowEl = document.getElementById('items-per-row') as HTMLSelectElement;

function updateHeader(): void {
  const activeCount =
    FEATURE_KEYS.filter((k) => currentSettings[k]).length +
    (currentSettings.itemsPerRow > 0 ? 1 : 0);

  activeCountEl.textContent = `${activeCount} on`;
  masterToggleEl.checked = currentSettings.enabled;
  listEl.classList.toggle('paused', !currentSettings.enabled);
  statusTextEl.textContent = currentSettings.enabled
    ? activeCount > 0
      ? 'Active on YouTube'
      : 'No filters enabled'
    : 'Paused';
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
    row.className = 'item';

    const text = document.createElement('div');
    text.className = 'item-text';

    const label = document.createElement('span');
    label.className = 'item-label';
    label.textContent = meta.label;

    const desc = document.createElement('span');
    desc.className = 'item-desc';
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
      updateHeader();
    });

    const slider = document.createElement('span');
    slider.className = 'slider';

    sw.append(input, slider);
    row.append(text, sw);
    listEl.append(row);
  }
}

async function applySettings(next: Settings): Promise<void> {
  currentSettings = next;
  await chrome.storage.sync.set(next);
  itemsPerRowEl.value = String(currentSettings.itemsPerRow);
  updateHeader();
  renderList();
}

async function init(): Promise<void> {
  currentSettings = await loadSettings();
  itemsPerRowEl.value = String(currentSettings.itemsPerRow);

  masterToggleEl.addEventListener('change', () => {
    currentSettings.enabled = masterToggleEl.checked;
    void chrome.storage.sync.set({ enabled: currentSettings.enabled });
    updateHeader();
  });

  itemsPerRowEl.addEventListener('change', () => {
    currentSettings.itemsPerRow = Number(itemsPerRowEl.value);
    void chrome.storage.sync.set({ itemsPerRow: currentSettings.itemsPerRow });
    updateHeader();
  });

  searchEl.addEventListener('input', () => {
    searchQuery = searchEl.value;
    renderList();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.preset!;
      if (name === 'reset') {
        void applySettings({ ...DEFAULT_SETTINGS });
      } else if (PRESETS[name]) {
        void applySettings({ ...DEFAULT_SETTINGS, ...PRESETS[name] });
      }
    });
  });

  updateHeader();
  renderTabs();
  renderList();
}

void init();
