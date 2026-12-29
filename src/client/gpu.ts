/** Who draws the game: the graphics card, the much slower processor, or nobody, as WebGL is missing. */
export type Drawing = 'card' | 'processor' | 'nobody';

/** Names of the programs that draw in place of a graphics card. */
const PROGRAMS = /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i;

export const drawsOnProcessor = (renderer: string): boolean => PROGRAMS.test(renderer);

/** The name of what draws, or null if the browser gives no WebGL on these terms. */
function rendererName(terms: WebGLContextAttributes): string | null {
  const gl = document.createElement('canvas').getContext('webgl2', terms);
  if (!gl) return null;
  // Chrome keeps the real name in the extension. Firefox has it in the usual place.
  const real = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(real ? real.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  // A page may only have a few contexts at a time.
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/**
 * Chrome and its relatives tell when acceleration is off. Firefox still draws WebGL on the card
 * then, and does not tell.
 */
export function whoDraws(): Drawing {
  const name = rendererName({});
  if (name === null) return 'nobody';
  const fast = rendererName({ failIfMajorPerformanceCaveat: true }) !== null;
  return fast && !drawsOnProcessor(name) ? 'card' : 'processor';
}
