import * as THREE from "three";
import { noise } from "./shaders";
import { course } from "./stream";
import { TORII } from "./torii";

type Lantern = { x: number; y: number; z: number; r: number; h: number };

/** Paper lanterns over the start of the stream: close together by the entrance, thinning out towards the first trees. */
export const LANTERNS: Lantern[] = Array.from({ length: 17 }, (_, i) => {
  const z = -5 - 20 * (i / 16) ** 1.3;
  const long = i % 3 === 1;
  const r = long ? 0.13 + (i % 2) * 0.02 : 0.18 + ((i * 5) % 4) * 0.02;
  return {
    x: course(z).x * 0.5 + (i % 2 ? 1 : -1) * (0.22 + ((i * 7) % 5) * 0.13),
    y: 2.98 + ((i * 11) % 7) * 0.115,
    z, r, h: long ? r * 3.7 : r * 1.75,
  };
}).filter((l) => Math.abs(l.z - TORII.z) > 0.8); // none against the gate

const paperShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vPos = p.xyz;
  // Undo the stretch of a long lantern, so its light stays round.
  mat3 m = mat3(instanceMatrix);
  vNormal = m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
  gl_Position = projectionMatrix * viewMatrix * p;
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform float uOn;
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec3 v = normalize(cameraPosition - vPos);
  float facing = max(dot(normalize(vNormal), v), 0.0);
  float far = distance(vPos, cameraPosition);
  float y = vUv.y;
  float flame = exp(-pow((y - 0.42) * 2.1, 2.0));          // the light sits a little below the middle
  float glow = (0.30 + 0.70 * facing) * (0.42 + 0.58 * flame);
  float ribs = 11.0;
  float line = abs(fract(y * ribs) - 0.5) * 2.0;           // bamboo hoops under the paper
  float soft = clamp(fwidth(y * ribs) * 2.0, 0.0, 1.0);
  glow *= 1.0 - 0.34 * smoothstep(0.72 - soft * 0.5, 1.0, line) * (1.0 - soft * 0.6);
  glow *= 0.93 + 0.12 * noise(vec2(vUv.x * 40.0, y * 26.0));
  vec3 c = mix(vec3(0.50, 0.19, 0.06), vec3(1.0, 0.76, 0.47), smoothstep(0.12, 0.95, glow)) * (0.34 + 0.62 * glow);
  float cap = max(smoothstep(0.075, 0.06, y), smoothstep(0.925, 0.94, y));
  c = mix(c, vec3(0.035, 0.026, 0.020), cap);
  gl_FragColor = vec4(c * uOn * exp(-far * 0.022) + dither(), 1.0);
}`,
};

const haloShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
varying float vLight;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 p = viewMatrix * modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vLight = exp(p.z * 0.03);
  p.xy += position.xy * 1.5;
  gl_Position = projectionMatrix * p;
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform float uOn;
varying vec2 vUv;
varying float vLight;
void main() {
  float d = max(1.0 - length(vUv), 0.0);
  gl_FragColor = vec4(vec3(1.0, 0.56, 0.26) * d * d * d * 0.20 * vLight * uOn + dither() * d, 1.0);
}`,
};

/** Two draws in all: the lanterns, and the glow in the air around them. */
export function buildLanterns(uOn: { value: number }, light: boolean) {
  const profile: THREE.Vector2[] = [];
  const steps = light ? 12 : 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    profile.push(new THREE.Vector2(Math.max(0.42, Math.pow(Math.sin(Math.PI * (0.06 + t * 0.88)), 0.55)), t - 0.5));
  }
  const paper = new THREE.InstancedMesh(
    new THREE.LatheGeometry(profile, light ? 16 : 28),
    new THREE.ShaderMaterial({ ...paperShader, uniforms: { uOn }, side: THREE.DoubleSide }),
    LANTERNS.length,
  );
  const halo = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      ...haloShader, uniforms: { uOn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
    LANTERNS.length,
  );
  const m = new THREE.Matrix4();
  LANTERNS.forEach((l, i) => {
    paper.setMatrixAt(i, m.makeScale(l.r, l.h, l.r).setPosition(l.x, l.y, l.z));
    halo.setMatrixAt(i, m.makeTranslation(l.x, l.y, l.z));
  });
  halo.frustumCulled = false; // the shader makes it larger than its bounds
  return { paper, halo };
}
