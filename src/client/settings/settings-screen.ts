import type { RodControls } from '../input/rod-controls.ts';
import { SAMPLES, type Speaker } from '../sound/speaker.ts';
import type { TableScene } from '../table/scene.ts';
import { block, byId, element } from '../ui/dom.ts';
import { KeyPicker } from './key-picker.ts';
import { readHeight, SHORTEST, TALLEST } from './player-height.ts';
import { PresetPicker } from './preset-picker.ts';
import { RowColorPicker } from './row-colors.ts';
import { readShare, saveSettings, type Settings } from './settings.ts';

const tabsBeside = (tab: HTMLButtonElement) => [
  ...tab.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]'),
];

/** The tabs of the settings. Every change is saved, and counts at once. */
export class SettingsScreen {
  private readonly sensitivity = byId<HTMLInputElement>('sensitivity');
  private readonly volume = byId<HTMLInputElement>('volume');
  private readonly height = byId<HTMLInputElement>('height');
  private readonly rowColors: RowColorPicker;
  private readonly keys: KeyPicker;
  private readonly presets: PresetPicker;
  /** Where Esc leads, in words. */
  private back = '';

  constructor(
    private readonly settings: Settings,
    private readonly controls: RodControls,
    private readonly scene: TableScene,
    private readonly speaker: Speaker,
  ) {
    this.height.min = String(SHORTEST);
    this.height.max = String(TALLEST);
    this.sensitivity.addEventListener('input', () => {
      settings.mouseSensitivity = readShare(this.sensitivity.valueAsNumber);
      saveSettings(settings);
      this.showSensitivity();
    });
    this.volume.addEventListener('input', () => {
      settings.volume = readShare(this.volume.valueAsNumber);
      saveSettings(settings);
      this.showVolume();
    });
    // A kick to hear how loud it is now.
    this.volume.addEventListener('change', () => speaker.play({ noise: 'row', speed: 3, x: 0 }));
    this.height.addEventListener('input', () => {
      settings.playerHeight = readHeight(this.height.valueAsNumber);
      saveSettings(settings);
      this.showHeight();
    });
    for (const sample of SAMPLES) {
      const button = block('button', 'dark') as HTMLButtonElement;
      button.type = 'button';
      button.append(element('span', '', sample));
      button.addEventListener('click', () => speaker.sample(sample));
      byId('samples').append(button);
    }
    this.rowColors = new RowColorPicker(byId('row-colors'), (colors) => {
      settings.rowColors = colors;
      saveSettings(settings);
      this.showRowColors();
    });

    this.keys = new KeyPicker((keys) => {
      settings.keys = keys;
      saveSettings(settings);
      this.showKeys();
    }, () => this.showNote());
    this.keys.list(byId('panel-rows'), 'rows');
    this.keys.list(byId('panel-other'), 'other');
    byId('panel-other').append(this.keys.resetButton());
    this.presets = new PresetPicker(byId('panel-presets'), this.keys, (presets) => {
      settings.presets = presets;
      saveSettings(settings);
      this.showPresets();
    });

    for (const tab of document.querySelectorAll<HTMLButtonElement>('[role=tab]')) this.listen(tab);
  }

  /** Whether the tab with the height of the player is open. */
  get settingHeight(): boolean {
    return !byId('panel-view').hidden;
  }

  /** Shows all settings, and passes them on to the table and the controls. */
  refresh(): void {
    this.showSensitivity();
    this.showVolume();
    this.showHeight();
    this.showKeys();
    this.showRowColors();
    this.showPresets();
  }

  /** Sets where Esc leads from here, such as "the lobby". */
  leadTo(back: string): void {
    this.back = back;
    this.showNote();
  }

  /** Takes a key press if a new key is waited for. Says whether it did. */
  take(event: KeyboardEvent): boolean {
    return this.keys.take(event);
  }

  /** Stops waiting for a new key. */
  stop(): void {
    this.keys.stop();
  }

  private listen(tab: HTMLButtonElement): void {
    tab.addEventListener('click', () => this.open(tab));
    tab.addEventListener('keydown', (event) => {
      const by = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
      if (by === 0) return;
      const tabs = tabsBeside(tab);
      const next = tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length];
      this.open(next);
      next.focus();
    });
  }

  /** The other tabs in the same list close. */
  private open(tab: HTMLButtonElement): void {
    for (const other of tabsBeside(tab)) {
      const open = other === tab;
      other.setAttribute('aria-selected', String(open));
      other.tabIndex = open ? 0 : -1;
      byId(other.getAttribute('aria-controls')!).hidden = !open;
    }
    this.stop();
    this.showNote();
  }

  private showSensitivity(): void {
    const { mouseSensitivity } = this.settings;
    this.sensitivity.value = String(mouseSensitivity);
    const knob = byId('sensitivity-value');
    knob.textContent = mouseSensitivity.toFixed(2);
    knob.style.setProperty('--at', String(mouseSensitivity));
  }

  private showVolume(): void {
    const { volume } = this.settings;
    this.volume.value = String(volume);
    const knob = byId('volume-value');
    knob.textContent = volume === 0 ? 'off' : volume.toFixed(2);
    knob.style.setProperty('--at', String(volume));
    this.speaker.setVolume(volume);
  }

  private showHeight(): void {
    const { playerHeight } = this.settings;
    this.height.value = String(playerHeight);
    const knob = byId('height-value');
    knob.textContent = String(playerHeight);
    knob.style.setProperty('--at', String((playerHeight - SHORTEST) / (TALLEST - SHORTEST)));
    this.scene.setPlayerHeight(playerHeight);
  }

  private showRowColors(): void {
    const { rowColors } = this.settings;
    this.rowColors.show(rowColors);
    this.scene.setRowColors(rowColors);
    // The rows have the same colours in the menu as on the table.
    for (const part of document.querySelectorAll<HTMLElement>('[data-hand]')) {
      part.dataset.block = rowColors[part.dataset.hand === 'primary' ? 0 : 1];
    }
  }

  private showKeys(): void {
    this.keys.show(this.settings.keys);
    this.controls.setKeys(this.settings.keys);
  }

  private showPresets(): void {
    this.presets.show(this.settings.presets);
    this.controls.setPresets(this.settings.presets);
  }

  /** The line at the bottom: what a click or a key does now. */
  private showNote(): void {
    const hint = byId('panel-keys').hidden ? '' : 'Click a light key to change it. ';
    byId('esc-note').textContent = this.keys.note ?? `${hint}Esc goes back to ${this.back}.`;
  }
}
