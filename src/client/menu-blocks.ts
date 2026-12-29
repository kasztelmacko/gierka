import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BallLook } from '../net/look.ts';
import { ballGeometry, ballTexture } from './ball-look.ts';
import { LOOK } from './palette.ts';

// Draws a 3D block behind every menu element with data-block, in the look of the scoreboard
// cubes. The page keeps the layout, the text and the clicks. One unit is one CSS pixel from the
// corner of the canvas, and the resting front of a block lies at z = 0, so each front covers its
// element exactly. The canvas scrolls along with its elements, so the text never lags behind.

const TONES: Record<string, string> = {
  light: LOOK.light,
  second: LOOK.second,
  dark: LOOK.dark,
  leave: LOOK.leave,
  // As the scoreboard rod.
  stick: LOOK.bar,
};
const SELECTED = '[aria-selected=true], :has(:checked)';
/** Depth of a block in font sizes of the menu. */
const DEPTH = 1.7;
const EDGE = 4;
/** The eye is this far from the fronts and this far below the middle, which shows the lower sides. */
const EYE_DISTANCE = 4500;
const EYE_BELOW = 1500;
/** How far a block stands out or sinks in, in pixels towards the eye. */
const HOVER = 8;
const CHOSEN = 12;
const PRESSED = -14;
const TAKEN = -24;
/** Share of the way to its new height that a block covers in a millisecond. */
const EASE = 0.02;

interface Block {
  readonly element: HTMLElement;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  /** Light plate behind the chosen colour. */
  readonly plate: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null;
  /** How far its front always stands out, for the parts of a pitch. */
  readonly rise: number;
  size: string;
  /** Design and colour of a ball that is drawn. */
  look: string;
  height: number;
}

/** The squares of the pitch, one pixel each. */
function pitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [10, 4];
  const g = canvas.getContext('2d')!;
  for (let x = 0; x < canvas.width; x++) {
    for (let y = 0; y < canvas.height; y++) {
      g.fillStyle = (x + y) % 2 ? LOOK.pitch : LOOK.pitchTile;
      g.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

/** Draws the blocks of everything that shares a parent with the canvas. */
export class MenuBlocks {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly blocks: Block[];
  private width = 0;
  private height = 0;
  private depth = 0;
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-500, 900, 1500);
    // Together the lights show a front in exactly its own colour.
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5), sun);
    this.blocks = [
      ...canvas.parentElement!.querySelectorAll<HTMLElement>('[data-block]'),
    ].map((element) => ({
      element,
      mesh: this.addMesh(),
      plate: element.matches('input') ? this.addMesh() : null,
      rise: Number(element.dataset.rise ?? 0),
      size: '',
      look: '',
      height: 0,
    }));
  }

  private addMesh(): Block['mesh'] {
    const mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshLambertMaterial(),
    );
    this.scene.add(mesh);
    return mesh;
  }

  /** Fits the camera and the depth of the blocks to the canvas. */
  private resize({ width: w, height: h }: DOMRect): void {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);

    const near = EYE_DISTANCE - 200;
    const scale = near / EYE_DISTANCE;
    const { camera } = this;
    camera.position.set(w / 2, -h / 2 - EYE_BELOW, EYE_DISTANCE);
    // An off-centre view keeps the fronts free of distortion, although the eye is far below them.
    camera.projectionMatrix.makePerspective(
      (-w / 2) * scale,
      (w / 2) * scale,
      (EYE_BELOW + h / 2) * scale,
      (EYE_BELOW - h / 2) * scale,
      near,
      EYE_DISTANCE + 400,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    this.depth = parseFloat(getComputedStyle(this.canvas).fontSize) * DEPTH;
  }

  private place(block: Block, canvas: DOMRect, share: number): void {
    const { element, mesh, plate, rise } = block;
    const { depth } = this;
    const { left, top, width: w, height: h } = element.getBoundingClientRect();
    mesh.visible = w > 0;
    if (plate) plate.visible = false;
    if (w === 0) return;

    const tone = element.dataset.block!;
    const stick = tone === 'stick';
    const ball = tone === 'ball';
    // A ball lies in the block it belongs to and moves with it.
    const host = ball ? element.parentElement! : element;
    const size = `${w.toFixed(1)} ${h.toFixed(1)}`;
    if (size !== block.size) {
      block.size = size;
      mesh.geometry.dispose();
      if (ball) mesh.geometry = ballGeometry(h / 2);
      else if (stick && h > w) mesh.geometry = new THREE.CylinderGeometry(w / 2, w / 2, h, 16);
      else if (stick) mesh.geometry = new THREE.CylinderGeometry(h / 2, h / 2, w, 16).rotateZ(Math.PI / 2);
      else mesh.geometry = new RoundedBoxGeometry(w, h, depth, 4, EDGE);
      if (plate) {
        plate.geometry.dispose();
        plate.geometry = new RoundedBoxGeometry(w + 10, h + 10, depth - 10, 4, EDGE);
      }
    }

    const chosen = host.matches(plate ? ':checked' : SELECTED);
    const taken = element.matches('input:disabled');
    let height = chosen ? CHOSEN : 0;
    if (taken) height = TAKEN;
    else if (host.matches(':is(button, label, input):not(:disabled, [aria-disabled=true])')) {
      if (host.matches(':active')) height = PRESSED;
      else if (host.matches(':hover')) height += HOVER;
    }
    block.height += (height - block.height) * share;

    const x = left - canvas.left + w / 2;
    const y = canvas.top - top - h / 2;
    if (ball) {
      this.showBall(block, chosen);
      mesh.position.set(x, y, block.height);
      return;
    }
    // A bar is thinner than a block, and lies with its top at the rise.
    mesh.position.set(x, y, block.height + rise - (stick && rise > 0 ? w : depth) / 2);
    if (tone === 'pitch') {
      if (mesh.material.map) return;
      mesh.material.map = pitchTexture();
      mesh.material.needsUpdate = true;
      return;
    }
    const { color } = mesh.material;
    color.set(TONES[chosen && !plate ? 'light' : tone] ?? tone);
    if (taken) color.multiplyScalar(0.3);
    if (plate && chosen) {
      plate.visible = true;
      plate.position.set(x, y, -depth / 2 - 5);
      plate.material.color.set(TONES.light);
    }

    // The text moves with the front of its block.
    const text = element.querySelector('span');
    if (text) {
      const shift = (block.height * (y - this.camera.position.y)) / (EYE_DISTANCE - block.height);
      text.style.translate = `0 ${-shift.toFixed(2)}px`;
    }
  }

  private showBall(block: Block, chosen: boolean): void {
    const { element, mesh } = block;
    const wanted = `${element.dataset.look} ${element.dataset.color}`;
    if (wanted !== block.look) {
      block.look = wanted;
      mesh.material.map?.dispose();
      mesh.material.map = ballTexture(element.dataset.look as BallLook, element.dataset.color!);
      mesh.material.needsUpdate = true;
    }
    // The chosen one turns, to show all of its sides.
    mesh.rotation.set(0.35, chosen ? this.last / 1500 : 0.5, 0.15);
  }

  render(): void {
    const now = performance.now();
    const share = 1 - Math.exp(-EASE * (now - this.last));
    this.last = now;
    const canvas = this.canvas.getBoundingClientRect();
    // Another screen is open.
    if (canvas.width === 0) return;
    this.resize(canvas);
    for (const block of this.blocks) this.place(block, canvas, share);
    this.renderer.render(this.scene, this.camera);
  }
}
