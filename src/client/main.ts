import { createState, GOAL_PAUSE_TICKS, ROWS_STAY_TICKS, S, START_LAYOUT } from '../core/index.ts';
import { colorOfBall, readLook, type TableLook } from '../net/look.ts';
import { type Seat, WHOLE } from '../net/seats.ts';
import { freePlace, isSolo, type RoomState } from '../net/state.ts';
import { ballAfterFoul, isOver, isWon } from '../net/world.ts';
import { countAt, Countdown } from './hud/countdown.ts';
import { byId } from './ui/dom.ts';
import { Ending, rainCubes } from './field/ending.ts';
import { GpuNotice } from './ui/gpu-notice.ts';
import { InputQueue } from './input/queue.ts';
import { RodControls } from './input/rod-controls.ts';
import { KeyPicker } from './settings/key-picker.ts';
import { actionOf } from './settings/keybinds.ts';
import { Lobby } from './field/lobby.ts';
import { MenuBlocks } from './ui/menu-blocks.ts';
import { Meter } from './hud/meter.ts';
import { Online } from './online.ts';
import { readHeight, SHORTEST, TALLEST } from './settings/player-height.ts';
import { PresetPicker } from './settings/preset-picker.ts';
import { RowColorPicker } from './settings/row-colors.ts';
import { TableScene } from './table/scene.ts';
import { LOOK } from '../net/palette.ts';
import { loadSettings, readSensitivity, saveSettings } from './settings/settings.ts';
import { Stats } from './hud/stats.ts';
import { verdict } from './field/verdict.ts';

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
/** The table behind the menus. Nothing moves on it. */
const table = createState(START_LAYOUT);
// The ball lies on its spot.
table[S.ballX] = table[S.ballY] = 0;
/** The room, and its match if one is on. */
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
const stats = new Stats();
/** The room this player is in, in its lobby or its match. */
let room: RoomState | null = null;
let inMatch = false;
/** Whether this match is over and its final table filled in. */
let ended = false;
/** Whether a note about waiting is on the screen. */
let waited = false;

type Screen = 'start' | 'lobby' | 'settings' | 'play' | 'end';
let screen: Screen = 'start';
/** Where Esc leads from the settings. */
let behind: Exclude<Screen, 'settings'> = 'start';
/** Whether a match is on and no menu is open. */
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

const heightSlider = byId<HTMLInputElement>('height');
heightSlider.min = String(SHORTEST);
heightSlider.max = String(TALLEST);

function refreshHeight(): void {
  const { playerHeight } = settings;
  heightSlider.value = String(playerHeight);
  const knob = byId('height-value');
  knob.textContent = String(playerHeight);
  knob.style.setProperty('--at', String((playerHeight - SHORTEST) / (TALLEST - SHORTEST)));
  scene.setPlayerHeight(playerHeight);
}

const rowColorPicker = new RowColorPicker(byId('row-colors'), (colors) => {
  settings.rowColors = colors;
  saveSettings(settings);
  refreshRowColors();
});

function refreshRowColors(): void {
  rowColorPicker.show(settings.rowColors);
  scene.setRowColors(settings.rowColors);
  // The rows have the same colours in the menu as on the table.
  for (const part of document.querySelectorAll<HTMLElement>('[data-hand]')) {
    part.dataset.block = settings.rowColors[part.dataset.hand === 'primary' ? 0 : 1];
  }
}

const keyPicker = new KeyPicker((keys) => {
  settings.keys = keys;
  saveSettings(settings);
  refreshKeys();
}, refreshNote);
keyPicker.list(byId('panel-rows'), 'rows');
keyPicker.list(byId('panel-other'), 'other');
byId('panel-other').append(keyPicker.resetButton());

function refreshKeys(): void {
  keyPicker.show(settings.keys);
  controls.setKeys(settings.keys);
}

const presetPicker = new PresetPicker(byId('panel-presets'), keyPicker, (presets) => {
  settings.presets = presets;
  saveSettings(settings);
  refreshPresets();
});

function refreshPresets(): void {
  presetPicker.show(settings.presets);
  controls.setPresets(settings.presets);
}

/** The other tabs in the same list close. */
function openTab(tab: HTMLButtonElement): void {
  for (const other of tabsBeside(tab)) {
    const open = other === tab;
    other.setAttribute('aria-selected', String(open));
    other.tabIndex = open ? 0 : -1;
    byId(other.getAttribute('aria-controls')!).hidden = !open;
  }
  keyPicker.stop();
  refreshNote();
}

const tabsBeside = (tab: HTMLButtonElement) => [
  ...tab.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]'),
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

/** The look of the room, or that of the next one this player opens. */
const currentLook = (): TableLook => (room ? readLook(JSON.parse(room.look)) : settings);

sensitivitySlider.addEventListener('input', () => {
  settings.mouseSensitivity = readSensitivity(sensitivitySlider.valueAsNumber);
  saveSettings(settings);
  refreshSensitivity();
});

heightSlider.addEventListener('input', () => {
  settings.playerHeight = readHeight(heightSlider.valueAsNumber);
  saveSettings(settings);
  refreshHeight();
});

function refresh(): void {
  refreshSensitivity();
  refreshHeight();
  refreshKeys();
  refreshRowColors();
  refreshPresets();
  const look = currentLook();
  scene.setArena(look.arena);
  scene.setTeamColors(look.colors);
  scene.setBall(look.ball, colorOfBall(look.ball, look));
  const seat = currentSeat();
  scene.setSeat(seat);
  controls.setSlots(seat.slots);
  refreshExits();
}

/** The buttons under the settings, which depend on where the player came from. */
function refreshExits(): void {
  byId('take-place').hidden = !(watching() && room?.waiting);
  byId('end-match').hidden = !(inMatch && room?.host === online.id);
  byId('exit').querySelector('span')!.textContent = inMatch ? 'leave game' : room ? 'lobby' : 'start menu';
  refreshNote();
}

/** The line at the bottom of the settings: what a click or a key does now. */
function refreshNote(): void {
  const back = { start: 'the start menu', lobby: 'the lobby', play: 'the game', end: 'the final table' }[behind];
  const hint = byId('panel-keys').hidden ? '' : 'Click a light key to change it. ';
  byId('esc-note').textContent = keyPicker.note ?? `${hint}Esc goes back to ${back}.`;
}

let toastTimer = 0;
/** Shows a line for a moment, or until the next one. */
function toast(text: string, stay = false, ms = 1400): void {
  byId('toast').textContent = text;
  byId('toast').classList.add('show');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = window.setTimeout(hideToast, ms);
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
  keyPicker.stop();
  byId('menu').hidden = next === 'play';
  for (const name of ['start', 'lobby', 'settings', 'end'] as const) byId(`screen-${name}`).hidden = name !== next;
  refresh();
}

/** Closes the menu during a match. The hands count from here on. */
function play(): void {
  if (playing) return;
  playing = true;
  show('play');
  document.body.classList.add('playing');
  (document.activeElement as HTMLElement | null)?.blur();
  online.start();
  tryCapture();
}

/** Opens a menu, and lets go of the rows. */
function openMenu(next: Exclude<Screen, 'play'>): void {
  show(next);
  if (!playing) return;
  playing = false;
  stats.show(false);
  document.body.classList.remove('playing');
  online.pause();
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
  if (keyPicker.take(event)) return;
  if (event.code === 'Escape') {
    event.preventDefault();
    if (event.repeat) return;
    escapeDown = true;
    if (gpuNotice.open) gpuNotice.close();
    else if (screen === 'lobby' && lobby.settingsOpen) lobby.openSettings(false);
    else if (playing || event.timeStamp - releasedAt > SAME_PRESS_MS) toggleSettings();
    return;
  }
  if (event.code === settings.keys.meter && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
    event.preventDefault();
    if (!event.repeat) meter.toggle();
    return;
  }
  if (!playing || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  tryCapture();
  const action = actionOf(settings.keys, event.code);
  if (action === 'stats') {
    // The match goes on, and so do the hands.
    stats.show(true);
  } else if (action === 'reset') {
    // With an opponent it would give one team the ball.
    if (!isSolo(room!) || watching() || online.settled[S.goalTimer] > 0) return;
    online.reset();
    toast('Reset');
  } else if (action === 'toss') online.toss();
  else queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: true });
});
document.addEventListener('keyup', (event) => {
  if (event.code === 'Escape') {
    escapeDown = false;
    if (playing) tryCapture();
    return;
  }
  if (actionOf(settings.keys, event.code) === 'stats') stats.show(false);
  else if (playing) queue.add({ t: event.timeStamp, type: 'key', code: event.code, down: false });
});
window.addEventListener('blur', () => {
  escapeDown = false;
  if (playing) openMenu('settings');
});

/** The note about a foul stays until the ball is back. */
const FOUL_NOTE_MS = 3000;

/** Goals plus the pause of the last frame, to notice a ball that left play without a goal. */
let lastGoals = 0;
let wasPaused = false;

function announceOut(settled: ArrayLike<number>): void {
  const goals = settled[S.score_team_1] + settled[S.score_team_2];
  const paused = settled[S.goalTimer] > 0;
  if (paused && !wasPaused) {
    const team = ballAfterFoul(settled);
    if (team !== null) toast(`Full spin, no goal. Team ${team + 1} gets the ball`, false, FOUL_NOTE_MS);
    else if (goals === lastGoals) toast('Out of play');
  }
  lastGoals = goals;
  wasPaused = paused;
}

const watching = () => inMatch && online.seat === null;

/** Whose rows this player has and sees the table from. Watchers stand with team 1. */
function currentSeat(): Seat {
  return (inMatch && online.seat) || WHOLE[0];
}

/** The browser gives the mouse away only after a click, which guests may not have made yet. */
function askForMouse(): void {
  window.setTimeout(() => {
    if (playing && inMatch && !mouseCaptured()) toast('Click to take the mouse', true);
  }, 500);
}

/** Goes to the final table when the match is over, and back to the table when the next one starts. */
function followEnd(): void {
  const over = inMatch && isOver(online.settled);
  if (over && !ended) {
    ending.fill(room!, online.id!, online.settled);
    if (screen === 'play') openMenu('end');
    else behind = 'end';
    refreshExits();
  } else if (!over && ended) {
    if (screen === 'end') {
      play();
      askForMouse();
    } else if (inMatch) behind = 'play';
    refreshExits();
  }
  ended = over;
}

/** The big text over the table. */
function announce(ticksLeft: number): void {
  if (!playing) countdown.show('');
  else if (inMatch && ballAfterFoul(online.settled) !== null && ticksLeft > 0 && countAt(ticksLeft) === 0) countdown.show('Foul');
  else if (!inMatch || !isWon(online.settled)) countdown.count(ticksLeft);
  else if (online.settled[S.goalTimer] <= GOAL_PAUSE_TICKS - ROWS_STAY_TICKS) {
    const text = verdict(online.settled, online.seat?.team ?? null);
    if (countdown.show(text) && text !== 'Defeat') rainCubes(room!, online.settled);
  }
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
    inMatch = true;
    lastGoals = 0;
    // The countdown at the start is not one after a goal.
    wasPaused = true;
    if (playing) online.start();
    else play();
    askForMouse();
  } else if (!room?.playing && (inMatch || arrived || left)) {
    // Still as part of the match, if there was one, so that it lets go of the rows.
    lobby.openSettings(false);
    openMenu(room ? 'lobby' : 'start');
    hideToast();
    inMatch = false;
  }
  const waiting = inMatch && room!.waiting && !isOver(online.settled);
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

const lobby: Lobby = new Lobby(settings.name, scene, {
  create: () => enterRoom(null),
  leave: leaveRoom,
  sit: online.sit,
  swap: online.swap,
  ready: online.ready,
  begin: online.begin,
  decorate(look) {
    // The next room of this player looks the same.
    Object.assign(settings, look);
    saveSettings(settings);
    online.decorate(look);
  },
  rename(name) {
    settings.name = name.trim();
    saveSettings(settings);
    online.rename();
  },
});

const ending = new Ending(scene, { again: online.begin, lobby: online.end, leave: leaveRoom });

byId('open-settings').addEventListener('click', () => openMenu('settings'));
byId('end-match').addEventListener('click', online.end);
byId('take-place').addEventListener('click', () => {
  const place = room && freePlace(room);
  if (place !== null) online.sit(place);
  if (ended) openMenu('end');
  else play();
});
byId('exit').addEventListener('click', () => {
  if (inMatch) leaveRoom();
  else openMenu(room ? 'lobby' : 'start');
});

/** Whether the players stand on the pitch, before or after a match. To set their height they need the view from the table. */
function onField(): boolean {
  const settingHeight = screen === 'settings' && !byId('panel-view').hidden;
  const between = !inMatch || (ended && screen !== 'play');
  return room !== null && between && !settingHeight;
}

function frame(): void {
  const now = performance.now();
  online.frame(now);
  // The others see it in the stats.
  if (meter.shown || inMatch) online.measurePing(now);
  meter.frame(now, online.ping);
  followEnd();
  const field = onField();
  const shown = inMatch && !(field && ended) ? online.state : table;
  scene.setHeld(watching() ? [] : controls.held(), shown, controls.strength);
  if (inMatch) announceOut(online.settled);
  const score = inMatch ? online.settled : table;
  scene.setScore(score[S.score_team_1], score[S.score_team_2]);
  scene.setField(field ? (inMatch ? ending : lobby).margins : null, inMatch);
  lobby.frame(now, field && !inMatch);
  ending.frame(now, field && inMatch);
  scene.render(shown, shown, 0);
  if (room && stats.shown) stats.render(room, online.id!, online.settled);
  if (ended) ending.update(room!, online.id!);
  announce(shown[S.goalTimer]);
  if (!playing || gpuNotice.open) for (const part of blocks) part.render();
  requestAnimationFrame(frame);
}

refresh();
const invited = Online.invited();
if (invited) enterRoom(invited);
const blocks = ['start-blocks', 'lobby-blocks', 'look-blocks', 'tab-blocks', 'panel-blocks', 'exit-blocks', 'end-blocks', 'notice-blocks'].map(
  (id) => new MenuBlocks(byId<HTMLCanvasElement>(id)),
);
requestAnimationFrame(frame);
