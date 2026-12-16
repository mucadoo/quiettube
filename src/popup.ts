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

  const perRowLabel = document.createElement('label');
  perRowLabel.className = 'row row-select';

  const perRowText = document.createElement('span');
  perRowText.textContent = 'Items per row';

  const select = document.createElement('select');
  const options: [number, string][] = [
    [0, 'Default'],
    [1, '1'],
    [2, '2'],
    [3, '3'],
    [4, '4'],
    [5, '5'],
    [6, '6'],
    [7, '7'],
    [8, '8'],
  ];

  for (const [value, text] of options) {
    const opt = document.createElement('option');
    opt.value = String(value);
    opt.textContent = text;
    if (settings.itemsPerRow === value) opt.selected = true;
    select.append(opt);
  }

  select.addEventListener('change', () => {
    void chrome.storage.sync.set({ itemsPerRow: Number(select.value) });
  });

  perRowLabel.append(perRowText, select);
  form.append(perRowLabel);
}

void render();
