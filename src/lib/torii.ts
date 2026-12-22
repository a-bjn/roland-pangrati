import * as THREE from "three";
import { noise } from "./shaders";

/** The gate stands where the visitor's path crosses the middle of the stream, so the walk leads right under it. */
export const TORII = { z: -12.05, half: 1.52 };

const lacquerShader = {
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
uniform vec3 uColour;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vPos);
  // Lanterns before and behind the gate, and the lit border of the stream at its feet.
  float lanterns = (0.16 + 0.60 * abs(n.z) + 0.16 * max(n.y, 0.0)) * smoothstep(-0.4, 3.2, vPos.y);
  float inward = max(-n.x * sign(vPos.x), 0.0);
  float border = (0.75 * inward + 0.30 * max(-n.y, 0.0) + 0.10) * exp(-vPos.y * 0.85);
  float grain = 0.86 + 0.16 * noise(vec2((vPos.x + vPos.z) * 34.0, vPos.y * 2.2)) + 0.08 * noise(vPos.xy * 9.0);
  float sheen = pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.10;
  vec3 c = uColour * (vec3(1.0, 0.84, 0.70) * lanterns + vec3(1.0, 0.72, 0.46) * border) * grain;
  c += vec3(1.0, 0.62, 0.36) * sheen * (lanterns + border);
  gl_FragColor = vec4(c * uOn * exp(-distance(vPos, cameraPosition) * 0.03) + dither(), 1.0);
}`,
};

/** A beam whose ends sweep upwards. */
function beam(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d, 28, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.17 * Math.abs(p.getX(i) / 2.3) ** 2.4);
  g.computeVertexNormals();
  return g;
}

/** A torii in dark red lacquer, with a black crown and black feet. */
export function buildTorii(uOn: { value: number }) {
  const lacquer = (r: number, g: number, b: number) =>
    new THREE.ShaderMaterial({ ...lacquerShader, uniforms: { uOn, uColour: { value: new THREE.Vector3(r, g, b) } } });
  const red = lacquer(0.43, 0.068, 0.045);
  const black = lacquer(0.085, 0.07, 0.062);
  const parts: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, TORII.z);
    parts.push(mesh);
    return mesh;
  };
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.105, 0.135, 2.95, 20), red, s * (TORII.half - 0.04), 1.475).rotation.z = s * 0.027;
    add(new THREE.CylinderGeometry(0.16, 0.175, 0.3, 20), black, s * TORII.half, 0.15);
  }
  add(new THREE.BoxGeometry(3.75, 0.19, 0.11), red, 0, 2.38);
  add(new THREE.BoxGeometry(0.2, 0.42, 0.09), red, 0, 2.68);
  add(beam(4.3, 0.17, 0.25), red, 0, 2.97);
  add(beam(4.6, 0.12, 0.36), black, 0, 3.115);
  return { parts, materials: [red, black] };
}
