import {
  attackSign,
  LEG_LENGTH,
  R,
  RAD_PER_UNIT,
  type Recording,
  rodBase,
  S,
  SITUATIONS,
  TEAM_RODS,
  TICK_RATE,
  getTune,
  readTune,
  resetTune,
  setTune,
  type Tune,
  toMm,
} from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { KEY_HELP, RodControls } from './input/rod-controls.ts';
import { TableScene } from './scene.ts';
import {
  loadSettings,
  saveSettings,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  SLIDE_SPEED_MAX,
  SLIDE_SPEED_MIN,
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
const TUNE_KEY = 'pilkarzyk-tune';

const metres = (perTick: number) => (perTick * TICK_RATE) / 1000;
const perTick = (metresPerSecond: number) => (metresPerSecond * 1000) / TICK_RATE;
const metresPerSecond = (mmPerTick: number) => (mmPerTick * TICK_RATE) / 1000;
/** Speed of the foot for a rod spin in state units per tick. */
const footSpeed = (spin: number) => metresPerSecond(Math.abs(spin) * RAD_PER_UNIT * LEG_LENGTH);

interface TuneSlider {
  key: keyof Tune;
  label: string;
  min: number;
  max: number;
  step: number;
  show: (tune: Tune) => string;
  read: (tune: Tune) => number;
  write: (value: number) => Partial<Tune>;
}

const TUNE_SLIDERS: TuneSlider[] = [
  {
    key: 'stickiness',
    label: 'Player-ball stickiness',
    min: 0,
    max: 1,
    step: 0.01,
    show: (tune) => tune.stickiness.toFixed(2),
    read: (tune) => tune.stickiness,
    write: (value) => ({ stickiness: value }),
  },
  {
    key: 'ballMaxSpeed',
    label: 'Max ball speed',
    min: 4,
    max: 40,
    step: 0.5,
    show: (tune) => `${metres(tune.ballMaxSpeed).toFixed(1)} m/s`,
    read: (tune) => metres(tune.ballMaxSpeed),
    write: (value) => ({ ballMaxSpeed: perTick(value) }),
  },
  {
    key: 'hitSpeedKeep',
    label: 'Speed kept after a hit',
    min: 0.4,
    max: 1,
    step: 0.01,
    show: (tune) => tune.hitSpeedKeep.toFixed(2),
    read: (tune) => tune.hitSpeedKeep,
    write: (value) => ({ hitSpeedKeep: value }),
  },
  {
    key: 'mouseBall',
    label: 'Mouse-ball speed ratio',
    min: 0.2,
    max: 3,
    step: 0.05,
    show: (tune) => tune.mouseBall.toFixed(2),
    read: (tune) => tune.mouseBall,
    write: (value) => ({ mouseBall: value }),
  },
  {
    key: 'footBounce',
    label: 'Foot bounce',
    min: 0,
    max: 1,
    step: 0.01,
    show: (tune) => tune.footBounce.toFixed(2),
    read: (tune) => tune.footBounce,
    write: (value) => ({ footBounce: value }),
  },
  {
    key: 'footGrip',
    label: 'Foot grip',
    min: 0,
    max: 1,
    step: 0.01,
    show: (tune) => tune.footGrip.toFixed(2),
    read: (tune) => tune.footGrip,
    write: (value) => ({ footGrip: value }),
  },
  {
    key: 'trapSpeed',
    label: 'Trap speed',
    min: 0,
    max: 2,
    step: 0.05,
    show: (tune) => `${metres(tune.trapSpeed).toFixed(2)} m/s`,
    read: (tune) => metres(tune.trapSpeed),
    write: (value) => ({ trapSpeed: perTick(value) }),
  },
  {
    key: 'rollFriction',
    label: 'Roll friction',
    min: 0,
    max: 400,
    step: 5,
    show: (tune) => `${Math.round(tune.rollFriction * TICK_RATE * TICK_RATE)} mm/s²`,
    read: (tune) => tune.rollFriction * TICK_RATE * TICK_RATE,
    write: (value) => ({ rollFriction: value / (TICK_RATE * TICK_RATE) }),
  },
  {
    key: 'rollDrag',
    label: 'Roll drag',
    min: 0,
    max: 1,
    step: 0.01,
    show: (tune) => `${(tune.rollDrag * TICK_RATE).toFixed(2)} /s`,
    read: (tune) => tune.rollDrag * TICK_RATE,
    write: (value) => ({ rollDrag: value / TICK_RATE }),
  },
  {
    key: 'wallBounce',
    label: 'Wall bounce',
    min: 0,
    max: 1,
    step: 0.01,
    show: (tune) => tune.wallBounce.toFixed(2),
    read: (tune) => tune.wallBounce,
    write: (value) => ({ wallBounce: value }),
  },
  {
    key: 'wallSpeedKeep',
    label: 'Speed kept after a wall',
    min: 0.5,
    max: 1,
    step: 0.01,
    show: (tune) => tune.wallSpeedKeep.toFixed(2),
    read: (tune) => tune.wallSpeedKeep,
    write: (value) => ({ wallSpeedKeep: value }),
  },
  {
    key: 'slideMax',
    label: 'Max row speed',
    min: 0.3,
    max: 3,
    step: 0.05,
    show: (tune) => `${metres(tune.slideMax).toFixed(2)} m/s`,
    read: (tune) => metres(tune.slideMax),
    write: (value) => ({ slideMax: perTick(value) }),
  },
  {
    key: 'rodMaxSpin',
    label: 'Max flick speed',
    min: 4,
    max: 24,
    step: 0.5,
    show: (tune) => `${footSpeed(tune.rodMaxSpin).toFixed(1)} m/s`,
    read: (tune) => footSpeed(tune.rodMaxSpin),
    write: (value) => ({
      rodMaxSpin: Math.round((value * 1000) / TICK_RATE / LEG_LENGTH / RAD_PER_UNIT),
    }),
  },
  {
    key: 'rodFollow',
    label: 'Rod follow',
    min: 0.1,
    max: 1,
    step: 0.01,
    show: (tune) => tune.rodFollow.toFixed(2),
    read: (tune) => tune.rodFollow,
    write: (value) => ({ rodFollow: value }),
  },
];

function loadTune(): void {
  try {
    const saved = readTune(JSON.parse(localStorage.getItem(TUNE_KEY) ?? 'null'));
    if (saved) setTune(saved);
  } catch {
    resetTune();
  }
}

function saveTune(): void {
  try {
    localStorage.setItem(TUNE_KEY, JSON.stringify(getTune()));
  } catch {
    // The tune then lasts until the page closes.
  }
}

function applyTune(next: Partial<Tune>): void {
  setTune(next);
  saveTune();
  game.noteTuneChange();
  refreshDev();
}

function refreshDev(): void {
  $('dev').hidden = !devOpen;
  const tune = getTune();
  for (const slider of TUNE_SLIDERS) {
    const input = $<HTMLInputElement>(`tune-${slider.key}`);
    input.value = String(slider.read(tune));
    $(`tune-${slider.key}-value`).textContent = slider.show(tune);
  }
}

function buildDev(): void {
  $('dev-sliders').replaceChildren(
    ...TUNE_SLIDERS.map((slider) => {
      const label = document.createElement('label');
      const name = document.createElement('span');
      const output = document.createElement('output');
      const input = document.createElement('input');
      name.textContent = slider.label;
      output.id = `tune-${slider.key}-value`;
      input.id = `tune-${slider.key}`;
      input.type = 'range';
      input.min = String(slider.min);
      input.max = String(slider.max);
      input.step = String(slider.step);
      input.addEventListener('input', () => applyTune(slider.write(Number(input.value))));
      label.append(name, output, input);
      return label;
    }),
  );
  $('dev-reset').addEventListener('click', () => {
    resetTune();
    saveTune();
    game.noteTuneChange();
    refreshDev();
  });
}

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

let shownScore = '';
function updateReadout(): void {
  const s = game.state;
  $('r-tick').textContent = String(s[S.tick]);
  const ball = metresPerSecond(Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])));
  $('r-ball').textContent = `${ball.toFixed(1)} m/s`;
  $('r-flick').textContent = `${flickPeak.toFixed(1)} m/s`;
  if (s[S.shotCount] > 0) {
    const shot = metresPerSecond(toMm(s[S.shotSpeed])).toFixed(1);
    $('r-shot').textContent = `${shot} m/s, foot ${footSpeed(s[S.shotSpin]).toFixed(1)}`;
  }
  $('score-black').textContent = String(s[S.scoreBlack]);
  $('score-green').textContent = String(s[S.scoreGreen]);
  const score = `${s[S.scoreBlack]}:${s[S.scoreGreen]}`;
  if (score !== shownScore && s[S.goalTimer] > 0 && !game.replaying) toast('Goal!');
  shownScore = score;
}

// ---------------------------------------------------------------- replay

async function askBun(recording: Recording): Promise<string> {
  const response = await fetch('/api/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(recording),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result.finalHash;
}

game.onReplayEnd = async ({ recording, finalHash }) => {
  const same = finalHash === recording.finalHash;
  const local = same ? `Replay matches ${finalHash}` : `REPLAY DIFFERS: ${finalHash}`;
  toast(local, 5000);
  try {
    const bun = await askBun(recording);
    toast(`${local} · Bun ${bun === finalHash ? 'agrees' : `DIFFERS: ${bun}`}`, 5000);
  } catch {
    toast(`${local} · no answer from Bun`, 5000);
  }
};

function replay(): void {
  if (game.replaying) {
    game.stopReplay();
  } else if (!game.replayLastShot()) {
    toast('No shot to replay yet');
  }
}

function download(): void {
  const recording = game.lastShot();
  if (!recording) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(recording)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `pilkarzyk-shot-${recording.finalHash.slice(0, 8)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------- actions

function setSensitivity(value: number): void {
  const clamped = Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, value));
  settings.sensitivity = Math.round(clamped * 100) / 100;
  refresh();
}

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
  KeyG: {
    key: 'G',
    text: 'next situation',
    run: () => {
      settings.situation = (settings.situation + 1) % SITUATIONS.length;
      game.resetSituation();
      toast(SITUATIONS[settings.situation].name);
      refresh();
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
  KeyP: { key: 'P', text: 'replay last shot', run: replay },
  KeyO: {
    key: 'O',
    text: 'opponent moves',
    run: () => {
      settings.opponent = settings.opponent === 'still' ? 'pattern' : 'still';
      toast(settings.opponent === 'still' ? 'Opponent stands still' : 'Opponent moves');
      refresh();
    },
  },
  BracketLeft: { key: '[', text: '', run: () => nudgeSensitivity(-0.01) },
  BracketRight: { key: '[ ]', text: 'sensitivity', run: () => nudgeSensitivity(0.01) },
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

function nudgeSensitivity(by: number): void {
  setSensitivity(settings.sensitivity + by);
  toast(`Sensitivity ${settings.sensitivity.toFixed(2)}° per count`);
}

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
    'choose-opponent',
    [
      ['still', 'Stands still'],
      ['pattern', 'Moves'],
    ] as const,
    () => settings.opponent,
    (mode) => {
      settings.opponent = mode;
    },
  ),
  choices(
    'choose-replay',
    [
      [1, '1×'],
      [0.25, '¼'],
      [0.1, '⅒'],
    ] as const,
    () => settings.replaySpeed,
    (speed) => {
      settings.replaySpeed = speed;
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
  $<HTMLInputElement>('sensitivity').value = String(settings.sensitivity);
  $('sensitivity-value').textContent = `${settings.sensitivity.toFixed(2)}° per count`;
  $<HTMLInputElement>('slide-speed').value = String(settings.slideSpeed);
  $('slide-speed-value').textContent = `${settings.slideSpeed.toFixed(2)} mm per count`;
  $('help').hidden = !settings.help;
  refreshDev();
  $('help-controls').replaceChildren(...rows(KEY_HELP));
  $('help-common').replaceChildren(
    ...rows(
      Object.values(ACTIONS)
        .filter((a) => a.text)
        .map((a) => [a.key, a.text] as const),
    ),
    ...rows([['Esc', 'menu']]),
  );
  $('name-black').textContent = settings.team === 0 ? 'Black (you)' : 'Black';
  $('name-green').textContent = settings.team === 1 ? 'Green (you)' : 'Green';
  $('name-black').classList.toggle('me', settings.team === 0);
  $('name-green').classList.toggle('me', settings.team === 1);
  $<HTMLButtonElement>('download').disabled = game.lastShot() === null;
  scene.setTeam(settings.team);
  saveSettings(settings);
}

const slider = $<HTMLInputElement>('sensitivity');
slider.min = String(SENSITIVITY_MIN);
slider.max = String(SENSITIVITY_MAX);
slider.addEventListener('input', () => setSensitivity(Number(slider.value)));
const slideSlider = $<HTMLInputElement>('slide-speed');
slideSlider.min = String(SLIDE_SPEED_MIN);
slideSlider.max = String(SLIDE_SPEED_MAX);
slideSlider.addEventListener('input', () => {
  settings.slideSpeed = Math.round(Number(slideSlider.value) * 100) / 100;
  refresh();
});
$('download').addEventListener('click', download);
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

$('play').addEventListener('click', () => {
  // Browsers refuse a new capture for about a second after Esc.
  captureMouse().catch(() => toast('The browser is not ready, click Play again'));
});

document.addEventListener('pointerlockchange', () => {
  playing = document.pointerLockElement === canvas;
  $('menu').hidden = playing;
  if (playing) {
    (document.activeElement as HTMLElement | null)?.blur();
    game.start(performance.now());
  } else {
    game.pause();
    $('r-mouse').textContent = 'not captured';
    refresh();
  }
});

// ---------------------------------------------------------------- raw input

document.addEventListener('pointermove', (event) => {
  if (playing) queue.addMove(event);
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
  if (!playing && event.code === 'KeyD' && !event.repeat) {
    devOpen = !devOpen;
    refreshDev();
    return;
  }
  if (!playing || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  const action = ACTIONS[event.code];
  if (action) action.run();
  else queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: true });
});
document.addEventListener('keyup', (event) => {
  if (playing) queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: false });
});
window.addEventListener('blur', () => {
  if (playing) document.exitPointerLock();
});

// ---------------------------------------------------------------- frame loop

function frame(): void {
  const alpha = game.advance(performance.now());
  scene.setHeld(game.replaying ? [] : controls.held());
  scene.render(game.before, game.state, alpha);
  updateReadout();
  const banner = $('replay-banner');
  banner.hidden = !game.replaying;
  if (game.replaying) banner.textContent = `REPLAY ${settings.replaySpeed}×`;
  requestAnimationFrame(frame);
}

loadTune();
buildDev();
refresh();
requestAnimationFrame(frame);
