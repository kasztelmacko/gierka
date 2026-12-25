import { S, setTune } from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { TableScene } from './scene.ts';
import {
  hexToRgb,
  loadSettings,
  parseHexColor,
  rgbToHex,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  saveSettings,
} from './settings.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Play uses the tested defaults: 0.15 mm per count and a 10 m/s ball cap. */
const PLAY_MAX_SPEED = 10;

const settings = loadSettings();

const canvas = byId<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
const game = new Game(queue, settings, controls);

let playing = false;
/** Esc that just left play must not start play again on the same press. */
let ignoreMenuEsc = false;

function sensitivityLabel(): string {
  return `${settings.sensitivity.toFixed(2)} mm per count`;
}

function setSensitivity(value: number): void {
  settings.sensitivity = Math.round(Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, value)) * 100) / 100;
  setTune({ mouseMm: settings.sensitivity });
  saveSettings(settings);
  refreshSensitivity();
}

function refreshSensitivity(): void {
  byId<HTMLInputElement>('menu-sensitivity').value = String(settings.sensitivity);
  byId('menu-sensitivity-value').textContent = sensitivityLabel();
}

function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function contrastInk(hex: string): string {
  return luminance(hex) > 0.55 ? '#10220a' : '#eef1f4';
}

/** Near-black team colours stay readable as text on the dark menu and scoreboard. */
function readableTeamColor(hex: string): string {
  if (luminance(hex) >= 0.18) return hex;
  const { r, g, b } = hexToRgb(hex);
  const lift = (channel: number) => Math.round(channel + (255 - channel) * 0.72);
  return rgbToHex(lift(r), lift(g), lift(b));
}

function applyTeamColors(): void {
  const root = document.documentElement;
  root.style.setProperty('--team-0', readableTeamColor(settings.colors[0]));
  root.style.setProperty('--team-1', readableTeamColor(settings.colors[1]));
  const yours = settings.colors[settings.team];
  const play = readableTeamColor(yours);
  root.style.setProperty('--accent', play);
  byId('play').style.color = contrastInk(play);
  scene.setTeamColors(settings.colors);
}

function fillColorInputs(team: 0 | 1): void {
  const hex = settings.colors[team];
  const { r, g, b } = hexToRgb(hex);
  byId<HTMLInputElement>(`color-${team}`).value = hex;
  byId<HTMLInputElement>(`color-${team}-r`).value = String(r);
  byId<HTMLInputElement>(`color-${team}-g`).value = String(g);
  byId<HTMLInputElement>(`color-${team}-b`).value = String(b);
}

function setTeamColor(team: 0 | 1, hex: string): void {
  const color = parseHexColor(hex);
  if (!color) return;
  settings.colors[team] = color;
  fillColorInputs(team);
  applyTeamColors();
  saveSettings(settings);
}

function readRgb(team: 0 | 1): void {
  const channel = (name: string) => Number(byId<HTMLInputElement>(`color-${team}-${name}`).value);
  setTeamColor(team, rgbToHex(channel('r'), channel('g'), channel('b')));
}

for (const team of [0, 1] as const) {
  byId(`color-${team}`).addEventListener('input', () => {
    setTeamColor(team, byId<HTMLInputElement>(`color-${team}`).value);
  });
  for (const channel of ['r', 'g', 'b'] as const) {
    byId(`color-${team}-${channel}`).addEventListener('input', () => readRgb(team));
  }
}

byId('menu-sensitivity').addEventListener('input', () => {
  setSensitivity(Number(byId<HTMLInputElement>('menu-sensitivity').value));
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
      label.dataset.team = String(value);
      label.append(input, text);
      return label;
    }),
  );
}

function refresh(): void {
  refreshSensitivity();
  fillColorInputs(0);
  fillColorInputs(1);
  applyTeamColors();
  choice(
    'choose-team',
    [
      [0, 'Black'],
      [1, 'Green'],
    ],
    () => settings.team,
    (team) => {
      if (team === settings.team) return;
      settings.team = team as 0 | 1;
      game.resetSituation();
    },
  );
  byId('name-black').textContent = settings.team === 0 ? 'Black (you)' : 'Black';
  byId('name-green').textContent = settings.team === 1 ? 'Green (you)' : 'Green';
  byId('score-black').textContent = String(game.state[S.scoreBlack]);
  byId('score-green').textContent = String(game.state[S.scoreGreen]);
  scene.setTeam(settings.team);
  applyTeamColors();
  saveSettings(settings);
}

game.onTick = (state) => {
  byId('score-black').textContent = String(state[S.scoreBlack]);
  byId('score-green').textContent = String(state[S.scoreGreen]);
};
game.onPlaced = () => {
  byId('score-black').textContent = String(game.state[S.scoreBlack]);
  byId('score-green').textContent = String(game.state[S.scoreGreen]);
};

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

function frame(): void {
  const alpha = game.advance(performance.now());
  scene.setHeld(controls.held(), game.state);
  scene.render(game.before, game.state, alpha);
  requestAnimationFrame(frame);
}

setTune({ maxSpeed: PLAY_MAX_SPEED, mouseMm: settings.sensitivity });
refresh();
requestAnimationFrame(frame);
