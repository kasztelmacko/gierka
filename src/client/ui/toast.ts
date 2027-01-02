import { byId } from './dom.ts';

let toastTimer = 0;
/** Shows a line for a moment, or until the next one. */
export function toast(text: string, stay = false, ms = 1400): void {
  byId('toast').textContent = text;
  byId('toast').classList.add('show');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = window.setTimeout(hideToast, ms);
}

export function hideToast(): void {
  byId('toast').classList.remove('show');
}
