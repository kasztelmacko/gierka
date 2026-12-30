import { byId } from './dom.ts';
import { whoDraws } from './gpu.ts';

/** Tells players whose browser does not use the graphics card how to change that, whenever the page opens. */
export class GpuNotice {
  private readonly dialog = byId<HTMLDialogElement>('gpu-notice');

  constructor() {
    const drawing = whoDraws();
    if (drawing === 'card') return;
    byId('gpu-notice-close').addEventListener('click', () => this.close());
    if (drawing === 'nobody') this.keepOpen();
    this.dialog.showModal();
  }

  get open(): boolean {
    return this.dialog.open;
  }

  close(): void {
    this.dialog.close();
  }

  /** Without WebGL there is no game to go back to. */
  private keepOpen(): void {
    byId('gpu-notice-title').textContent = 'The game cannot start';
    byId('gpu-notice-why').textContent = 'This browser cannot draw 3D. Most often, GPU acceleration is off.';
    byId('gpu-notice-close').hidden = true;
    this.dialog.addEventListener('cancel', (event) => event.preventDefault());
  }
}
