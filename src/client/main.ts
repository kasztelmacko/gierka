import {
  figureGap,
  LEG_LENGTH,
  R,
  RAD_PER_UNIT,
  rodBase,
  S,
  TICK_RATE,
  DEFAULT_TUNE,
  resetTune,
  setTune,
  toMm,
  HOLD_PARAM_MAX,
  HOLD_PARAM_MIN,
} from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { LAB_ROD, LAB_SLOT, PLAY_SCOPE, predictPath } from './lab.ts';
import { TableScene } from './scene.ts';
import { mmPerCount, MouseStroke, MouseVelocity } from './input/mouse-velocity.ts';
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
settings.team = 0;

const canvas = $<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
controls.lockTo(LAB_SLOT);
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
  setTune({ mouseMm: settings.mouseMm });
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

const HOLD_SLIDERS = [
  ['heldSlideResist', 'Held slide resistance'],
  ['heldSpinResist', 'Held turn resistance'],
  ['heldDamping', 'Held damping'],
  ['freeSlideResist', 'Unheld slide resistance'],
  ['freeSpinResist', 'Unheld turn resistance'],
  ['freeDamping', 'Unheld damping'],
] as const;

function holdTune() {
  return {
    heldSlideResist: settings.heldSlideResist,
    heldSpinResist: settings.heldSpinResist,
    heldDamping: settings.heldDamping,
    freeSlideResist: settings.freeSlideResist,
    freeSpinResist: settings.freeSpinResist,
    freeDamping: settings.freeDamping,
  };
}

function refreshDev(): void {
  $('dev').hidden = !devOpen;
  refreshSensitivity();
  $<HTMLInputElement>('tune-speed').value = String(settings.maxBallSpeed);
  $('tune-speed-value').textContent = `0 to ${settings.maxBallSpeed} m/s`;
  for (const [key] of HOLD_SLIDERS) {
    $<HTMLInputElement>(`tune-${key}`).value = String(settings[key]);
    $(`tune-${key}-value`).textContent = settings[key].toFixed(2);
  }
}

function setMaxBallSpeed(value: number): void {
  const previous = settings.maxBallSpeed;
  settings.maxBallSpeed = Math.round(Math.min(20, Math.max(5, value)) * 2) / 2;
  setTune({ maxSpeed: settings.maxBallSpeed });
  game.rescaleBall(previous, settings.maxBallSpeed);
  saveSettings(settings);
  refreshDev();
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

  const speedLabel = document.createElement('label');
  const speedName = document.createElement('span');
  const speedOutput = document.createElement('output');
  const speedInput = document.createElement('input');
  speedName.textContent = 'Max ball speed';
  speedOutput.id = 'tune-speed-value';
  speedInput.id = 'tune-speed';
  speedInput.type = 'range';
  speedInput.min = '5';
  speedInput.max = '20';
  speedInput.step = '0.5';
  speedInput.addEventListener('input', () => {
    setMaxBallSpeed(Number(speedInput.value));
  });
  speedLabel.append(speedName, speedOutput, speedInput);

  const holdLabels = HOLD_SLIDERS.map(([key, title]) => {
    const holdLabel = document.createElement('label');
    const holdName = document.createElement('span');
    const holdOutput = document.createElement('output');
    const holdInput = document.createElement('input');
    holdName.textContent = title;
    holdOutput.id = `tune-${key}-value`;
    holdInput.id = `tune-${key}`;
    holdInput.type = 'range';
    holdInput.min = String(HOLD_PARAM_MIN);
    holdInput.max = String(HOLD_PARAM_MAX);
    holdInput.step = '0.01';
    holdInput.addEventListener('input', () => {
      settings[key] = Math.round(Number(holdInput.value) * 100) / 100;
      setTune({ [key]: settings[key] });
      saveSettings(settings);
      refreshDev();
    });
    holdLabel.append(holdName, holdOutput, holdInput);
    return holdLabel;
  });

  $('dev-sliders').replaceChildren(label, speedLabel, ...holdLabels);
  $('dev-reset').addEventListener('click', () => {
    setSensitivity(0.15);
    const previous = settings.maxBallSpeed;
    settings.maxBallSpeed = 10;
    resetTune();
    setTune({ maxSpeed: 10, mouseMm: 0.15 });
    settings.heldSlideResist = DEFAULT_TUNE.heldSlideResist;
    settings.heldSpinResist = DEFAULT_TUNE.heldSpinResist;
    settings.heldDamping = DEFAULT_TUNE.heldDamping;
    settings.freeSlideResist = DEFAULT_TUNE.freeSlideResist;
    settings.freeSpinResist = DEFAULT_TUNE.freeSpinResist;
    settings.freeDamping = DEFAULT_TUNE.freeDamping;
    game.rescaleBall(previous, 10);
    saveSettings(settings);
    refreshDev();
  });
}

$('menu-sensitivity').addEventListener('input', () => {
  setSensitivity(Number($<HTMLInputElement>('menu-sensitivity').value));
});
$('menu-dpi').addEventListener('input', () => {
  setDpi(Number($<HTMLInputElement>('menu-dpi').value));
});
$('menu-enemy-held').addEventListener('change', () => {
  setEnemyHeld(true);
});
$('menu-enemy-free').addEventListener('change', () => {
  setEnemyHeld(false);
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

let hitSpeed = 0;
let hitMouse = 0;
let hitStrokeMm = 0;
let hitStrokeMs = 0;
let awaitingHit = true;
let pathVx = 0;
let pathVy = 0;
let pathOn = false;

function clearHitPath(): void {
  pathVx = 0;
  pathVy = 0;
  pathOn = false;
  scene.clearPath();
}

function refreshHitPath(): void {
  if (!pathOn) return;
  if (game.vectorMode) {
    scene.showPath(predictPath(game.state, pathVx, pathVy, settings.enemyHeld));
    return;
  }
  const vx = game.state[S.ballVX];
  const vy = game.state[S.ballVY];
  if (vx === 0 && vy === 0) {
    scene.clearPath();
    return;
  }
  scene.showPath(predictPath(game.state, vx, vy, settings.enemyHeld));
}

game.onTick = (state) => {
  scene.pushTrail(state);
  const fastest = footSpeed(Math.max(0, state[rodBase(LAB_ROD) + R.spin]));
  if (fastest < FLICK_MIN) {
    quietTicks++;
  } else {
    if (quietTicks > TICK_RATE / 16) flickPeak = 0;
    quietTicks = 0;
    flickPeak = Math.max(flickPeak, fastest);
  }
  if (figureGap(state, PLAY_SCOPE) > 0.02) awaitingHit = true;
};
game.onHit = (vx, vy) => {
  const speed = metresPerSecond(Math.hypot(toMm(vx), toMm(vy)));
  if (awaitingHit) {
    hitSpeed = 0;
    awaitingHit = false;
  }
  if (speed < hitSpeed) return;
  hitSpeed = speed;
  hitMouse = mouseVelocity.lastSpeed();
  const stroke = mouseStroke.read(performance.now(), settings.mouseDpi, false);
  hitStrokeMm = stroke.mm;
  hitStrokeMs = stroke.ms;
  scene.showHit(toMm(vx), toMm(vy), speed);
  pathVx = vx;
  pathVy = vy;
  pathOn = true;
  refreshHitPath();
};
game.onPlaced = (state) => {
  scene.resetTrail(state);
  hitSpeed = 0;
  hitMouse = 0;
  hitStrokeMm = 0;
  hitStrokeMs = 0;
  awaitingHit = true;
  scene.showHit(0, 0, 0);
  clearHitPath();
};
scene.resetTrail(game.state);

const mouseVelocity = new MouseVelocity();
const mouseStroke = new MouseStroke();

function noteMouse(dx: number, dy: number, t: number): void {
  mouseVelocity.sample({ x: dx, y: dy }, t, settings.mouseDpi);
  mouseStroke.note(dx, dy, t);
}

function updateReadout(): void {
  const s = game.state;
  $('r-tick').textContent = String(s[S.tick]);
  const now = performance.now();
  const stroke = mouseStroke.read(now, settings.mouseDpi);
  $('r-mode').textContent = game.vectorMode ? 'vector' : 'kick';
  $('r-ball').textContent = hitSpeed > 0 ? `${hitSpeed.toFixed(2)} m/s` : 'none yet';
  $('r-mouse-speed').textContent = `${mouseVelocity.speed(now).toFixed(2)} m/s`;
  $('r-mouse-dist').textContent = `${stroke.mm.toFixed(1)} mm`;
  $('r-mouse-time').textContent = `${stroke.ms.toFixed(0)} ms`;
  $('r-flick').textContent = `${flickPeak.toFixed(1)} m/s`;
  $('r-shot').textContent =
    hitSpeed > 0
      ? `${hitMouse.toFixed(2)} m/s, ${hitStrokeMm.toFixed(1)} mm in ${hitStrokeMs.toFixed(0)} ms`
      : 'none yet';
  $('r-enemy').textContent = settings.enemyHeld ? 'held' : 'unheld';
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
      toast('Ball back in front of the figure');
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
  KeyV: {
    key: 'V',
    text: 'vector / kick',
    run: () => {
      game.setVectorMode(!game.vectorMode);
      hitSpeed = 0;
      awaitingHit = true;
      scene.showHit(0, 0, 0);
      clearHitPath();
      toast(game.vectorMode ? 'Vector mode' : 'Kick mode');
    },
  },
  KeyE: {
    key: 'E',
    text: 'enemy held / unheld',
    run: () => setEnemyHeld(!settings.enemyHeld),
  },
};

function setEnemyHeld(held: boolean): void {
  settings.enemyHeld = held;
  saveSettings(settings);
  refreshEnemyHold();
  toast(held ? 'Enemy row held' : 'Enemy row unheld');
}

function refreshEnemyHold(): void {
  $<HTMLInputElement>('menu-enemy-held').checked = settings.enemyHeld;
  $<HTMLInputElement>('menu-enemy-free').checked = !settings.enemyHeld;
  $('r-enemy').textContent = settings.enemyHeld ? 'held' : 'unheld';
}

// ---------------------------------------------------------------- menu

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
  $('help').hidden = !settings.help;
  refreshSensitivity();
  refreshDev();
  $('help-controls').replaceChildren(
    ...rows([
      ['Mouse up / down', 'slide the rod'],
      ['Mouse left / right', 'turn the rod'],
      ['Arrow keys', 'move the ball one pixel'],
      ['V', 'vector mode or kick mode'],
      ['E', 'enemy row held or unheld'],
    ]),
  );
  refreshEnemyHold();
  $('help-common').replaceChildren(
    ...rows(
      Object.values(ACTIONS).map((a) => [a.key, a.text] as const),
    ),
    ...rows([['Esc', 'menu / play']]),
  );
  scene.setTeam(0);
  saveSettings(settings);
}

$('open-dev').addEventListener('click', () => {
  devOpen = !devOpen;
  refreshDev();
});

// ---------------------------------------------------------------- mouse capture

/** Asks for movement without the system's acceleration, and settles for normal movement. */
async function captureMouse(): Promise<void> {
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
    mouseStroke.reset();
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

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

function nudgeFromArrow(code: string): void {
  const px = scene.mmPerPixel(toMm(game.state[S.ballX]), toMm(game.state[S.ballY]));
  const x = (code === 'ArrowRight' ? 1 : 0) - (code === 'ArrowLeft' ? 1 : 0);
  // Up the screen is −y for the black side, matching mouse-up slide.
  const y = (code === 'ArrowDown' ? 1 : 0) - (code === 'ArrowUp' ? 1 : 0);
  game.nudgeBall(x * px.x, y * px.y);
  hitSpeed = 0;
  scene.showHit(0, 0, 0);
  clearHitPath();
}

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
  if (ARROWS.has(event.code)) {
    nudgeFromArrow(event.code);
    return;
  }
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
  refreshHitPath();
  updateReadout();
  requestAnimationFrame(frame);
}

resetTune();
setTune({ maxSpeed: settings.maxBallSpeed, mouseMm: settings.mouseMm, ...holdTune() });
buildDev();
refresh();
requestAnimationFrame(frame);
