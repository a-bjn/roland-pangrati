import * as THREE from "three";
import { noise } from "./shaders";

/** Stones of the raked garden: x, z, radius (metres), relative to the garden's centre. */
export type Stone = [x: number, z: number, r: number];

/** Paper doors lit from behind: asanoha woodwork above, branch shadows on the paper. */
export const shojiShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vUv = uv;
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform sampler2D uBranch;
uniform vec2 uBox;  // metres
uniform float uSeed;
uniform float uOn;
varying vec2 vUv;
varying vec3 vPos;

float bar(float d, float halfWidth) {
  float aa = fwidth(d) + 0.0005;
  return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, d);
}
// Hemp-leaf lattice: a triangle grid with every triangle split from its centre.
float asanoha(vec2 p, float size) {
  vec2 g = vec2(p.x / size - p.y / (size * 1.7320508), p.y / (size * 0.8660254));
  vec2 f = fract(g);
  vec3 b = f.x + f.y < 1.0 ? vec3(f, 1.0 - f.x - f.y) : vec3(1.0 - f, f.x + f.y - 1.0);
  float lo = min(b.x, min(b.y, b.z));
  float hi = max(b.x, max(b.y, b.z));
  float mid = 1.0 - lo - hi;
  return min(lo * 0.866, (mid - lo) * 0.5) * size;
}
void main() {
  vec2 m = vUv * uBox;
  float leaf = 0.9;
  vec2 q = vec2(mod(m.x, leaf), m.y);
  float top = uBox.y - 0.62; // the carved panel starts here

  float wood = max(bar(min(q.x, leaf - q.x), 0.032), bar(min(q.y, uBox.y - q.y), 0.045));
  wood = max(wood, bar(abs(q.y - top), 0.024));
  wood = max(wood, bar(abs(q.y - 0.42), 0.024));
  if (q.y > top) {
    wood = max(wood, bar(asanoha(q, 0.2), 0.0042));
  } else if (q.y > 0.42) {
    vec2 cell = vec2(leaf / 3.0, (top - 0.42) / 6.0);
    vec2 c = abs(fract(vec2(q.x, q.y - 0.42) / cell + 0.5) - 0.5) * cell;
    wood = max(wood, bar(min(c.x, c.y), 0.0065));
  } else {
    wood = 1.0; // solid board at the foot
  }

  float fibre = noise(m * vec2(9.0, 60.0) + uSeed) * 0.5 + noise(m * 14.0) * 0.5;
  float glow = 0.62 + 0.38 * exp(-pow(length((vUv - vec2(0.5, 0.52)) * vec2(1.1, 1.0)) * 1.7, 2.0));
  float shadow = textureLod(uBranch, vec2(vUv.x, vUv.y), 1.5).r;
  vec3 paper = vec3(0.60, 0.485, 0.345) * glow * (0.93 + 0.1 * fibre);
  paper *= mix(0.36, 1.0, shadow);
  vec3 timber = vec3(0.052, 0.040, 0.033) * (0.8 + 0.4 * noise(m * vec2(50.0, 3.0)));
  vec3 c = mix(paper * uOn, timber, wood);
  c *= exp(-distance(vPos, cameraPosition) * 0.012);
  gl_FragColor = vec4(c + dither(), 1.0);
}`,
};

/** Fine gravel, raked straight, with rings around every stone. */
export const gravelShader = (lampCode: string, stones: number) => ({
  vertexShader: /* glsl */ `
varying vec3 vPos;
varying vec2 vLocal;
void main() {
  vLocal = vec2(position.x, -position.y);
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}${lampCode}
uniform vec3 uStones[${stones}];
varying vec3 vPos;
varying vec2 vLocal;
void main() {
  // Distance field: rings near a stone, straight furrows elsewhere.
  float d = 1e3;
  vec2 dir = vec2(1.0, 0.0);
  for (int i = 0; i < ${stones}; i++) {
    vec2 o = (vLocal - uStones[i].xy) * vec2(1.0, 1.15);
    float e = length(o) - uStones[i].z;
    if (e < d) { d = e; dir = normalize(o); }
  }
  float ring = step(d, 0.62);
  float along = mix(vLocal.x, d, ring);
  dir = mix(vec2(1.0, 0.0), dir, ring);
  float pitch = 0.078;
  float fade = 1.0 - smoothstep(0.25, 0.7, fwidth(along) / pitch);
  float slope = cos(along / pitch * 6.2831853) * 0.75 * fade;
  float grain = hash(floor(vLocal * 170.0));
  vec3 n = normalize(vec3(-dir.x * slope, 1.0, -dir.y * slope));
  float hollow = 0.74 + 0.26 * sin(along / pitch * 6.2831853) * fade;
  vec3 c = vec3(0.098, 0.094, 0.088) * (0.72 + 0.5 * grain) * hollow * (lit(vPos, n) * 6.0 + 0.02);
  c *= exp(-distance(vPos, cameraPosition) * 0.022);
  gl_FragColor = vec4(encode(c) + dither(), 1.0);
}`,
});

/** A flowering branch as ink on white; the shoji shader uses it as a soft shadow. */
export function branchTexture(seed: number) {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const W = 768;
  const H = 768;
  const c = document.createElement("canvas");
  [c.width, c.height] = [W, H];
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = "#000";
  g.lineCap = "round";

  const blossom = (x: number, y: number) => {
    const r = 5 + rnd() * 7;
    const turn = rnd() * 6.28;
    g.globalAlpha = 0.55 + rnd() * 0.3;
    for (let k = 0; k < 5; k++) {
      const a = turn + (k * Math.PI * 2) / 5;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75, r * 0.62, r * 0.46, a, 0, 6.2832);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  const grow = (x: number, y: number, a: number, width: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.55;
      const len = 16 + rnd() * 18;
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      g.lineWidth = Math.max(1.6, width * (1 - (i / steps) * 0.75));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      [x, y] = [nx, ny];
      if (width > 3 && i > 1 && rnd() < 0.42) {
        grow(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), width * 0.5, Math.round(steps * 0.55));
      }
      if (width < 6 && rnd() < 0.4) blossom(x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14);
    }
  };
  const left = seed % 2 === 0;
  grow(left ? -10 : W + 10, H * (0.42 + rnd() * 0.25), left ? -0.35 : Math.PI + 0.35, 17, 22);
  return new THREE.CanvasTexture(c);
}

/** A weathered garden stone. */
export function stoneGeometry(r: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(r, 5);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().divideScalar(r);
    const bump =
      Math.sin(n.x * 2.1 + seed) * Math.cos(n.z * 2.7 - seed) * 0.16 +
      Math.sin(n.y * 5.3 + n.x * 3.1 + seed * 2) * 0.05 +
      Math.sin(n.z * 9.1 + n.y * 6.7) * 0.018;
    v.multiplyScalar(1 + bump);
    p.setXYZ(i, v.x, v.y * (0.7 + 0.35 * ((seed * 0.37) % 1)), v.z * 0.87);
  }
  g.computeVertexNormals();
  return g;
}
