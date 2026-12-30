const MOUSE =
  '<rect x="9" y="6.5" width="14" height="19" rx="6" /><path d="M16 10v5" stroke="var(--main-light)" stroke-width="2" />';

const svg = (shapes: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${shapes}</svg>`;

/** Drawn on a key block in place of its name. */
export const KEY_ICONS = {
  mouseUpDown: svg(`${MOUSE}<path d="M16 0l5 4.5H11zM16 32l5-4.5H11z" />`),
  mouseLeftRight: svg(`${MOUSE}<path d="M1 16l5.5-5v10zM31 16l-5.5-5v10z" />`),
  shift: svg('<path d="M16 5L27 17H21V27H11V17H5Z" />'),
  up: svg('<path d="M16 8L27 24H5Z" />'),
  down: svg('<path d="M16 24L27 8H5Z" />'),
  left: svg('<path d="M8 16L24 5V27Z" />'),
  right: svg('<path d="M24 16L8 5V27Z" />'),
} as const;
