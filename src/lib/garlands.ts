import * as THREE from "three";

/** Tsurushi: threads of folded paper and thread balls, hung in threes from a bamboo rod on each side of the first painting. */

const GRID = 4; // the drawings share one square picture, four by four
const FLOWER = 0, CRANE = 4, TEMARI = 8, TASSEL = 12, THREAD = 14;

function drawings() {
  const cell = 256;
  const c = document.createElement("canvas");
  c.width = c.height = cell * GRID;
  const g = c.getContext("2d")!;
  const at = (i: number, draw: () => void) => {
    g.save();
    g.translate(((i % GRID) + 0.5) * cell, (Math.floor(i / GRID) + 0.5) * cell);
    g.scale(cell * 0.45, cell * 0.45);
    draw();
    g.restore();
  };
  const shade = (rgb: number[], k: number) => `rgb(${rgb.map((v) => Math.min(255, Math.round(v * k))).join()})`;
  const shape = (rgb: number[], k: number, ...p: number[]) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath();
    g.fillStyle = g.strokeStyle = shade(rgb, k);
    g.lineWidth = 0.012;
    g.fill();
    g.stroke();
  };

  // Folded blossoms: each petal has a lit and a shaded half.
  [[212, 146, 158], [232, 216, 194], [158, 80, 100], [196, 126, 128]].forEach((rgb, k) => at(FLOWER + k, () => {
    for (let i = 0; i < 5; i++) {
      g.save();
      g.rotate((i * Math.PI * 2) / 5);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(s * 0.42, -0.2, s * 0.58, -0.78, s * 0.17, -0.98);
        g.lineTo(0, -0.84);
        g.closePath();
        g.fillStyle = shade(rgb, s < 0 ? 0.74 : 1);
        g.fill();
      }
      g.restore();
    }
    g.fillStyle = "#d9b061";
    for (let i = 0; i < 10; i++) {
      g.beginPath();
      g.arc(Math.cos(i * 0.628) * 0.17, Math.sin(i * 0.628) * 0.17, 0.035, 0, 7);
      g.fill();
    }
  }));

  // Origami cranes.
  [[232, 220, 200], [64, 84, 128], [160, 58, 48], [198, 160, 92]].forEach((rgb, k) => at(CRANE + k, () => {
    shape(rgb, 0.6, -0.02, 0.1, 0.34, -0.9, 0.3, 0.2);
    shape(rgb, 0.8, -0.1, 0.12, -0.94, -0.42, -0.2, 0.36);
    shape(rgb, 0.7, 0.1, 0.12, 0.8, -0.5, 0.2, 0.36);
    shape(rgb, 0.92, 0.8, -0.5, 0.98, -0.26, 0.69, -0.36);
    shape(rgb, 0.84, -0.27, 0.2, 0.02, 0.02, 0.02, 0.56);
    shape(rgb, 0.66, 0.02, 0.02, 0.28, 0.2, 0.02, 0.56);
    shape(rgb, 1, -0.28, 0.22, -0.36, -0.86, 0.02, 0.16);
    shape(rgb, 0.88, -0.36, -0.86, 0.02, 0.16, 0.16, 0.24);
  }));

  // Temari: a ball wound with coloured thread.
  [[[34, 46, 82], [206, 164, 92], [214, 134, 150]], [[134, 40, 42], [226, 206, 172], [204, 160, 84]],
    [[220, 204, 176], [150, 52, 56], [44, 62, 102]], [[62, 84, 66], [214, 172, 98], [222, 206, 178]]].forEach((set, k) => at(TEMARI + k, () => {
    g.beginPath();
    g.arc(0, 0, 0.94, 0, 7);
    g.fillStyle = shade(set[0], 1);
    g.fill();
    g.clip();
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i * Math.PI) / 4);
      for (let j = 0; j < 5; j++) {
        g.strokeStyle = shade(set[1 + (j % 2)], 1);
        g.lineWidth = 0.036;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.ellipse(s * 1.02, 0, 0.94 - j * 0.085, 1.0 - j * 0.1, 0, 0, 7);
          g.stroke();
        }
      }
      g.restore();
    }
    const round = g.createRadialGradient(-0.25, -0.4, 0.1, 0, 0, 0.96);
    round.addColorStop(0, "rgba(255,240,215,.16)");
    round.addColorStop(0.5, "rgba(0,0,0,.06)");
    round.addColorStop(1, "rgba(0,0,0,.62)");
    g.fillStyle = round;
    g.fillRect(-1, -1, 2, 2);
  }));

  [[142, 44, 44], [192, 150, 82]].forEach((rgb, k) => at(TASSEL + k, () => {
    for (let i = 0; i < 19; i++) {
      const x = i / 9 - 1;
      g.strokeStyle = shade(rgb, 0.66 + 0.34 * ((i * 7) % 5) / 4);
      g.lineWidth = 0.05;
      g.beginPath();
      g.moveTo(x * 0.16, -0.5);
      g.quadraticCurveTo(x * 0.3, 0, x * 0.34, 0.96 - Math.abs(x) * 0.05);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, -0.68, 0.2, 0.24, 0, 0, 7);
    g.fillStyle = shade(rgb, 0.95);
    g.fill();
    g.fillStyle = "#caa25a";
    g.fillRect(-0.19, -0.5, 0.38, 0.09);
  }));

  g.fillStyle = "#b99a72";
  g.fillRect((THREAD % GRID) * cell, 3 * cell, cell, cell);

  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return t;
}

const paperShader = {
  vertexShader: /* glsl */ `
attribute vec3 aAt;
attribute vec4 aLook; // width, height, drawing, phase
attribute float aLight;
uniform float uTime;
uniform float uPull; // towards the work, on a narrow screen
varying vec2 vUv;
varying float vLight;
void main() {
  vec3 at = aAt - vec3(sign(aAt.x) * uPull, 0.0, 0.0);
  bool thread = aLook.z > ${(THREAD - 0.5).toFixed(1)};
  // Paper turns slowly on its thread, around the direction of the visitor.
  float turn = thread ? 0.0 : sin(uTime * 0.45 + aLook.w) * 0.55 + sin(aLook.w * 3.0) * 0.25;
  vec3 side = normalize(vec3(cameraPosition.z - at.z, 0.0, at.x - cameraPosition.x));
  vec3 p = at + side * position.x * aLook.x * cos(turn) + vec3(0.0, position.y * aLook.y, 0.0);
  if (thread) p += vec3(-side.z, 0.0, side.x) * (dot(vec2(-side.z, side.x), cameraPosition.xz - p.xz) > 0.0 ? -0.012 : 0.012); // behind the paper
  vec2 inCell = thread ? vec2(0.5) : uv;
  vUv = (vec2(mod(aLook.z, ${GRID.toFixed(1)}), ${(GRID - 1).toFixed(1)} - floor(aLook.z / ${GRID.toFixed(1)})) + inCell) / ${GRID.toFixed(1)};
  vLight = aLight * (0.80 + 0.20 * cos(turn * 1.6 + 0.5)) * exp(-distance(p, cameraPosition) * 0.03);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D uPaper;
uniform float uOn;
varying vec2 vUv;
varying float vLight;
void main() {
  vec4 t = texture2D(uPaper, vUv, -0.5);
  float a = clamp((t.a - 0.45) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0);
  if (a < 0.05) discard;
  gl_FragColor = vec4(t.rgb / max(t.a, 0.2) * vec3(1.0, 0.86, 0.70) * vLight * uOn, a);
}`,
};

/** Where a rod hangs: its middle, the direction it runs in, and how long its longest thread may be. */
export type Rod = { at: THREE.Vector3; along: THREE.Vector3; drop: number; flip: number };

export function buildGarlands({ uTime, uOn, uPull }: Record<"uTime" | "uOn" | "uPull", { value: number }>, rods: Rod[]) {
  let s = 37;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const at: number[] = [];
  const look: number[] = [];
  const lit: number[] = [];
  for (const { at: rod, along, drop, flip } of rods) {
    const k = THREE.MathUtils.clamp(drop / 2, 0.62, 1); // smaller beside a smaller work
    const light = (y: number) => 0.74 - 0.34 * (y / drop); // the strip above the work reaches the top best
    const add = (x: number, y: number, w: number, h: number, kind: number) => {
      const p = rod.clone().addScaledVector(along, x);
      at.push(p.x, rod.y - y, p.z);
      look.push(w, h, kind, rnd() * 6.28);
      lit.push(light(y));
    };
    // Longest on the outside, stepping up towards the work.
    [1, 0.76, 0.88].forEach((share, i) => {
      const x = (i - 1) * 0.2 * k * flip;
      const long = drop * share;
      const tail = 0.24 * k;
      add(x, (long - tail) / 2, 0.005, long - tail, THREAD);
      // Each thread starts elsewhere in the pattern and at its own height, so the pieces never line up in rows.
      let y = [0.13, 0.25, 0.18][i] * k;
      for (let n = i * 2 + (flip > 0 ? 0 : 1); y < long - tail - 0.06 * k; n++) {
        const tone = Math.floor(rnd() * 4);
        const [kind, size] = [[FLOWER, 0.17], [TEMARI, 0.1], [CRANE, 0.27], [FLOWER, 0.12], [TEMARI, 0.13]][n % 5];
        add(x, y, size * k, size * k, kind + tone);
        y += (size * 0.5 + 0.17 + rnd() * 0.05) * k;
      }
      add(x, long - tail / 2, tail, tail, TASSEL + (i % 2));
    });
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  g.setAttribute("uv", quad.attributes.uv);
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
  g.setAttribute("aLook", new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
  g.setAttribute("aLight", new THREE.InstancedBufferAttribute(new Float32Array(lit), 1));
  g.instanceCount = lit.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...paperShader, alphaToCoverage: true, side: THREE.DoubleSide, uniforms: { uTime, uOn, uPull, uPaper: { value: drawings() } },
  }));
  mesh.frustumCulled = false; // the vertex shader places them
  return mesh;
}
