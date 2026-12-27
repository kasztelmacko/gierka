import { S, team_1, team_2, type Team } from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { KEY_ICONS } from './key-icons.ts';
import { KEY_GROUPS, type KeyGroup } from './keybinds.ts';
import { MenuBlocks } from './menu-blocks.ts';
import { TableScene } from './scene.ts';
import { loadSettings, readSensitivity, saveSettings, TEAM_PALETTE } from './settings.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const settings = loadSettings();

const canvas = byId<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
const game = new Game(queue, settings, controls);

/** The game runs exactly while the settings are closed. */
let playing = false;
/**
 * When the browser last let go of the mouse. It does so on Esc by itself, and some browsers
 * then also report the key, which must not close the settings that this press opened.
 */
let releasedAt = -Infinity;
const SAME_PRESS_MS = 100;

const sensitivitySlider = byId<HTMLInputElement>('sensitivity');

function refreshSensitivity(): void {
  sensitivitySlider.value = String(settings.mouseSensitivity);
  const knob = byId('sensitivity-value');
  knob.textContent = settings.mouseSensitivity.toFixed(2);
  knob.style.setProperty('--at', String(settings.mouseSensitivity));
}

function keyGroup({ title, keys }: KeyGroup): HTMLElement {
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = title;
  section.append(heading);
  for (const { key, icon, does } of keys) {
    const row = document.createElement('div');
    row.className = 'row';
    const cap = document.createElement('kbd');
    cap.dataset.block = 'light';
    if (icon) {
      cap.innerHTML = KEY_ICONS[icon];
      cap.title = key;
    } else cap.textContent = key;
    const stick = document.createElement('i');
    stick.dataset.block = 'stick';
    const label = document.createElement('span');
    label.dataset.block = 'dark';
    label.textContent = does;
    row.append(cap, stick, label);
    section.append(row);
  }
  return section;
}

KEY_GROUPS.forEach((column, i) => byId(`keys-${i}`).append(...column.map(keyGroup)));

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];

function openTab(tab: HTMLButtonElement): void {
  for (const other of tabs) {
    const open = other === tab;
    other.setAttribute('aria-selected', String(open));
    other.tabIndex = open ? 0 : -1;
    byId(other.getAttribute('aria-controls')!).hidden = !open;
  }
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => openTab(tab));
  tab.addEventListener('keydown', (event) => {
    const by = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
    if (by === 0) return;
    const next = tabs[(i + by + tabs.length) % tabs.length];
    openTab(next);
    next.focus();
  });
});

const swatches: { team: Team; hex: string; input: HTMLInputElement }[] = [];

/** Shows the team colours in the menu and on the table. A colour one team has is off for the other. */
function applyTeamColors(): void {
  for (const { team, hex, input } of swatches) {
    input.checked = settings.colors[team] === hex;
    input.disabled = settings.colors[team === team_1 ? team_2 : team_1] === hex;
  }
  scene.setTeamColors(settings.colors);
}

function addSwatches(team: Team, host: string): void {
  for (const { name, hex } of TEAM_PALETTE) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = host;
    input.title = name;
    input.setAttribute('aria-label', name);
    input.dataset.block = hex;
    input.addEventListener('change', () => {
      settings.colors[team] = hex;
      applyTeamColors();
      saveSettings(settings);
    });
    swatches.push({ team, hex, input });
    byId(host).append(input);
  }
}

addSwatches(team_1, 'colors-team-1');
addSwatches(team_2, 'colors-team-2');

sensitivitySlider.addEventListener('input', () => {
  settings.mouseSensitivity = readSensitivity(sensitivitySlider.valueAsNumber);
  saveSettings(settings);
  refreshSensitivity();
});

function retry(): void {
  game.retry();
  byId('toast').classList.remove('show');
}

/** What the other keys do, by key code. */
const ACTIONS: Record<string, () => void> = {
  KeyR: retry,
  KeyT: () => {
    game.resetSituation();
    toast('Reset');
  },
  KeyF: () => {
    game.saveSituation();
    toast('Saved. R returns here');
  },
};

const teamChoices = ([team_1, team_2] as const).map((team) => {
  const label = document.createElement('label');
  label.dataset.block = 'dark';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'choose-team';
  input.addEventListener('change', () => {
    settings.team = team;
    game.resetSituation();
    refresh();
  });
  const name = document.createElement('span');
  name.textContent = team === team_1 ? 'team 1' : 'team 2';
  label.append(input, name);
  byId('choose-team').append(label);
  return { team, input };
});

function refresh(): void {
  refreshSensitivity();
  applyTeamColors();
  for (const { team, input } of teamChoices) input.checked = settings.team === team;
  scene.setTeam(settings.team);
  saveSettings(settings);
}

let toastTimer = 0;
function toast(text: string): void {
  byId('toast').textContent = text;
  byId('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => byId('toast').classList.remove('show'), 1400);
}

const mouseCaptured = () => document.pointerLockElement === canvas;

async function captureMouse(): Promise<void> {
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch (error) {
    if ((error as DOMException).name !== 'NotSupportedError') throw error;
    await canvas.requestPointerLock();
  }
}

/**
 * Browsers may refuse the mouse right after Esc, as that key does not count as the player's
 * consent. The game runs anyway, and the next click or key asks again.
 */
function tryCapture(): void {
  if (!mouseCaptured()) captureMouse().catch(() => {});
}

function closeSettings(): void {
  if (playing) return;
  playing = true;
  byId('menu').hidden = true;
  document.body.classList.add('playing');
  (document.activeElement as HTMLElement | null)?.blur();
  game.start(performance.now());
  tryCapture();
}

function openSettings(): void {
  if (!playing) return;
  playing = false;
  byId('menu').hidden = false;
  document.body.classList.remove('playing');
  game.pause();
  refresh();
  if (mouseCaptured()) document.exitPointerLock();
}

byId('close').addEventListener('click', closeSettings);

document.addEventListener('pointerlockchange', () => {
  if (mouseCaptured()) {
    // The settings may have opened again before the browser answered.
    if (!playing) document.exitPointerLock();
  } else if (playing) {
    releasedAt = performance.now();
    openSettings();
  }
});

document.addEventListener('pointermove', (event) => {
  if (!playing) return;
  queue.addMove(event);
});
for (const type of ['mousedown', 'mouseup'] as const) {
  document.addEventListener(type, (event) => {
    if (!playing) return;
    event.preventDefault();
    tryCapture();
  });
}
document.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    event.preventDefault();
    if (event.repeat) return;
    if (playing) openSettings();
    else if (event.timeStamp - releasedAt > SAME_PRESS_MS) closeSettings();
    return;
  }
  if (!playing || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  tryCapture();
  const action = ACTIONS[event.code];
  if (action) action();
  else queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: true });
});
document.addEventListener('keyup', (event) => {
  if (playing) queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: false });
});
window.addEventListener('blur', openSettings);

/** Goals plus the pause of the last frame, to notice a ball that left play without a goal. */
let lastGoals = 0;
let wasPaused = false;

function announceOut(): void {
  const goals = game.state[S.score_team_1] + game.state[S.score_team_2];
  const paused = game.state[S.goalTimer] > 0;
  if (paused && !wasPaused && goals === lastGoals) toast('Out of play');
  lastGoals = goals;
  wasPaused = paused;
}

function frame(): void {
  const alpha = game.advance(performance.now());
  announceOut();
  scene.setHeld(controls.held(), game.state);
  scene.setScore(game.state[S.score_team_1], game.state[S.score_team_2]);
  scene.render(game.before, game.state, alpha);
  if (!playing) blocks.render();
  requestAnimationFrame(frame);
}

refresh();
const blocks = new MenuBlocks(byId<HTMLCanvasElement>('blocks'), byId('menu'));
requestAnimationFrame(frame);
