import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BallLook } from '../../net/look.ts';
import { ballGeometry, ballTexture } from '../table/ball-look.ts';
import { MENU } from '../../net/palette.ts';

// Draws a 3D block behind every menu element with data-block, like a comic: with a line in ink around
// it, printed dots and a shine. The page keeps the layout, the text and the clicks. One unit is one CSS pixel from the
// corner of the canvas, and the resting front of a block lies at z = 0, so each front covers its
// element exactly. The canvas scrolls along with its elements, so the text never lags behind.

const TONES: Record<string, string> = {
  light: MENU.light,
  second: MENU.second,
  dark: MENU.button,
  leave: MENU.leave,
  stick: MENU.stick,
};
const SELECTED = '[aria-selected=true], :has(:checked)';
/** Depth of a block in font sizes of the menu. */
const DEPTH = 1.7;
const EDGE = 7;
/** Width of the line around a block. */
const LINE = 3;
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

const VERTEX = `
  varying vec3 at, facing;
  void main() { at = position; facing = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** The front has dots at the bottom right and a shine at the top left. The sides are darker. */
const FRAGMENT = `
  uniform vec3 tone; uniform vec2 half_; uniform float plain;
  varying vec3 at, facing;
  void main() {
    vec3 dim = tone * vec3(0.52, 0.47, 0.68);
    vec3 c = dim;
    if (facing.z > 0.5) {
      c = tone;
      if (plain < 0.5) {
        vec2 p = at.xy / half_;
        vec2 cell = mat2(0.7071, 0.7071, -0.7071, 0.7071) * at.xy / 6.5;
        float grow = 0.46 * smoothstep(0.35, 1.7, p.x * 0.75 - p.y);
        c = mix(c, mix(tone, dim, 0.42), 1.0 - smoothstep(grow - 0.09, grow + 0.09, length(fract(cell) - 0.5) + step(grow, 0.02)));
        // A stroke and a dot with round ends.
        vec2 q = at.xy - vec2(-half_.x + 11.0, half_.y - 7.5);
        float stroke = length(q - vec2(clamp(q.x, 0.0, min(half_.x * 0.42, 46.0)), 0.0));
        float dot_ = length(q - vec2(min(half_.x * 0.42, 46.0) + 9.0, 0.0));
        c = mix(c, mix(tone, vec3(1.0), 0.72), 1.0 - smoothstep(1.2, 2.2, min(stroke, dot_)));
      }
    }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

/** For one block, because each has its own colour. */
const paint = () =>
  new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: { tone: { value: new THREE.Color() }, half_: { value: new THREE.Vector2(1, 1) }, plain: { value: 0 } },
  });

type Material = THREE.MeshLambertMaterial | THREE.ShaderMaterial;

interface Block {
  readonly element: HTMLElement;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, Material>;
  /** The line around it: a larger one behind, of which only the inside is drawn. */
  readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Light plate behind the chosen colour. */
  readonly plate: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  size: string;
  /** Design and colour of a ball that is drawn. */
  look: string;
  height: number;
}

/** A block that nobody drew with a ruler: its corners are a bit off, always in the same way for the same number. */
function crooked(w: number, h: number, depth: number, seed: number): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, depth, 4, Math.min(EDGE, h / 4));
  const most = Math.min(2.6, h / 18);
  const off = Array.from({ length: 8 }, (_, i) => most * Math.sin(seed * 12.9898 + i * 78.233));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i) / w + 0.5, p.getY(i) / h + 0.5];
    const between = (a: number) => (off[a] * (1 - u) + off[a + 1] * u) * (1 - v) + (off[a + 2] * (1 - u) + off[a + 3] * u) * v;
    p.setXY(i, p.getX(i) + between(0), p.getY(i) + between(4));
  }
  return g;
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
      mesh: this.addMesh(element.dataset.block === 'ball' ? new THREE.MeshLambertMaterial() : paint()),
      line: this.addMesh(new THREE.MeshBasicMaterial({ color: MENU.ink, side: THREE.BackSide })),
      plate: element.matches('input') ? this.addMesh(new THREE.MeshBasicMaterial()) : null,
      size: '',
      look: '',
      height: 0,
    }));
  }

  private addMesh<M extends THREE.Material>(material: M): THREE.Mesh<THREE.BufferGeometry, M> {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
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
    const { element, mesh, line, plate } = block;
    const { depth } = this;
    const { left, top, width: w, height: h } = element.getBoundingClientRect();
    mesh.visible = line.visible = w > 0;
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
      line.geometry.dispose();
      const seed = this.blocks.indexOf(block) + 1;
      if (ball) mesh.geometry = ballGeometry(h / 2);
      else if (stick && h > w) mesh.geometry = new THREE.CylinderGeometry(w / 2, w / 2, h, 16);
      else if (stick) mesh.geometry = new THREE.CylinderGeometry(h / 2, h / 2, w, 16).rotateZ(Math.PI / 2);
      else mesh.geometry = crooked(w, h, depth, seed);
      if (ball) line.geometry = new THREE.SphereGeometry(h / 2 + LINE * 0.8, 32, 24);
      else if (stick) line.geometry = mesh.geometry.clone().scale(1, (h + LINE * 2) / h, (h + LINE * 2) / h);
      else line.geometry = crooked(w + LINE * 2, h + LINE * 2, depth + LINE * 2, seed);
      if (!ball) (mesh.material as THREE.ShaderMaterial).uniforms.half_.value.set(w / 2, h / 2);
      if (plate) {
        plate.geometry.dispose();
        plate.geometry = crooked(w + 13, h + 13, depth - 10, seed);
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
      line.position.copy(mesh.position);
      return;
    }
    mesh.position.set(x, y, block.height - depth / 2);
    line.position.copy(mesh.position);
    const { tone: color, plain } = (mesh.material as THREE.ShaderMaterial).uniforms as { tone: { value: THREE.Color }; plain: { value: number } };
    color.value.set(TONES[chosen && !plate ? 'second' : tone] ?? tone);
    plain.value = stick || plate ? 1 : 0;
    if (taken) color.value.multiplyScalar(0.3);
    if (plate && chosen) {
      plate.visible = true;
      plate.position.set(x, y, -depth / 2 - 5);
      plate.material.color.set(TONES.second);
    }

    // The text moves with the front of its block.
    const text = element.querySelector('span');
    if (text) {
      const shift = (block.height * (y - this.camera.position.y)) / (EYE_DISTANCE - block.height);
      text.style.translate = `0 ${-shift.toFixed(2)}px`;
    }
  }

  private showBall(block: Block, chosen: boolean): void {
    const { element } = block;
    const mesh = block.mesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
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
