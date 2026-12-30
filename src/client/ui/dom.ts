/** The element with this id in index.html. */
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function element(tag: string, className = '', text = ''): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
}

/** An element with a 3D block behind it, which `menu-blocks.ts` draws. */
export function block(tag: string, tone: string, text = ''): HTMLElement {
  const made = element(tag, '', text);
  made.dataset.block = tone;
  return made;
}

export function radioGroup(className: string, label: string): HTMLElement {
  const group = element('div', className);
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  return group;
}

export function radio(group: HTMLElement, choose: () => void): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = group.getAttribute('aria-label')!;
  input.addEventListener('change', choose);
  return input;
}

/** Adds a block in that colour to the group, for choosing it. */
export function swatch(group: HTMLElement, { name, hex }: { name: string; hex: string }, choose: () => void): HTMLInputElement {
  const input = radio(group, choose);
  input.title = name;
  input.setAttribute('aria-label', name);
  input.dataset.block = hex;
  group.append(input);
  return input;
}
