import { CONFIG } from '../../config.ts';
import { ARENA_IDS, type ArenaId } from '../../core/index.ts';
import { BALL_LOOKS, type BallLook, colorOfBall, readLook, type TableLook, takenBallColors, TEAM_COLORS } from '../../net/look.ts';
import { block, element, radio, radioGroup, swatch } from '../ui/dom.ts';
import { COLOR_LIST } from '../../net/palette.ts';

/** The part of the look that a row of colours belongs to: a team, or the ball. */
type Owner = 0 | 1 | 'ball';

/** The choice of team colours, ball, arena and rules of a room. */
export class LookPicker {
  private look: TableLook = readLook(null);
  private readonly swatches: { owner: Owner; hex: string; input: HTMLInputElement }[] = [];
  private readonly balls: { ball: BallLook; input: HTMLInputElement; preview: HTMLElement }[];
  private readonly arenas: { arena: ArenaId; input: HTMLInputElement }[];
  private readonly rules: { rule: 'spinFoul' | 'rowLimit'; on: boolean; input: HTMLInputElement }[] = [];
  private readonly ballColors: HTMLElement;

  constructor(private readonly host: HTMLElement, private readonly choose: (look: TableLook) => void) {
    const teams = element('div', 'sides');
    for (const team of [0, 1] as const) {
      const row = element('div', 'row');
      const name = `Team ${team + 1}`;
      row.append(block('b', 'light', name), block('i', 'stick'), this.colors(team, `${name} color`));
      teams.append(row);
    }
    host.append(element('h2', '', 'team colors'), teams);

    const balls = radioGroup('balls', 'Ball');
    this.balls = BALL_LOOKS.map((ball) => {
      const preview = block('em', 'ball');
      preview.dataset.look = ball;
      const input = radio(balls, () => this.change({ ball }));
      const label = block('label', 'dark');
      label.append(preview, input, element('span', '', ball));
      balls.append(label);
      return { ball, input, preview };
    });
    this.ballColors = this.colors('ball', 'Ball color');
    const line = element('div', 'ball');
    line.append(balls, this.ballColors);

    const arenas = radioGroup('arenas', 'Arena');
    this.arenas = ARENA_IDS.map((arena) => {
      const input = radio(arenas, () => this.change({ arena }));
      const label = block('label', 'dark');
      label.append(input, element('span', '', arena));
      arenas.append(label);
      return { arena, input };
    });
    host.append(
      element('h2', '', 'ball'), line, element('h2', '', 'arena'), arenas,
      ...this.rule('spinFoul', 'goals with a full 360° spin', 'goal', 'foul'),
      ...this.rule('rowLimit', 'ball at one row', 'no limit', `${CONFIG.rowLimit.seconds} seconds`),
    );
  }

  /** A rule that is off or on, with the names of both. */
  private rule(rule: 'spinFoul' | 'rowLimit', title: string, off: string, on: string): HTMLElement[] {
    const group = radioGroup('arenas rule', title);
    for (const [value, name] of [[false, off], [true, on]] as const) {
      const input = radio(group, () => this.change({ [rule]: value }));
      const label = block('label', 'dark');
      label.append(input, element('span', '', name));
      group.append(label);
      this.rules.push({ rule, on: value, input });
    }
    return [element('h2', '', title), group];
  }

  private colors(owner: Owner, label: string): HTMLElement {
    const group = radioGroup('swatches shades', label);
    for (const color of owner === 'ball' ? COLOR_LIST : TEAM_COLORS) {
      const { hex } = color;
      this.swatches.push({ owner, hex, input: swatch(group, color, () => this.pick(owner, hex)) });
    }
    return group;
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
    for (const { rule, on, input } of this.rules) input.checked = on === look[rule];
    this.ballColors.hidden = ball !== 'plain' && ball !== 'dice';
    this.host.inert = !mayChange;
  }
}
