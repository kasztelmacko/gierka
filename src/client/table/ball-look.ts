import * as THREE from 'three';
import type { BallLook } from '../../net/look.ts';
import { LOOK } from '../../net/palette.ts';

// The ball is a cube blown up to a sphere, so a design is one square that is drawn on all six sides.

const SIZE = 512;
/** Only some designs use the colour, which the player picks. */
type Draw = (g: CanvasRenderingContext2D, color: string) => void;

const { light, dark } = LOOK;

function block(g: CanvasRenderingContext2D, color: string, x: number, y: number, size: number, corner: number): void {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, size, size, corner);
  g.fill();
}

/** Two by two blocks on a side with gaps between them. */
function tiles(g: CanvasRenderingContext2D, colors: readonly string[]): void {
  const half = SIZE / 2;
  const gap = 13;
  colors.forEach((color, i) => {
    block(g, color, (i % 2) * half + gap, Math.floor(i / 2) * half + gap, half - gap * 2, 58);
  });
}

function fill(g: CanvasRenderingContext2D, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, SIZE, SIZE);
}

const DESIGNS: Record<BallLook, Draw> = {
  /** Light blocks with dark gaps. */
  blocks: (g) => {
    fill(g, dark);
    tiles(g, [light, light, light, light]);
  },
  /** One coloured block on each side. */
  dice: (g, color) => {
    fill(g, light);
    block(g, color, SIZE * 0.25, SIZE * 0.25, SIZE * 0.5, 62);
  },
  /** Light and dark blocks in turn. */
  checkers: (g) => {
    fill(g, light);
    tiles(g, [dark, light, light, dark]);
  },
  /** Dark blocks joined by seams. */
  football: (g) => {
    fill(g, light);
    g.fillStyle = dark;
    g.fillRect(SIZE / 2 - 9, 0, 18, SIZE);
    g.fillRect(0, SIZE / 2 - 9, SIZE, 18);
    block(g, dark, SIZE * 0.29, SIZE * 0.29, SIZE * 0.42, 54);
  },
  plain: fill,
};

export function ballTexture(look: BallLook, color: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  DESIGNS[look](canvas.getContext('2d')!, color);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function ballGeometry(radius: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(2, 2, 2, 12, 12, 12);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const p = new THREE.Vector3();
  // Even angles instead of even distances, so that blocks near the corners stay as large.
  const even = (v: number) => Math.tan((v * Math.PI) / 4);
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    p.set(even(p.x), even(p.y), even(p.z)).normalize();
    normal.setXYZ(i, p.x, p.y, p.z);
    p.multiplyScalar(radius);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  return geometry;
}

/** Draws the rim of the ball, and only the part of it that the table hides. */
export function outlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(LOOK.hiddenBall) } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vView = -view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        // 0 in the middle of the ball as seen from the camera, 1 on its rim.
        float facing = dot(normalize(vNormal), normalize(vView));
        float radius = sqrt(max(0.0, 1.0 - facing * facing));
        gl_FragColor = vec4(color, smoothstep(0.78, 0.86, radius));
        #include <colorspace_fragment>
      }
    `,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    // Blends without counting as transparent, which would draw it after everything else.
    blending: THREE.CustomBlending,
  });
}
