/** Everything here works in display colour, so a finished painting matches its photo exactly. */

export const noise = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Hides banding in the long dark gradients.
float dither() { return (hash(gl_FragCoord.xy * 0.731) - 0.5) / 160.0; }
`;

/** The hall is cut across into slices; each one lists the strips near enough to matter there. */
export const SLICE = { count: 31, size: 3, reach: 6.5, front: 12 };

/** Warm LED strips: every surface is lit from the nearest point of each strip in reach. */
/** Beyond this distance from the middle, one is in a side room: walls keep the light of the two apart. */
export const BEYOND = 5.15;

export const lamps = (count: number) => /* glsl */ `
uniform vec3 uLampPos[${count}];
uniform vec3 uLampAxis[${count}]; // from the middle of the strip to its end
uniform vec3 uLampDir[${count}];  // where the diffuser faces
uniform float uLampOn[${count}];
uniform vec4 uSlices[${SLICE.count}]; // first strip, last strip: in the hall, then in the side rooms
vec3 lit(vec3 p, vec3 n) {
  float sum = 0.0;
  int slice = clamp(int((${SLICE.front.toFixed(1)} - p.z) / ${SLICE.size.toFixed(1)}), 0, ${SLICE.count - 1});
  vec2 range = abs(p.x) > ${BEYOND} ? uSlices[slice].zw : uSlices[slice].xy;
  int last = int(range.y);
  for (int i = int(range.x); i <= last; i++) {
    vec3 axis = uLampAxis[i];
    vec3 l = uLampPos[i] - p;
    l -= axis * clamp(dot(l, axis) / dot(axis, axis), -1.0, 1.0);
    float d2 = dot(l, l);
    float near = max(1.0 - d2 / ${(SLICE.reach ** 2).toFixed(2)}, 0.0);
    if (near == 0.0) continue;
    l *= inversesqrt(d2);
    float spread = smoothstep(-0.05, 0.85, dot(-l, uLampDir[i]));
    sum += uLampOn[i] * spread * max(dot(n, l) * 0.75 + 0.25, 0.0) / (d2 + 0.1) * near * near;
  }
  return vec3(1.0, 0.68, 0.37) * sum;
}
vec3 encode(vec3 c) { c = c / (1.0 + c * 0.35); return pow(c, vec3(1.0 / 2.2)); }
`;

const worldVertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vPos = p.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

export const roomShader = (count: number) => ({
  vertexShader: worldVertex,
  fragmentShader: /* glsl */ `
${noise}${lamps(count)}
uniform vec3 uAlbedo;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec2 q = abs(n.y) > 0.5 ? vPos.xz : vec2(vPos.x + vPos.z, vPos.y);
  float plaster = 0.9 + 0.12 * noise(q * 1.7) + 0.07 * noise(q * 38.0);
  vec3 c = uAlbedo * plaster * (lit(vPos, n) * 1.5 + 0.012);
  c *= exp(-distance(vPos, cameraPosition) * 0.022);
  gl_FragColor = vec4(encode(c) + dither(), 1.0);
}`,
});

/** What fills the air of a side room, painted on its walls, floor and ceiling: added light, before encoding. */
const MOODS = {
  night: /* glsl */ `
float stars(vec2 q, float size, float share) {
  vec2 cell = floor(q / size);
  float h = hash(cell + 7.0);
  vec2 o = vec2(hash(cell + 3.1), hash(cell + 9.7)) * 0.7 + 0.15;
  float d = length(fract(q / size) - o) * size;
  float bright = step(1.0 - share, h) * (0.35 + 0.65 * hash(cell + 1.3));
  float beat = 0.72 + 0.28 * sin(uTime * (0.8 + h * 2.0) + h * 90.0);
  float r = 0.0032 + fwidth(q.y) * 0.7;
  return bright * beat * exp(-d * d / (r * r)) * min(1.0, 0.00006 / (r * r) + 0.35);
}
vec3 mood(vec3 c, vec3 p, vec3 n, vec2 q) {
  float low = exp(-p.y * 0.55);
  float river = smoothstep(0.32, 0.85, noise(vec2(q.x * 0.5 + q.y * 0.55, q.y * 0.9 - q.x * 0.35) + 4.0));
  float dust = noise(q * 6.0) * 0.6 + noise(q * 19.0) * 0.4;
  vec3 sky = vec3(0.0022, 0.0046, 0.0165) * (1.0 + low) + vec3(0.007, 0.010, 0.025) * river * dust;
  float s = stars(q, 0.16, 0.34) + stars(q + 31.0, 0.09, 0.10 + 0.34 * river) * 0.7;
  vec3 night = c * vec3(0.50, 0.62, 1.05) + sky + vec3(0.72, 0.80, 1.0) * s * 0.55;
  return n.y > 0.5 ? c * vec3(0.75, 0.85, 1.25) + vec3(0.002, 0.004, 0.012) : night;
}`,
  water: /* glsl */ `
vec3 mood(vec3 c, vec3 p, vec3 n, vec2 q) {
  vec3 water = c;
  if (n.y > 0.5) { // shallow dark water over the floor
    float a = noise(p.xz * vec2(3.0, 5.0) + vec2(uTime * 0.22, uTime * 0.13));
    float b = noise(p.xz * vec2(7.0, 4.0) - vec2(uTime * 0.17, uTime * 0.25));
    float ring = pow(1.0 - abs(a + b - 1.0), 9.0);
    water = c * vec3(0.55, 0.72, 0.82) + (vec3(0.006, 0.010, 0.013) + c * 1.3) * ring;
  } else if (n.y > -0.5) {
    float column = noise(vec2(q.x * 7.0, 2.0)) * 0.55 + noise(vec2(q.x * 31.0, 5.0)) * 0.45;
    float run = noise(vec2(q.x * 38.0, q.y * 0.9 + uTime * 1.1)) * 0.6 + noise(vec2(q.x * 90.0, q.y * 2.6 + uTime * 2.3)) * 0.4;
    float fall = smoothstep(0.46, 0.86, column) * (0.35 + 0.65 * run);
    float mist = exp(-p.y * 2.2) * (0.5 + 0.5 * noise(vec2(q.x * 1.6 + uTime * 0.12, p.y * 2.0 - uTime * 0.1)));
    water = c * vec3(0.68, 0.86, 1.02) + fall * (vec3(0.020, 0.026, 0.031) + c * 0.7) + vec3(0.022, 0.029, 0.034) * mist;
  }
  return water;
}`,
  ember: /* glsl */ `
vec3 mood(vec3 c, vec3 p, vec3 n, vec2 q) {
  float beat = 0.80 + 0.20 * noise(vec2(uTime * 1.7, 3.0));
  float warm = exp(-distance(p, uHeart) * 0.62) * beat;
  float smoke = 0.55 + 0.45 * noise(q * vec2(1.3, 0.8) - vec2(0.0, uTime * 0.16));
  float low = n.y > 0.5 ? 0.4 : exp(-p.y * 1.15);
  return c * vec3(1.10, 0.84, 0.66) + vec3(0.150, 0.034, 0.007) * warm * smoke + vec3(0.016, 0.0038, 0.0012) * low * smoke * beat;
}`,
};

/** Walls, ceiling and floor of a side room. The floor is laid with straw mats, or stands under water. */
export const moodShader = (count: number, room: keyof typeof MOODS) => ({
  vertexShader: worldVertex,
  fragmentShader: /* glsl */ `
${noise}${lamps(count)}
uniform float uTime;
uniform float uOn;
uniform vec3 uAlbedo;
uniform vec3 uHeart; // where the warmth of the room comes from
varying vec3 vPos;
varying vec3 vNormal;
${MOODS[room]}
void main() {
  vec3 n = normalize(vNormal);
  vec2 q = abs(n.y) > 0.5 ? vPos.xz : vec2(vPos.x + vPos.z, vPos.y);
  vec3 albedo = uAlbedo * (0.9 + 0.12 * noise(q * 1.7) + 0.07 * noise(q * 38.0));
  ${room === "water" ? "" : /* glsl */ `if (n.y > 0.5) {
    vec2 m = vPos.xz / vec2(1.8, 0.9);
    m.x += 0.5 * mod(floor(m.y), 2.0);
    vec2 f = abs(fract(m) - 0.5) * vec2(1.8, 0.9);
    float weave = 0.5 + 0.5 * sin(vPos.x * 420.0);
    weave = mix(weave, 0.5, clamp(fwidth(vPos.x) * 130.0, 0.0, 1.0));
    float hem = smoothstep(0.408, 0.414, f.y);
    albedo = mix(vec3(0.080, 0.070, 0.040) * (0.72 + 0.4 * weave + 0.2 * noise(vPos.xz * 7.0)), vec3(0.012, 0.013, 0.016), hem) * (1.0 - 0.6 * smoothstep(0.894, 0.899, f.x));
  }`}
  vec3 c = albedo * (lit(vPos, n) * 1.5 + 0.012);
  c = mood(c, vPos, n, q) * mix(0.3, 1.0, uOn);
  c *= exp(-distance(vPos, cameraPosition) * 0.022);
  gl_FragColor = vec4(encode(c) + dither(), 1.0);
}`,
});

export const floorShader = (count: number) => ({
  name: "PolishedFloor",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vProj;
varying vec3 vPos;
void main() {
  vProj = textureMatrix * vec4(position, 1.0);
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}${lamps(count)}
uniform sampler2D tDiffuse;
varying vec4 vProj;
varying vec3 vPos;
void main() {
  vec2 uv = vProj.xy / vProj.w;
  float stain = noise(vPos.xz * 0.9) * 0.6 + noise(vPos.xz * 4.0) * 0.4;
  // Dark honed stone: a faint reflection, smeared along the line of sight.
  vec3 mirror = vec3(0.0);
  float jitter = hash(gl_FragCoord.xy) - 0.5;
  for (int i = -1; i <= 1; i++) {
    vec3 s = textureLod(tDiffuse, uv + vec2(jitter * 0.004, (float(i) + jitter) * 0.011), 1.2 + stain).rgb;
    mirror += s * s * (i == 0 ? 0.44 : 0.28); // cheap decode
  }
  vec3 v = normalize(cameraPosition - vPos);
  float fresnel = 0.2 + 0.62 * pow(1.0 - max(v.y, 0.0), 3.0);
  vec3 c = vec3(0.020, 0.0185, 0.0175) * (0.7 + stain * 0.6) * (lit(vPos, vec3(0, 1, 0)) * 1.5 + 0.012);
  c += mirror * fresnel * (0.75 + stain * 0.4);
  c *= exp(-distance(vPos, cameraPosition) * 0.022);
  gl_FragColor = vec4(encode(c) + dither(), 1.0);
}`,
});

/** The bloom around a lit strip. */
export const glowShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
${noise}
uniform vec2 uBox;    // size of this quad
uniform float uHalf;  // half the length of the strip
uniform float uOn;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * uBox;
  vec2 d = vec2(max(abs(p.x) - uHalf, 0.0), p.y * (p.y > 0.0 ? 1.7 : 1.0));
  float r = length(d);
  float edge = smoothstep(0.5, 0.2, abs(vUv.x - 0.5)) * smoothstep(0.5, 0.2, abs(vUv.y - 0.5));
  float a = (exp(-r * 26.0) * 0.2 + exp(-r * 7.0) * 0.13) * edge * uOn;
  gl_FragColor = vec4(vec3(1.0, 0.56, 0.22) * a, 1.0);
}`,
};

/** A brushed brass plate with the title engraved in it. */
export const plaqueShader = {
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
uniform sampler2D uText;
uniform vec2 uBox;
uniform float uOn;
uniform float uGlance; // moves with the visitor
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vec2 m = vUv * uBox;
  float cut = texture2D(uText, vUv).r;
  float lip = cut - texture2D(uText, vUv + vec2(0.0, 0.0016) / uBox).r; // light on the lower edge of each cut
  float brushed = noise(vec2(m.x * 14.0, m.y * 900.0)) * 0.6 + noise(vec2(m.x * 60.0, m.y * 2600.0)) * 0.4;
  float sheen = exp(-pow((vUv.x - 0.5 - uGlance * 0.35) * uBox.x * 2.4 + (vUv.y - 0.5) * 0.25, 2.0) * 5.0);
  vec3 brass = mix(vec3(0.47, 0.32, 0.13), vec3(0.95, 0.74, 0.40), 0.32 + 0.3 * vUv.y + 0.4 * sheen);
  brass *= 0.86 + 0.24 * brushed;
  vec2 e = min(m, uBox - m);
  float bevel = 1.0 - smoothstep(0.0, 0.004, min(e.x, e.y));
  brass *= 1.0 + bevel * (e.y < e.x ? (vUv.y > 0.5 ? 0.5 : -0.5) : -0.15);
  vec3 c = mix(brass, vec3(0.085, 0.05, 0.02), cut * 0.94) + vec3(0.6, 0.42, 0.18) * max(-lip, 0.0) * 0.6;
  c *= mix(0.1, 1.0, uOn) * exp(-distance(vPos, cameraPosition) * 0.03);
  gl_FragColor = vec4(c + dither(), 1.0);
}`,
};

/** Soft shadow behind a canvas or under a screen. */
export const shadowShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec2 uBox;   // size of this quad
uniform vec2 uInner; // size of the object
varying vec2 vUv;
void main() {
  vec2 d = abs(vUv - 0.5) * uBox - uInner * 0.5;
  float o = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float reach = (uBox.x - uInner.x) * 0.5;
  gl_FragColor = vec4(0.0, 0.0, 0.0, 0.8 * pow(1.0 - smoothstep(-reach * 0.6, reach, o), 1.6));
}`,
};

export const paintingShader = {
  vertexShader: /* glsl */ `
attribute float aPanel;
uniform vec2 uSize;
uniform float uPanels;
uniform float uFold;
varying vec2 vUv;
varying float vShade;
void main() {
  vUv = uv;
  float w = uSize.x / uPanels;
  float s = mod(aPanel, 2.0) < 0.5 ? 1.0 : -1.0;
  float u = uv.x * uPanels - aPanel;
  vec3 p = vec3(
    (aPanel + u - uPanels * 0.5) * w * cos(uFold),
    (uv.y - 0.5) * uSize.y,
    ((s > 0.0 ? u : 1.0 - u) - 0.5) * w * sin(uFold));
  vShade = 1.0 - s * sin(uFold) * 0.5 - (1.0 - cos(uFold)) * 0.35;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform sampler2D uArt;
uniform sampler2D uMap;
uniform sampler2D uWash;
uniform vec2 uSize;   // metres
uniform vec2 uGleam;  // where the light glances off, in metres from the lower left
uniform float uP;
uniform float uSweep;
uniform float uOn;
uniform float uPhoto; // 1 for a photograph: shown in black and white, not painted
uniform float uScroll; // 1 for a story scroll: its lettering is written, line by line
varying vec2 vUv;
varying float vShade;

float band(vec2 uv, float k) {
  return texture2D(uMap, vec2(uv.x, 1.0 - (clamp(uv.y, 0.002, 0.998) + k) / 3.0)).r;
}
float laid(float t, float p, float soft) { return smoothstep(t, t + soft, p * (1.0 + soft)); }
float span(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 uv = vUv;
  vec2 top = vec2(uv.x, 1.0 - uv.y); // pictures are stored from the top down
  if (uPhoto > 0.5) {
    float g = luma(texture2D(uArt, top, -0.6).rgb);
    vec3 print = vec3(1.0, 0.94, 0.85) * smoothstep(0.02, 1.08, g) * 0.84;
    gl_FragColor = vec4(print * mix(0.05, mix(0.62, 1.0, uv.y), uOn) + dither(), 1.0);
    return;
  }
  vec2 m = uv * uSize;
  vec2 px = m * 420.0;

  float p = uP;
  if (uSweep > 0.0) p = clamp((uP * (1.0 + uSweep) - uv.x) / uSweep, 0.0, 1.0);
  float pLine = span(0.0, 0.26, p);
  float pWash = span(0.12, 0.56, p);
  float pDetail = span(0.38, 0.88, p);
  float pMetal = span(0.66, 1.0, p);
  if (uScroll > 0.5) {
    pLine = span(0.0, 0.14, p);
    pWash = span(0.05, 0.36, p);
    pDetail = span(0.2, 1.0, p);
  }

  // Raw grey linen.
  float grain = noise(px * vec2(0.04, 0.5)) * 0.5 + noise(px * vec2(0.5, 0.05) + 40.0) * 0.5;
  vec3 col = vec3(0.350, 0.332, 0.312) * (0.84 + grain * 0.32);

  float tWash = band(uv, 2.0);
  float tDetail = band(uv, 1.0);

  // 1. Chalk contours.
  float chalk = band(uv, 0.0) * laid(tWash, pLine, 0.05) * (0.45 + 0.55 * noise(px * 0.8));
  col = mix(col, vec3(0.90, 0.88, 0.83), chalk * 0.7);

  // 2. Broad strokes, each in one loaded colour.
  float aWash = laid(tWash, pWash, 0.012);
  float wetWash = aWash * (1.0 - smoothstep(0.0, 0.2, pWash - tWash));
  col = mix(col, texture2D(uWash, top).rgb, aWash * (0.92 + 0.08 * grain));

  // 3. Fine brush, with the metal still missing.
  vec3 art = texture2D(uArt, top, -0.6).rgb; // leans to the finer copy: crisper brushwork and lettering
  vec3 around = textureLod(uArt, top, 3.5).rgb;
  float metal = smoothstep(0.045, 0.16, luma(art) - luma(around));
  float aDetail = laid(tDetail, pDetail, 0.012);
  float wetDetail = aDetail * (1.0 - smoothstep(0.0, 0.12, pDetail - tDetail));
  col = mix(col, mix(art, min(art, around * 0.92), metal * (1.0 - uScroll)), aDetail);

  // Wet paint stands proud of the sheet and catches the lamp above.
  vec2 e = vec2(0.0035) / uSize;
  float up1 = band(uv + e, 1.0) - band(uv - e, 1.0);
  float up2 = band(uv + e, 2.0) - band(uv - e, 2.0);
  col *= 1.0 + clamp(up1 * 9.0, -1.0, 1.0) * wetDetail * 0.35 * (1.0 - uScroll)
             + clamp(up2 * 9.0, -1.0, 1.0) * wetWash * (1.0 - aDetail) * 0.45;

  // 4. Gold, silver and copper leaf, flake by flake.
  vec2 cell = floor(px / 2.5);
  float drift = noise(uv * vec2(5.0, 4.0) + 7.0) * 0.55 + hash(cell) * 0.45;
  float leaf = step(drift, pMetal * 1.02) * aDetail;
  col = mix(col, art, leaf);
  if (uScroll > 0.5) leaf = aDetail;
  float fresh = uScroll > 0.5 ? wetDetail : leaf * (1.0 - smoothstep(0.0, 0.16, pMetal - drift)) * step(pMetal, 0.999);
  vec2 g = uGleam - m;
  float near = exp(-dot(g, g) / 0.35);
  float glint = pow(hash(cell + floor(uGleam * 16.0)), 7.0);
  col += art * metal * leaf * (fresh * 0.7 + near * (0.18 + glint * 1.3));

  // The strip above: warm, strongest along the top edge.
  float reach = pow(uv.y, 0.8);
  float sides = 1.0 - 0.16 * smoothstep(0.25, 0.5, abs(uv.x - 0.5)) * (uSweep > 0.0 ? 0.0 : 1.0);
  float pool = (uScroll > 0.5 ? mix(0.84, 1.0, reach) : mix(0.6, 1.04, reach)) * sides;
  gl_FragColor = vec4(col * vec3(1.0, 0.94, 0.835) * vShade * mix(0.05, pool, uOn) + dither(), 1.0);
}`,
};

/** Protective glass: clear from the front, with the hall opposite faintly mirrored in it. */
export const glassShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vUv = uv;
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`,
  fragmentShader: /* glsl */ `
${noise}
uniform vec2 uBox;
uniform float uOn;
uniform float uFar;   // the opposite wall
uniform vec4 uDoor;   // paper doors there: z, half width, height
uniform vec3 uTree;   // the cherry tree in front of them
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vec3 ray = normalize(vPos - cameraPosition);
  float facing = abs(ray.x);
  float mirror = 0.045 + 0.955 * pow(1.0 - facing, 5.0);
  ray.x = -ray.x;
  vec3 hit = vPos + ray * ((uFar - vPos.x) / ray.x);
  vec2 d = vec2(abs(hit.z - uDoor.x) - uDoor.y, abs(hit.y - uDoor.z * 0.5) - uDoor.z * 0.5);
  float door = 1.0 - smoothstep(-0.35, 0.2, max(d.x, d.y));
  float grid = min(abs(fract(hit.z / 0.3) - 0.5), abs(fract(hit.y / 0.3) - 0.5));
  vec3 seen = vec3(0.95, 0.68, 0.40) * door * (0.62 + 0.38 * smoothstep(0.02, 0.12, grid));
  vec3 crown = vPos + ray * ((uTree.x - vPos.x) / ray.x) - uTree;
  float bloom = smoothstep(1.25, 0.5, length(crown * vec3(0.0, 1.35, 1.0)) + 0.3 * noise(crown.zy * 7.0));
  seen = mix(seen, vec3(0.95, 0.56, 0.66) * 0.8, bloom);

  // A long soft sheen that slides as the visitor passes.
  float slide = (vUv.x - 0.5) + (vUv.y - 0.5) * 0.45 + ray.z * 2.4;
  float sheen = smoothstep(0.17, 0.0, abs(slide - 0.24)) * 0.5 + smoothstep(0.035, 0.0, abs(slide - 0.47)) * 0.35;

  vec2 e = min(vUv, 1.0 - vUv) * uBox;
  float rim = exp(-min(e.x, e.y) * 60.0);
  vec3 c = seen * min(mirror * 1.5, 1.0) + vec3(1.0, 0.86, 0.68) * sheen * 0.075 + vec3(0.42, 0.62, 0.54) * rim * 0.34;
  gl_FragColor = vec4(c * uOn + dither(), clamp(mirror * 0.8, 0.0, 0.8));
}`,
};

/** Brings the smaller walking picture to the screen, with its edges firmed up. */
export const walkShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D uView;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uView, vUv).rgb;
  vec2 o = uTexel * 0.75;
  vec3 a = texture2D(uView, vUv + o).rgb, b = texture2D(uView, vUv - o).rgb;
  vec3 d = texture2D(uView, vUv + vec2(o.x, -o.y)).rgb, e = texture2D(uView, vUv + vec2(-o.x, o.y)).rgb;
  vec3 firm = c + (c - (a + b + d + e) * 0.25) * 0.45;
  gl_FragColor = vec4(clamp(firm, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e)))), 1.0);
}`,
};
