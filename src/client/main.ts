import { S, team_1, team_2, type Team } from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { TableScene } from './scene.ts';
import {
  loadSettings,
  MOUSE_DPI,
  MOUSE_RATIO,
  readMouseDpi,
  readMouseRatio,
  saveSettings,
  TEAM_PALETTE,
} from './settings.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const settings = loadSettings();

const canvas = byId<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
const game = new Game(queue, settings, controls);

let playing = false;
/** Esc that just left play must not start play again on the same press. */
let ignoreMenuEsc = false;

const ratioSlider = byId<HTMLInputElement>('mouse-ratio');
const dpiField = byId<HTMLInputElement>('mouse-dpi');
Object.assign(ratioSlider, MOUSE_RATIO);
Object.assign(dpiField, MOUSE_DPI);

function refreshMouse(): void {
  ratioSlider.value = String(settings.mouseRatio);
  dpiField.value = String(settings.mouseDpi);
  byId('mouse-ratio-value').textContent = `${settings.mouseRatio.toFixed(2)} cm mouse = 1 cm foot`;
}

const swatches: { team: Team; hex: string; input: HTMLInputElement }[] = [];

/** Shows the team colours in the menu and on the table. A colour one team has is off for the other. */
function applyTeamColors(): void {
  const root = document.documentElement;
  root.style.setProperty('--team-1', settings.colors[team_1]);
  root.style.setProperty('--team-2', settings.colors[team_2]);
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
    input.style.backgroundColor = hex;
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

ratioSlider.addEventListener('input', () => {
  settings.mouseRatio = readMouseRatio(ratioSlider.valueAsNumber);
  saveSettings(settings);
  refreshMouse();
});
// On change, so that a number can be typed without being corrected halfway.
dpiField.addEventListener('change', () => {
  if (Number.isFinite(dpiField.valueAsNumber)) settings.mouseDpi = readMouseDpi(dpiField.valueAsNumber);
  saveSettings(settings);
  refreshMouse();
});

function retry(): void {
  game.retry();
  byId('toast').classList.remove('show');
}

const ACTIONS: Record<string, { key: string; text: string; run: () => void }> = {
  KeyR: { key: 'R', text: 'retry', run: retry },
  KeyT: {
    key: 'T',
    text: 'reset ball',
    run: () => {
      game.resetSituation();
      toast('Reset');
    },
  },
  KeyF: {
    key: 'F',
    text: 'save for R',
    run: () => {
      game.saveSituation();
      toast('Saved. R returns here');
    },
  },
};

function choice(
  host: string,
  options: readonly (readonly [number, string])[],
  read: () => number,
  write: (value: number) => void,
): void {
  byId(host).replaceChildren(
    ...options.map(([value, text]) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = host;
      input.checked = read() === value;
      input.addEventListener('change', () => {
        write(value);
        refresh();
      });
      label.dataset.team = value === team_1 ? 'team_1' : 'team_2';
      label.append(input, text);
      return label;
    }),
  );
}

function refresh(): void {
  refreshMouse();
  applyTeamColors();
  choice(
    'choose-team',
    [
      [team_1, 'Team 1'],
      [team_2, 'Team 2'],
    ],
    () => settings.team,
    (team) => {
      if (team === settings.team) return;
      settings.team = team as Team;
      game.resetSituation();
    },
  );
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

async function captureMouse(): Promise<void> {
  const options = {
    get unadjustedMovement() {
      return true;
    },
  };
  try {
    await canvas.requestPointerLock(options);
  } catch (error) {
    if ((error as DOMException).name !== 'NotSupportedError') throw error;
    await canvas.requestPointerLock();
  }
}

function startPlay(): void {
  captureMouse().catch(() => toast('The browser is not ready, press Esc or Play again'));
}

byId('play').addEventListener('click', startPlay);

document.addEventListener('pointerlockchange', () => {
  playing = document.pointerLockElement === canvas;
  byId('menu').hidden = playing;
  if (playing) {
    (document.activeElement as HTMLElement | null)?.blur();
    game.start(performance.now());
  } else {
    ignoreMenuEsc = true;
    game.pause();
    refresh();
  }
});

document.addEventListener('pointermove', (event) => {
  if (!playing) return;
  queue.addMove(event);
});
for (const type of ['mousedown', 'mouseup'] as const) {
  document.addEventListener(type, (event) => {
    if (playing) event.preventDefault();
  });
}
document.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('keydown', (event) => {
  if (!playing && event.code === 'Escape' && !event.repeat) {
    event.preventDefault();
    if (ignoreMenuEsc) {
      ignoreMenuEsc = false;
      return;
    }
    startPlay();
    return;
  }
  if (!playing || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.code === 'Escape') {
    document.exitPointerLock();
    return;
  }
  const action = ACTIONS[event.code];
  if (action) action.run();
  else queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: true });
});
document.addEventListener('keyup', (event) => {
  if (event.code === 'Escape') ignoreMenuEsc = false;
  if (playing) queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: false });
});
window.addEventListener('blur', () => {
  if (playing) document.exitPointerLock();
});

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
  requestAnimationFrame(frame);
}

refresh();
requestAnimationFrame(frame);
