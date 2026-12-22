import * as THREE from "three";
import { noise } from "./shaders";

/** The bed that runs down the middle of the hall: half its width, and where it starts and ends. */
export const STREAM = { half: 1.15, from: -3.6, to: -72.86 };

/** Where the water lies across the bed, and half its width, at depth z. */
export const course = (z: number) => ({
  x: Math.sin(z * 0.41) * 0.3 + Math.sin(z * 0.17 + 1) * 0.16,
  half: 0.4 + Math.sin(z * 0.29 + 2) * 0.09,
});
const courseCode = /* glsl */ `
float middle(float z) { return sin(z * 0.41) * 0.3 + sin(z * 0.17 + 1.0) * 0.16; }
float breadth(float z) { return 0.4 + sin(z * 0.29 + 2.0) * 0.09; }`;

const bedShader = {
  vertexShader: /* glsl */ `
uniform mat4 uMirrorMatrix;
uniform float uMid;
varying vec4 vProj;
varying vec3 vPos;
void main() {
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vProj = uMirrorMatrix * vec4(vPos.x, uMid - vPos.z, 0.0, 1.0); // the floor's own reflection
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}${courseCode}
uniform sampler2D uMirror;
uniform float uTime;
uniform float uOn;
varying vec4 vProj;
varying vec3 vPos;
void main() {
  float across = vPos.x - middle(vPos.z);
  float shore = abs(across) - breadth(vPos.z);   // below zero: water
  float far = distance(vPos, cameraPosition);
  float edge = ${STREAM.half.toFixed(2)} - abs(vPos.x);       // from the lit border
  vec3 warm = vec3(1.0, 0.68, 0.37);
  vec3 c;
  if (shore > 0.0) {
    // Gravel, raked along the current.
    float pitch = 0.075;
    float fade = 1.0 - smoothstep(0.25, 0.7, fwidth(shore) / pitch);
    float wave = shore / pitch * 6.2831853;
    float grain = hash(floor(vPos.xz * 170.0));
    float facing = 0.62 + 0.38 * cos(wave) * fade;  // the side of each furrow that sees the border
    float light = 0.085 + 0.46 * exp(-edge * 3.4) * facing;
    c = vec3(0.80, 0.77, 0.72) * (0.74 + 0.4 * grain) * (0.76 + 0.24 * sin(wave) * fade) * light * mix(warm, vec3(1.0, 0.86, 0.70), 0.45);
    c *= 0.45 + 0.55 * smoothstep(0.0, 0.07, shore); // damp by the water
  } else {
    vec2 q = vec2(across * 3.0, vPos.z * 1.5 + uTime * 0.22);
    float a = noise(q * 2.0), b = noise(q * 2.0 + vec2(5.2, 1.3 - uTime * 0.12));
    vec2 ripple = (vec2(a, b) - 0.5) * exp(-far * 0.09);
    vec3 s = texture2D(uMirror, vProj.xy / vProj.w + ripple * vec2(0.028, 0.07)).rgb;
    vec3 v = normalize(cameraPosition - vPos);
    float fresnel = 0.2 + 0.8 * pow(1.0 - v.y, 3.0);
    // Diffuse light under the surface: soft pools that breathe along the stream, brighter by the banks.
    float deep = clamp(-shore / breadth(vPos.z), 0.0, 1.0);
    float pools = 0.72 + 0.28 * sin(vPos.z * 0.9 + noise(vec2(vPos.z * 0.7, uTime * 0.05)) * 3.0);
    float net = pow(1.0 - abs(a - b), 9.0); // the light net a rippled surface throws on the bed
    vec3 below = mix(vec3(0.125, 0.180, 0.168), vec3(0.036, 0.106, 0.130), smoothstep(0.0, 0.75, deep));
    c = below * pools * (0.66 + 0.55 * net * exp(-far * 0.07)) + s * fresnel * 0.9;
    c += warm * 0.1 * smoothstep(0.62, 0.8, a * 0.6 + b * 0.5) * exp(-edge * 1.1) * exp(-far * 0.12); // glints of the border
    c += warm * 0.075 * smoothstep(-0.03, 0.0, shore) * exp(-far * 0.1);
  }
  gl_FragColor = vec4(c * uOn * exp(-far * 0.03) + dither(), 1.0);
}`,
};

const floatShader = {
  vertexShader: /* glsl */ `
${courseCode}
attribute vec4 aFloat; // place across the water (-1 to 1), place along it, turn, tint
uniform float uTime;
varying vec2 vUv;
varying float vLight;
varying float vTint;
void main() {
  vUv = uv;
  vTint = aFloat.w;
  float run = ${(STREAM.from - STREAM.to).toFixed(2)};
  float z = ${STREAM.from.toFixed(2)} - mod(aFloat.y * run + uTime * (0.05 + 0.03 * aFloat.w), run);
  float a = aFloat.z + sin(uTime * 0.25 + aFloat.y * 40.0) * 0.6;
  vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * vec2(0.8, 1.0) * (0.042 + 0.026 * aFloat.w));
  vec4 v = viewMatrix * vec4(middle(z) + aFloat.x * breadth(z) * 0.93 + q.x, 0.02, z + q.y, 1.0);
  vLight = 0.86 * exp(v.z * 0.035);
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
  vec3 c = mix(vec3(0.90, 0.50, 0.63), vec3(1.0, 0.78, 0.84), vTint) * (0.84 + 0.16 * p.y);
  gl_FragColor = vec4(c * vLight * uOn, 1.0);
}`,
};

/** Stepping stones, lit by the two borders. */
export const stoneShader = {
  vertexShader: /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform float uOn;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  float left = max(-n.x * 0.8 + n.y * 0.2, 0.0) * exp(-(${STREAM.half.toFixed(2)} + vPos.x) * 1.3);
  float right = max(n.x * 0.8 + n.y * 0.2, 0.0) * exp(-(${STREAM.half.toFixed(2)} - vPos.x) * 1.3);
  float speckle = 0.7 + 0.35 * noise(vPos.xz * 26.0) + 0.2 * hash(floor(vPos.xz * 240.0));
  vec3 c = vec3(0.105, 0.108, 0.112) * max(n.y, 0.0) + vec3(1.0, 0.72, 0.44) * (left + right) * 0.62;
  gl_FragColor = vec4(c * speckle * uOn * exp(-distance(vPos, cameraPosition) * 0.03) + dither(), 1.0);
}`,
};

type Air = { uTime: { value: number }; uOn: { value: number } };
type Mirror = { texture: { value: THREE.Texture }; matrix: { value: THREE.Matrix4 }; mid: number };

/** Dark water winding through raked gravel, with fallen petals drifting on it: two draws in all. */
export function buildStream({ uTime, uOn }: Air, mirror: Mirror, petals: number) {
  const length = STREAM.from - STREAM.to;
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(STREAM.half * 2, length, 1, 24),
    new THREE.ShaderMaterial({
      ...bedShader,
      uniforms: { uTime, uOn, uMirror: mirror.texture, uMirrorMatrix: mirror.matrix, uMid: { value: mirror.mid } },
    }),
  );
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(0, 0.012, (STREAM.from + STREAM.to) / 2);
  bed.renderOrder = 1; // after the floor, which prepares the reflection

  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  g.setAttribute("uv", quad.attributes.uv);
  const at = new Float32Array(petals * 4);
  let s = 7;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < petals; i++) {
    // They gather in drifts, more by the banks than midstream.
    const drift = Math.floor(rnd() * 34) / 34 + (rnd() + rnd() - 1) * 0.017;
    const x = rnd() * 2 - 1;
    at.set([Math.sign(x) * Math.abs(x) ** 0.6, (rnd() < 0.72 ? drift + 1 : rnd()) % 1, rnd() * 6.28, rnd()], i * 4);
  }
  g.setAttribute("aFloat", new THREE.InstancedBufferAttribute(at, 4));
  g.instanceCount = petals;
  const drifting = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...floatShader, side: THREE.DoubleSide, uniforms: { uTime, uOn } }));
  drifting.frustumCulled = false; // the vertex shader places them
  drifting.renderOrder = 2;
  return [bed, drifting];
}

const plantShader = {
  vertexShader: /* glsl */ `
attribute vec3 aRoot;
attribute vec4 aReach; // where the tip ends up, relative to the root; how far it droops
attribute vec3 aKind;  // width, shape (0 grass, 1 cane, 2 leaf), tint
uniform float uTime;
varying vec2 vUv;
varying vec3 vKind;
varying float vLight;
void main() {
  vUv = uv;
  vKind = aKind;
  float t = uv.y;
  vec3 p = aRoot + aReach.xyz * t - vec3(0.0, aReach.w * t * t, 0.0);
  float high = max(p.y, 0.0);
  p.xz += vec2(sin(uTime * 0.8 + aRoot.z * 2.0), cos(uTime * 0.65 + aRoot.x * 5.0)) * 0.022 * high * high;
  // A ribbon that always turns its face to the visitor.
  vec3 along = normalize(aReach.xyz - vec3(0.0, 2.0 * aReach.w * t, 0.0));
  vec3 side = normalize(cross(along, cameraPosition - p));
  float shape = aKind.y < 0.5 ? 1.0 - t * t : aKind.y < 1.5 ? 1.0 - t * 0.35 : 2.4 * sqrt(t) * (1.0 - t) + 0.05;
  p += side * (uv.x - 0.5) * aKind.x * shape;
  float far = distance(p, cameraPosition);
  vLight = (0.22 + 0.78 * exp(-high * 1.5)) * exp(-far * 0.03);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform float uOn;
varying vec2 vUv;
varying vec3 vKind;
varying float vLight;
void main() {
  vec3 c = mix(vec3(0.30, 0.42, 0.17), vec3(0.56, 0.64, 0.30), vKind.z);
  float x = abs(vUv.x - 0.5) * 2.0;
  if (vKind.y > 0.5 && vKind.y < 1.5) {
    float node = abs(fract(vUv.y * 6.0 + vKind.z) - 0.5);
    c = mix(vec3(0.46, 0.52, 0.22), vec3(0.60, 0.58, 0.30), vKind.z) * (1.0 - 0.6 * x * x);
    c *= 1.0 - 0.5 * smoothstep(0.045, 0.015, node) + 0.35 * smoothstep(0.02, 0.0, abs(node - 0.065));
  } else {
    c *= 0.82 + 0.3 * (1.0 - x) + 0.18 * vUv.y;
  }
  gl_FragColor = vec4(c * vec3(0.92, 0.88, 0.86) * vLight * uOn, 1.0);
}`,
};

/**
 * Dwarf bamboo and thin reeds along the banks, all in one draw. They stay lower than the visitor's eyes, and
 * `space` (metres to the nearest work or crossing) keeps them out of the view of every painting.
 */
export function buildPlants({ uTime, uOn }: Air, light: boolean, space: (z: number) => number) {
  let s = 19;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const root: number[] = [];
  const reach: number[] = [];
  const kind: number[] = [];
  const add = (p: number[], to: number[], droop: number, width: number, shape: number) => {
    root.push(...p);
    reach.push(...to, droop);
    kind.push(width, shape, rnd());
  };
  const bank = (z: number, side: number, out: number) => {
    const c = course(z);
    return c.x + side * c.half * out;
  };

  const bamboo = (x: number, z: number) => {
    for (let k = 0; k < (light ? 4 : 6); k++) {
      const px = x + (rnd() - 0.5) * 0.26;
      const pz = z + (rnd() - 0.5) * 0.5;
      const h = 0.62 + rnd() * 0.42;
      const lean = [(rnd() - 0.5) * 0.24, h, (rnd() - 0.5) * 0.24];
      add([px, 0, pz], lean, 0, 0.013 + rnd() * 0.006, 1);
      for (let i = 0; i < (light ? 9 : 14); i++) {
        const t = 0.34 + rnd() * 0.66;
        const a = rnd() * 6.28;
        const l = 0.1 + rnd() * 0.11;
        add(
          [px + lean[0] * t, h * t, pz + lean[2] * t],
          [Math.cos(a) * l, l * (0.25 + rnd() * 0.3), Math.sin(a) * l], l * (0.35 + rnd() * 0.45), 0.016 + rnd() * 0.009, 2,
        );
      }
    }
  };
  const reeds = (x: number, z: number) => {
    for (let k = 0; k < (light ? 11 : 20); k++) {
      const a = rnd() * 6.28;
      const h = (0.2 + rnd() * 0.32) * (z > STREAM.to + 7.5 ? 1 : 0.45);
      add(
        [x + (rnd() - 0.5) * 0.14, 0, z + (rnd() - 0.5) * 0.3],
        [Math.cos(a) * h * 0.42, h, Math.sin(a) * h * 0.42], h * rnd() * 0.3, 0.007 + rnd() * 0.005, 0,
      );
    }
  };

  let side = 1;
  for (let z = STREAM.from - 1.2; z > STREAM.to + 0.5; z -= 0.55) {
    const free = space(z);
    // The last stretch lies in front of the last work, seen from afar on a phone: only short reeds there.
    if (free > 1.45 && z > STREAM.to + 7.5 && rnd() < 0.62) {
      bamboo(bank(z, side, 1.12), z);
      reeds(bank(z + 0.4, side, 0.94), z + 0.4);
      side = -side; // left, right, left: neither bank gets the better of the other
      z -= 0.7;
    } else if (free > 0.75 && rnd() < 0.5) {
      reeds(bank(z, side, 0.95), z);
      side = -side;
    }
  }

  const blade = new THREE.PlaneGeometry(1, 1, 1, 4);
  const g = new THREE.InstancedBufferGeometry();
  g.index = blade.index;
  g.setAttribute("position", blade.attributes.position);
  g.setAttribute("uv", blade.attributes.uv);
  g.setAttribute("aRoot", new THREE.InstancedBufferAttribute(new Float32Array(root), 3));
  g.setAttribute("aReach", new THREE.InstancedBufferAttribute(new Float32Array(reach), 4));
  g.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array(kind), 3));
  g.instanceCount = root.length / 3;
  const plants = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...plantShader, side: THREE.DoubleSide, uniforms: { uTime, uOn } }));
  plants.frustumCulled = false; // the vertex shader places them
  return plants;
}
