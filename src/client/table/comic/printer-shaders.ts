// What the graphics card does in each step of printer.ts.

export const VERTEX = `
  uniform vec2 own; uniform float loose; uniform mat3 uvTurn;
  #ifdef PARTS
    attribute vec2 ids;
  #endif
  varying vec2 vUv; varying vec2 vId; varying vec3 vN; varying vec3 vC;
  void main() {
    vUv = (uvTurn * vec3(uv, 1.0)).xy;
    vId = own;
    #ifdef PARTS
      vId = ids;
    #endif
    vId.x += loose;
    vC = vec3(1.0);
    #ifdef USE_COLOR
      vC = color;
    #endif
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor.rgb;
    #endif
    vN = normalMatrix * n;
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }`;

export const FRAGMENT = `
  layout(location = 0) out vec4 oColor;
  layout(location = 1) out vec4 oNormal;
  uniform sampler2D map, lights; uniform vec3 paint, power;
  varying vec2 vUv; varying vec2 vId; varying vec3 vN; varying vec3 vC;
  void main() {
    vec3 c = vC * paint;
    #ifdef PICTURE
      c *= texture(map, vUv).rgb;
    #endif
    oColor = vec4(c, vId.x);
    // What gives light has a part number below 0. A printed picture, which has no shadow on it, has one above 2.
    float glow = 1.0;
    #ifdef GLOW
      glow = -1.0;
    #endif
    #ifdef LIGHTS
      vec3 e = texture(lights, vUv).rgb;
      if (max(e.r, max(e.g, e.b)) > 0.12) { oColor.rgb = e * power; glow = -1.0; }
    #endif
    #ifdef PRINTED
      glow = 1.0;
      oNormal = vec4(normalize(vN) * 0.5 + 0.5, vId.y + 2.0);
      return;
    #endif
    oNormal = vec4(normalize(vN) * 0.5 + 0.5, vId.y * glow);
  }`;

export const SCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** How much of the air is in front of something: far away, and deep below. */
const AIR = `
  uniform vec2 deep, air;
  float farAir(float dist) { return smoothstep(air.x, air.y, dist); }
  float lowAir(float y) { return deep.x > deep.y ? 1.0 - smoothstep(deep.y, deep.x, y) : 0.0; }`;

/** What gives light, small and smooth, for the halo around it. */
export const GLOWS = `
  uniform sampler2D tC, tN, tD; uniform vec2 size; uniform float near, far; uniform mat4 toWorld;
  varying vec2 vUv;
  ${AIR}
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      vec2 p = vUv + (vec2(float(i % 4), float(i / 4)) - 1.5) / size;
      if (texture2D(tN, p).a < 0.0) sum += min(texture2D(tC, p).rgb, vec3(1.6));
    }
    float depth = texture2D(tD, vUv).x;
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
    float dist = far * near / (far - depth * (far - near));
    gl_FragColor = vec4(sum / 16.0 * (1.0 - 0.75 * farAir(dist)) * (1.0 - 0.9 * lowAir(world.y)), 1.0);
  }`;
export const BLUR = `
  uniform sampler2D page; uniform vec2 way; varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0); float all = 0.0;
    for (int i = -10; i <= 10; i++) { float k = exp(-float(i * i) / 36.0); sum += texture2D(page, vUv + way * float(i)).rgb * k; all += k; }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;

export const MAP = `
  layout(location = 0) out vec4 oSunny;
  layout(location = 1) out vec4 oShade;
  layout(location = 2) out vec4 oDepth;
  uniform sampler2D tC, tN, tD, tL;
  uniform vec2 size; uniform float unit, near, far; uniform mat4 toWorld;
  uniform vec3 haze, dark, farInk, low; uniform sampler2D tGlow, tWide; uniform float halo;
  varying vec2 vUv;
  ${AIR}
  // One divided by the distance.
  float w(vec2 p) { return (far - texture(tD, p).x * (far - near)) / (far * near); }
  float h(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(p), h(p + vec2(1, 0)), f.x), mix(h(p + vec2(0, 1)), h(p + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 px = 1.0 / size;
    vec4 c = texture(tC, vUv), n = texture(tN, vUv);
    float depth = texture(tD, vUv).x, wc = w(vUv), dist = 1.0 / wc, bare = step(0.9999, depth);
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
    // The pen is pressed harder here and there, and more for what is near.
    float press = (0.72 + 0.62 * cloud(world.xz * 0.028 + world.y * 0.05)) * clamp(1450.0 / dist, 0.5, 1.45) * unit;
    float thick = 0.0, thin = 0.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 dir = vec2(cos(a), sin(a)) * px;
      vec2 p = vUv + dir * press * 1.5, q = vUv + dir * press * 0.62;
      if (abs(texture(tC, p).a - c.a) > 0.0006) thick = 1.0;
      if (abs(texture(tC, q).a - c.a) < 0.0006) {
        vec4 nq = texture(tN, q);
        if (abs(abs(nq.a) - abs(n.a)) > 0.0006 || dot(nq.xyz * 2.0 - 1.0, n.xyz * 2.0 - 1.0) < 0.62) thin = 1.0;
        else if (abs(2.0 * wc - w(q) - w(vUv - dir * press * 0.62)) * dist * dist > 16.0) thin = 1.0;
      }
    }
    float away = farAir(dist), under = lowAir(world.y) * (1.0 - smoothstep(2600.0, 5600.0, dist));
    bool glows = n.a < 0.0;
    // A line beside a light is drawn on the other thing, so that thin tubes stay whole.
    if (glows) thick = thin = 0.0;
    vec3 shine = (texture(tGlow, vUv).rgb * 0.5 + texture(tWide, vUv).rgb * 0.75) * halo;
    vec3 pen = mix(dark, farInk, smoothstep(1300.0, 3000.0, dist));
    // Once as it is, and once as it looks in the shadow of something that moves.
    vec3 tones[2];
    tones[1] = c.rgb * vec3(0.44, 0.42, 0.74) + vec3(0.012, 0.01, 0.045);
    tones[0] = mix(tones[1], c.rgb * vec3(1.05, 1.02, 0.97), smoothstep(0.30, 0.36, texture(tL, vUv).r));
    if (glows) tones[0] = tones[1] = c.rgb;
    if (n.a > 1.5) tones[0] = tones[1] = c.rgb * vec3(1.05, 1.02, 0.97);
    for (int i = 0; i < 2; i++) {
      // A little warmer to the top left, as if painted over with a wide brush.
      vec3 col = tones[i] * mix(vec3(0.93, 0.95, 1.08), vec3(1.06, 1.03, 0.96), clamp(0.5 + (vUv.y - vUv.x) * 0.5, 0.0, 1.0));
      col = mix(col, haze, max(away * 0.62, smoothstep(air.y, air.y * 1.697, dist)));
      col = mix(col, low, under);
      pen = mix(pen, low * 0.55, under);
      col = mix(col, mix(pen, col * 0.4, 0.3), thin * (0.92 - away * 0.35));
      col = mix(col, pen, thick * (1.0 - away * 0.3) * (1.0 - under * 0.6));
      col += shine * (glows ? 0.35 : 1.0);
      tones[i] = sqrt(clamp(mix(col, haze, bare), 0.0, 1.0));
    }
    // Also what can flash, and where there is a line.
    oSunny = vec4(tones[0], glows ? 0.0 : 1.0);
    oShade = vec4(tones[1], 1.0 - max(thin, thick));
    oDepth = vec4(depth);
  }`;

/** The screen in squares of this many pixels, to find those with something that moves. */
export const NEAR_BLOCK = 8;
/** How far a line in play reaches, in units of the pen. */
export const LINE_REACH = 1.9;
/** Only every second pixel of a square is looked at, both ways, so the edge of a thing can lie this much further out. */
export const NEAR_SLACK = 2;
/** Which squares have something that moves in them. */
export const MOVES = `
  uniform sampler2D tC;
  void main() {
    ivec2 corner = ivec2(gl_FragCoord.xy) * ${NEAR_BLOCK}, last = textureSize(tC, 0) - 1;
    float found = 0.0;
    for (int y = 0; y < ${NEAR_BLOCK}; y += ${NEAR_SLACK}) for (int x = 0; x < ${NEAR_BLOCK}; x += ${NEAR_SLACK})
      found = max(found, step(1.5, texelFetch(tC, min(corner + ivec2(x, y), last), 0).a));
    gl_FragColor = vec4(found);
  }`;
/** The same with the squares around them, as far as a line reaches. */
export const NEAR = `
  uniform sampler2D tMoves; uniform int reach;
  void main() {
    ivec2 here = ivec2(gl_FragCoord.xy), last = textureSize(tMoves, 0) - 1;
    float found = 0.0;
    for (int y = -reach; y <= reach; y++) for (int x = -reach; x <= reach; x++)
      found = max(found, texelFetch(tMoves, clamp(here + ivec2(x, y), ivec2(0), last), 0).r);
    gl_FragColor = vec4(found);
  }`;

export const PLAYERS = `
  #define NEAR_BLOCK ${NEAR_BLOCK}
  uniform sampler2D tSunny, tShade, tMap, tC, tN, tD, tL, tShadow, tNear;
  uniform vec2 size; uniform float unit, near, far, shadowSize; uniform mat4 toWorld, toShadow; uniform mat3 turn; uniform vec3 toSun, ink; uniform float flash;
  varying vec2 vUv;
  // Without this, the graphics card reads every picture for every pixel, also where a branch is skipped.
  vec4 at(sampler2D picture, vec2 p) { return textureLod(picture, p, 0.0); }
  float w(float depth) { return (far - depth * (far - near)) / (far * near); }
  float open(vec2 p, float z) { return step(z, at(tShadow, p).x); }
  // 1 in the light, 0 in the shadow of a row, a player or the ball.
  float sunAt(vec3 world) {
    vec4 s = toShadow * vec4(world, 1.0);
    if (any(lessThan(s.xyz, vec3(0.0))) || any(greaterThan(s.xyz, vec3(1.0)))) return 1.0;
    vec2 spot = s.xy * shadowSize - 0.5, f = fract(spot), p = (floor(spot) + 0.5) / shadowSize;
    float e = 1.0 / shadowSize;
    return mix(mix(open(p, s.z), open(p + vec2(e, 0.0), s.z), f.x), mix(open(p + vec2(0.0, e), s.z), open(p + vec2(e, e), s.z), f.x), f.y);
  }
  vec3 worldAt(float depth) {
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    return world.xyz / world.w;
  }
  // The map keeps the roots of its colours.
  vec3 mapAt(float depth) {
    float lit = smoothstep(0.3, 0.7, sunAt(worldAt(depth) + toSun * 2.0));
    vec4 sunny = at(tSunny, vUv);
    vec3 col = mix(at(tShade, vUv).rgb, sunny.rgb, lit);
    return sunny.a < 0.5 ? min(col * sqrt(flash), vec3(1.0)) : col;
  }
  void main() {
    if (texelFetch(tNear, ivec2(gl_FragCoord.xy) / NEAR_BLOCK, 0).r < 0.5) {
      gl_FragColor = vec4(mapAt(at(tMap, vUv).x), 1.0);
      return;
    }
    float still = at(tMap, vUv).x, moving = at(tD, vUv).x;
    vec4 c = at(tC, vUv), n4 = at(tN, vUv);
    // A part of the arena, which may be in the map as well, at the same place.
    bool loose = moving < 1.0 && c.a > 3.9, same = loose && abs(moving - still) < 1e-6;
    bool play = moving < still || same;
    float depth = min(still, moving), wc = w(depth);
    float edge = 0.0, thin = 0.0;
    vec3 paint = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      // Where something in play is in front, its line is drawn on what is behind.
      vec2 e = vUv + vec2(cos(a), sin(a)) / size * unit * ${LINE_REACH};
      vec4 ce = at(tC, e);
      if (ce.a < 1.5) continue;
      float de = at(tD, e).x;
      if (de < at(tMap, e).x && (!play || (abs(ce.a - c.a) > 0.004 && w(de) > wc * 1.0015))) { edge = ce.a > 3.9 ? 2.0 : 1.0; paint = ce.rgb; }
      if (play && loose && ce.a > 3.9) {
        vec4 ne = at(tN, vUv + (e - vUv) * 0.4);
        if (abs(abs(ne.a) - abs(n4.a)) > 0.0006 || dot(ne.xyz * 2.0 - 1.0, n4.xyz * 2.0 - 1.0) < 0.62) thin = 1.0;
      }
    }
    // As in the map, a line beside a light is drawn on the other thing.
    if (edge > 1.5 && play && loose && n4.a < 0.0) edge = 0.0;
    vec3 col;
    if (edge > 1.5) col = sqrt(ink);
    else if (edge > 0.5) col = sqrt(paint * vec3(0.075, 0.05, 0.12) + vec3(0.008, 0.006, 0.02));
    else {
      if (play) {
        // The top, the side and the shadow.
        vec3 n = normalize(turn * (n4.xyz * 2.0 - 1.0));
        float lit = smoothstep(0.30, 0.36, at(tL, vUv).r * sunAt(worldAt(depth) + n * 2.0 + toSun * 2.0));
        if (loose) {
          // As in the map.
          vec3 sunny = c.rgb * vec3(1.05, 1.02, 0.97), shade = c.rgb * vec3(0.44, 0.42, 0.74) + vec3(0.012, 0.01, 0.045);
          col = n4.a < 0.0 ? c.rgb : n4.a > 1.5 ? sunny : mix(shade, sunny, lit);
          col *= mix(vec3(0.93, 0.95, 1.08), vec3(1.06, 1.03, 0.96), clamp(0.5 + (vUv.y - vUv.x) * 0.5, 0.0, 1.0));
          col = mix(col, mix(ink, col * 0.4, 0.3), n4.a < 0.0 || same ? 0.0 : thin * 0.92);
          col = sqrt(min(col, vec3(1.0)));
          if (same) col = mix(at(tSunny, vUv).rgb, col, at(tShade, vUv).a);
        } else {
          col = mix(c.rgb * vec3(0.36, 0.31, 0.6) + vec3(0.008, 0.007, 0.03), c.rgb * vec3(0.86, 0.8, 0.86), lit);
          col = mix(col, min(c.rgb * 1.1 + 0.029, vec3(1.0)), smoothstep(0.74, 0.78, dot(n, toSun)) * lit);
          col = sqrt(col);
        }
      } else col = mapAt(depth);
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

export const COPY = `
  uniform sampler2D page, tMap, tD, tC; uniform bool seeBall; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(page, vUv).rgb;
    gl_FragColor = vec4(c * c, 1.0);
    #include <colorspace_fragment>
    // The outline of a hidden ball is only for walls, so it must not see the rows and the players.
    float still = texture2D(tMap, vUv).x, moving = texture2D(tD, vUv).x;
    gl_FragDepth = seeBall && moving < still && texture2D(tC, vUv).a < 3.9 ? 1.0 : min(still, moving);
  }`;
