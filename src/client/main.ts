import {
  attackSign,
  LEG_LENGTH,
  R,
  RAD_PER_UNIT,
  rodBase,
  S,
  SITUATIONS,
  TEAM_RODS,
  TICK_RATE,
  resetTune,
  toMm,
} from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { KEY_HELP, RodControls } from './input/rod-controls.ts';
import { TableScene } from './scene.ts';
import { mmPerCount, MouseVelocity } from './input/mouse-velocity.ts';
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

const settings = loadSettings();
if (!SITUATIONS[settings.situation]) settings.situation = 0;

const canvas = $<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
const game = new Game(queue, settings, controls);

let playing = false;
let devOpen = false;
/** Esc that just left play must not start play again on the same press. */
let ignoreMenuEsc = false;
const metresPerSecond = (mmPerTick: number) => (mmPerTick * TICK_RATE) / 1000;
/** Speed of the foot for a rod spin in state units per tick. */
const footSpeed = (spin: number) => metresPerSecond(Math.abs(spin) * RAD_PER_UNIT * LEG_LENGTH);

function sensitivityLabel(): string {
  const travel = mmPerCount(settings.mouseMm, settings.mouseDpi, MOUSE_DPI_DEFAULT);
  return `${travel.toFixed(2)} mm per count`;
}

function setSensitivity(value: number): void {
  settings.mouseMm = Math.round(Math.min(MOUSE_MM_MAX, Math.max(MOUSE_MM_MIN, value)) * 100) / 100;
  saveSettings(settings);
  refreshSensitivity();
}

function refreshSensitivity(): void {
  $<HTMLInputElement>('menu-sensitivity').value = String(settings.mouseMm);
  $('menu-sensitivity-value').textContent = sensitivityLabel();
  $<HTMLInputElement>('tune-mouse').value = String(settings.mouseMm);
  $('tune-mouse-value').textContent = sensitivityLabel();
  $<HTMLInputElement>('menu-dpi').value = String(settings.mouseDpi);
  $('menu-dpi-value').textContent = `${settings.mouseDpi} DPI`;
}

function setDpi(value: number): void {
  const dpi = Math.round(value);
  settings.mouseDpi = Math.min(MOUSE_DPI_MAX, Math.max(MOUSE_DPI_MIN, dpi || settings.mouseDpi));
  saveSettings(settings);
  refreshSensitivity();
}

function refreshDev(): void {
  $('dev').hidden = !devOpen;
  refreshSensitivity();
}

function buildDev(): void {
  const label = document.createElement('label');
  const name = document.createElement('span');
  const output = document.createElement('output');
  const input = document.createElement('input');
  name.textContent = 'Mouse to ball';
  output.id = 'tune-mouse-value';
  input.id = 'tune-mouse';
  input.type = 'range';
  input.min = String(MOUSE_MM_MIN);
  input.max = String(MOUSE_MM_MAX);
  input.step = '0.01';
  input.addEventListener('input', () => {
    setSensitivity(Number(input.value));
  });
  label.append(name, output, input);
  $('dev-sliders').replaceChildren(label);
  $('dev-reset').addEventListener('click', () => {
    setSensitivity(0.25);
    resetTune();
    refreshDev();
  });
}

$('menu-sensitivity').addEventListener('input', () => {
  setSensitivity(Number($<HTMLInputElement>('menu-sensitivity').value));
});
$('menu-dpi').addEventListener('input', () => {
  setDpi(Number($<HTMLInputElement>('menu-dpi').value));
});

// ---------------------------------------------------------------- messages

let toastTimer: Timer | undefined;
function toast(text: string, ms = 1600): void {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}

// ---------------------------------------------------------------- readout

/** Fastest foot of the current or latest forward swing of the player's rods. */
let flickPeak = 0;
let quietTicks = 0;
const FLICK_MIN = 0.4;

game.onTick = (state) => {
  scene.pushTrail(state);
  const forward = attackSign(settings.team);
  let fastest = 0;
  for (const rod of TEAM_RODS[settings.team]) {
    fastest = Math.max(fastest, footSpeed(Math.max(0, forward * state[rodBase(rod) + R.spin])));
  }
  if (fastest < FLICK_MIN) {
    quietTicks++;
  } else {
    if (quietTicks > TICK_RATE / 16) flickPeak = 0;
    quietTicks = 0;
    flickPeak = Math.max(flickPeak, fastest);
  }
};
game.onPlaced = (state) => scene.resetTrail(state);
scene.setGraphics(settings.graphics);
scene.resetTrail(game.state);

const mouseVelocity = new MouseVelocity();

function noteMouse(dx: number, dy: number, t: number): void {
  mouseVelocity.sample({ x: dx, y: dy }, t, settings.mouseDpi);
}

function mouseSpeedNow(now: number): number {
  return mouseVelocity.speed(now);
}

let shownScore = '';
function updateReadout(): void {
  const s = game.state;
  $('r-tick').textContent = String(s[S.tick]);
  const ball = metresPerSecond(Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])));
  $('r-ball').textContent = `${ball.toFixed(1)} m/s`;
  $('r-mouse-speed').textContent = `${mouseSpeedNow(performance.now()).toFixed(2)} m/s`;
  $('r-flick').textContent = `${flickPeak.toFixed(1)} m/s`;
  if (s[S.shotCount] > 0) {
    const shot = metresPerSecond(toMm(s[S.shotSpeed])).toFixed(1);
    $('r-shot').textContent = `${shot} m/s, foot ${footSpeed(s[S.shotSpin]).toFixed(1)}`;
  }
  $('score-black').textContent = String(s[S.scoreBlack]);
  $('score-green').textContent = String(s[S.scoreGreen]);
  const score = `${s[S.scoreBlack]}:${s[S.scoreGreen]}`;
  if (score !== shownScore && s[S.goalTimer] > 0) toast('Goal!');
  shownScore = score;
}

// ---------------------------------------------------------------- actions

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
  KeyD: {
    key: 'D',
    text: 'dev center',
    run: () => {
      devOpen = !devOpen;
      refresh();
    },
  },
};

// ---------------------------------------------------------------- menu

function choices<T>(
  id: string,
  options: readonly (readonly [value: T, label: string])[],
  current: () => T,
  choose: (value: T) => void,
): () => void {
  const buttons = options.map(([value, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      choose(value);
      refresh();
    });
    return button;
  });
  $(id).replaceChildren(...buttons);
  return () =>
    buttons.forEach((button, i) =>
      button.setAttribute('aria-pressed', String(options[i][0] === current())),
    );
}

const refreshChoices = [
  choices(
    'choose-team',
    [
      [0, 'Black'],
      [1, 'Green'],
    ] as const,
    () => settings.team,
    (team) => {
      if (team === settings.team) return;
      settings.team = team;
      game.clearScore();
    },
  ),
  choices(
    'choose-graphics',
    [
      ['full', 'Full'],
      ['fast', 'Fast'],
    ] as const,
    () => settings.graphics,
    (level) => {
      settings.graphics = level;
      scene.setGraphics(level);
    },
  ),
  choices(
    'choose-mouse',
    [
      [true, 'Off'],
      [false, 'On'],
    ] as const,
    () => settings.mouseRaw,
    (raw) => {
      settings.mouseRaw = raw;
    },
  ),
  choices(
    'choose-situation',
    SITUATIONS.map((s, i) => [i, s.name] as const),
    () => settings.situation,
    (i) => {
      settings.situation = i;
      game.resetSituation();
    },
  ),
];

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

function refresh(): void {
  for (const update of refreshChoices) update();
  $('situation-hint').textContent = SITUATIONS[settings.situation].hint;
  $('help').hidden = !settings.help;
  refreshSensitivity();
  refreshDev();
  $('help-controls').replaceChildren(...rows(KEY_HELP));
  $('help-common').replaceChildren(
    ...rows(
      Object.values(ACTIONS)
        .filter((a) => a.text)
        .map((a) => [a.key, a.text] as const),
    ),
    ...rows([['Esc', 'menu / play']]),
  );
  $('name-black').textContent = settings.team === 0 ? 'Black (you)' : 'Black';
  $('name-green').textContent = settings.team === 1 ? 'Green (you)' : 'Green';
  $('name-black').classList.toggle('me', settings.team === 0);
  $('name-green').classList.toggle('me', settings.team === 1);
  scene.setTeam(settings.team);
  saveSettings(settings);
}

$('open-dev').addEventListener('click', () => {
  devOpen = !devOpen;
  refreshDev();
});

// ---------------------------------------------------------------- mouse capture

/** Asks for movement without the system's acceleration, and settles for normal movement. */
async function captureMouse(): Promise<void> {
  if (!settings.mouseRaw) {
    await canvas.requestPointerLock();
    $('r-mouse').textContent = 'system acceleration';
    return;
  }
  // A browser that does not know the option ignores it silently, but then never reads it.
  let known = false;
  const options = {
    get unadjustedMovement() {
      known = true;
      return true;
    },
  };
  try {
    await canvas.requestPointerLock(options);
  } catch (error) {
    if ((error as DOMException).name !== 'NotSupportedError') throw error;
    known = false;
    await canvas.requestPointerLock();
  }
  $('r-mouse').textContent = known ? 'raw' : 'system acceleration';
}

function startPlay(): void {
  // Browsers refuse a new capture for about a second after Esc.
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
    mouseVelocity.reset();
    $('r-mouse').textContent = 'not captured';
    refresh();
  }
});

// ---------------------------------------------------------------- raw input

document.addEventListener('pointermove', (event) => {
  if (!playing) return;
  queue.addMove(event);
  const samples = event.getCoalescedEvents?.() ?? [];
  let restX = event.movementX;
  let restY = event.movementY;
  if (samples.length === 0) {
    noteMouse(event.movementX, event.movementY, event.timeStamp);
    return;
  }
  for (const sample of samples) {
    restX -= sample.movementX;
    restY -= sample.movementY;
    noteMouse(sample.movementX, sample.movementY, sample.timeStamp);
  }
  if (restX !== 0 || restY !== 0) noteMouse(restX, restY, event.timeStamp);
});
// Buttons do nothing during play, not even the browser's own scrolling or going back.
for (const type of ['mousedown', 'mouseup'] as const) {
  document.addEventListener(type, (event) => {
    if (playing && !(event.target instanceof Node && $('dev').contains(event.target))) {
      event.preventDefault();
    }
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
  if (!playing && event.code === 'KeyD' && !event.repeat) {
    devOpen = !devOpen;
    refreshDev();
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

// ---------------------------------------------------------------- frame loop

function frame(): void {
  const alpha = game.advance(performance.now());
  scene.setHeld(controls.held());
  scene.render(game.before, game.state, alpha);
  updateReadout();
  requestAnimationFrame(frame);
}

resetTune();
buildDev();
refresh();
requestAnimationFrame(frame);
