import { ARENA_IDS, type ArenaId } from '../core/index.ts';
import { BALL_LOOKS, type BallLook, colorOfBall, readLook, type TableLook, takenBallColors, TEAM_COLORS } from '../net/look.ts';
import { COLOR_LIST } from './palette.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** The part of the look that a row of colours belongs to: a team, or the ball. */
type Owner = 0 | 1 | 'ball';
const HOSTS: readonly [Owner, string][] = [[0, 'colors-team-1'], [1, 'colors-team-2'], ['ball', 'colors-ball']];

const ARENA_NAMES: Record<ArenaId, string> = { standard: 'standard', backyard: 'backyard', mine: 'gold mine' };

/** The colours of the teams, the ball and the arena in the lobby. */
export class LookPicker {
  private look: TableLook = readLook(null);
  private readonly swatches: { owner: Owner; hex: string; input: HTMLInputElement }[] = [];
  private readonly balls: { ball: BallLook; input: HTMLInputElement; preview: HTMLElement }[];
  private readonly arenas: { arena: ArenaId; input: HTMLInputElement }[];

  constructor(private readonly choose: (look: TableLook) => void) {
    for (const [owner, host] of HOSTS) {
      for (const { name, hex } of owner === 'ball' ? COLOR_LIST : TEAM_COLORS) {
        const input = this.radio(host, () => this.pick(owner, hex));
        input.title = name;
        input.setAttribute('aria-label', name);
        input.dataset.block = hex;
        byId(host).append(input);
        this.swatches.push({ owner, hex, input });
      }
    }
    this.balls = BALL_LOOKS.map((ball) => {
      const label = document.createElement('label');
      label.dataset.block = 'dark';
      const preview = document.createElement('em');
      preview.dataset.block = 'ball';
      preview.dataset.look = ball;
      const input = this.radio('choose-ball', () => this.change({ ball }));
      const name = document.createElement('span');
      name.textContent = ball;
      label.append(preview, input, name);
      byId('choose-ball').append(label);
      return { ball, input, preview };
    });
    this.arenas = ARENA_IDS.map((arena) => {
      const label = document.createElement('label');
      label.dataset.block = 'dark';
      const input = this.radio('choose-arena', () => this.change({ arena }));
      const name = document.createElement('span');
      name.textContent = ARENA_NAMES[arena];
      label.append(input, name);
      byId('choose-arena').append(label);
      return { arena, input };
    });
  }

  private radio(name: string, choose: () => void): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.addEventListener('change', choose);
    return input;
  }

  private pick(owner: Owner, hex: string): void {
    if (owner === 'ball') this.change(this.look.ball === 'dice' ? { diceColor: hex } : { ballColor: hex });
    else this.change({ colors: owner === 0 ? [hex, this.look.colors[1]] : [this.look.colors[0], hex] });
  }

  private change(part: Partial<TableLook>): void {
    // The ball gives up a colour that a team takes.
    const look = readLook({ ...this.look, ...part });
    this.show(look, true);
    this.choose(look);
  }

  /** A colour that is taken is off for the others. Only one player in a room may change the look. */
  show(look: TableLook, mayChange: boolean): void {
    this.look = look;
    const { colors, ball } = look;
    for (const { owner, hex, input } of this.swatches) {
      input.checked = hex === (owner === 'ball' ? colorOfBall(ball, look) : colors[owner]);
      input.disabled = !input.checked && (owner === 'ball' ? takenBallColors(ball, colors) : colors).includes(hex);
    }
    for (const { ball: other, input, preview } of this.balls) {
      input.checked = other === ball;
      preview.dataset.color = colorOfBall(other, look);
    }
    for (const { arena, input } of this.arenas) input.checked = arena === look.arena;
    byId('colors-ball').hidden = ball !== 'plain' && ball !== 'dice';
    for (const host of [...HOSTS.map(([, id]) => id), 'choose-ball', 'choose-arena']) byId(host).inert = !mayChange;
  }
}
