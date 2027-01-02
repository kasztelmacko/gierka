import { describe, expect, test } from 'bun:test';
import { mmPerCount } from '../src/client/input/sensitivity.ts';
import { type Action, DEFAULT_KEYS, KEY_GROUPS, keyName, readKeys, rebind, refusal } from '../src/client/settings/keybinds.ts';
import { ACCENTS, COLOR_LIST, contrast, LOOK, mostContrast, ROW_COLORS } from '../src/net/palette.ts';
import { DEFAULT_ROW_COLORS } from '../src/client/settings/row-colors.ts';
import { parseSettings, writeSettings } from '../src/client/settings/settings.ts';
import { I } from '../src/core/index.ts';
import { DEFAULT_TEAM_COLORS, freeBallColor, TEAM_COLORS } from '../src/net/look.ts';
import { MIDFIELD, ATTACK, down, setUp } from './controls-helpers.ts';

describe('saved settings', () => {
  test('of earlier versions still load, without what this version dropped', () => {
    for (const scheme of ['selected', 'hands', 42]) {
      const settings = parseSettings(
        JSON.stringify({ scheme, team: 1, rowAcceleration: true, mouseDpi: 1600 }),
      );
      expect(settings).not.toHaveProperty('team');
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).not.toHaveProperty('rowAcceleration');
      expect(settings).not.toHaveProperty('graphics');
      expect(settings).not.toHaveProperty('mouseRaw');
      expect(settings).not.toHaveProperty('mouseDpi');
      expect(settings).toMatchObject({
        mouseSensitivity: 0.5,
        playerHeight: 180,
        colors: [...DEFAULT_TEAM_COLORS],
      });
    }
  });

  test('sensitivity 0.5 is 0.15 mm per count, and 0.25 more doubles it anywhere on the slider', () => {
    for (const from of [0, 0.25, 0.5, 0.75]) {
      expect(mmPerCount(from)).toBeCloseTo(0.15 * 2 ** (4 * from - 2), 6);
    }
  });

  test('keep the sensitivity from 0 to 1', () => {
    expect(parseSettings('{"mouseSensitivity":99}').mouseSensitivity).toBe(1);
    expect(parseSettings('{"mouseSensitivity":-1}').mouseSensitivity).toBe(0);
  });

  test('keep the height of the player within what people at a table have', () => {
    expect(parseSettings('{"playerHeight":999}').playerHeight).toBe(210);
    expect(parseSettings('{"playerHeight":0}').playerHeight).toBe(150);
    expect(parseSettings('{"playerHeight":172.4}').playerHeight).toBe(172);
    expect(parseSettings('{"playerHeight":null}').playerHeight).toBe(180);
  });

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    expect(defaults.mouseSensitivity).toBe(0.5);
    expect(defaults.colors).toEqual([...DEFAULT_TEAM_COLORS]);
    for (const text of ['', '{', 'null', '7', '[]', '{"mouseSensitivity":null}']) {
      expect(parseSettings(text)).toEqual(defaults);
    }
  });

  /** Saved by this version, apart from some values. */
  const read = (change: object) =>
    parseSettings(JSON.stringify({ ...JSON.parse(writeSettings(parseSettings(null))), ...change }));
  const [first, second] = DEFAULT_TEAM_COLORS;

  test('keep two different palette colors and replace any others with the defaults', () => {
    expect(read({ colors: [second, first] }).colors).toEqual([second, first]);
    for (const colors of [[first, first], [first, LOOK.light], [LOOK.dark, second], [first, '#17181b'], ['red', second], [first], 'red']) {
      expect(read({ colors }).colors as string[]).toEqual([first, second]);
    }
  });

  test('keep two different row colors and replace any others with the defaults', () => {
    const [orange, cyan, lime] = ROW_COLORS.map(({ hex }) => hex);
    expect(parseSettings(null).rowColors).toEqual(DEFAULT_ROW_COLORS);
    expect(read({ rowColors: [lime, orange] }).rowColors).toEqual([lime, orange]);
    // The row colors have their own list, so a change of the team colors leaves them alone.
    expect(read({ rowColors: [cyan, lime], palette: '#17181b' }).rowColors).toEqual([cyan, lime]);
    for (const rowColors of [[lime, lime], [lime, first], [lime], 'red', null]) {
      expect(read({ rowColors }).rowColors).toEqual(DEFAULT_ROW_COLORS);
    }
  });

  test('go back to the default colors when the palette has changed, and keep the rest', () => {
    const free = COLOR_LIST.find(({ hex }) => hex !== first && hex !== second)!.hex;
    const old = { colors: [second, first], ballColor: free, name: 'Ala', ball: 'dice' };
    for (const palette of [undefined, '#17181b']) {
      expect(read({ ...old, palette })).toEqual({ ...parseSettings(null), name: 'Ala', ball: 'dice' });
    }
    expect(read(old)).toMatchObject(old);
  });
});

describe('keys of the player', () => {
  const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
  const listed = KEY_GROUPS.flatMap(({ keys }) => keys);

  test('the menu has every action once, and only Esc as fixed', () => {
    const own = listed.flatMap((key) => ('action' in key ? [key.action] : []));
    expect(own.toSorted()).toEqual(ACTIONS.toSorted());
    const fixed = listed.flatMap((key) => ('code' in key ? [key.code] : []));
    expect(fixed.toSorted()).toEqual(['Escape']);
  });

  test('a new key does the work and the old one no longer does', () => {
    const { controls, tick, run, command } = setUp(0, 300);
    let keys = rebind(DEFAULT_KEYS, 'up', 'ArrowUp');
    keys = rebind(keys, 'right', 'ArrowRight');
    keys = rebind(keys, 'slow', 'Space');
    keys = rebind(keys, 'goalkeeper', 'KeyZ');
    controls.setKeys(keys);
    tick(down('KeyW'), down('KeyD'), down('Digit1'));
    expect(command(MIDFIELD, I.slide)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
    expect(controls.held()[0].slot).toBe(ATTACK);
    tick(down('ArrowUp'), down('ArrowRight'));
    run(60);
    const [slide, spin] = [command(MIDFIELD, I.slide), command(MIDFIELD, I.spin)];
    expect(slide).toBeLessThan(0);
    expect(spin).toBeGreaterThan(0);
    tick(down('Space'));
    expect(command(MIDFIELD, I.slide)).toBeGreaterThan(slide);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(spin);
    tick(down('KeyZ'));
    expect(controls.held()[0].slot).toBe(0);
  });

  test('a key that is taken changes places with the old one', () => {
    const keys = rebind(DEFAULT_KEYS, 'up', 'KeyO');
    expect(keys).toEqual({ ...DEFAULT_KEYS, up: 'KeyO', toss: 'KeyW' });
    expect(rebind(DEFAULT_KEYS, 'up', 'KeyW')).toEqual(DEFAULT_KEYS);
    expect(rebind(DEFAULT_KEYS, 'up', 'ShiftRight')).toEqual({ ...DEFAULT_KEYS, up: 'ShiftLeft', slow: 'KeyW' });
    // Ctrl keeps this one apart from the others.
    expect(rebind(DEFAULT_KEYS, 'meter', 'KeyR')).toEqual({ ...DEFAULT_KEYS, meter: 'KeyR' });
  });

  test('keys that are fixed or belong to the browser are refused', () => {
    for (const code of ['Escape', 'ControlLeft', 'AltLeft', 'MetaLeft', 'CapsLock', 'F5', 'F11', '']) {
      expect(refusal('up', code)).not.toBeNull();
      expect(rebind(DEFAULT_KEYS, 'up', code)).toBe(DEFAULT_KEYS);
    }
    for (const code of ['KeyW', 'KeyT', 'KeyN', 'Tab', 'Digit1']) expect(refusal('meter', code)).not.toBeNull();
  });

  test('are saved, and broken ones never leave two actions on one key', () => {
    const swapped = rebind(rebind(rebind(DEFAULT_KEYS, 'up', 'KeyS'), 'toss', 'Tab'), 'left', 'Digit4');
    const settings = { ...parseSettings(null), keys: swapped };
    expect(parseSettings(writeSettings(settings)).keys).toEqual(swapped);
    expect(readKeys({ up: 'F5', down: 7, dance: 'KeyZ' })).toEqual(DEFAULT_KEYS);
    for (const broken of [{ up: 'KeyX', down: 'KeyX' }, { up: 'KeyS' }, 'red', null, [], { left: 'KeyD', toss: 'KeyD' }]) {
      const { meter, ...rest } = readKeys(broken);
      expect(new Set(Object.values(rest)).size).toBe(ACTIONS.length - 1);
    }
  });

  test('saved on R and T move to O and P once, but not those that the player picked', () => {
    const old = (change: object) => parseSettings(JSON.stringify({ keys: { ...DEFAULT_KEYS, toss: 'KeyR', reset: 'KeyT', ...change } })).keys;
    expect(old({})).toEqual(DEFAULT_KEYS);
    expect(old({ toss: 'KeyG' })).toEqual({ ...DEFAULT_KEYS, toss: 'KeyG' });
    // O has another use already.
    expect(old({ presetOne: 'KeyO' })).toEqual({ ...DEFAULT_KEYS, presetOne: 'KeyO', toss: 'KeyR' });
    // Whoever picks R again keeps it.
    const again = { ...parseSettings(null), keys: rebind(DEFAULT_KEYS, 'toss', 'KeyR') };
    expect(parseSettings(writeSettings(again)).keys.toss).toBe('KeyR');
  });

  test('have short names', () => {
    expect(['KeyW', 'Digit4', 'Numpad4', 'Space', 'PageUp'].map(keyName)).toEqual(['W', '4', 'Num 4', 'Space', 'PgUp']);
  });
});

describe('ball settings', () => {
  const read = (saved: object) => parseSettings(JSON.stringify(saved));

  test('keep a known design and fall back to checkers', () => {
    expect(read({ ball: 'dice' }).ball).toBe('dice');
    expect(read({ ball: 'cube' }).ball).toBe('checkers');
    expect(read({}).ball).toBe('checkers');
  });

  test('never have the colour of a team, nor the dice that of the ball behind them', () => {
    const teams = [COLOR_LIST[0].hex, ACCENTS[1]];
    for (const { hex } of COLOR_LIST) {
      const plain = freeBallColor('plain', hex, teams);
      if (teams.includes(hex)) expect(teams).not.toContain(plain);
      else expect(plain).toBe(hex);
      expect([...DEFAULT_TEAM_COLORS, LOOK.light]).not.toContain(
        freeBallColor('dice', hex, DEFAULT_TEAM_COLORS),
      );
    }
    expect(COLOR_LIST.map(({ hex }) => hex)).toContain(freeBallColor('plain', '#17181b', teams));
  });
});

describe('the palette', () => {
  test('gives players at least four different colours written as #rrggbb', () => {
    for (const { hex } of COLOR_LIST) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    const different = new Set(COLOR_LIST.map(({ hex }) => hex.toLowerCase())).size;
    expect(different).toBe(COLOR_LIST.length);
    expect(different).toBeGreaterThanOrEqual(4);
  });

  test('has row colors that look like no team color and not like each other', () => {
    ROW_COLORS.forEach(({ hex }, i) => {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      for (const other of COLOR_LIST) {
        // A clear light yellow cannot be further from neon yellow without looking like the table.
        const yellows = hex === '#ffff0a' && other.hex === '#f9e46a';
        expect(contrast(hex, other.hex)).toBeGreaterThan(yellows ? 0.09 : 0.14);
      }
      for (const other of ROW_COLORS.slice(i + 1)) expect(contrast(hex, other.hex)).toBeGreaterThan(0.14);
    });
  });

  test('has team colors that do not look like each other', () => {
    const teams = TEAM_COLORS.map(({ hex }) => hex);
    expect(teams.length).toBe(27);
    teams.forEach((hex, i) => {
      for (const other of teams.slice(i + 1)) expect(contrast(hex, other)).toBeGreaterThan(0.08);
    });
  });

  test('gives the teams the accents with the most contrast by default', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(1, 2);
    expect(mostContrast(['#ff0000', '#ee1111', '#ffffff'], '#00aa00')).toEqual(['#ff0000', '#ffffff']);
    expect(DEFAULT_TEAM_COLORS).not.toContain(LOOK.light);
    expect(DEFAULT_TEAM_COLORS).not.toContain(LOOK.dark);
  });

  test('is the only place where the game has colours, apart from the scenery of the arenas', async () => {
    const files = [...new Bun.Glob('**/*.{ts,css,html}').scanSync('src/client')];
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      if (/^table[\\/]comic[\\/]/.test(file)) continue;
      const text = await Bun.file(`src/client/${file}`).text();
      // White light (0xffffff) is no paint.
      const found = text.match(/#[0-9a-f]{3,8}\b(?=['";\s)])|\brgba?\(|\bhsla?\(|0x(?!ffffff)[0-9a-f]{6}\b/gi);
      expect({ file, found }).toEqual({ file, found: null });
    }
  });
});
