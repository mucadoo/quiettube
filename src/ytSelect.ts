export interface YtSelectOption {
  value: string;
  label: string;
}

export interface YtSelectHandle {
  root: HTMLElement;
  setOptions: (options: YtSelectOption[]) => void;
  setValue: (value: string) => void;
  getValue: () => string;
  setDisabled: (disabled: boolean) => void;
}

const OPEN_CLASS = 'is-open';
const CHECK_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"></path></svg>`;
const CHEVRON_SVG = `<svg class="yt-select__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5z"></path></svg>`;

let openHandle: YtSelectHandle | null = null;
let docBound = false;

function closeOpen(): void {
  if (!openHandle) return;
  openHandle.root.classList.remove(OPEN_CLASS);
  openHandle = null;
}

function ensureDocClose(): void {
  if (docBound) return;
  docBound = true;
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!openHandle) return;
      if (openHandle.root.contains(e.target as Node)) return;
      closeOpen();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeOpen();
  });
}

export function createYtSelect(config: {
  id?: string;
  value: string;
  options: YtSelectOption[];
  onChange: (value: string) => void;
  className?: string;
}): YtSelectHandle {
  ensureDocClose();

  let value = config.value;
  let options = [...config.options];

  const root = document.createElement('div');
  root.className = `yt-select${config.className ? ` ${config.className}` : ''}`;
  if (config.id) root.id = config.id;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'yt-select__trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const labelEl = document.createElement('span');
  labelEl.className = 'yt-select__value';
  trigger.append(labelEl);
  trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

  const menu = document.createElement('div');
  menu.className = 'yt-select__menu';
  menu.setAttribute('role', 'listbox');

  root.append(trigger, menu);

  const labelFor = (v: string): string =>
    options.find((o) => o.value === v)?.label ?? v;

  const syncTrigger = (): void => {
    labelEl.textContent = labelFor(value);
  };

  const renderMenu = (): void => {
    menu.innerHTML = '';
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `yt-select__option${opt.value === value ? ' is-selected' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', opt.value === value ? 'true' : 'false');
      btn.dataset.value = opt.value;

      const check = document.createElement('span');
      check.className = 'yt-select__check';
      check.innerHTML = CHECK_SVG;

      const text = document.createElement('span');
      text.className = 'yt-select__option-label';
      text.textContent = opt.label;

      btn.append(check, text);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (opt.value === value) {
          closeOpen();
          return;
        }
        value = opt.value;
        syncTrigger();
        renderMenu();
        closeOpen();
        config.onChange(value);
      });
      menu.append(btn);
    }
  };

  const open = (): void => {
    if (root.classList.contains(OPEN_CLASS)) {
      closeOpen();
      return;
    }
    closeOpen();
    renderMenu();
    root.classList.add(OPEN_CLASS);
    trigger.setAttribute('aria-expanded', 'true');
    openHandle = handle;

    // Prefer opening upward when near the bottom of the popup.
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    root.classList.toggle('yt-select--up', spaceBelow < 180);
  };

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    open();
  });

  const handle: YtSelectHandle = {
    root,
    setOptions: (next) => {
      options = [...next];
      if (!options.some((o) => o.value === value) && options[0]) value = options[0].value;
      syncTrigger();
      if (root.classList.contains(OPEN_CLASS)) renderMenu();
    },
    setValue: (next) => {
      value = next;
      syncTrigger();
      if (root.classList.contains(OPEN_CLASS)) renderMenu();
    },
    getValue: () => value,
    setDisabled: (disabled) => {
      trigger.disabled = disabled;
      root.classList.toggle('is-disabled', disabled);
      if (disabled) closeOpen();
    },
  };

  syncTrigger();
  renderMenu();
  return handle;
}
