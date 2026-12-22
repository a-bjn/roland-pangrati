import * as THREE from "three";
import { noise } from "./shaders";

/** Everything drawn here shares one clock, so the air moves as one. */
type Shared = { uTime: { value: number }; uOn: { value: number } };

const random = (seed: number) => {
  let s = (seed * 9301 + 49297) % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
};

/** Four clusters of cherry blossom, painted once and used for every tree. */
export function blossomTexture() {
  const cell = 384;
  const c = document.createElement("canvas");
  c.width = c.height = cell * 2;
  const g = c.getContext("2d")!;
  const rnd = random(11);

  const flower = (x: number, y: number, r: number, depth: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rnd() * 6.28);
    g.scale(1, 0.62 + rnd() * 0.38); // some are seen from the side
    const fill = g.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
    const mix = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * depth)).join()})`;
    fill.addColorStop(0, mix([206, 74, 122], [235, 128, 162]));
    fill.addColorStop(0.35, mix([205, 112, 146], [248, 178, 200]));
    fill.addColorStop(1, mix([214, 140, 168], [255, 218, 228]));
    g.fillStyle = fill;
    g.strokeStyle = mix([160, 74, 104], [226, 142, 170]);
    g.lineWidth = 1.1;
    for (let k = 0; k < 5; k++) {
      g.save();
      g.rotate((k * Math.PI * 2) / 5);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(r * 0.5, -r * 0.2, r * 0.56, -r * 0.82, r * 0.16, -r);
      g.lineTo(0, -r * 0.84); // the notch that tells cherry from plum
      g.lineTo(-r * 0.16, -r);
      g.bezierCurveTo(-r * 0.56, -r * 0.82, -r * 0.5, -r * 0.2, 0, 0);
      g.fill();
      g.stroke();
      g.restore();
    }
    g.strokeStyle = "rgba(190,60,104,.75)";
    g.fillStyle = "#f3cf8a";
    for (let k = 0; k < 9; k++) {
      const a = k * 0.7 + rnd();
      const l = r * (0.2 + rnd() * 0.2);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      g.stroke();
      g.beginPath();
      g.arc(Math.cos(a) * l, Math.sin(a) * l, r * 0.035, 0, 6.3);
      g.fill();
    }
    g.restore();
  };

  for (let i = 0; i < 4; i++) {
    const cx = cell * (0.5 + (i % 2));
    const cy = cell * (0.5 + (i >> 1));
    const count = 17;
    for (let k = 0; k < count; k++) {
      const a = rnd() * 6.28;
      const d = Math.sqrt(rnd()) * cell * 0.33;
      flower(cx + Math.cos(a) * d, cy + Math.sin(a) * d, cell * (0.1 + rnd() * 0.045), k / (count - 1));
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true; // keeps dark fringes out of the smaller mip levels
  t.anisotropy = 4;
  return t;
}

/** Far trees need fewer, larger clusters: the share that is drawn at a distance in metres. */
const NEAR = 6;
const FEWEST = 0.12;

const petalLight = /* glsl */ `
// Lit from a warm strip at the foot of the tree.
float fromBelow(float height, float facing) {
  return 0.16 + 0.98 * exp(-height * 0.27) * (0.55 + 0.45 * facing);
}`;

const blossomShader = {
  vertexShader: /* glsl */ `
attribute vec3 aAt;
attribute vec4 aLook; // size, turn, depth inside the crown, cell of the texture
uniform float uTime;
uniform float uShare;
varying vec2 vUv;
varying vec2 vShade;
varying float vFar;
${petalLight}
void main() {
  vec4 p = modelMatrix * vec4(aAt, 1.0);
  p.x += sin(uTime * 0.9 + aAt.y * 2.0 + aAt.z * 3.0) * 0.012 * aAt.y;
  vShade = vec2(fromBelow(aAt.y, 1.0 - aLook.z), aLook.z);
  vec4 v = viewMatrix * p;
  vFar = -v.z;
  float c = cos(aLook.y), s = sin(aLook.y);
  float share = uShare * clamp(${NEAR.toFixed(1)} / distance(modelMatrix[3].xyz, cameraPosition), ${FEWEST}, 1.0);
  v.xy += mat2(c, s, -s, c) * position.xy * aLook.x * pow(share, -0.42);
  vUv = (uv + vec2(mod(aLook.w, 2.0), floor(aLook.w / 2.0))) * 0.5;
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D uBlossom;
uniform float uOn;
varying vec2 vUv;
varying vec2 vShade;
varying float vFar;
void main() {
  vec4 t = texture2D(uBlossom, vUv);
  float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0);
  if (a < 0.05) discard;
  vec3 c = t.rgb / max(t.a, 0.2);
  c *= mix(vec3(1.0, 0.95, 0.93), vec3(0.46, 0.22, 0.30), vShade.y) * vShade.x * 1.1 * uOn;
  gl_FragColor = vec4(c * exp(-vFar * 0.022), a);
}`,
};

const barkShader = {
  vertexShader: /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormal;
varying float vFar;
void main() {
  vLocal = position;
  vNormal = mat3(modelMatrix) * normal;
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  vFar = -v.z;
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: /* glsl */ `
${noise}${petalLight}
uniform float uOn;
varying vec3 vLocal;
varying vec3 vNormal;
varying float vFar;
void main() {
  vec3 n = normalize(vNormal);
  float a = atan(vLocal.z, vLocal.x);
  float rings = noise(vec2(a * 2.0, vLocal.y * 46.0)) * 0.6 + noise(vec2(a * 9.0, vLocal.y * 9.0)) * 0.4;
  float l = fromBelow(vLocal.y, 0.5 - 0.5 * n.y) * (0.55 + 0.45 * abs(n.z));
  vec3 c = vec3(0.30, 0.205, 0.165) * (0.5 + 0.75 * rings) * l * uOn;
  gl_FragColor = vec4(c * exp(-vFar * 0.022), 1.0);
}`,
};

const petalShader = {
  vertexShader: /* glsl */ `
attribute vec3 aAt;
attribute vec4 aLook; // size, speed (0 lies on the ground), turn, tint
uniform float uTime;
varying vec2 vUv;
varying float vLight;
varying float vTint;
void main() {
  vUv = uv;
  vTint = aLook.w;
  vec3 at = aAt;
  vec3 q = vec3(position.xy * vec2(0.8, 1.0) * aLook.x, 0.0);
  float a = aLook.z;
  if (aLook.y > 0.0) {
    float fall = fract(aAt.y - uTime * aLook.y);
    at.y = 0.03 + fall * 2.7;
    at.x += sin(uTime * 0.7 + a * 5.0) * 0.22 + (1.0 - fall) * 0.35;
    at.z += cos(uTime * 0.55 + a * 3.0) * 0.22;
    q *= smoothstep(0.0, 0.06, fall) * smoothstep(1.0, 0.9, fall);
    float t = uTime * 1.7 + a * 4.0;
    q.yz = mat2(cos(t), sin(t), -sin(t), cos(t)) * q.yz;
  } else {
    q = vec3(q.x, 0.0, q.y);
  }
  q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
  vec4 v = modelViewMatrix * vec4(at + q, 1.0);
  vLight = (0.42 + 0.55 * exp(-length(at) * 0.7)) * exp(v.z * 0.022);
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: /* glsl */ `
uniform float uOn;
varying vec2 vUv;
varying float vLight;
varying float vTint;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float width = 0.78 * sqrt(max(1.0 - p.y * p.y, 0.0)) * (0.72 + 0.28 * p.y);
  if (abs(p.x) > width || p.y > 0.72 + abs(p.x) * 1.1) discard;
  vec3 c = mix(vec3(0.93, 0.55, 0.67), vec3(1.0, 0.80, 0.85), vTint) * (0.86 + 0.14 * p.y);
  gl_FragColor = vec4(c * vLight * uOn, 1.0);
}`,
};

/** One quad, drawn once for every entry of `at` (3 numbers) and `look` (4 numbers). */
function cards(at: number[], look: number[], reach: number) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  g.setAttribute("uv", quad.attributes.uv);
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
  g.setAttribute("aLook", new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
  g.instanceCount = at.length / 3;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, reach * 0.8, 0), reach * 1.3);
  return g;
}

export type Tree = { x: number; z: number; height: number; seed: number; ground: number };

export class Grove {
  private blossom: THREE.ShaderMaterial;
  private reflected: THREE.ShaderMaterial;
  private crowns: { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; count: number }[] = [];
  private bark: THREE.ShaderMaterial;
  private petal: THREE.ShaderMaterial;

  /** `light` draws fewer, larger clusters, for phones. */
  constructor(shared: Shared, private light: boolean, private mirrorLayer: number) {
    const { uTime, uOn } = shared;
    const uBlossom = { value: blossomTexture() };
    this.blossom = new THREE.ShaderMaterial({
      ...blossomShader, alphaToCoverage: true, uniforms: { uTime, uOn, uBlossom, uShare: { value: 1 } },
    });
    // The floor blurs what it mirrors: a quarter of the clusters is enough there.
    this.reflected = new THREE.ShaderMaterial({ ...blossomShader, uniforms: { uTime, uOn, uBlossom, uShare: { value: 0.25 } } });
    this.bark = new THREE.ShaderMaterial({ ...barkShader, uniforms: { uOn } });
    this.petal = new THREE.ShaderMaterial({ ...petalShader, side: THREE.DoubleSide, uniforms: { uTime, uOn } });
  }

  /** The same clusters twice: once for the hall, once, thinned out, for the floor. */
  private crown(at: number[], look: number[], reach: number, rnd: () => number) {
    const order = at.flatMap((_, i) => (i % 3 ? [] : [{ i: i / 3, key: rnd() }])).sort((a, b) => a.key - b.key);
    const a = order.flatMap(({ i }) => at.slice(i * 3, i * 3 + 3));
    const l = order.flatMap(({ i }) => look.slice(i * 4, i * 4 + 4));
    return [this.blossom, this.reflected].map((material) => {
      const mesh = new THREE.Mesh(cards(a, l, reach), material);
      if (material === this.reflected) mesh.layers.set(this.mirrorLayer);
      this.crowns.push({ mesh, count: order.length });
      return mesh;
    });
  }

  /** Draws only as many clusters as can be told apart from `eye`. */
  thin(eye: THREE.Vector3) {
    for (const { mesh, count } of this.crowns) {
      const m = mesh.matrixWorld.elements;
      const far = Math.hypot(m[12] - eye.x, m[13] - eye.y, m[14] - eye.z);
      const share = Math.min(1, Math.max(FEWEST, NEAR / far));
      mesh.geometry.instanceCount = Math.ceil(count * share * (mesh.material === this.reflected ? 0.25 : 1));
    }
  }

  /** A cherry tree in full bloom, with its petals in the air and on the ground. */
  tree({ x, z, height, seed, ground }: Tree, wall: number) {
    const rnd = random(seed);
    const group = new THREE.Group();
    group.position.set(x, ground, z);
    const room = wall - Math.abs(x) - 0.12; // how far a branch may reach towards the wall
    const inside = (p: THREE.Vector3) => {
      if (p.x * Math.sign(x) > room) p.x = room * Math.sign(x);
      return p;
    };

    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    const at: number[] = [];
    const look: number[] = [];
    const top = height * 0.68;

    const cluster = (p: THREE.Vector3, spread: number) => {
      const o = new THREE.Vector3(rnd() - 0.5, rnd() - 0.42, rnd() - 0.5).multiplyScalar(spread).add(p);
      inside(o);
      const inner = Math.hypot(o.x, (o.y - top) * 1.3, o.z) / (height * 0.46);
      const under = Math.min(1, Math.max(0, (o.y - top) / (height * 0.3))) * 0.25;
      const depth = Math.min(1, Math.min(1, Math.max(0, 1.1 - inner)) * 0.6 + under + rnd() * rnd() * 0.55);
      at.push(o.x, o.y, o.z);
      look.push((0.09 + rnd() * 0.085) * (this.light ? 1.4 : 1), rnd() * 6.28, depth, Math.floor(rnd() * 4));
    };

    const limb = (from: THREE.Vector3, dir: THREE.Vector3, length: number, r0: number, level: number) => {
      const steps = level === 0 ? 7 : 6;
      const SIDES = level < 2 ? 7 : 4;
      const p = from.clone();
      const d = dir.clone().normalize();
      const start = pos.length / 3;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = r0 * (1 - t * (level === 0 ? 0.35 : 0.72)) * (level === 0 && i === 0 ? 1.5 : 1);
        const u = new THREE.Vector3(1, 0, 0).cross(d).normalize();
        const v = d.clone().cross(u);
        for (let k = 0; k < SIDES; k++) {
          const a = (k / SIDES) * Math.PI * 2;
          const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
          pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
          nor.push(n.x, n.y, n.z);
          if (i < steps) {
            const q = start + i * SIDES;
            const k2 = (k + 1) % SIDES;
            idx.push(q + k, q + k2, q + k + SIDES, q + k2, q + k2 + SIDES, q + k + SIDES);
          }
        }
        if (level >= 1 && t > (level === 1 ? 0.5 : 0.15)) {
          const n = (level === 1 ? 4 : 9) * (this.light ? 0.5 : 1);
          for (let k = 0; k < n; k++) cluster(p, 0.3);
        }
        if (i === steps) break;
        if (level < 3 && i >= (level === 0 ? steps - 2 : 2)) {
          for (let k = 0; k < (level === 0 ? 2 : 1); k++) {
            const a = rnd() * 6.28;
            const out = new THREE.Vector3(Math.cos(a), 0.25 + rnd() * 0.45, Math.sin(a));
            limb(p, d.clone().multiplyScalar(0.5).add(out), length * (0.56 + rnd() * 0.24), r * 0.6, level + 1);
          }
        }
        d.x += (rnd() - 0.5) * 0.55;
        d.z += (rnd() - 0.5) * 0.55;
        d.y += level === 0 ? 0.12 : -0.05;
        d.normalize();
        inside(p.addScaledVector(d, length / steps));
      }
    };
    limb(new THREE.Vector3(), new THREE.Vector3(-Math.sign(x) * 0.22, 1, (rnd() - 0.5) * 0.4), height * 0.46, height * 0.034, 0);

    const wood = new THREE.BufferGeometry();
    wood.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    wood.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    wood.setIndex(idx);
    const trunk = new THREE.Mesh(wood, this.bark);
    trunk.layers.enable(this.mirrorLayer);
    group.add(trunk, ...this.crown(at, look, height, rnd));

    const pAt: number[] = [];
    const pLook: number[] = [];
    const petals = this.light ? 110 : 240;
    for (let i = 0; i < petals; i++) {
      const falling = i < petals * 0.16;
      const a = rnd() * 6.28;
      const d = (falling ? 0.3 + rnd() * 1.1 : 0.2 + rnd() * 1.7);
      const p = inside(new THREE.Vector3(Math.cos(a) * d, falling ? rnd() : 0.008 + rnd() * 0.006, Math.sin(a) * d));
      pAt.push(p.x, p.y, p.z);
      pLook.push(0.026 + rnd() * 0.02, falling ? 0.035 + rnd() * 0.04 : 0, rnd() * 6.28, rnd());
    }
    group.add(new THREE.Mesh(cards(pAt, pLook, 2), this.petal));
    return group;
  }

  /** A low, clipped azalea in flower. */
  shrub(x: number, y: number, z: number, r: number, seed: number) {
    const rnd = random(seed);
    const at: number[] = [];
    const look: number[] = [];
    for (let i = 0; i < (this.light ? 50 : 130); i++) {
      const a = rnd() * 6.28;
      const up = rnd();
      const flat = Math.sqrt(1 - up * up);
      at.push(Math.cos(a) * flat * r, up * r * 0.62 + 0.03, Math.sin(a) * flat * r);
      look.push(r * (this.light ? 0.56 : 0.36), rnd() * 6.28, Math.min(1, 0.1 + (1 - up) * 0.55 + rnd() * 0.4), Math.floor(rnd() * 4));
    }
    const group = new THREE.Group();
    group.position.set(x, y, z);
    return group.add(...this.crown(at, look, r, rnd));
  }
}
