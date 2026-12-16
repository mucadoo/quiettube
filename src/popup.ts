import { FEATURES, loadSettings, type Feature } from './shared';

async function render(): Promise<void> {
  const form = document.getElementById('settings') as HTMLFormElement;
  const settings = await loadSettings();

  for (const [feature, label] of Object.entries(FEATURES) as [Feature, string][]) {
    const row = document.createElement('label');
    row.className = 'row';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = settings[feature];
    input.addEventListener('change', () => {
      void chrome.storage.sync.set({ [feature]: input.checked });
    });

    const text = document.createElement('span');
    text.textContent = label;

    row.append(input, text);
    form.append(row);
  }
}

void render();
