import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { branchTexture, gravelShader, shojiShader, stoneGeometry, type Stone } from "./japan";
import { Grove, type Tree } from "./sakura";
import {
  floorShader, glassShader, glowShader, lamps, paintingShader, plaqueShader, roomShader, shadowShader, SLICE, walkShader,
} from "./shaders";
import { buildPlants, buildStream, course, stoneShader, STREAM } from "./stream";
import type { Work } from "./works";

const HALL = { half: 5, height: 4.6, front: 12, back: -78.1 };
const PLINTH = 0.22;

/** Paper doors, in the gaps between works: wall, position along it, number of leaves. */
const SHOJI: ["left" | "right" | "end", number, number][] = [
  ["left", -2.6, 2], ["right", -7.2, 2], ["left", -10.6, 2], ["right", -14.2, 2], ["left", -17.8, 2],
  ["right", -23.5, 2], ["right", -38, 4], ["left", -45.4, 2], ["right", -48.8, 2], ["left", -52.3, 2],
  ["right", -55.6, 2], ["left", -59.1, 2], ["right", -62.5, 2], ["left", -69.5, 2], ["right", -70, 2],
  ["end", -4, 2], ["end", 4, 2],
];
const SHOJI_HEIGHT = 2.75;

/** Raked gardens: centre, size, stones. The second one surrounds the last work. */
const GARDENS: { x: number; z: number; w: number; d: number; stones: Stone[] }[] = [
  { x: 3.45, z: -38, w: 2.5, d: 8, stones: [[0.35, -1.9, 0.42], [-0.3, -1.15, 0.2], [-0.2, 2.1, 0.32]] },
  { x: 0, z: -75.4, w: 9.4, d: 5, stones: [[-3.5, 0.55, 0.4], [-2.85, 1.25, 0.19], [3.45, 0.95, 0.3]] },
];

/** Cherry trees, as many on the left as on the right: two gardens, and planters in the gaps between works. */
const TREES: Tree[] = [
  { x: -3.85, z: -1.5, height: 3.7, seed: 5, ground: 0.26 },
  { x: 3.85, z: -23.7, height: 3.5, seed: 8, ground: 0.26 },
  { x: -3.9, z: -32.6, height: 3.6, seed: 21, ground: 0.26 },
  { x: 3.7, z: -37.5, height: 3.8, seed: 14, ground: 0.05 },
  { x: -3.95, z: -52.3, height: 3.4, seed: 61, ground: 0.26 },
  { x: 3.9, z: -55.6, height: 3.5, seed: 33, ground: 0.26 },
  { x: -3.9, z: -69.8, height: 3.6, seed: 42, ground: 0.26 },
  { x: 3.9, z: -70, height: 3.6, seed: 74, ground: 0.26 },
  { x: -4.05, z: -76.5, height: 3.7, seed: 27, ground: 0.05 },
  { x: 4.05, z: -76.6, height: 3.7, seed: 52, ground: 0.05 },
];
/** Azaleas by the stones: garden, x, z, radius. */
const SHRUBS: [number, number, number, number][] = [
  [0, -0.75, -2.5, 0.3], [0, 0.55, 2.9, 0.36], [0, -0.7, 3.2, 0.2],
  [1, -2.6, 0.45, 0.26], [1, 2.75, 1.5, 0.3], [1, 4.1, 1.55, 0.22],
];
/** Things the floor mirrors. Leaving out walls and ceiling keeps the reflection cheap. */
const MIRRORED = 1;
/**
 * Pixels per CSS pixel. Standing still, the hall is drawn as finely as the screen allows; walking, a step
 * lower, and lower still on devices that cannot keep up. From NO_MIRROR on, the floor stops reflecting.
 */
const STILL = { touch: 3, desktop: 2 };
const WALKING = { touch: [2.25, 1.9, 1.6, 1.3], desktop: [1.75, 1.5, 1.25, 1] };
const NO_MIRROR = 2;
/** The glow of an LED, as shown on screen. */
const WARM = [1, 0.69, 0.48];
/** Where stepping stones cross the stream. */
const CROSSINGS = [-12.4, -24.8, -35, -47.2, -60.8];

type Piece = {
  work: Work;
  w: number;
  h: number;
  centre: THREE.Vector3;
  /** Points from the work to the visitor. */
  normal: THREE.Vector3;
  /** Left to right across the work, as the visitor sees it. */
  right: THREE.Vector3;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The LED strip above it: its light, its diffuser and the bloom around it. */
  lamp: number;
  led: THREE.MeshBasicMaterial;
  glow: THREE.ShaderMaterial;
  plaque?: THREE.ShaderMaterial;
  loaded: "no" | "loading" | "yes";
};

/** What the page asks for each frame. */
export type Visit = {
  /** 3.4 means: 40 % of the way from work 3 to work 4. */
  walk: number;
  /** Per work: painting progress, 0 to 1. */
  paint: number[];
  /** Per work: how far through its stop the visitor is (moves along wide works). */
  along: number[];
  /** 1 lowers the house lights for the closing words. */
  dim: number;
};

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp = THREE.MathUtils.clamp;

export class Museum {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 90);
  private pieces: Piece[];
  private floor!: Reflector;
  private loader = new THREE.TextureLoader();
  private lampPos: THREE.Vector3[] = [];
  private lampDir: THREE.Vector3[] = [];
  private lampAxis: THREE.Vector3[] = [];
  private lampOn: { value: number[] } = { value: [] };
  private gardenLamp = 0;
  private gardenLed = new THREE.MeshBasicMaterial();
  /** Materials of the building itself. */
  private solid = new Set<unknown>([this.gardenLed]);
  private slices = Array.from({ length: SLICE.count }, () => new THREE.Vector3());
  private shoji: THREE.ShaderMaterial[] = [];
  private glass?: THREE.ShaderMaterial;
  private grove?: Grove;
  private stream: THREE.Mesh[] = [];
  private air = { uTime: { value: 0 }, uOn: { value: 1 } };
  private crowns = TREES.map((t) => new THREE.Sphere(new THREE.Vector3(t.x, t.height * 0.55, t.z), t.height * 0.6));
  private touch = matchMedia("(pointer: coarse)").matches;
  private quality = 0;
  private pace = { last: 0, mean: 16, frames: 0 };
  private size = "";
  private seen: number[] = [];
  /** Pictures waiting for the graphics card: one is handed over per frame, so none is dropped. */
  private uploads: { p: Piece; run: () => void }[] = [];
  /** The picture while walking, at a lower resolution, and the pass that brings it to the screen. */
  private walkView = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  private show = new FullScreenQuad(new THREE.ShaderMaterial({
    ...walkShader, depthTest: false, depthWrite: false,
    uniforms: { uView: { value: this.walkView.texture }, uTexel: { value: new THREE.Vector2() } },
  }));
  private direct = true; // walking needs no lower resolution here
  private soft = false; // the last frame was a walking one
  private walking = false;
  private compiled = false;
  private begun = false; // the first work has arrived: others may follow
  private gone = false;
  private pointer = new THREE.Vector2();
  private sway = new THREE.Vector2();
  private walk = 0;
  private along: number[];
  private paint: number[];
  private dim = 0;
  private portrait = false;
  private dirty = true;
  private off = new AbortController();

  /** Throws when WebGL is unavailable. */
  constructor(private canvas: HTMLCanvasElement, works: Work[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000);
    // The shaders write display colours themselves; this also lets the hall and its reflection share them.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.pieces = works.map((work) => this.hang(work));
    this.paint = works.map(() => 0);
    this.along = works.map(() => 0);
    this.buildRoom();
    const { signal } = this.off;
    addEventListener("resize", () => this.resize(), { signal });
    addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") {
        this.pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
      }
    }, { signal, passive: true });
    canvas.addEventListener("webglcontextrestored", () => {
      for (const p of this.pieces) if (p.loaded === "yes") this.unload(p);
      this.dirty = true;
    }, { signal });
    this.settle();
    this.resize();
    void this.warmUp();
  }

  /* ---------- building ---------- */

  private hang(work: Work): Piece {
    const h = work.metres;
    const w = (h * work.width) / work.height;
    const screen = work.panels > 1;
    const y = screen ? PLINTH + h / 2 + 0.01 : work.scroll ? 1.7 : 1.62;
    const off = screen ? 0.75 : 0.05; // screens stand clear of the wall
    const side = HALL.half - off;
    const spot = {
      entrance: { at: [0, y, work.z + 0.55], n: [0, 0, 1] },
      left: { at: [-side, y, work.z], n: [1, 0, 0] },
      right: { at: [side, y, work.z], n: [-1, 0, 0] },
      end: { at: [0, y, work.z], n: [0, 0, 1] },
    }[work.wall];
    const centre = new THREE.Vector3(...spot.at);
    const normal = new THREE.Vector3(...spot.n);
    const right = new THREE.Vector3(0, 1, 0).cross(normal);

    const mesh = new THREE.Mesh(
      sheetGeometry(work.panels),
      new THREE.ShaderMaterial({
        ...paintingShader,
        side: THREE.DoubleSide,
        uniforms: {
          uArt: { value: null }, uMap: { value: null }, uWash: { value: null },
          uSize: { value: new THREE.Vector2(w, h) },
          uGleam: { value: new THREE.Vector2(w / 2, h / 2) },
          uPanels: { value: work.panels },
          uFold: { value: 0 },
          uP: { value: 0 },
          uSweep: { value: work.panels > 6 ? 0.22 : 0 },
          uOn: { value: 0 },
          uPhoto: { value: work.id === "portrait" ? 1 : 0 },
          uScroll: { value: work.scroll ? 1 : 0 },
        },
      }),
    );
    mesh.frustumCulled = false; // the vertex shader places the panels
    mesh.position.copy(centre);
    mesh.lookAt(centre.clone().add(normal));
    this.scene.add(this.mirror(mesh));

    // Screens have their strip hung from the ceiling; the others carry it on two arms.
    const over = screen ? 0.2 : work.scroll ? 0.13 : 0.12;
    const at = centre.clone().addScaledVector(normal, screen ? 0.32 : 0.24).setY(centre.y + h / 2 + over);
    const half = (w * (screen ? 0.94 : 0.9)) / 2;
    const lamp = this.light(at, right.clone().multiplyScalar(half), normal.clone().multiplyScalar(-0.35).setY(-1));
    return {
      work, w, h, centre, normal, right, mesh, lamp, loaded: "no",
      led: new THREE.MeshBasicMaterial(),
      glow: new THREE.ShaderMaterial({
        ...glowShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uBox: { value: new THREE.Vector2(half * 2 + 1.4, 1.4) }, uHalf: { value: half }, uOn: { value: 0 } },
      }),
    };
  }

  private surface(albedo: number, tint = [1, 0.965, 0.94]) {
    const m = new THREE.ShaderMaterial({
      ...roomShader(this.lampPos.length),
      uniforms: {
        ...this.lampUniforms(),
        uAlbedo: { value: new THREE.Color().setRGB(albedo * tint[0], albedo * tint[1], albedo * tint[2]) },
      },
    });
    this.solid.add(m);
    return m;
  }

  private box(w: number, h: number, d: number, at: THREE.Vector3, material: THREE.Material, face?: THREE.Vector3) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.copy(at);
    if (face) m.lookAt(at.clone().add(face));
    this.scene.add(m);
    return m;
  }

  /** An LED strip: where its middle is, from there to its end, and the way it faces. */
  private light(at: THREE.Vector3, axis: THREE.Vector3, dir: THREE.Vector3) {
    this.lampPos.push(at);
    this.lampAxis.push(axis);
    this.lampDir.push(dir.normalize());
    this.lampOn.value.push(0);
    return this.lampPos.length - 1;
  }

  private lampUniforms() {
    return {
      uLampPos: { value: this.lampPos }, uLampAxis: { value: this.lampAxis }, uLampDir: { value: this.lampDir },
      uLampOn: this.lampOn, uSlices: { value: this.slices },
    };
  }

  /** Puts the strips in order along the hall and notes, slice by slice, which ones reach it. */
  private sortLamps() {
    const order = this.lampPos.map((_, i) => i).sort((a, b) => this.lampPos[b].z - this.lampPos[a].z);
    for (const list of [this.lampPos, this.lampAxis, this.lampDir]) list.splice(0, list.length, ...order.map((i) => list[i]));
    for (const p of this.pieces) p.lamp = order.indexOf(p.lamp);
    this.gardenLamp = order.indexOf(this.gardenLamp);
    this.slices.forEach((s, k) => {
      const front = HALL.front - k * SLICE.size;
      const near = this.lampPos.flatMap((p, i) => {
        const r = SLICE.reach + Math.abs(this.lampAxis[i].z);
        return p.z - r < front && p.z + r > front - SLICE.size ? [i] : [];
      });
      s.set(near[0] ?? 0, near.at(-1) ?? -1, HALL.front);
    });
  }

  private buildRoom() {
    // A strip along the wall side of the garden grazes the raked furrows.
    const g = GARDENS[0];
    const strip = new THREE.Vector3(g.x + g.w / 2, 0.1, g.z);
    this.gardenLamp = this.light(strip, new THREE.Vector3(0, 0, g.d / 2), new THREE.Vector3(-1, -0.35, 0));
    this.sortLamps();
    this.mirror(this.box(0.02, 0.012, g.d, strip, this.gardenLed));
    const wall = this.surface(0.062);
    const plinth = this.surface(0.04);
    const black = this.surface(0.012);
    const length = HALL.front - HALL.back;
    const mid = (HALL.front + HALL.back) / 2;

    const plane = (w: number, h: number, x: number, y: number, z: number, n: THREE.Vector3, m: THREE.Material) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      p.position.set(x, y, z);
      p.lookAt(p.position.clone().add(n));
      this.scene.add(p);
      return p;
    };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    plane(length, HALL.height, -HALL.half, HALL.height / 2, mid, V(1, 0, 0), wall);
    plane(length, HALL.height, HALL.half, HALL.height / 2, mid, V(-1, 0, 0), wall);
    plane(HALL.half * 2, HALL.height, 0, HALL.height / 2, HALL.back, V(0, 0, 1), wall);
    const ceiling = plane(HALL.half * 2, length, 0, HALL.height, mid, V(0, -1, 0), black);
    ceiling.rotation.set(Math.PI / 2, 0, 0);

    // Freestanding wall behind the first work: the hall opens up around it.
    this.mirror(this.box(4.4, 3.4, 0.3, V(0, 1.7, -0.35), wall));
    const timber = this.surface(0.034, [1, 0.72, 0.52]);
    for (let z = HALL.front - 2; z > HALL.back; z -= 3.6) {
      this.box(HALL.half * 2, 0.24, 0.17, V(0, HALL.height - 0.12, z), timber);
    }
    this.buildShoji(timber);
    this.buildGardens(timber);
    this.buildTrees(timber);

    const shade = (w: number, h: number, inner: [number, number]) =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.ShaderMaterial({
          ...shadowShader, transparent: true, depthWrite: false,
          uniforms: { uBox: { value: new THREE.Vector2(w, h) }, uInner: { value: new THREE.Vector2(...inner) } },
        }),
      );

    for (const p of this.pieces) {
      const { centre, normal, w, h } = p;
      if (p.work.panels > 1) {
        this.mirror(this.box(w + 0.7, PLINTH, 1.05, centre.clone().setY(PLINTH / 2), plinth, normal));
        const s = shade(w + 0.5, 0.9, [w, 0.35]);
        s.position.copy(centre).setY(PLINTH + 0.004);
        s.lookAt(s.position.clone().add(normal));
        s.rotateX(-Math.PI / 2);
        this.scene.add(s);
      } else {
        const s = shade(w + 0.5, h + 0.5, [w, h]);
        s.position.copy(centre).addScaledVector(normal, -0.044).add(V(0, -0.09, 0));
        s.lookAt(s.position.clone().add(normal));
        this.scene.add(s);
        if (p.work.scroll) {
          this.mountScroll(p, timber, black);
          this.buildStrip(p, black);
          continue;
        }
        const photo = p.work.id === "portrait";
        const rim = photo ? 0.05 : 0;
        if (photo) this.buildGlass(p, timber, black);
        this.box(w + rim, h + rim, 0.04, centre.clone().addScaledVector(normal, -0.022), black, normal);
      }

      this.buildStrip(p, black);
      this.buildPlaque(p);
    }

    this.floor = new Reflector(new THREE.PlaneGeometry(HALL.half * 2, length), {
      shader: floorShader(this.lampPos.length), multisample: 0,
    });
    const target = this.floor.getRenderTarget().texture;
    target.type = THREE.UnsignedByteType;
    target.generateMipmaps = true;
    target.minFilter = THREE.LinearMipmapLinearFilter;
    Object.assign((this.floor.material as THREE.ShaderMaterial).uniforms, {
      ...this.lampUniforms(),
    });
    this.floor.getReflectionCamera(this.camera).layers.set(MIRRORED);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, 0, mid);
    this.scene.add(this.floor);
    this.buildStream(black);
  }

  private mirror<T extends THREE.Object3D>(o: T) {
    o.traverse((m) => m.layers.enable(MIRRORED));
    return o;
  }

  private buildTrees(timber: THREE.Material) {
    const grove = (this.grove = new Grove(this.air, this.touch, MIRRORED));
    const moss = this.surface(0.05, [0.62, 0.9, 0.4]);
    for (const t of TREES) {
      this.scene.add(grove.tree(t, HALL.half));
      const at = (y: number) => new THREE.Vector3(t.x, y, t.z);
      const planted = t.ground < 0.1;
      if (!planted) {
        this.mirror(this.box(1.15, 0.2, 1.15, at(0.13), timber));
        this.box(1.02, 0.03, 1.02, at(0.022), this.gardenLed); // light escaping under the planter
      }
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), moss);
      mound.scale.set(planted ? 0.46 : 0.5, planted ? 0.1 : 0.07, planted ? 0.46 : 0.5);
      mound.position.copy(at(planted ? 0.03 : 0.225));
      this.scene.add(mound);
    }
    SHRUBS.forEach(([k, x, z, r], i) => {
      this.scene.add(grove.shrub(GARDENS[k].x + x, 0.03, GARDENS[k].z + z, r, i + 3));
    });
  }

  /** The portrait hangs in a sealed case, behind one large pane, with a rail to keep visitors back. */
  private buildGlass({ centre, normal, right, w, h }: Piece, timber: THREE.Material, black: THREE.Material) {
    const box = new THREE.Vector2(w + 0.4, h + 0.56);
    const middle = centre.y - 0.05;
    const depth = 0.32;
    const at = (x: number, y: number, z: number) =>
      centre.clone().addScaledVector(right, x).addScaledVector(normal, z).setY(middle + y);
    const door = SHOJI[0];
    this.glass = new THREE.ShaderMaterial({
      ...glassShader, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uBox: { value: box }, uOn: { value: 0 }, uFar: { value: -HALL.half },
        uDoor: { value: new THREE.Vector4(door[1], door[2] * 0.45, SHOJI_HEIGHT, 0) },
        uTree: { value: new THREE.Vector3(TREES[0].x, TREES[0].height * 0.7, TREES[0].z) },
      },
    });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(box.x, box.y), this.glass);
    pane.position.copy(at(0, 0, depth));
    pane.lookAt(pane.position.clone().add(normal));
    pane.renderOrder = 5; // after the picture and its light
    this.scene.add(pane);

    const t = 0.014;
    for (const s of [-1, 1]) {
      this.box(t, box.y + t, t, at((s * box.x) / 2, 0, depth), black, normal);
      this.box(box.x + t, t, t, at(0, (s * box.y) / 2, depth), black, normal);
      for (const v of [-1, 1]) this.box(t, t, depth, at((s * box.x) / 2, (v * box.y) / 2, depth / 2), black, normal);
    }
    this.box(box.x + 0.12, 0.05, depth + 0.1, at(0, -box.y / 2 - 0.032, depth / 2 + 0.02), timber, normal);

    // The curved wooden rail.
    const radius = 1.2;
    const turn = Math.atan2(normal.x, normal.z);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.024, 10, 48, Math.PI), timber);
    rail.rotation.set(Math.PI / 2, turn, 0, "YXZ");
    rail.position.copy(centre).addScaledVector(normal, -0.05).setY(0.78);
    this.scene.add(rail);
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * Math.PI;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 10), timber);
      post.position.copy(rail.position).addScaledVector(right, Math.cos(a) * radius).addScaledVector(normal, Math.sin(a) * radius).setY(0.39);
      this.scene.add(post);
    }
  }

  private buildStream(black: THREE.Material) {
    const { tDiffuse, textureMatrix } = (this.floor.material as THREE.ShaderMaterial).uniforms;
    this.stream = buildStream(
      this.air, { texture: tDiffuse, matrix: textureMatrix, mid: this.floor.position.z }, this.touch ? 700 : 1300,
    );
    this.scene.add(...this.stream);
    const space = (z: number) => Math.min(
      ...this.pieces.map((p) => Math.abs(p.centre.z - z) - (p.w > 5 ? 1.4 : 0)),
      ...CROSSINGS.map((c) => Math.abs(c - z) + 0.7),
    );
    this.scene.add(this.mirror(buildPlants(this.air, this.touch, space)));

    // A low border with a warm line of light on its inner side.
    const length = STREAM.from - STREAM.to;
    const mid = (STREAM.from + STREAM.to) / 2;
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const s of [-1, 1]) {
      this.box(0.045, 0.05, length, at(s * (STREAM.half + 0.022), 0.025, mid), black);
      this.box(0.006, 0.008, length, at(s * (STREAM.half - 0.004), 0.034, mid), this.gardenLed);
    }
    this.box(STREAM.half * 2 + 0.09, 0.05, 0.045, at(0, 0.025, STREAM.from + 0.022), black);

    const rock = new THREE.ShaderMaterial({ ...stoneShader, uniforms: { uOn: this.air.uOn } });
    this.solid.add(rock);
    CROSSINGS.forEach((z, k) => {
      for (let i = -1; i <= 1; i++) {
        const r = 0.2 + ((k * 7 + i * 5 + 9) % 4) * 0.018;
        const stone = new THREE.Mesh(stoneGeometry(r, k * 3 + i + 20), rock);
        const dz = z + i * 0.16 + (i ? 0 : 0.14);
        stone.position.set(course(dz).x + i * 0.47, 0.018, dz);
        stone.scale.y = 0.34;
        stone.rotation.y = k + i * 1.7;
        this.scene.add(stone);
      }
    });
  }

  /** Joins the parts of the building that never change, so the hall takes tens of draws, not hundreds. */
  private settle() {
    this.scene.updateMatrixWorld(true);
    const groups = new Map<string, THREE.Mesh[]>();
    for (const o of this.scene.children) {
      if (!(o instanceof THREE.Mesh) || !this.solid.has(o.material)) continue;
      o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere!.radius > 10) continue; // the long walls
      const key = [o.material.uuid, o.layers.mask, Math.floor(o.position.z / 15)].join();
      groups.set(key, [...(groups.get(key) ?? []), o]);
    }
    for (const meshes of groups.values()) {
      if (meshes.length < 2) continue;
      const parts = meshes.map((m) => {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.deleteAttribute("uv");
        return g.applyMatrix4(m.matrixWorld);
      });
      const joined = new THREE.Mesh(mergeGeometries(parts), meshes[0].material);
      joined.layers.mask = meshes[0].layers.mask;
      this.scene.add(joined);
      for (const m of meshes) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
    }
    // Nothing moves but the visitor.
    this.scene.updateMatrixWorld(true);
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Prepares every shader, texture and shape before the first step, instead of on the way. */
  private async warmUp() {
    this.renderer.compile(this.scene, this.camera);
    // The browser compiles in the background; asking for a result too early would block the page.
    const ready = () => (this.renderer.info.programs as unknown as { isReady(): boolean }[]).every((p) => p.isReady());
    do await new Promise((next) => setTimeout(next, 16));
    while (!this.gone && !ready());
    if (this.gone) return;
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) hidden.push(o);
      o.frustumCulled = false;
    });
    this.place();
    this.draw(false);
    this.draw(true);
    for (const o of hidden) o.frustumCulled = true;
    this.compiled = true;
    this.dirty = true;
  }

  private buildStrip({ work, w, normal, right, lamp, led, glow }: Piece, black: THREE.Material) {
    const at = this.lampPos[lamp];
    const length = this.lampAxis[lamp].length() * 2;
    const up = (y: number) => at.clone().setY(at.y + y);
    this.box(length + 0.012, 0.022, 0.034, up(0.017), black, normal);
    this.mirror(this.box(length, 0.012, 0.028, at, led, normal));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(length + 1.4, 1.4), glow);
    halo.position.copy(at).addScaledVector(normal, 0.02);
    halo.lookAt(halo.position.clone().add(normal));
    this.scene.add(halo);
    for (const s of [-1, 1]) {
      const foot = up(0.017).addScaledVector(right, s * Math.min(length * 0.36, w * 0.36));
      if (work.panels > 1) {
        const drop = HALL.height - at.y;
        this.box(0.006, drop, 0.006, foot.setY(at.y + drop / 2), black, normal);
      } else {
        this.box(0.007, 0.007, 0.28, foot.addScaledVector(normal, -0.14), black, normal);
      }
    }
  }

  /** Engraved brass: on the plinth under a screen, on the wall under a canvas. */
  private buildPlaque(p: Piece) {
    const { work, h, centre, normal } = p;
    const text = work.id === "portrait" ? "Roland Pangrati" : work.title;
    const scale = clamp(h / 1.67, 0.5, 1.12); // small works are seen from nearer
    const size = 0.062 * scale;
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d")!;
    const px = 96;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-mincho") || "serif";
    const font = `400 ${px}px ${family}`;
    g.font = font;
    const tall = 0.118 * scale;
    const wide = (g.measureText(text).width / px) * size + 0.13 * scale;
    canvas.width = Math.round((wide / size) * px);
    canvas.height = Math.round((tall / size) * px);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 8;
    const engrave = () => {
      g.fillStyle = "#000";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.font = font;
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.fillText(text, canvas.width / 2, canvas.height / 2 + px * 0.27, canvas.width * 0.94);
      texture.needsUpdate = true;
      this.dirty = true;
    };
    engrave();
    document.fonts.load(font, text).then(engrave, () => {}); // the first draw may use a stand-in face

    p.plaque = new THREE.ShaderMaterial({
      ...plaqueShader,
      uniforms: {
        uText: { value: texture }, uBox: { value: new THREE.Vector2(wide, tall) },
        uOn: { value: 0 }, uGlance: { value: 0 },
      },
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), p.plaque);
    plate.position.copy(centre).addScaledVector(normal, work.panels > 1 ? 0.529 : -0.036);
    plate.position.y = work.panels > 1 ? PLINTH / 2 : centre.y - h / 2 - 0.16 * scale;
    plate.lookAt(plate.position.clone().add(normal));
    this.scene.add(this.mirror(plate));
  }

  /** Rollers above and below, and the cord it hangs from. */
  private mountScroll({ centre, normal, right, w, h }: Piece, timber: THREE.Material, cord: THREE.Material) {
    const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), right);
    for (const s of [-1, 1]) {
      const r = s < 0 ? 0.03 : 0.017;
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w + (s < 0 ? 0.07 : 0.02), 20), timber);
      roller.position.copy(centre).setY(centre.y + s * (h / 2 + r * 0.6));
      roller.quaternion.copy(along);
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, Math.hypot(w * 0.3, 0.07), 6), cord);
      string.position.copy(centre).addScaledVector(right, s * w * 0.15).setY(centre.y + h / 2 + 0.055);
      string.quaternion.setFromAxisAngle(normal, s * Math.atan2(w * 0.3, 0.07));
      this.scene.add(roller, string);
    }
  }

  private buildShoji(timber: THREE.Material) {
    const branches = [3, 4, 5, 6, 7].map(branchTexture);
    SHOJI.forEach(([wall, at, leaves], i) => {
      const w = leaves * 0.9;
      const normal = {
        left: new THREE.Vector3(1, 0, 0), right: new THREE.Vector3(-1, 0, 0), end: new THREE.Vector3(0, 0, 1),
      }[wall];
      const base = wall === "end"
        ? new THREE.Vector3(at, 0, HALL.back)
        : new THREE.Vector3(wall === "left" ? -HALL.half : HALL.half, 0, at);
      const material = new THREE.ShaderMaterial({
        ...shojiShader,
        uniforms: {
          uBranch: { value: branches[i % branches.length] },
          uBox: { value: new THREE.Vector2(w, SHOJI_HEIGHT) },
          uSeed: { value: i * 7.3 },
          uOn: { value: 1 },
        },
      });
      this.shoji.push(material);
      const doors = new THREE.Mesh(new THREE.PlaneGeometry(w, SHOJI_HEIGHT), material);
      doors.position.copy(base).addScaledVector(normal, 0.03).setY(SHOJI_HEIGHT / 2 + 0.05);
      doors.lookAt(doors.position.clone().add(normal));
      this.scene.add(this.mirror(doors));
      // Lintel, sill and posts.
      const right = new THREE.Vector3(0, 1, 0).cross(normal);
      const frame = (bw: number, bh: number, dx: number, y: number) =>
        this.box(bw, bh, 0.16, base.clone().addScaledVector(right, dx).setY(y), timber, normal);
      frame(w + 0.44, 0.13, 0, SHOJI_HEIGHT + 0.11);
      frame(w + 0.2, 0.05, 0, 0.025);
      frame(0.1, SHOJI_HEIGHT + 0.1, -w / 2 - 0.05, SHOJI_HEIGHT / 2);
      frame(0.1, SHOJI_HEIGHT + 0.1, w / 2 + 0.05, SHOJI_HEIGHT / 2);
    });
  }

  private buildGardens(timber: THREE.Material) {
    const rock = this.surface(0.075, [0.96, 0.99, 1]);
    GARDENS.forEach(({ x, z, w, d, stones }, k) => {
      const bed = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.ShaderMaterial({
          ...gravelShader(lamps(this.lampPos.length), stones.length),
          uniforms: {
            ...this.lampUniforms(),
            uStones: { value: stones.map((s) => new THREE.Vector3(...s)) },
          },
        }),
      );
      bed.rotation.x = -Math.PI / 2;
      bed.position.set(x, 0.035, z);
      this.scene.add(bed);
      const at = (dx: number, dz: number) => new THREE.Vector3(x + dx, 0.035, z + dz);
      for (const s of [-1, 1]) {
        this.box(0.07, 0.09, d + 0.14, at((s * (w + 0.07)) / 2, 0), timber);
        this.box(w, 0.09, 0.07, at(0, (s * (d + 0.07)) / 2), timber);
      }
      stones.forEach(([sx, sz, r], i) => {
        const stone = new THREE.Mesh(stoneGeometry(r, i + k * 3 + 1), rock);
        stone.position.set(x + sx, r * 0.42, z + sz);
        stone.rotation.y = i * 2.1;
        this.scene.add(stone);
      });
    });
  }

  private resize() {
    // The canvas is as tall as the screen without its address bar, so the bar can come and go without a redraw.
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = [w, h, this.quality, devicePixelRatio].join();
    if (size === this.size || !w || !h) return;
    this.size = size;
    this.portrait = w / h < 0.9;
    const kind = this.touch ? "touch" : "desktop";
    const still = Math.min(devicePixelRatio, STILL[kind]);
    const walk = Math.min(still, WALKING[kind][this.quality]);
    if (this.renderer.getPixelRatio() !== still) this.renderer.setPixelRatio(still);
    this.renderer.setSize(w, h, false);
    this.direct = walk === still;
    const [vw, vh] = this.direct ? [1, 1] : [Math.round(w * walk), Math.round(h * walk)];
    this.walkView.setSize(vw, vh);
    (this.show.material as THREE.ShaderMaterial).uniforms.uTexel.value.set(1 / vw, 1 / vh);
    const k = Math.min(walk, 1.75) * 0.25; // the floor blurs it anyway
    this.floor.getRenderTarget().setSize(Math.round(w * k), Math.round(h * k));
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 52 : 38;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /* ---------- the visit ---------- */

  /** Where to stand in front of a work, so it fills the view and leaves room for its label. */
  private stand(i: number) {
    const { work, w, h, centre, normal, right } = this.pieces[i];
    const wide = work.panels > 6;
    const tan = Math.tan((this.camera.fov * Math.PI) / 360) * 2;
    const photo = work.id === "portrait";
    const seen = work.scroll
      ? Math.max(h / 0.77, w / (this.portrait ? 0.92 : 0.8) / this.camera.aspect)
      : photo ? Math.max(h / (this.portrait ? 0.36 : 0.42), (w + 0.4) / 0.8 / this.camera.aspect) : wide
      ? h / (this.portrait ? 0.44 : 0.52)
      : Math.max(h / (this.portrait ? 0.42 : 0.53), w / (this.portrait ? 0.9 : 0.8) / this.camera.aspect);
    const dist = seen / tan;
    const pos = centre.clone().addScaledVector(normal, dist);
    pos.y += seen * (work.scroll ? 0.045 : this.portrait ? -0.1 : -0.05);
    if (wide) {
      const view = Math.min(w, seen * this.camera.aspect) * 0.86;
      pos.addScaledVector(right, (this.along[i] - 0.5) * Math.max(0, w - view));
    }
    pos.y = Math.max(pos.y, 0.35);
    const m = new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    return { pos, turn: new THREE.Quaternion().setFromRotationMatrix(m) };
  }

  private place() {
    const n = this.pieces.length - 1;
    const i = clamp(Math.floor(this.walk), 0, n - 1);
    const t = smooth(clamp(this.walk - i, 0, 1));
    const a = this.stand(i);
    const b = this.stand(i + 1);
    let c1: THREE.Vector3;
    let c2: THREE.Vector3;
    if (i === 0) {
      c1 = new THREE.Vector3(4.9, 1.5, a.pos.z - 0.2); // round the entrance wall
      c2 = new THREE.Vector3(3.0, 1.5, -2.2);
    } else {
      c1 = new THREE.Vector3(a.pos.x * 0.5, 1.5, a.pos.z + (b.pos.z - a.pos.z) * 0.15);
      c2 = new THREE.Vector3(b.pos.x * 0.6, 1.5, a.pos.z + (b.pos.z - a.pos.z) * 0.7);
    }
    new THREE.CubicBezierCurve3(a.pos, c1, c2, b.pos).getPoint(t, this.camera.position);

    // Halfway, look down the hall towards what comes next.
    const hall = new THREE.Quaternion();
    const q1 = a.turn.clone().slerp(hall, t);
    const q2 = hall.clone().slerp(b.turn, t);
    this.camera.quaternion.copy(q1.slerp(q2, t));

    this.camera.translateX(this.sway.x * 0.09);
    this.camera.translateY(this.sway.y * 0.05);
    this.camera.rotateY(-this.sway.x * 0.018);
  }

  /** Fetches and unpacks a picture away from the main thread, then waits for its turn to be uploaded. */
  private async picture(p: Piece, part: "" | "-map" | "-wash" = "") {
    const name = p.work.id + part;
    const map = part === "-map";
    const small = this.touch && part !== "";
    const response = await fetch(`/art/${small ? "phone/" : ""}${name}.webp`, { signal: this.off.signal });
    if (!response.ok) throw new Error(name);
    const image = await createImageBitmap(await response.blob());
    const t = new THREE.Texture(image);
    t.flipY = false; // an ImageBitmap cannot be flipped on upload; the shader does it
    t.generateMipmaps = !map;
    t.minFilter = map ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    if (map) t.format = THREE.RedFormat; // a quarter of the memory
    else t.anisotropy = this.touch ? 2 : 8;
    t.needsUpdate = true;
    await new Promise<void>((done) => this.uploads.push({
      p,
      run: () => {
        this.renderer.initTexture(t);
        image.close();
        done();
      },
    }));
    return t;
  }

  private async load(p: Piece) {
    p.loaded = "loading";
    try {
      const [art, map, wash] = await Promise.all(
        p.work.id === "portrait" ? [this.picture(p)] : [this.picture(p), this.picture(p, "-map"), this.picture(p, "-wash")],
      );
      const u = p.mesh.material.uniforms;
      [u.uArt.value, u.uMap.value, u.uWash.value] = [art, map ?? null, wash ?? null];
      p.loaded = "yes";
      this.begun = this.dirty = true;
    } catch {
      p.loaded = "no"; // retried the next time the visitor comes near
    }
  }

  private unload(p: Piece) {
    const u = p.mesh.material.uniforms;
    for (const name of ["uArt", "uMap", "uWash"]) {
      u[name].value?.dispose();
      u[name].value = null;
    }
    p.loaded = "no";
  }

  isReady(i: number) {
    return this.pieces[i].loaded === "yes";
  }

  tick(dt: number, visit: Visit) {
    const ease = (from: number, to: number, speed: number) => {
      const v = from + (to - from) * (1 - Math.exp(-dt * speed));
      return Math.abs(to - v) < 0.0003 ? to : v;
    };
    // After a jump (a menu link), walk straight in instead of racing past everything.
    if (Math.abs(visit.walk - this.walk) > 1.6) this.walk = visit.walk - Math.sign(visit.walk - this.walk) * 0.5;
    this.walk = ease(this.walk, visit.walk, 5);
    this.dim = ease(this.dim, visit.dim, 4);
    this.sway.x = ease(this.sway.x, this.pointer.x, 3);
    this.sway.y = ease(this.sway.y, this.pointer.y, 3);

    // Hand over pictures between walks, unless the visitor is almost there.
    const next = this.uploads.findIndex(({ p }) => !this.walking || Math.abs(this.walk - this.pieces.indexOf(p)) < 1.3);
    if (next >= 0) this.uploads.splice(next, 1)[0].run();
    let moving = false;
    let slot = 0;
    const note = (v: number) => {
      if (Math.abs(v - (this.seen[slot] ?? NaN)) < 0.00005) slot++;
      else {
        this.seen[slot++] = v;
        moving = true;
      }
    };
    for (const v of [this.walk, this.dim, this.sway.x, this.sway.y]) note(v);
    this.pieces.forEach((p, i) => {
      const away = Math.abs(this.walk - i);
      if (p.loaded === "no" && (away < 1.6 || (this.begun && away < 2.8))) void this.load(p);
      else if (p.loaded === "yes" && away > (this.touch ? 3.6 : 6)) this.unload(p);
      this.along[i] = ease(this.along[i], visit.along[i], 5);
      this.paint[i] = p.loaded === "yes" ? ease(this.paint[i], visit.paint[i], 6) : 0;

      // Lamps come up as the visitor approaches and stay low on the works behind.
      const here = smooth(clamp(1.25 - away * 1.25, 0, 1));
      const rest = this.walk > i ? 0.5 : 0.42;
      const on = Math.max(here, rest) * (1 - this.dim * 0.84);
      const u = p.mesh.material.uniforms;
      u.uOn.value = on;
      u.uP.value = this.paint[i];
      const open = smooth(clamp(1.6 - away * 1.5, 0, 1));
      u.uFold.value = p.work.panels > 1 ? 0.85 - open * 0.65 : 0;
      const gx = p.w > 5 ? this.along[i] * p.w : p.w * (0.25 + 0.5 * this.paint[i]);
      u.uGleam.value.set(gx + this.sway.x * 0.9, p.h * (0.6 + this.sway.y * 0.4));
      this.lampOn.value[p.lamp] = on;
      p.led.color.setRGB(WARM[0], WARM[1], WARM[2]).multiplyScalar((0.25 + 0.75 * on) ** 0.45);
      p.glow.uniforms.uOn.value = on;
      if (p.plaque) {
        p.plaque.uniforms.uOn.value = on;
        p.plaque.uniforms.uGlance.value = this.sway.x + (away < 1 ? this.walk - i : 0);
      }
      note(this.paint[i]);
      note(this.along[i]);
    });

    const house = 1 - this.dim * 0.8;
    this.lampOn.value[this.gardenLamp] = 0.32 * house;
    this.gardenLed.color.setRGB(WARM[0], WARM[1], WARM[2]).multiplyScalar(house ** 0.45);
    for (const s of this.shoji) s.uniforms.uOn.value = 0.62 * house;

    this.air.uOn.value = house;
    if (this.glass) this.glass.uniforms.uOn.value = house;

    if (!this.compiled) return;
    const time = performance.now();
    this.walking = moving;
    if (!moving && !this.dirty) {
      if (this.soft && time - this.pace.last > 90) {
        this.draw(true); // the visitor has stopped: the same picture again, at full sharpness
        return;
      }
      this.pace.frames = 0;
      // The room is still: keep the last frame. Only petals and water go on, at half pace, and not on battery-powered phones.
      if (this.touch || time - this.pace.last < 32 || !(this.floor.visible || this.petalsInView())) return;
    }
    if (moving) this.keepPace(time - this.pace.last);
    this.air.uTime.value += Math.min(time - this.pace.last, 50) / 1000;
    this.pace.last = time;
    this.dirty = false;
    this.place();
    this.floor.visible = this.floorInView();
    for (const m of this.stream) m.visible = this.floor.visible;
    this.grove?.thin(this.camera.position);
    this.draw(!moving);
  }

  private draw(sharp: boolean) {
    this.soft = !sharp && !this.direct;
    if (this.soft) this.renderer.setRenderTarget(this.walkView);
    this.renderer.render(this.scene, this.camera);
    if (!this.soft) return;
    this.renderer.setRenderTarget(null);
    this.show.render(this.renderer);
  }

  /** Steps the resolution down as soon as a walk falls short of 60 frames a second. */
  private keepPace(ms: number) {
    const p = this.pace;
    if (ms > 60) return; // the first frame after a pause
    p.mean += (ms - p.mean) * 0.08;
    if (++p.frames < 24 || p.mean < 19.5 || this.quality === WALKING.touch.length - 1) return;
    this.quality++;
    if (this.quality === NO_MIRROR) this.dropMirror();
    p.frames = 0;
    p.mean = 16;
    this.resize();
  }

  private dropMirror() {
    const target = this.floor.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.setRenderTarget(null);
    this.floor.onBeforeRender = () => {};
  }

  private petalsInView() {
    const view = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    return this.crowns.some((c) => c.center.distanceTo(this.camera.position) < 14 && view.intersectsSphere(c));
  }

  /** The camera never tilts, so the floor shows only if it does along the bottom edge of the picture. */
  private floorInView() {
    this.camera.updateMatrixWorld();
    const eye = this.camera.position;
    const p = new THREE.Vector3();
    for (let x = -1; x <= 1; x += 0.25) {
      p.set(x, -1, 0.5).unproject(this.camera).sub(eye);
      const t = eye.y / -p.y;
      const z = eye.z + p.z * t;
      if (Math.abs(eye.x + p.x * t) < HALL.half && z < HALL.front && z > HALL.back) return true;
    }
    return false;
  }

  dispose() {
    this.gone = true;
    this.walkView.dispose();
    this.show.material.dispose();
    this.show.dispose();
    this.off.abort();
    this.floor.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.ShaderMaterial;
      for (const name of ["uArt", "uMap", "uWash", "uBranch", "uText", "uBlossom"]) m.uniforms?.[name]?.value?.dispose();
      m.dispose();
    });
    this.renderer.dispose();
  }
}

function sheetGeometry(panels: number) {
  const uv: number[] = [];
  const panel: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < panels; i++) {
    uv.push(i / panels, 0, (i + 1) / panels, 0, i / panels, 1, (i + 1) / panels, 1);
    panel.push(i, i, i, i);
    const b = i * 4;
    index.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(panels * 12), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aPanel", new THREE.Float32BufferAttribute(panel, 1));
  g.setIndex(index);
  return g;
}
