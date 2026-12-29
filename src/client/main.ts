import { S } from '../core/index.ts';
import { colorOfBall, readLook, type TableLook } from '../net/look.ts';
import { type Seat, WHOLE } from '../net/seats.ts';
import { freePlace, type RoomState } from '../net/state.ts';
import { Countdown } from './countdown.ts';
import { byId } from './dom.ts';
import { Game } from './game.ts';
import { GpuNotice } from './gpu-notice.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { KEY_ICONS } from './key-icons.ts';
import { KEY_GROUPS, type KeyGroup } from './keybinds.ts';
import { Lobby } from './lobby.ts';
import { LookPicker } from './look-picker.ts';
import { MenuBlocks } from './menu-blocks.ts';
import { Meter } from './meter.ts';
import { Online } from './online.ts';
import { TableScene } from './scene.ts';
import { LOOK } from './palette.ts';
import { loadSettings, readSensitivity, saveSettings } from './settings.ts';

// The stylesheet takes its colours from here.
for (const name of ['light', 'second', 'dark', 'text'] as const) {
  document.documentElement.style.setProperty(`--main-${name}`, LOOK[name]);
}

const gpuNotice = new GpuNotice();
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
const meter = new Meter(byId('meter'));
const countdown = new Countdown(byId('countdown'));
/** The room this player is in, in its lobby or its match. */
let room: RoomState | null = null;
let inMatch = false;
/** Whether a note about waiting is on the screen. */
let waited = false;

type Screen = 'start' | 'lobby' | 'settings' | 'play';
let screen: Screen = 'start';
/** Where Esc leads from the settings. */
let behind: Exclude<Screen, 'settings'> = 'start';
/** The game runs exactly while no menu is open. */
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

byId('panel-keys').append(...KEY_GROUPS.map(keyGroup));

/** The other tabs in the same list close. */
function openTab(tab: HTMLButtonElement): void {
  for (const other of tabsBeside(tab)) {
    const open = other === tab;
    other.setAttribute('aria-selected', String(open));
    other.tabIndex = open ? 0 : -1;
    byId(other.getAttribute('aria-controls')!).hidden = !open;
  }
}

const tabsBeside = (tab: HTMLButtonElement) => [
  ...tab.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]:not([hidden])'),
];

for (const tab of document.querySelectorAll<HTMLButtonElement>('[role=tab]')) {
  tab.addEventListener('click', () => openTab(tab));
  tab.addEventListener('keydown', (event) => {
    const by = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
    if (by === 0) return;
    const tabs = tabsBeside(tab);
    const next = tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length];
    openTab(next);
    next.focus();
  });
}

/** The next room of this player, and practice, look the same. */
function keepLook(look: TableLook): void {
  // The ball may be where the other arena has a wall.
  if (look.arena !== settings.arena) practice.reset();
  Object.assign(settings, look);
  saveSettings(settings);
}

const practiceLook = new LookPicker(byId('panel-practice'), (look) => {
  keepLook(look);
  refresh();
});

/** In a room, the host picks the look in the lobby instead. */
function refreshPracticeTab(): void {
  const tab = byId<HTMLButtonElement>('tab-practice');
  if (room && tab.ariaSelected === 'true') openTab(byId<HTMLButtonElement>('tab-keys'));
  tab.hidden = byId('tab-practice-stick').hidden = room !== null;
  practiceLook.show(readLook(settings), true);
}

/** The look of the room, or that of practice. */
const currentLook = (): TableLook => (room ? readLook(JSON.parse(room.look)) : settings);

sensitivitySlider.addEventListener('input', () => {
  settings.mouseSensitivity = readSensitivity(sensitivitySlider.valueAsNumber);
  saveSettings(settings);
  refreshSensitivity();
});

function refresh(): void {
  refreshSensitivity();
  const look = currentLook();
  scene.setArena(look.arena);
  scene.setTeamColors(look.colors);
  scene.setBall(look.ball, colorOfBall(look.ball, look));
  const seat = currentSeat();
  scene.setSeat(seat);
  controls.setSlots(seat.slots);
  refreshExits();
  refreshPracticeTab();
}

/** The buttons under the settings, which depend on where the player came from. */
function refreshExits(): void {
  byId('take-place').hidden = !(watching() && room!.waiting);
  byId('end-match').hidden = !(inMatch && room!.host === online.id);
  byId('exit').querySelector('span')!.textContent = inMatch ? 'leave game' : room ? 'lobby' : 'start menu';
  const back = { start: 'the start menu', lobby: 'the lobby', play: inMatch ? 'the game' : 'practice' }[behind];
  byId('esc-note').textContent = `Esc goes back to ${back}.`;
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
  if (!escapeDown && !gpuNotice.open && !mouseCaptured()) captureMouse().catch(() => {});
}

function show(next: Screen): void {
  if (next === 'settings' && screen !== 'settings') behind = screen;
  screen = next;
  byId('menu').hidden = next === 'play';
  for (const name of ['start', 'lobby', 'settings'] as const) byId(`screen-${name}`).hidden = name !== next;
  refresh();
}

/** Closes the menu. The game runs from here on. */
function play(): void {
  if (playing) return;
  playing = true;
  show('play');
  document.body.classList.add('playing');
  (document.activeElement as HTMLElement | null)?.blur();
  if (inMatch) online.start();
  else practice.start(performance.now());
  tryCapture();
}

/** Opens a menu, and stops the game if it was running. */
function openMenu(next: Exclude<Screen, 'play'>): void {
  show(next);
  if (!playing) return;
  playing = false;
  document.body.classList.remove('playing');
  if (inMatch) online.pause();
  else practice.pause();
  if (mouseCaptured()) document.exitPointerLock();
  // A note about the mouse is of no use in a menu.
  if (!waited) hideToast();
}

/** Esc opens the settings from anywhere, and leads back from there. */
function toggleSettings(): void {
  if (screen !== 'settings') openMenu('settings');
  else if (behind === 'play') play();
  else openMenu(behind);
}

document.addEventListener('pointerlockchange', () => {
  if (mouseCaptured()) {
    // A menu may have opened again before the browser answered.
    if (!playing) document.exitPointerLock();
    if (!waited) hideToast();
  } else if (playing) {
    releasedAt = performance.now();
    openMenu('settings');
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
    if (gpuNotice.open) gpuNotice.close();
    else if (playing || event.timeStamp - releasedAt > SAME_PRESS_MS) toggleSettings();
    return;
  }
  if (event.code === 'KeyI' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
    event.preventDefault();
    if (!event.repeat) meter.toggle();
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
  if (playing) openMenu('settings');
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
  return (inMatch && online.seat) || WHOLE[0];
}

/** Goes to the lobby, the match or the start menu, as the room says. */
function followRoom(next: RoomState | null): void {
  const { code, id } = online;
  const arrived = next !== null && room === null;
  const left = next === null && room !== null;
  room = next;
  lobby.show(room && { code: code!, you: id!, state: room });
  if (room) history.replaceState(null, '', Online.link(code!));

  if (room?.playing && !inMatch) {
    // Someone whose link leads right into a match has not read it yet.
    if (!arrived) gpuNotice.close();
    practice.pause();
    inMatch = true;
    lastGoals = 0;
    if (playing) online.start();
    else play();
    // The browser gives the mouse away only after a click, which guests may not have made yet.
    window.setTimeout(() => {
      if (playing && inMatch && !mouseCaptured()) toast('Click to take the mouse', true);
    }, 500);
  } else if (!room?.playing && (inMatch || arrived || left)) {
    // Still as part of the match, if there was one, so that it lets go of the rows.
    openTab(byId<HTMLButtonElement>('tab-lobby'));
    openMenu(room ? 'lobby' : 'start');
    hideToast();
    inMatch = false;
  }
  const waiting = inMatch && room!.waiting;
  if (waiting) toast(watching() ? 'Waiting for a player. Press Esc to take the place' : 'Waiting for a player', true);
  else if (inMatch && waited) hideToast();
  waited = waiting;
  refresh();
}

const forgetRoom = () => history.replaceState(null, '', location.pathname);

function enterRoom(code: string | null): void {
  lobby.say(code === null ? 'Opening the lobby...' : 'Joining the lobby...');
  void online.enter(code);
}

function leaveRoom(): void {
  online.leave();
  followRoom(null);
  forgetRoom();
}

const lobby: Lobby = new Lobby(settings.name, {
  create: () => enterRoom(null),
  leave: leaveRoom,
  sit: online.sit,
  swap: online.swap,
  ready: online.ready,
  begin: online.begin,
  decorate(look) {
    keepLook(look);
    online.decorate(look);
  },
  rename(name) {
    settings.name = name.trim();
    saveSettings(settings);
    online.rename();
  },
});

byId('practice').addEventListener('click', () => {
  // A room that is still opening would interrupt.
  online.leave();
  lobby.say('');
  play();
});
byId('open-settings').addEventListener('click', () => openMenu('settings'));
byId('end-match').addEventListener('click', online.end);
byId('take-place').addEventListener('click', () => {
  const place = room && freePlace(room);
  if (place !== null) online.sit(place);
  play();
});
byId('exit').addEventListener('click', () => {
  if (inMatch) leaveRoom();
  else openMenu(room ? 'lobby' : 'start');
});

function frame(): void {
  const now = performance.now();
  online.frame(now);
  if (meter.shown) online.measurePing(now);
  meter.frame(now, online.ping);
  const shown = inMatch ? online.state : practice.state;
  scene.setHeld(watching() ? [] : controls.held(), shown);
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
  countdown.show(playing ? shown[S.goalTimer] : 0);
  if (!playing || gpuNotice.open) for (const part of blocks) part.render();
  requestAnimationFrame(frame);
}

refresh();
const invited = Online.invited();
if (invited) enterRoom(invited);
const blocks = ['start-blocks', 'lobby-tab-blocks', 'lobby-blocks', 'tab-blocks', 'panel-blocks', 'exit-blocks', 'notice-blocks'].map(
  (id) => new MenuBlocks(byId<HTMLCanvasElement>(id)),
);
requestAnimationFrame(frame);
