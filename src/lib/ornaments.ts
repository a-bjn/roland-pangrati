import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise } from "./shaders";

/**
 * One traditional Japanese object beside each painting, chosen for its subject and never repeated.
 * Every object is a single mesh with its colours in the vertices: x to the right, y up, z towards the visitor.
 */

type RGB = readonly [number, number, number];
type Place = { at?: readonly number[]; turn?: readonly number[]; scale?: number | readonly number[]; finish?: number };

/** Collects simple solids. `finish`: above 0 the part gives light, below 0 it shines like lacquer or metal. */
class Kit {
  private parts: THREE.BufferGeometry[] = [];
  /** Raises everything, so that small things are not lost near the floor. */
  lift = 0;

  add(shape: THREE.BufferGeometry, tint: RGB | ((p: THREE.Vector3) => RGB), { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, finish = 0 }: Place = {}) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    const p = g.attributes.position;
    const colour = new Float32Array(p.count * 4);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      colour.set(typeof tint === "function" ? tint(v.fromBufferAttribute(p, i)) : tint, i * 4);
      colour[i * 4 + 3] = finish;
    }
    const size = typeof scale === "number" ? [scale, scale, scale] : scale;
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(at[0], at[1] + this.lift, at[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2])), new THREE.Vector3(...size),
    ));
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    g.setAttribute("aTint", new THREE.BufferAttribute(colour, 4));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, tint: RGB, place?: Place) { return this.add(new THREE.BoxGeometry(w, h, d), tint, place); }
  rod(r: number, h: number, tint: RGB, place?: Place, top = r) { return this.add(new THREE.CylinderGeometry(top, r, h, r > 0.03 ? 24 : 8), tint, place); }
  ball(r: number, tint: RGB | ((p: THREE.Vector3) => RGB), place?: Place) { return this.add(new THREE.SphereGeometry(r, 24, 16), tint, place); }
  /** Turned on a wheel: radius and height, pair by pair. */
  lathe(profile: number[], tint: RGB | ((p: THREE.Vector3) => RGB), place?: Place, sides = 28) {
    const points = [];
    for (let i = 0; i < profile.length; i += 2) points.push(new THREE.Vector2(profile[i], profile[i + 1]));
    return this.add(new THREE.LatheGeometry(points, sides), tint, place);
  }
  cord(points: number[][], r: number, tint: RGB, place?: Place) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, points.length * 6, r, 6), tint, place);
  }
  /** A thin sheet cut along an outline of x, y pairs. */
  sheet(outline: number[], tint: RGB, place?: Place, depth = 0.004) {
    const s = new THREE.Shape();
    for (let i = 0; i < outline.length; i += 2) {
      if (i) s.lineTo(outline[i], outline[i + 1]);
      else s.moveTo(outline[0], outline[1]);
    }
    return this.add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), tint, place);
  }
  done() { return mergeGeometries(this.parts); }
}

const WOOD: RGB = [0.20, 0.115, 0.066];
const BLACK: RGB = [0.05, 0.043, 0.04];
const RED: RGB = [0.52, 0.085, 0.06];
const GOLD: RGB = [0.80, 0.60, 0.28];
const CREAM: RGB = [0.83, 0.76, 0.64];
const BAMBOO: RGB = [0.52, 0.47, 0.24];
const GREEN: RGB = [0.20, 0.30, 0.13];
const INDIGO: RGB = [0.10, 0.16, 0.34];
const STONE: RGB = [0.40, 0.39, 0.37];
const BRONZE: RGB = [0.30, 0.26, 0.17];
const CORD: RGB = [0.45, 0.35, 0.24];
const TAU = Math.PI * 2;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const stand = (k: Kit, w: number, h: number, d = w) => {
  k.box(w, 0.028, d, WOOD, { at: [0, h - 0.014, 0], finish: -0.3 });
  k.box(w * 0.86, 0.05, d * 0.86, WOOD, { at: [0, h - 0.05, 0] });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.03, h - 0.05, 0.03, WOOD, { at: [x * w * 0.4, (h - 0.05) / 2, z * d * 0.4] });
};
const bamboo = (k: Kit, r: number, from: number, to: number, x: number, z: number, tint = BAMBOO) => {
  const h = to - from;
  k.rod(r, h, tint, { at: [x, from + h / 2, z], finish: -0.25 }, r * 0.94);
  for (let y = from + 0.16; y < to - 0.03; y += 0.21) k.rod(r * 1.1, 0.012, mix(tint, CREAM, 0.35), { at: [x, y, z] });
};
const leaf = (k: Kit, x: number, y: number, z: number, a: number, long: number, tint: RGB) =>
  k.sheet([0, 0, long * 0.35, long * 0.075, long, 0, long * 0.35, -long * 0.075], tint, { at: [x, y, z], turn: [0.3, 0, a] }, 0.002);

type Ornament = {
  /** Beside the work, standing on the floor or hanging from the ceiling; or one piece over its whole width. */
  mount: "stand" | "hang" | "over";
  width: number;
  height: number;
  /** `side` is -1 to the left of the work and 1 to the right of it. */
  build: (k: Kit, side: number, length: number) => void;
};

export const ORNAMENTS: Record<string, Ornament> = {
  /** Furin, glass wind chimes with a paper strip to catch the breeze. */
  visionary: { mount: "hang", width: 0.56, height: 0.62, build(k, side) {
    k.rod(0.014, 0.5, BAMBOO, { at: [0, 0, 0], turn: [0, 0, Math.PI / 2] });
    const glass: RGB[] = [[0.62, 0.20, 0.17], [0.20, 0.42, 0.52], [0.72, 0.56, 0.26]];
    [0.16, 0.5, 0.3].forEach((drop, i) => {
      const x = (i - 1) * 0.165 * side;
      const y = -drop;
      k.rod(0.002, drop, CORD, { at: [x, -drop / 2, 0] });
      k.lathe([0.004, 0, 0.045, -0.012, 0.074, -0.05, 0.078, -0.085, 0.06, -0.118, 0.054, -0.116, 0.07, -0.085, 0.066, -0.052],
        (p) => mix([0.78, 0.86, 0.86], glass[i], p.y > -0.03 || p.y < -0.1 ? 0.25 : 0.92), { at: [x, y, 0], finish: -0.9 });
      k.rod(0.002, 0.2, CORD, { at: [x, y - 0.14, 0] });
      k.box(0.052, 0.24, 0.002, CREAM, { at: [x, y - 0.35, 0], turn: [0, 0.3 - i * 0.35, 0] });
      k.box(0.054, 0.04, 0.003, glass[i], { at: [x, y - 0.42, 0], turn: [0, 0.3 - i * 0.35, 0] });
    });
  } },

  /** Sensu, folding fans threaded one under the other. */
  promise: { mount: "hang", width: 0.5, height: 1.7, build(k, side) {
    k.rod(0.003, 1.5, CORD, { at: [0, -0.75, -0.02] });
    const paper: [RGB, RGB][] = [[RED, GOLD], [INDIGO, [0.7, 0.72, 0.74]], [[0.58, 0.44, 0.22], RED]];
    paper.forEach(([main, sun], i) => {
      const y = -0.42 - i * 0.48;
      const lean = (i % 2 ? -0.16 : 0.16) * side;
      const ribs = 22;
      const open = 2.45;
      const from = Math.PI / 2 - open / 2;
      for (let j = 0; j < ribs; j++) {
        const [a, b] = [from + (open * j) / ribs, from + (open * (j + 1)) / ribs];
        const fold = j % 2 ? 0.012 : -0.012;
        const at = (r: number, t: number, z: number) => [Math.cos(t) * r, Math.sin(t) * r, z];
        const quad = (r0: number, r1: number, tint: RGB, z = 0) => {
          const [p, q, r, s] = [at(r0, a, z - fold), at(r0, b, z + fold), at(r1, b, z + fold), at(r1, a, z - fold)];
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute([...p, ...q, ...r, ...p, ...r, ...s], 3));
          g.computeVertexNormals();
          k.add(g, tint, { at: [0, y - 0.13, 0], turn: [0, 0, lean] });
        };
        quad(0.115, 0.27, main);
        quad(0.27, 0.282, GOLD);
        if (Math.abs(j - 13) < 5) quad(0.2 - Math.sqrt(25 - (j - 13) ** 2) * 0.012, 0.2 + Math.sqrt(25 - (j - 13) ** 2) * 0.012, sun, 0.003);
        k.rod(0.0028, 0.2, WOOD, { at: [...at(0.1, a, 0).slice(0, 2).map((v, n) => (n ? v * Math.cos(lean) + at(0.1, a, 0)[0] * Math.sin(lean) + y - 0.13 : v * Math.cos(lean) - at(0.1, a, 0)[1] * Math.sin(lean))), -0.004], turn: [0, 0, a - Math.PI / 2 + lean] });
      }
      k.ball(0.011, GOLD, { at: [0, y - 0.13, 0], finish: -0.8 });
    });
    k.lathe([0.004, 0, 0.022, -0.02, 0.02, -0.05, 0.032, -0.2, 0, -0.2], RED, { at: [0, -1.5, 0] }, 12);
  } },

  /** Wagasa, an oiled-paper umbrella: its ribs open like a compass card. */
  compass: { mount: "hang", width: 0.92, height: 1.36, build(k, side) {
    const r = side < 0 ? 0.46 : 0.36;
    const y = side < 0 ? -0.62 : -0.98;
    const ribs = 32;
    const main = side < 0 ? RED : INDIGO;
    const cone = (r0: number, r1: number, tint: RGB) => {
      const g = new THREE.CylinderGeometry(r0 * r, r1 * r, (r1 - r0) * r * 0.36, ribs, 1, true);
      k.add(g, tint, { at: [0, y, -((r0 + r1) / 2) * r * 0.36], turn: [Math.PI / 2, 0, 0], finish: -0.15 });
    };
    cone(0.05, 0.44, main);
    cone(0.44, 0.66, CREAM);
    cone(0.66, 1, main);
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * TAU;
      k.add(new THREE.CylinderGeometry(0.0022, 0.0028, r * 1.07, 4), BLACK, {
        at: [Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, -r * 0.18 + 0.004], turn: [0, 0, a - Math.PI / 2],
      });
    }
    k.rod(r * 0.07, 0.05, BLACK, { at: [0, y, 0.012], turn: [Math.PI / 2, 0, 0], finish: -0.6 }, r * 0.04);
    k.rod(0.011, 0.5, WOOD, { at: [0, y, -0.28], turn: [Math.PI / 2, 0, 0] });
    k.rod(0.0025, -y, CORD, { at: [0, y / 2, -0.2] });
  } },

  /** Shimenawa, the rice-straw rope that joins two sacred things, with folded paper lightning. */
  connection: { mount: "over", width: 0, height: 0.4, build(k, _side, length) {
    const spans = 4;
    const sag = (x: number) => -0.13 * (1 - (2 * (((x / length + 0.5) * spans) % 1) - 1) ** 2);
    for (let strand = 0; strand < 2; strand++) {
      const points = [];
      for (let i = 0; i <= 260; i++) {
        const x = (i / 260 - 0.5) * length;
        const a = i * 0.62 + strand * Math.PI;
        const thick = 0.02 + 0.012 * Math.sin((((x / length + 0.5) * spans) % 1) * Math.PI);
        points.push(new THREE.Vector3(x, sag(x) + Math.cos(a) * thick, Math.sin(a) * thick));
      }
      const curve = new THREE.CatmullRomCurve3(points);
      k.add(new THREE.TubeGeometry(curve, 520, 0.029, 6), (p) => mix([0.56, 0.44, 0.24], [0.72, 0.60, 0.36], 0.5 + 0.5 * Math.sin(p.x * 140)));
    }
    for (let i = 0; i < spans * 2; i++) {
      const x = ((i + 0.5) / (spans * 2) - 0.5) * length;
      const y = sag(x) - 0.03;
      for (let j = 0; j < 4; j++) {
        k.sheet([0, 0, 0.075, -0.02, 0.075, -0.09, 0, -0.07], j % 2 ? [0.92, 0.9, 0.85] : [0.74, 0.72, 0.68], { at: [x + (j % 2 ? 0.018 : -0.05), y - j * 0.055, 0.02 + j * 0.006] });
      }
      const t = ((i + 1) / (spans * 2) - 0.5) * length;
      if (i % 2 === 0) k.lathe([0.004, 0, 0.018, -0.02, 0.016, -0.05, 0.034, -0.24, 0, -0.24], [0.66, 0.54, 0.31], { at: [t, sag(t) - 0.02, 0.01] }, 12);
    }
  } },

  /** Tsukimi, moon viewing: pampas grass, and rice dumplings offered to the full moon. */
  withme: { mount: "stand", width: 0.56, height: 1.45, build(k, side) {
    if (side > 0) {
      const h = 0.72;
      k.lathe([0.13, 0, 0.13, 0.02, 0.1, 0.03, 0.1, h - 0.2, 0.17, h - 0.18, 0.17, h - 0.16, 0, h - 0.16], [0.56, 0.43, 0.27], {}, 4);
      k.box(0.34, 0.016, 0.34, [0.60, 0.47, 0.30], { at: [0, h - 0.15, 0] });
      for (const [n, y, gap] of [[3, 0, 0.088], [2, 0.072, 0.088], [1, 0.144, 0]]) {
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          k.ball(0.046, [0.93, 0.90, 0.83], { at: [(a - (n - 1) / 2) * gap, h - 0.096 + y, (b - (n - 1) / 2) * gap], finish: -0.12 });
        }
      }
      return;
    }
    k.lathe([0, 0, 0.09, 0, 0.13, 0.1, 0.12, 0.24, 0.05, 0.36, 0.045, 0.42, 0.06, 0.45, 0.05, 0.45, 0.035, 0.4],
      (p) => mix([0.16, 0.20, 0.25], [0.46, 0.40, 0.30], THREE.MathUtils.smoothstep(p.y + 0.04 * Math.sin(p.x * 60), 0.24, 0.34)), { finish: -0.5 });
    for (let i = 0; i < 11; i++) {
      const lean = ((i * 7) % 11) / 5.5 - 0.95;
      const z = (((i * 5) % 11) / 5.5 - 1) * 0.12;
      const top = 1.18 + ((i * 3) % 7) * 0.085;
      const end = [lean * 0.24, top, z];
      k.cord([[0, 0.4, 0], [lean * 0.06, top * 0.6, z * 0.4], end], 0.0035, [0.46, 0.42, 0.24]);
      for (let j = 0; j < 9; j++) {
        const f = j / 9;
        const s = j % 2 ? 1 : -1;
        k.sheet([0, 0, 0.012, 0.05, 0.004, 0.13, -0.008, 0.05], [0.80, 0.73, 0.60], {
          at: [end[0] + lean * f * 0.1, top + f * 0.2 - 0.03, z], turn: [0, s * 0.7, -lean * 0.8 - s * 0.34 * (1 - f)],
        }, 0.003);
      }
      if (i % 2) leaf(k, lean * 0.05, 0.62 + i * 0.03, z, lean > 0 ? 0.9 : 2.2, 0.42, [0.34, 0.36, 0.17]);
    }
  } },

  /** Daruma: knocked over seven times, up again eight. */
  chance: { mount: "stand", width: 0.5, height: 1.02, build(k, side) {
    const daruma = (y: number, r: number, x: number, z: number, body: RGB, eyes: number) => {
      const place = { at: [x, y + r * 0.94, z], finish: -0.45 };
      k.ball(r, body, { ...place, scale: [1, 0.97, 0.94] });
      k.ball(r * 0.62, CREAM, { at: [x, y + r * 1.14, z + r * 0.42], scale: [1, 0.82, 0.86] });
      for (const s of [-1, 1]) {
        k.ball(r * 0.17, [0.95, 0.93, 0.88], { at: [x + s * r * 0.25, y + r * 1.2, z + r * 0.88], scale: [1, 1, 0.5] });
        if (eyes >= 2 || s < 0) k.ball(r * 0.085, BLACK, { at: [x + s * r * 0.25, y + r * 1.2, z + r * 0.965], scale: [1, 1, 0.5] });
        k.cord([[s * 0.08, 0.28, 0.9], [s * 0.26, 0.42, 0.87], [s * 0.5, 0.3, 0.77]].map(([a, b, c]) => [a * r + x, y + r * (b + 1.05), z + c * r]), r * 0.042, BLACK);
        k.cord([[s * 0.1, -0.18, 0.9], [s * 0.3, -0.2, 0.88], [s * 0.46, -0.02, 0.8]].map(([a, b, c]) => [a * r + x, y + r * (b + 1.05), z + c * r]), r * 0.036, BLACK);
        k.cord([[s * 0.62, -0.42, 0.68], [s * 0.42, -0.66, 0.67], [s * 0.2, -0.5, 0.82]].map(([a, b, c]) => [a * r + x, y + r * (b + 0.94), z + c * r]), r * 0.03, GOLD, { finish: -0.6 });
      }
      k.box(r * 0.1, r * 0.34, r * 0.05, GOLD, { at: [x, y + r * 0.44, z + r * 0.83], turn: [0.45, 0, 0], finish: -0.6 });
    };
    stand(k, 0.46, side < 0 ? 0.52 : 0.66, 0.4);
    if (side < 0) daruma(0.52, 0.215, 0, 0, RED, 1);
    else {
      daruma(0.66, 0.115, -0.105, 0.02, [0.62, 0.47, 0.17], 2);
      daruma(0.66, 0.1, 0.115, 0.04, [0.76, 0.73, 0.67], 1);
      daruma(0.845, 0.085, 0.01, 0, RED, 2);
    }
  } },

  /** Taiko: a voice you hear with your whole body. */
  voice: { mount: "stand", width: 0.7, height: 1.12, build(k, side) {
    const r = side < 0 ? 0.3 : 0.2;
    const y = side < 0 ? 0.78 : 0.86;
    const deep = r * 1.5;
    k.lathe([r * 0.86, -deep / 2, r * 1.06, -deep / 4, r * 1.12, 0, r * 1.06, deep / 4, r * 0.86, deep / 2], [0.34, 0.12, 0.06], { at: [0, y, 0], turn: [Math.PI / 2, 0, 0], finish: -0.6 }, 40);
    for (const z of [-1, 1]) {
      k.add(new THREE.CircleGeometry(r * 0.88, 40), CREAM, { at: [0, y, (z * deep) / 2 + z * 0.002], turn: [0, z < 0 ? Math.PI : 0, 0] });
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        k.ball(r * 0.034, BLACK, { at: [Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93, z * deep * 0.46], finish: -0.7 });
      }
    }
    // Three commas chasing each other: the crest found on most drums.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const z = deep / 2 + 0.005;
      k.add(new THREE.CircleGeometry(r * 0.17, 20), BLACK, { at: [Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, z] });
      for (let j = 1; j < 9; j++) {
        const b = a + j * 0.19;
        k.add(new THREE.CircleGeometry(r * 0.13 * (1 - j / 9.5), 12), BLACK, { at: [Math.cos(b) * r * (0.3 + j * 0.018), y + Math.sin(b) * r * (0.3 + j * 0.018), z] });
      }
    }
    for (const s of [-1, 1]) {
      k.box(0.045, y + r * 0.3, 0.06, RED, { at: [s * r * 1.13, (y + r * 0.3) / 2, 0], finish: -0.4 });
      k.box(0.06, 0.05, deep * 1.15, RED, { at: [s * r * 1.13, 0.025, 0], finish: -0.4 });
    }
    k.box(r * 2.2, 0.04, 0.05, RED, { at: [0, y - r * 1.25, 0], finish: -0.4 });
  } },

  /** Ishidoro, a stone lantern beside the painted stone. */
  monolith: { mount: "stand", width: 0.56, height: 1.38, build(k, side) {
    const s = side < 0 ? 1 : 0.8;
    const rough = (p: THREE.Vector3): RGB => mix(STONE, side < 0 && p.y < 0.4 ? [0.24, 0.29, 0.17] : [0.28, 0.28, 0.27], 0.5 + 0.5 * Math.sin(p.x * 91 + p.y * 57) * Math.sin(p.z * 73 - p.y * 31));
    const six = (profile: number[]) => k.lathe(profile.map((v) => v * s), rough, {}, 6);
    six([0, 0, 0.26, 0, 0.26, 0.07, 0.17, 0.12, 0, 0.12]);
    k.lathe([0.1, 0.12, 0.085, 0.3, 0.1, 0.36, 0.085, 0.42, 0.1, 0.62].map((v) => v * s), rough, {}, 18);
    six([0, 0.6, 0.12, 0.62, 0.22, 0.7, 0.22, 0.75, 0, 0.75]);
    k.rod(0.105 * s, 0.22 * s, [1, 0.62, 0.28], { at: [0, 0.86 * s, 0], finish: 0.95 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      k.box(0.05 * s, 0.24 * s, 0.05 * s, STONE, { at: [Math.sin(a) * 0.145 * s, 0.86 * s, Math.cos(a) * 0.145 * s], turn: [0, a, 0] });
    }
    six([0, 0.97, 0.3, 0.965, 0.32, 1.02, 0.2, 1.1, 0.07, 1.2, 0, 1.2]);
    k.lathe([0.05, 1.19, 0.075, 1.24, 0.06, 1.3, 0, 1.38].map((v) => v * s), rough, {}, 14);
  } },

  /** Kadomatsu, bamboo and pine set out for the first sunrise of the year. */
  sun: { mount: "stand", width: 0.5, height: 1.2, build(k, side) {
    k.rod(0.17, 0.34, [0.50, 0.38, 0.21], { at: [0, 0.17, 0] });
    for (const y of [0.07, 0.17, 0.27]) k.add(new THREE.TorusGeometry(0.172, 0.013, 6, 32), [0.68, 0.56, 0.33], { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] });
    ([[-0.075, 0.03, 0.9], [0.075, 0.03, 0.78], [0, -0.06, 1.12]] as const).forEach(([x, z, top]) => {
      bamboo(k, 0.052, 0.3, top, x * side, z, [0.36, 0.44, 0.17]);
      k.add(new THREE.CylinderGeometry(0.05, 0.05, 0.004, 24), CREAM, { at: [x * side, top + 0.045, z + 0.004], turn: [1.02, 0, 0], scale: [1, 1, 1.9] });
      k.add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 20, 1, false), [0.36, 0.44, 0.17], { at: [x * side, top + 0.005, z - 0.012], scale: [1, 1, 0.76] });
    });
    for (let i = 0; i < 90; i++) {
      const a = (i * 2.4) % TAU;
      const up = 0.35 + ((i * 7) % 10) * 0.085;
      k.rod(0.0032, 0.2, mix(GREEN, [0.12, 0.2, 0.1], (i % 5) / 5), { at: [Math.cos(a) * 0.15, 0.36 + up * 0.09, Math.sin(a) * 0.13], turn: [Math.sin(a) * (1.35 - up), 0, -Math.cos(a) * (1.35 - up)] }, 0.0012);
    }
    for (const [x, y] of [[-0.09, 0.43], [0.06, 0.40], [0.12, 0.47]]) for (let p = 0; p < 5; p++) {
      const a = (p / 5) * TAU;
      k.ball(0.018, [0.78, 0.24, 0.26], { at: [x * side + Math.cos(a) * 0.02, y + Math.sin(a) * 0.02, 0.16], scale: [1, 1, 0.5] });
    }
  } },

  /** Tanabata: wishes tied to bamboo on the one night two stars may meet. */
  rendezvous: { mount: "stand", width: 0.66, height: 2.45, build(k, side) {
    k.lathe([0, 0, 0.1, 0, 0.115, 0.2, 0.1, 0.32, 0.085, 0.32, 0.09, 0.2], INDIGO, { finish: -0.6 });
    const wish: RGB[] = [[0.70, 0.20, 0.24], [0.84, 0.74, 0.48], [0.80, 0.78, 0.74], [0.24, 0.42, 0.62], [0.48, 0.32, 0.56]];
    const stem = (y: number) => 0.09 * side * (y / 2) ** 2;
    k.cord([0.25, 0.8, 1.4, 2.05].map((y) => [stem(y), y, 0]), 0.013, [0.36, 0.42, 0.18], { finish: -0.3 });
    for (let i = 0; i < 11; i++) {
      const y = 0.72 + i * 0.125;
      const s = i % 2 ? 1 : -1;
      const long = 0.3 - Math.abs(i - 4) * 0.018;
      const tip = [stem(y) + s * long, y + 0.13, ((i % 3) - 1) * 0.07];
      k.cord([[stem(y), y, 0], [stem(y) + s * long * 0.55, y + 0.1, tip[2] * 0.6], tip], 0.0035, [0.40, 0.44, 0.2]);
      for (let j = 0; j < 7; j++) {
        const f = 0.3 + j * 0.115;
        leaf(k, stem(y) + s * long * f, y + 0.12 * f, tip[2] * f, s > 0 ? -0.75 + j * 0.2 : Math.PI + 0.75 - j * 0.2, 0.13, mix(GREEN, [0.36, 0.46, 0.2], (j % 4) / 4));
      }
      k.rod(0.0015, 0.05, CREAM, { at: [tip[0] - s * 0.04, tip[1] - 0.03, tip[2] + 0.01] });
      k.box(0.05, 0.19, 0.002, wish[(i * 2 + (side > 0 ? 1 : 0)) % 5], { at: [tip[0] - s * 0.04, tip[1] - 0.15, tip[2] + 0.01], turn: [0, 0.5 - (i % 4) * 0.3, 0.05 * s] });
    }
  } },

  /** Kagura suzu, golden bells with five-coloured ribbons, once shaken to call the sun out of its cave. */
  within: { mount: "hang", width: 0.4, height: 1.34, build(k, side) {
    k.rod(0.012, 0.3, RED, { at: [0, -0.1, 0], finish: -0.6 });
    for (const [y, r, n] of [[-0.27, 0.1, 9], [-0.36, 0.072, 7], [-0.44, 0.042, 5]]) {
      k.add(new THREE.TorusGeometry(r, 0.0045, 6, 32), GOLD, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0], finish: -1 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + y * 9;
        k.ball(0.023, GOLD, { at: [Math.cos(a) * r, y - 0.022, Math.sin(a) * r], finish: -1 });
        k.box(0.03, 0.004, 0.006, BLACK, { at: [Math.cos(a) * r, y - 0.034, Math.sin(a) * r + 0.021] });
      }
    }
    k.rod(0.006, 0.24, GOLD, { at: [0, -0.34, 0], finish: -1 });
    const silk: RGB[] = [[0.22, 0.42, 0.28], [0.72, 0.56, 0.22], [0.62, 0.13, 0.12], [0.84, 0.80, 0.74], [0.34, 0.22, 0.46]];
    silk.forEach((tint, i) => {
      const g = new THREE.PlaneGeometry(0.036, 1.2 - ((i * 2) % 5) * 0.06, 1, 26);
      const p = g.attributes.position;
      for (let n = 0; n < p.count; n++) {
        const y = 0.6 - p.getY(n);
        p.setXYZ(n, p.getX(n) + Math.sin(y * 4.2 + i * 1.3) * 0.022 * y, p.getY(n), Math.sin(y * 7 + i * 2.1) * 0.03);
      }
      g.computeVertexNormals();
      k.add(g, tint, { at: [(i - 2) * 0.042 * side, -0.72, -0.05 + (i % 2) * 0.03], finish: -0.35 });
    });
  } },

  /** Andon, paper floor lamps: a small light to look at the stars by. */
  catharsis: { mount: "stand", width: 0.36, height: 1.06, build(k, side) {
    const [w, h, y] = side < 0 ? [0.26, 0.72, 0.16] : [0.3, 0.46, 0.12];
    k.box(w - 0.012, h, w - 0.012, [1, 0.70, 0.40], { at: [0, y + h / 2, 0], finish: 0.8 });
    k.box(w + 0.07, 0.03, w + 0.07, BLACK, { at: [0, 0.015, 0], finish: -0.5 });
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.02, y + h + 0.03, 0.02, BLACK, { at: [(a * w) / 2, (y + h + 0.03) / 2, (b * w) / 2], finish: -0.5 });
    for (const v of [0, 0.5, 1]) for (const b of [-1, 1]) {
      k.box(w, 0.014, 0.014, BLACK, { at: [0, y + h * v, (b * w) / 2] });
      k.box(0.014, 0.014, w, BLACK, { at: [(b * w) / 2, y + h * v, 0] });
    }
    k.box(0.008, h, 0.008, BLACK, { at: [0, y + h / 2, w / 2] });
    k.cord([[-w / 2, y + h, 0], [0, y + h + 0.17, 0], [w / 2, y + h, 0]], 0.007, BLACK);
  } },

  /** Shishi-odoshi, the bamboo that fills, tips and knocks; and a stone basin with its ladle. */
  idol: { mount: "stand", width: 0.66, height: 1.48, build(k, side) {
    k.lift = 0.46;
    const rock = (p: THREE.Vector3): RGB => mix(STONE, [0.2, 0.2, 0.2], 0.5 + 0.5 * Math.sin(p.x * 47 + p.z * 61));
    k.lathe([0, -k.lift, 0.3, -k.lift, 0.33, -0.3, 0.27, -0.12, 0.3, 0, 0, 0], rock, {}, 9);
    k.lathe([0, 0, 0.24, 0, 0.29, 0.12, 0.27, 0.27, 0.2, 0.3, 0.17, 0.25, 0, 0.23], rock, {}, 11);
    k.add(new THREE.CircleGeometry(0.185, 24), [0.34, 0.42, 0.47], { at: [0, 0.272, 0], turn: [-Math.PI / 2, 0, 0], finish: -1 });
    if (side < 0) {
      for (const z of [-1, 1]) bamboo(k, 0.016, 0, 0.62, -0.2, z * 0.07);
      k.rod(0.036, 0.62, [0.44, 0.45, 0.2], { at: [-0.12, 0.53, 0], turn: [0, 0, -1.15], finish: -0.3 });
      k.rod(0.03, 0.006, BLACK, { at: [0.165, 0.657, 0], turn: [0, 0, -1.15] });
      bamboo(k, 0.024, 0, 1.0, 0.27, -0.02);
      k.rod(0.018, 0.3, BAMBOO, { at: [0.16, 0.9, -0.02], turn: [0, 0, 1.35] });
      k.rod(0.005, 0.2, [0.74, 0.82, 0.86], { at: [0.03, 0.76, -0.02], finish: 0.35 });
    } else {
      for (const z of [-0.03, 0.03]) k.rod(0.009, 0.52, BAMBOO, { at: [0, 0.305, z + 0.05], turn: [0, 0, Math.PI / 2] });
      k.rod(0.008, 0.46, [0.58, 0.45, 0.27], { at: [0.07, 0.35, 0.05], turn: [0, 0, Math.PI / 2 - 0.12] });
      k.lathe([0, 0, 0.042, 0, 0.042, 0.07, 0.036, 0.07, 0.036, 0.01], [0.62, 0.48, 0.29], { at: [-0.16, 0.33, 0.05], turn: [0, 0, 0.2] });
      bamboo(k, 0.024, 0, 0.78, 0.24, -0.12);
      k.rod(0.02, 0.36, BAMBOO, { at: [0.11, 0.7, -0.1], turn: [0, -0.2, 1.3] });
      k.rod(0.005, 0.38, [0.74, 0.82, 0.86], { at: [-0.06, 0.47, -0.07], finish: 0.35 });
    }
  } },

  /** Koto and shamisen, at rest between two concerts. */
  concert: { mount: "stand", width: 0.4, height: 1.78, build(k, side) {
    if (side < 0) {
      const w = 0.25;
      k.add(new THREE.CylinderGeometry(w * 0.62, w * 0.62, 1.72, 24, 1, false, -0.95, 1.9), [0.44, 0.26, 0.12], { at: [0, 0.9, -0.11], turn: [-0.05, 0, 0], finish: -0.5 });
      for (const y of [0.1, 1.68]) k.box(w * 1.03, 0.05, 0.06, BLACK, { at: [0, y, 0.03 - (y - 0.9) * 0.05], finish: -0.5 });
      for (let i = 0; i < 13; i++) {
        const x = (i / 12 - 0.5) * w * 0.8;
        const z = 0.055 - x * x * 2.2;
        k.box(0.0022, 1.56, 0.0022, CREAM, { at: [x, 0.9, z + 0.022], turn: [-0.05, 0, 0] });
        const y = 0.52 + i * 0.062;
        k.sheet([-0.013, 0, 0.013, 0, 0.003, 0.03, -0.003, 0.03], CREAM, { at: [x, y, z - (y - 0.9) * 0.05 - 0.002], turn: [Math.PI / 2, 0, 0] }, 0.01);
      }
      return;
    }
    stand(k, 0.3, 0.3, 0.24);
    k.box(0.2, 0.22, 0.09, [0.36, 0.13, 0.07], { at: [0, 0.42, 0], finish: -0.7 });
    k.box(0.186, 0.206, 0.094, CREAM, { at: [0, 0.42, 0] });
    k.box(0.03, 0.86, 0.026, [0.30, 0.11, 0.06], { at: [0, 0.94, 0.02], finish: -0.7 });
    k.box(0.036, 0.13, 0.03, BLACK, { at: [0, 1.4, 0.008], turn: [-0.35, 0, 0], finish: -0.6 });
    for (const [i, x] of [-0.008, 0, 0.008].entries()) {
      k.box(0.0016, 1.0, 0.0016, CREAM, { at: [x, 0.86, 0.05] });
      k.rod(0.007, 0.13, CREAM, { at: [i % 2 ? -0.05 : 0.05, 1.38 + i * 0.024, 0], turn: [0, 0, Math.PI / 2] });
    }
    k.box(0.05, 0.012, 0.012, WOOD, { at: [0, 0.38, 0.052] });
    k.sheet([-0.018, 0, 0.018, 0, 0.055, 0.17, -0.055, 0.17], [0.86, 0.80, 0.68], { at: [0.1, 0.3, 0.1], turn: [-0.3, 0, -0.3], finish: -0.4 }, 0.007);
  } },

  /** Bonsho, a temple bell: one stroke, and a long time until silence. */
  reverberation: { mount: "stand", width: 0.66, height: 1.34, build(k, side) {
    if (side < 0) {
      for (const s of [-1, 1]) {
        k.box(0.05, 1.32, 0.05, WOOD, { at: [s * 0.27, 0.66, 0], turn: [0, 0, s * 0.03] });
        k.box(0.07, 0.05, 0.34, WOOD, { at: [s * 0.29, 0.025, 0] });
      }
      k.box(0.72, 0.055, 0.07, WOOD, { at: [0, 1.3, 0] });
      k.box(0.6, 0.035, 0.045, WOOD, { at: [0, 1.17, 0] });
      k.add(new THREE.TorusGeometry(0.04, 0.012, 8, 20), BRONZE, { at: [0, 1.1, 0], finish: -0.6 });
      const patina = (p: THREE.Vector3): RGB => mix(BRONZE, [0.22, 0.34, 0.29], 0.3 + 0.3 * Math.sin(p.y * 40) * Math.sin(p.x * 23));
      k.lathe([0, 0.52, 0.08, 0.51, 0.135, 0.46, 0.155, 0.38, 0.162, 0.3, 0.17, 0.295, 0.17, 0.275, 0.164, 0.27, 0.172, 0.14, 0.18, 0.135, 0.18, 0.115, 0.176, 0.11, 0.19, 0.02, 0.198, 0, 0.17, 0], patina, { at: [0, 0.56, 0], finish: -0.8 }, 40);
      for (let row = 0; row < 3; row++) for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        k.ball(0.011, BRONZE, { at: [Math.sin(a) * 0.158, 0.9 + row * 0.034, Math.cos(a) * 0.158], finish: -0.8 });
      }
      k.add(new THREE.CircleGeometry(0.036, 24), GOLD, { at: [0, 0.75, 0.178], turn: [-0.06, 0, 0], finish: -0.8 });
      return;
    }
    stand(k, 0.4, 0.62, 0.36);
    k.lathe([0, 0, 0.13, 0.005, 0.165, 0.04, 0.13, 0.075, 0, 0.07], [0.42, 0.10, 0.16], { at: [0, 0.62, 0] });
    k.lathe([0, 0, 0.07, 0.01, 0.112, 0.06, 0.12, 0.15, 0.124, 0.16, 0.112, 0.16, 0.106, 0.06, 0, 0.02], GOLD, { at: [0, 0.688, 0], finish: -1 }, 36);
    k.rod(0.013, 0.26, WOOD, { at: [0.12, 0.72, 0.13], turn: [0, 0.4, Math.PI / 2 - 0.35], finish: -0.4 });
  } },

  /** Kokeshi, turned wooden dolls with carefully dressed hair. */
  medusa: { mount: "stand", width: 0.5, height: 1.28, build(k, side) {
    const doll = (x: number, y: number, z: number, s: number, robe: RGB, sash: RGB) => {
      const at = (a: number, b: number, c: number) => [x + a * s, y + b * s, z + c * s];
      k.lathe([0, 0, 0.075, 0, 0.082, 0.02, 0.062, 0.17, 0.055, 0.26, 0.03, 0.285, 0, 0.285].map((v) => v * s),
        (p) => (Math.abs(p.y / s - 0.15) < 0.03 ? sash : p.y / s > 0.262 ? CREAM : robe), { at: at(0, 0, 0), finish: -0.4 });
      k.ball(0.088 * s, [0.84, 0.70, 0.52], { at: at(0, 0.355, 0), scale: [1, 0.94, 0.96], finish: -0.25 });
      k.add(new THREE.SphereGeometry(0.0925 * s, 24, 12, 0, TAU, 0, 1.36), BLACK, { at: at(0, 0.358, -0.004), turn: [-0.36, 0, 0], finish: -0.5 });
      k.ball(0.04 * s, BLACK, { at: at(0, 0.462, -0.02), finish: -0.5 });
      k.rod(0.005 * s, 0.17 * s, RED, { at: at(0, 0.455, 0), turn: [0, 0, 1.3], finish: -0.6 });
      for (const e of [-1, 1]) {
        k.cord([[-0.016, 0, 0], [0, 0.005, 0.003], [0.016, 0, 0]].map(([a, b, c]) => at(a + e * 0.033, b + 0.352, c + 0.079)), 0.0024 * s, BLACK);
        k.ball(0.009 * s, [0.80, 0.42, 0.36], { at: at(e * 0.047, 0.333, 0.069), scale: [1, 0.8, 0.3] });
      }
      k.ball(0.007 * s, RED, { at: at(0, 0.318, 0.079), scale: [1, 0.7, 0.5] });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        k.ball(0.011 * s, sash, { at: at(Math.cos(a) * 0.015, 0.065 + Math.sin(a) * 0.015, 0.077), scale: [1, 1, 0.3] });
      }
    };
    const h = side < 0 ? 0.6 : 0.76;
    stand(k, 0.44, h, 0.32);
    if (side < 0) {
      doll(-0.085, h, 0, 1.25, RED, GOLD);
      doll(0.115, h, 0.03, 0.86, INDIGO, [0.76, 0.60, 0.58]);
    } else doll(0, h, 0, 1.1, [0.20, 0.33, 0.30], [0.82, 0.62, 0.34]);
  } },

  /** Tetsubin over the hearth, and a brazier: company for a lonely fire. */
  lonelyfire: { mount: "stand", width: 0.64, height: 2.6, build(k, side) {
    const coals = (y: number, r: number) => {
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4;
        const d = Math.sqrt(i / 24) * r;
        const hot = (i * 7) % 5;
        k.add(new THREE.IcosahedronGeometry(0.034, 0), hot < 3 ? [1, 0.27 + hot * 0.09, 0.06] : [0.09, 0.075, 0.07], {
          at: [Math.cos(a) * d, y + (1 - d / r) * 0.04, Math.sin(a) * d], turn: [a, i, 0], scale: [1.2, 0.8, 1], finish: hot < 3 ? 0.9 : 0,
        });
      }
    };
    if (side > 0) {
      stand(k, 0.42, 0.5);
      k.lathe([0, 0, 0.15, 0, 0.16, 0.03, 0.21, 0.12, 0.22, 0.24, 0.19, 0.34, 0.2, 0.37, 0.17, 0.37, 0.16, 0.28, 0, 0.26],
        (p) => mix([0.12, 0.17, 0.25], [0.54, 0.52, 0.46], THREE.MathUtils.smoothstep(p.y, 0.24, 0.31)), { at: [0, 0.5, 0], finish: -0.7 }, 36);
      coals(0.8, 0.13);
      for (const x of [-0.02, 0.02]) k.rod(0.004, 0.34, BRONZE, { at: [0.08 + x, 0.92, 0.02], turn: [0, 0, -0.5 - x * 2], finish: -0.7 });
      return;
    }
    const base = 0.6;
    k.box(0.56, base, 0.56, [0.17, 0.12, 0.09], { at: [0, base / 2, 0] });
    for (const s of [-1, 1]) {
      k.box(0.62, 0.09, 0.05, WOOD, { at: [0, base, s * 0.28], finish: -0.3 });
      k.box(0.05, 0.09, 0.62, WOOD, { at: [s * 0.28, base, 0], finish: -0.3 });
    }
    k.box(0.52, 0.03, 0.52, [0.30, 0.28, 0.26], { at: [0, base, 0] });
    coals(base + 0.035, 0.17);
    const y = base + 0.2;
    k.lathe([0, 0, 0.08, 0, 0.13, 0.05, 0.14, 0.11, 0.1, 0.17, 0.06, 0.185, 0.055, 0.2, 0.012, 0.21, 0.018, 0.235, 0, 0.24], BLACK, { at: [0, y, 0], finish: -0.55 }, 32);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 26; i++) {
      const a = ((i + row / 2) / 26) * TAU;
      k.ball(0.006, [0.08, 0.07, 0.065], { at: [Math.sin(a) * 0.139, y + 0.075 + row * 0.02, Math.cos(a) * 0.139], finish: -0.5 });
    }
    k.rod(0.024, 0.12, BLACK, { at: [0.165, y + 0.13, 0], turn: [0, 0, -0.7], finish: -0.5 }, 0.013);
    k.cord([[-0.1, y + 0.16, 0], [-0.08, y + 0.3, 0], [0, y + 0.35, 0], [0.08, y + 0.3, 0], [0.1, y + 0.16, 0]], 0.008, BLACK, { finish: -0.5 });
    k.cord([[0.03, y + 0.37, 0], [0, y + 0.335, 0], [-0.03, y + 0.37, 0], [0, y + 0.44, 0]], 0.007, BLACK);
    bamboo(k, 0.022, y + 0.43, 4.7, 0, 0, [0.24, 0.16, 0.09]);
    // The carved fish that locks the hook at its height.
    k.ball(0.1, WOOD, { at: [0.03, y + 0.72, 0.01], scale: [1.35, 0.42, 0.3], finish: -0.3 });
    k.sheet([0, 0, -0.09, 0.055, -0.065, 0, -0.09, -0.055], WOOD, { at: [-0.085, y + 0.72, 0] }, 0.02);
  } },

  /** Kintsugi: a broken jar mended with gold, holding a branch of plum. */
  fragment: { mount: "stand", width: 0.56, height: 1.58, build(k, side) {
    const h = side < 0 ? 0.5 : 0.7;
    stand(k, 0.36, h);
    const glaze: RGB = side < 0 ? [0.60, 0.59, 0.56] : [0.17, 0.22, 0.26];
    const profile = side < 0
      ? [0, 0, 0.07, 0, 0.12, 0.08, 0.135, 0.17, 0.1, 0.27, 0.045, 0.32, 0.042, 0.36, 0.055, 0.38, 0.045, 0.38, 0.032, 0.34]
      : [0, 0, 0.055, 0, 0.055, 0.02, 0.11, 0.05, 0.145, 0.11, 0.155, 0.16, 0.147, 0.16, 0.13, 0.1, 0, 0.04];
    k.lathe(profile, glaze, { at: [0, h, 0], finish: -0.7 }, 36);
    const outer = new THREE.CatmullRomCurve3(Array.from({ length: side < 0 ? 7 : 6 }, (_, i) => new THREE.Vector3(profile[i * 2], profile[i * 2 + 1], 0)));
    const crack = (from: number, to: number, a: number, turn: number) => {
      const points = [];
      for (let i = 0; i <= 8; i++) {
        const p = outer.getPoint(from + ((to - from) * i) / 8);
        const b = a + (turn * i) / 8 + (i % 2 ? 0.07 : -0.05);
        points.push([Math.sin(b) * (p.x + 0.001), h + p.y, Math.cos(b) * (p.x + 0.001)]);
      }
      k.cord(points, 0.0042, GOLD, { finish: -1 });
    };
    crack(0.95, 0.35, -0.5, 1.0);
    crack(0.62, 0.9, 0.15, 0.9);
    crack(0.55, 0.3, 0.1, -0.9);
    crack(0.8, 0.5, 2.4, 0.8);
    if (side > 0) return;
    const bark: RGB = [0.15, 0.10, 0.08];
    const twigs = [
      [[0, 0.34, 0], [0.03, 0.55, 0.01], [-0.06, 0.78, 0], [-0.03, 1.05, 0.02]],
      [[0.02, 0.5, 0], [0.14, 0.62, 0.03], [0.2, 0.82, 0.02]],
      [[-0.05, 0.74, 0], [-0.17, 0.82, 0.03], [-0.24, 0.96, 0]],
    ];
    twigs.forEach((points, t) => {
      k.cord(points.map(([x, y, z]) => [x, y + h, z]), t ? 0.006 : 0.01, bark);
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
      for (let i = 0; i < 7; i++) {
        const p = curve.getPoint(0.4 + i * 0.1);
        const o = i % 2 ? 0.02 : -0.02;
        for (let n = 0; n < 5; n++) {
          const a = (n / 5) * TAU + i;
          k.ball(0.0135, mix([0.86, 0.42, 0.48], [0.93, 0.76, 0.76], (i % 3) / 2), { at: [p.x + o + Math.cos(a) * 0.015, p.y + h + Math.sin(a) * 0.015, p.z + 0.012], scale: [1, 1, 0.45] });
        }
        k.ball(0.006, GOLD, { at: [p.x + o, p.y + h, p.z + 0.02] });
      }
    });
  } },

  /** Koinobori: one carp for every member of the family. */
  framed: { mount: "hang", width: 0.82, height: 1.64, build(k, side) {
    const pole = -0.38 * side;
    k.rod(0.011, 1.62, BAMBOO, { at: [pole, -0.78, 0] });
    k.ball(0.028, GOLD, { at: [pole, 0.04, 0], finish: -0.9 });
    const carp: [RGB, number][] = [[[0.13, 0.13, 0.15], 0.56], [[0.62, 0.13, 0.11], 0.5], [[0.14, 0.28, 0.50], 0.43], [[0.28, 0.42, 0.24], 0.35]];
    carp.forEach(([tint, long], i) => {
      const y = -0.2 - i * 0.36;
      const r = long * 0.135;
      const g = new THREE.CylinderGeometry(r * 0.45, r, long, 20, 28, true);
      const p = g.attributes.position;
      for (let n = 0; n < p.count; n++) {
        const t = p.getY(n) / long + 0.5; // from the open mouth to the tail
        p.setXYZ(n, p.getX(n) * (1 + 0.2 * Math.sin(t * Math.PI)) + Math.sin(t * 5 + i) * 0.03 * t - 0.055 * t * t, p.getY(n), p.getZ(n) * 0.62 + Math.sin(t * 6 + i * 2) * 0.02 * t);
      }
      g.computeVertexNormals();
      const place = { at: [pole + side * (long / 2 + 0.035), y, 0], turn: [0, 0, -Math.PI / 2 * side] };
      k.add(g, (v) => {
        const t = v.y / long + 0.5;
        if (t < 0.06) return CREAM;
        if (t < 0.2) return mix(tint, CREAM, 0.12);
        const scale = Math.sin(t * 66 + Math.abs(v.z) * 60);
        return mix(tint, CREAM, scale > 0.55 ? 0.62 : 0.05);
      }, place);
      for (const z of [-1, 1]) {
        k.ball(r * 0.3, CREAM, { at: [pole + side * (long * 0.13 + 0.035), y + r * 0.3, z * r * 0.62], scale: [1, 1, 0.35] });
        k.ball(r * 0.15, BLACK, { at: [pole + side * (long * 0.13 + 0.035), y + r * 0.3, z * r * 0.72], scale: [1, 1, 0.35] });
      }
      const tail = long * 0.3;
      k.sheet([0, 0.02, tail, 0.085, tail * 0.72, 0, tail, -0.085, 0, -0.02], tint, { at: [pole + side * (long + 0.02), y - 0.045, 0], turn: [0, side < 0 ? Math.PI : 0, -0.1] });
    });
  } },
};

/** Farther away than this they are lost in the dark, and not drawn at all (metres). */
export const ORNAMENT_REACH = 15;

const shader = {
  vertexShader: /* glsl */ `
attribute vec4 aTint;
uniform float uTime;
uniform float uSway;
varying vec4 vTint;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vTint = aTint;
  vec3 p = position;
  p.x += sin(uTime * 0.7 + uSway * 9.0) * 0.018 * min(p.y, 0.0) * step(0.001, uSway);
  vPos = (modelMatrix * vec4(p, 1.0)).xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform vec3 uLamp;  // the strip over the painting
uniform vec3 uFront; // out into the room
uniform vec3 uAir;   // the light of the room itself
uniform float uOn;
varying vec4 vTint;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec3 v = normalize(cameraPosition - vPos);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n; // paper is seen from both sides
  vec3 l = uLamp - vPos;
  float d = length(l);
  l = normalize(l / d + uFront * 0.5);
  float key = min(max(dot(n, l), 0.0) * 1.15 / (0.55 + d * 0.38), 0.95);
  float fill = 0.20 + 0.16 * max(dot(n, uFront), 0.0) + 0.08 * n.y;
  float shine = max(-vTint.w, 0.0);
  float spark = pow(max(dot(n, normalize(l + v)), 0.0), 42.0) * shine * 0.9;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * shine * 0.18;
  vec3 warm = vec3(1.0, 0.86, 0.69);
  float grain = 0.93 + 0.12 * noise(vPos.xy * 60.0 + vPos.z * 47.0);
  vec3 c = vTint.rgb * grain * (warm * (key + fill) * uOn + uAir) + warm * (spark * 0.8 + rim * 0.5) * uOn;
  float give = max(vTint.w, 0.0);
  c = mix(c, vTint.rgb * (0.62 + 0.38 * max(dot(n, v), 0.0)), give);
  float far = distance(vPos, cameraPosition);
  gl_FragColor = vec4(c * exp(-far * 0.03) * smoothstep(${ORNAMENT_REACH.toFixed(1)}, ${(ORNAMENT_REACH * 0.7).toFixed(1)}, far) + dither(), 1.0);
}`,
};

/** `side` is -1, 1, or 0 for the one that spans the work. */
export function buildOrnament(id: string, side: number, length: number, uTime: { value: number }) {
  const { mount, build } = ORNAMENTS[id];
  const kit = new Kit();
  build(kit, side, length);
  if (mount === "hang") kit.rod(0.0022, 9, CORD, { at: [0, 4.5, id === "compass" ? -0.2 : 0] }); // its cord, up through the ceiling
  const g = kit.done();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...shader, side: THREE.DoubleSide,
    uniforms: {
      uTime, uOn: { value: 0 }, uSway: { value: mount === "hang" ? 1 + side * 0.4 : 0 },
      uLamp: { value: new THREE.Vector3() }, uFront: { value: new THREE.Vector3() }, uAir: { value: new THREE.Vector3() },
    },
  }));
}
