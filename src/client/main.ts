import { S, team_1, team_2, type Team } from '../core/index.ts';
import { type Seat, SEATS } from '../net/seats.ts';
import type { RoomState } from '../net/state.ts';
import { Game } from './game.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { KEY_ICONS } from './key-icons.ts';
import { KEY_GROUPS, type KeyGroup } from './keybinds.ts';
import { Lobby } from './lobby.ts';
import { MenuBlocks } from './menu-blocks.ts';
import { Online } from './online.ts';
import { TableScene } from './scene.ts';
import { COLOR_LIST, LOOK } from './palette.ts';
import {
  BALL_LOOKS,
  freeBallColor,
  loadSettings,
  readSensitivity,
  saveSettings,
  takenBallColors,
} from './settings.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const settings = loadSettings();

const canvas = byId<HTMLCanvasElement>('table');
const scene = new TableScene(canvas);
const queue = new InputQueue();
const controls = new RodControls();
/** The table for practice. It runs on this computer alone. */
const practice = new Game(queue, settings, controls);
/** The room with friends, and its match if one is on. */
const online: Online = new Online(queue, settings, controls, {
  room: followRoom,
  tossed: (by) => toast(`${by} threw the ball in`),
  lost() {
    if (inMatch) toast('Connection lost, trying again', true);
    lobby.say('The connection is lost. Trying again...');
  },
  back: hideToast,
  failed(trouble) {
    followRoom(null);
    // After any other trouble, a reload may still get the player back into the room.
    if (trouble === 'closed') forgetRoom();
    lobby.trouble(trouble);
  },
});
let inMatch = false;
/** Whether a note about waiting is on the screen. */
let waited = false;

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

// The stylesheet takes its colours from here.
for (const name of ['light', 'second', 'dark', 'text'] as const) {
  document.documentElement.style.setProperty(`--main-${name}`, LOOK[name]);
}

byId('panel-keys').append(...KEY_GROUPS.map(keyGroup));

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

/** A block that is one of several to choose from. */
function blockChoice(host: string, text: string, choose: () => void) {
  const label = document.createElement('label');
  label.dataset.block = 'dark';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = host;
  input.addEventListener('change', choose);
  const name = document.createElement('span');
  name.textContent = text;
  label.append(input, name);
  byId(host).append(label);
  return { label, input };
}

const ballChoices = BALL_LOOKS.map((look) => {
  const { label, input } = blockChoice('choose-ball', look, () => {
    settings.ball = look;
    applyColors();
    saveSettings(settings);
  });
  const preview = document.createElement('em');
  preview.dataset.block = 'ball';
  preview.dataset.look = look;
  label.prepend(preview);
  return { look, input, preview };
});

const swatches: { owner: Team | 'ball'; hex: string; input: HTMLInputElement }[] = [];

/** Shows the colours and the ball in the menu and on the table. A taken colour is off for the others. */
function applyColors(): void {
  const { colors, ball } = settings;
  settings.ballColor = freeBallColor('plain', settings.ballColor, colors);
  settings.diceColor = freeBallColor('dice', settings.diceColor, colors);
  const ballColor = ball === 'dice' ? settings.diceColor : settings.ballColor;
  for (const { owner, hex, input } of swatches) {
    input.checked = hex === (owner === 'ball' ? ballColor : colors[owner]);
    const taken = owner === 'ball' ? takenBallColors(ball, colors) : colors;
    input.disabled = !input.checked && taken.includes(hex);
  }
  for (const { look, input, preview } of ballChoices) {
    input.checked = look === ball;
    preview.dataset.color = look === 'dice' ? settings.diceColor : settings.ballColor;
  }
  byId('ball-color').hidden = ball !== 'plain' && ball !== 'dice';
  byId('ball-color-name').textContent = ball === 'dice' ? 'Dice' : 'Ball';
  scene.setTeamColors(colors);
  scene.setBall(ball, ballColor);
}

function addSwatches(owner: Team | 'ball', host: string): void {
  for (const { name, hex } of COLOR_LIST) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = host;
    input.title = name;
    input.setAttribute('aria-label', name);
    input.dataset.block = hex;
    input.addEventListener('change', () => {
      if (owner !== 'ball') settings.colors[owner] = hex;
      else if (settings.ball === 'dice') settings.diceColor = hex;
      else settings.ballColor = hex;
      applyColors();
      saveSettings(settings);
    });
    swatches.push({ owner, hex, input });
    byId(host).append(input);
  }
}

addSwatches(team_1, 'colors-team-1');
addSwatches(team_2, 'colors-team-2');
addSwatches('ball', 'colors-ball');

sensitivitySlider.addEventListener('input', () => {
  settings.mouseSensitivity = readSensitivity(sensitivitySlider.valueAsNumber);
  saveSettings(settings);
  refreshSensitivity();
});

const teamChoices = ([team_1, team_2] as const).map((team) => {
  const { input } = blockChoice('choose-team', team === team_1 ? 'team 1' : 'team 2', () => {
    settings.team = team;
    practice.reset();
    refresh();
  });
  return { team, input };
});

function refresh(): void {
  refreshSensitivity();
  applyColors();
  for (const { team, input } of teamChoices) input.checked = settings.team === team;
  byId('own-team').hidden = inMatch;
  const seat = currentSeat();
  scene.setSeat(seat);
  controls.setSlots(seat.slots);
  saveSettings(settings);
}

let toastTimer = 0;
/** Shows a line for a moment, or until the next one. */
function toast(text: string, stay = false): void {
  byId('toast').textContent = text;
  byId('toast').classList.add('show');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = window.setTimeout(hideToast, 1400);
}

function hideToast(): void {
  byId('toast').classList.remove('show');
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
 * Firefox takes the mouse away when Esc is let go. If the press that closes the settings had
 * already captured it, letting go would open them again, so the game waits for the key to be up.
 */
let escapeDown = false;

/**
 * Browsers may refuse the mouse right after Esc, as that key does not count as the player's
 * consent. The game runs anyway, and the next click or key asks again.
 */
function tryCapture(): void {
  if (!escapeDown && !mouseCaptured()) captureMouse().catch(() => {});
}

function closeSettings(): void {
  if (playing) return;
  playing = true;
  byId('menu').hidden = true;
  document.body.classList.add('playing');
  (document.activeElement as HTMLElement | null)?.blur();
  if (inMatch) online.start();
  else practice.start(performance.now());
  tryCapture();
}

function openSettings(): void {
  if (!playing) return;
  playing = false;
  byId('menu').hidden = false;
  document.body.classList.remove('playing');
  if (inMatch) online.pause();
  else practice.pause();
  refresh();
  if (mouseCaptured()) document.exitPointerLock();
}

document.addEventListener('pointerlockchange', () => {
  if (mouseCaptured()) {
    // The settings may have opened again before the browser answered.
    if (!playing) document.exitPointerLock();
    if (!waited) hideToast();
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
    escapeDown = true;
    if (playing) openSettings();
    else if (event.timeStamp - releasedAt > SAME_PRESS_MS) closeSettings();
    return;
  }
  if (!playing || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  tryCapture();
  if (event.code === 'KeyT') {
    // In a match this would give team 1 the ball.
    if (inMatch) return;
    practice.reset();
    toast('Reset');
  } else if (event.code === 'KeyR') {
    if (inMatch) online.toss();
    else practice.toss();
  } else queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: true });
});
document.addEventListener('keyup', (event) => {
  if (event.code === 'Escape') {
    escapeDown = false;
    if (playing) tryCapture();
    return;
  }
  if (playing) queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: false });
});
window.addEventListener('blur', () => {
  escapeDown = false;
  openSettings();
});

/** Goals plus the pause of the last frame, to notice a ball that left play without a goal. */
let lastGoals = 0;
let wasPaused = false;

function announceOut(settled: ArrayLike<number>): void {
  const goals = settled[S.score_team_1] + settled[S.score_team_2];
  const paused = settled[S.goalTimer] > 0;
  if (paused && !wasPaused && goals === lastGoals) toast('Out of play');
  lastGoals = goals;
  wasPaused = paused;
}

const watching = () => inMatch && online.seat === null;

/** Whose rows this player has and sees the table from. Watchers stand with team 1. */
function currentSeat(): Seat {
  if (inMatch) return online.seat ?? SEATS['1v1'][0];
  return SEATS['1v1'][settings.team];
}

/** Goes from practice to the match and back, as the room says. */
function followRoom(room: RoomState | null): void {
  const { code, id } = online;
  lobby.show(room && { code: code!, you: id!, state: room });
  if (room) history.replaceState(null, '', Online.link(code!));

  if (room?.playing && !inMatch) {
    practice.pause();
    inMatch = true;
    lastGoals = 0;
    if (playing) online.start();
    else closeSettings();
    // The browser gives the mouse away only after a click, which guests may not have made yet.
    window.setTimeout(() => {
      if (playing && inMatch && !mouseCaptured()) toast('Click to take the mouse', true);
    }, 500);
  } else if (!room?.playing && inMatch) {
    inMatch = false;
    online.pause();
    hideToast();
    if (playing) openSettings();
    openTab(byId<HTMLButtonElement>('tab-online'));
  }
  const waiting = inMatch && room!.waiting;
  if (waiting) toast('Waiting for a player', true);
  else if (inMatch && waited) hideToast();
  waited = waiting;
  refresh();
}

const forgetRoom = () => history.replaceState(null, '', location.pathname);

function enterRoom(code: string | null): void {
  lobby.say(code === null ? 'Opening a room...' : 'Joining the room...');
  void online.enter(code);
}

const lobby = new Lobby(settings.name, {
  create: () => enterRoom(null),
  leave() {
    online.leave();
    followRoom(null);
    forgetRoom();
  },
  sit: online.sit,
  choose: online.choose,
  begin: online.begin,
  end: online.end,
  rename(name) {
    settings.name = name.trim();
    saveSettings(settings);
    online.rename();
  },
});

function frame(): void {
  const now = performance.now();
  online.frame(now);
  scene.setHeld(watching() ? [] : controls.held(), inMatch ? online.state : practice.state);
  if (inMatch) {
    announceOut(online.settled);
    scene.setScore(online.settled[S.score_team_1], online.settled[S.score_team_2]);
    scene.render(online.state, online.state, 0);
  } else {
    const alpha = practice.advance(now);
    const { state, before } = practice;
    announceOut(state);
    scene.setScore(state[S.score_team_1], state[S.score_team_2]);
    scene.render(before, state, alpha);
  }
  if (!playing) for (const part of blocks) part.render();
  requestAnimationFrame(frame);
}

refresh();
const invited = Online.invited();
if (invited) {
  openTab(byId<HTMLButtonElement>('tab-online'));
  enterRoom(invited);
}
const blocks = ['tab-blocks', 'panel-blocks'].map(
  (id) => new MenuBlocks(byId<HTMLCanvasElement>(id)),
);
requestAnimationFrame(frame);
