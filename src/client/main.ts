import { S, SITUATIONS, setTune } from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { TableScene } from './scene.ts';
import { mmPerCount } from './input/mouse-velocity.ts';
import {
  loadSettings,
  MOUSE_DPI_DEFAULT,
  MOUSE_DPI_MAX,
  MOUSE_DPI_MIN,
  MOUSE_MM_MAX,
  MOUSE_MM_MIN,
  saveSettings,
} from './settings.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Play uses the tested defaults: 0.15 mm per count and a 10 m/s ball cap. */
const PLAY_MAX_SPEED = 10;

const settings = loadSettings();
if (!SITUATIONS[settings.situation]) settings.situation = 0;

const canvas = $<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
const game = new Game(queue, settings, controls);

let playing = false;
/** Esc that just left play must not start play again on the same press. */
let ignoreMenuEsc = false;

function sensitivityLabel(): string {
  const travel = mmPerCount(settings.mouseMm, settings.mouseDpi, MOUSE_DPI_DEFAULT);
  return `${travel.toFixed(2)} mm per count`;
}

function setSensitivity(value: number): void {
  settings.mouseMm = Math.round(Math.min(MOUSE_MM_MAX, Math.max(MOUSE_MM_MIN, value)) * 100) / 100;
  setTune({ mouseMm: settings.mouseMm });
  saveSettings(settings);
  refreshSensitivity();
}

function refreshSensitivity(): void {
  $<HTMLInputElement>('menu-sensitivity').value = String(settings.mouseMm);
  $('menu-sensitivity-value').textContent = sensitivityLabel();
  $<HTMLInputElement>('menu-dpi').value = String(settings.mouseDpi);
  $('menu-dpi-value').textContent = `${settings.mouseDpi} DPI`;
}

function setDpi(value: number): void {
  const dpi = Math.round(value);
  settings.mouseDpi = Math.min(MOUSE_DPI_MAX, Math.max(MOUSE_DPI_MIN, dpi || settings.mouseDpi));
  saveSettings(settings);
  refreshSensitivity();
}

$('menu-sensitivity').addEventListener('input', () => {
  setSensitivity(Number($<HTMLInputElement>('menu-sensitivity').value));
});
$('menu-dpi').addEventListener('input', () => {
  setDpi(Number($<HTMLInputElement>('menu-dpi').value));
});

function retry(): void {
  game.retry();
  $('toast').classList.remove('show');
}

const ACTIONS: Record<string, { key: string; text: string; run: () => void }> = {
  KeyR: { key: 'R', text: 'retry', run: retry },
  KeyT: {
    key: 'T',
    text: 'reset ball',
    run: () => {
      game.resetSituation();
      toast(SITUATIONS[settings.situation].name);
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
  KeyH: {
    key: 'H',
    text: 'hide help',
    run: () => {
      settings.help = !settings.help;
      refresh();
    },
  },
};

function rows(pairs: readonly (readonly [string, string])[]): HTMLElement[] {
  return pairs.map(([key, text]) => {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = key;
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  });
}

function choice(
  host: string,
  options: readonly (readonly [number, string])[],
  read: () => number,
  write: (value: number) => void,
): void {
  $(host).replaceChildren(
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
      label.append(input, text);
      return label;
    }),
  );
}

function refresh(): void {
  $('help').hidden = !settings.help;
  refreshSensitivity();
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
  choice(
    'choose-situation',
    SITUATIONS.map((situation, i) => [i, situation.name] as const),
    () => settings.situation,
    (situation) => {
      settings.situation = situation;
      game.resetSituation();
    },
  );
  $('situation-hint').textContent = SITUATIONS[settings.situation].hint;
  $('help-controls').replaceChildren(
    ...rows([
      ['1 to 4', 'pick a rod'],
      ['Mouse up / down', 'slide the rod'],
      ['Mouse left / right', 'turn the rod'],
      ['Shift', 'move the previous rod too'],
    ]),
  );
  $('help-common').replaceChildren(
    ...rows(Object.values(ACTIONS).map((action) => [action.key, action.text] as const)),
    ...rows([['Esc', 'menu / play']]),
  );
  $('name-black').textContent = settings.team === 0 ? 'Black (you)' : 'Black';
  $('name-green').textContent = settings.team === 1 ? 'Green (you)' : 'Green';
  $('score-black').textContent = String(game.state[S.scoreBlack]);
  $('score-green').textContent = String(game.state[S.scoreGreen]);
  scene.setTeam(settings.team);
  saveSettings(settings);
}

game.onTick = (state) => {
  $('score-black').textContent = String(state[S.scoreBlack]);
  $('score-green').textContent = String(state[S.scoreGreen]);
};
game.onPlaced = () => {
  $('score-black').textContent = String(game.state[S.scoreBlack]);
  $('score-green').textContent = String(game.state[S.scoreGreen]);
};

let toastTimer = 0;
function toast(text: string): void {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $('toast').classList.remove('show'), 1400);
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

$('play').addEventListener('click', startPlay);

document.addEventListener('pointerlockchange', () => {
  playing = document.pointerLockElement === canvas;
  $('menu').hidden = playing;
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
  scene.setHeld(controls.held());
  scene.render(game.before, game.state, alpha);
  requestAnimationFrame(frame);
}

setTune({ maxSpeed: PLAY_MAX_SPEED, mouseMm: settings.mouseMm });
refresh();
requestAnimationFrame(frame);
