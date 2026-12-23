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
  toMm,
} from '../core/index.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { createSchemes } from './input/schemes.ts';
import { TableScene } from './scene.ts';
import { loadSettings, saveSettings, SENSITIVITY_MAX, SENSITIVITY_MIN } from './settings.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const settings = loadSettings();
const schemes = createSchemes();
const currentScheme = () => schemes.find((s) => s.id === settings.scheme) ?? schemes[0];
if (!SITUATIONS[settings.situation]) settings.situation = 0;

const canvas = $<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const game = new Game(queue, settings, currentScheme());

let playing = false;

const metresPerSecond = (mmPerTick: number) => (mmPerTick * TICK_RATE) / 1000;
/** Speed of the foot for a rod spin in state units per tick. */
const footSpeed = (spin: number) => metresPerSecond(Math.abs(spin) * RAD_PER_UNIT * LEG_LENGTH);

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

function setScheme(id: string): void {
  settings.scheme = id;
  game.setScheme(currentScheme());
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
  Tab: {
    key: 'Tab',
    text: 'switch scheme',
    run: () => {
      const next = schemes[(schemes.indexOf(currentScheme()) + 1) % schemes.length];
      setScheme(next.id);
      toast(next.name);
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
    'choose-scheme',
    schemes.map((s) => [s.id, s.name] as const),
    () => currentScheme().id,
    setScheme,
  ),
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
  const scheme = currentScheme();
  for (const update of refreshChoices) update();
  $('scheme-summary').textContent = scheme.summary;
  $('situation-hint').textContent = SITUATIONS[settings.situation].hint;
  $<HTMLInputElement>('sensitivity').value = String(settings.sensitivity);
  $('sensitivity-value').textContent = `${settings.sensitivity.toFixed(2)}° per count`;
  $('help').hidden = !settings.help;
  $('help-title').textContent = scheme.name;
  $('help-scheme').replaceChildren(...rows(scheme.keys));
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
$('download').addEventListener('click', download);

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
// Pointer events report only the first of several buttons, mouse events report each.
for (const type of ['mousedown', 'mouseup'] as const) {
  document.addEventListener(type, (event) => {
    if (!playing) return;
    event.preventDefault();
    queue.add({
      t: event.timeStamp,
      type: 'button',
      button: event.button,
      down: type === 'mousedown',
    });
  });
}
document.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('keydown', (event) => {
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
  scene.setHeld(game.replaying ? [] : currentScheme().held());
  scene.render(game.before, game.state, alpha);
  updateReadout();
  const banner = $('replay-banner');
  banner.hidden = !game.replaying;
  if (game.replaying) banner.textContent = `REPLAY ${settings.replaySpeed}×`;
  requestAnimationFrame(frame);
}

refresh();
requestAnimationFrame(frame);
