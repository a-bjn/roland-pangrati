import * as THREE from "three";
import { noise } from "./shaders";

/** Small lights in the air around a few works: fireflies, sparks, dust in moonlight or sunlight. */
export type Motes = {
  kind: "firefly" | "spark" | "dust";
  at: THREE.Vector3;
  /** The space they move in: width, height, depth. */
  box: [number, number, number];
  count: number;
  colour: [number, number, number];
};

const KINDS = { firefly: 0, spark: 1, dust: 2 };

const moteShader = {
  vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uAt;
uniform vec3 uBox;
uniform float uKind;
uniform float uTime;
varying vec2 vUv;
varying float vLight;
varying float vHeat;
void main() {
  vUv = uv * 2.0 - 1.0;
  float t = uTime + aSeed.w * 60.0;
  vec3 p = aSeed.xyz - 0.5;
  float size = 0.011 + 0.011 * aSeed.w;
  vLight = 1.0;
  vHeat = 1.0;
  if (uKind < 0.5) {
    p += vec3(sin(t * 0.31 + aSeed.x * 40.0), sin(t * 0.43 + aSeed.y * 40.0) * 0.8, cos(t * 0.27 + aSeed.z * 40.0)) * 0.10;
    vLight = 0.18 + 0.82 * pow(0.5 + 0.5 * sin(t * (0.7 + aSeed.y * 0.5)), 2.0);
    size *= 2.4;
  } else if (uKind < 1.5) {
    float up = fract(aSeed.y + t * (0.07 + 0.07 * aSeed.w));
    p.y = up - 0.5;
    p.xz = p.xz * (0.35 + up * 0.9) + vec2(sin(up * 9.0 + aSeed.x * 30.0), cos(up * 7.0 + aSeed.z * 30.0)) * 0.12 * up;
    vHeat = 1.0 - up;
    vLight = smoothstep(0.0, 0.05, up) * (1.0 - up) * (0.6 + 0.4 * sin(t * 9.0 + aSeed.x * 50.0));
    size *= 1.0 - up * 0.45;
  } else {
    p.y = fract(aSeed.y + t * 0.008 * (0.5 + aSeed.w)) - 0.5;
    p.xz += vec2(sin(t * 0.17 + aSeed.y * 30.0), cos(t * 0.13 + aSeed.x * 30.0)) * 0.05;
    vLight = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 0.9 + aSeed.x * 60.0), 3.0)) * smoothstep(0.5, 0.36, abs(p.y));
  }
  vec4 view = viewMatrix * vec4(uAt + p * uBox, 1.0);
  size = max(size, -view.z * 0.0016); // never thinner than a pixel or so
  view.xy += position.xy * size * 2.0;
  vLight *= smoothstep(0.4, 1.4, -view.z) * exp(view.z * 0.03);
  gl_Position = projectionMatrix * view;
}`,
  fragmentShader: /* glsl */ `
uniform vec3 uColour;
uniform float uOn;
varying vec2 vUv;
varying float vLight;
varying float vHeat;
void main() {
  float d = max(1.0 - length(vUv), 0.0);
  float core = smoothstep(0.62, 0.85, d);
  vec3 c = uColour * mix(vec3(1.0, 0.45, 0.35), vec3(1.0), vHeat);
  gl_FragColor = vec4((c * d * d * 0.55 + mix(c, vec3(1.0), 0.45) * core) * vLight * uOn, 1.0);
}`,
};

const haloShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
${noise}
uniform vec3 uColour;
uniform float uOn;
uniform float uRays;
varying vec2 vUv;
void main() {
  float d = max(1.0 - length(vUv), 0.0);
  float a = atan(vUv.y, vUv.x);
  float rays = mix(1.0, 0.45 + 0.9 * noise(vec2(a * 7.0, 1.0)) * noise(vec2(a * 17.0, 4.0)) * 2.0, uRays);
  gl_FragColor = vec4(uColour * d * d * rays * uOn + dither() * d, 1.0);
}`,
};

const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

export function buildMotes({ kind, at, box, count, colour }: Motes, uTime: { value: number }) {
  let s = count * 131 + 17;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  g.setAttribute("uv", quad.attributes.uv);
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rnd), 4));
  g.instanceCount = count;
  g.boundingSphere = new THREE.Sphere(at.clone(), Math.hypot(...box) * 0.6);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...moteShader, ...light,
    uniforms: {
      uTime, uOn: { value: 1 }, uKind: { value: KINDS[kind] }, uAt: { value: at },
      uBox: { value: new THREE.Vector3(...box) }, uColour: { value: new THREE.Vector3(...colour) },
    },
  }));
  mesh.renderOrder = 6;
  return mesh;
}

/** Moonlight or sunlight on the wall behind a work. */
export function buildHalo(w: number, h: number, colour: [number, number, number], rays: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    ...haloShader, ...light, uniforms: { uOn: { value: 1 }, uRays: { value: rays }, uColour: { value: new THREE.Vector3(...colour) } },
  }));
}
