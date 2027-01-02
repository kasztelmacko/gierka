/** Asks the browser for the mouse, without the speed-up of the system where it can. */
export async function captureMouse(canvas: HTMLElement): Promise<void> {
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch (error) {
    if ((error as DOMException).name !== 'NotSupportedError') throw error;
    await canvas.requestPointerLock();
  }
}
