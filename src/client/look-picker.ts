import { ARENA_IDS, type ArenaId } from '../core/index.ts';
import { BALL_LOOKS, type BallLook, colorOfBall, readLook, type TableLook, takenBallColors, TEAM_COLORS } from '../net/look.ts';
import { COLOR_LIST } from './palette.ts';

/** The part of the look that a row of colours belongs to: a team, or the ball. */
type Owner = 0 | 1 | 'ball';

function element(tag: string, className = '', text = ''): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
}

function block(tag: string, tone: string, text = ''): HTMLElement {
  const made = element(tag, '', text);
  made.dataset.block = tone;
  return made;
}

/** The choice of team colours, ball, arena and rules of a room. */
export class LookPicker {
  private look: TableLook = readLook(null);
  private readonly swatches: { owner: Owner; hex: string; input: HTMLInputElement }[] = [];
  private readonly balls: { ball: BallLook; input: HTMLInputElement; preview: HTMLElement }[];
  private readonly arenas: { arena: ArenaId; input: HTMLInputElement }[];
  private readonly rules: { spinFoul: boolean; input: HTMLInputElement }[];
  private readonly ballColors: HTMLElement;

  constructor(private readonly host: HTMLElement, private readonly choose: (look: TableLook) => void) {
    host.append(element('h2', '', 'team colors'));
    for (const team of [0, 1] as const) {
      const row = element('div', 'row');
      const name = `Team ${team + 1}`;
      row.append(block('b', 'light', name), block('i', 'stick'), this.colors(team, `${name} color`));
      host.append(row);
    }

    const balls = this.group('balls', 'Ball');
    this.balls = BALL_LOOKS.map((ball) => {
      const preview = block('em', 'ball');
      preview.dataset.look = ball;
      const input = this.radio(balls, () => this.change({ ball }));
      const label = block('label', 'dark');
      label.append(preview, input, element('span', '', ball));
      balls.append(label);
      return { ball, input, preview };
    });
    this.ballColors = this.colors('ball', 'Ball color');
    const line = element('div', 'ball');
    line.append(balls, this.ballColors);

    const arenas = this.group('arenas', 'Arena');
    this.arenas = ARENA_IDS.map((arena) => {
      const input = this.radio(arenas, () => this.change({ arena }));
      const label = block('label', 'dark');
      label.append(input, element('span', '', arena));
      arenas.append(label);
      return { arena, input };
    });
    const rules = this.group('arenas', 'Goals with a full 360° spin');
    this.rules = ([[false, 'goal'], [true, 'foul']] as const).map(([spinFoul, name]) => {
      const input = this.radio(rules, () => this.change({ spinFoul }));
      const label = block('label', 'dark');
      label.append(input, element('span', '', name));
      rules.append(label);
      return { spinFoul, input };
    });
    host.append(
      element('h2', '', 'ball'), line, element('h2', '', 'arena'), arenas,
      element('h2', '', 'goals with a full 360° spin'), rules,
    );
  }

  private group(className: string, label: string): HTMLElement {
    const group = element('div', className);
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);
    return group;
  }

  private colors(owner: Owner, label: string): HTMLElement {
    const group = this.group('swatches', label);
    for (const { name, hex } of owner === 'ball' ? COLOR_LIST : TEAM_COLORS) {
      const input = this.radio(group, () => this.pick(owner, hex));
      input.title = name;
      input.setAttribute('aria-label', name);
      input.dataset.block = hex;
      group.append(input);
      this.swatches.push({ owner, hex, input });
    }
    return group;
  }

  private radio(group: HTMLElement, choose: () => void): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = group.getAttribute('aria-label')!;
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
    for (const { spinFoul, input } of this.rules) input.checked = spinFoul === look.spinFoul;
    this.ballColors.hidden = ball !== 'plain' && ball !== 'dice';
    this.host.inert = !mayChange;
  }
}
