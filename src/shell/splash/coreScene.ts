// The Hexcore emblem in real 3D, for the opening. The same shapes as the rendered
// mark (scripts/logo/emblem.html, where 100 of these units are 1 and the glass, -20 here, is 0):
// the frame's corner is 184 from the middle, x right, y up, z towards the viewer. Everything moves as a function of the time
// given to `render`, so any moment can be drawn on its own.
//
// Runs in a worker (core.worker.ts): no DOM here.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CELL, makeCells, openness, spreadAt } from "./cells";
import { CENTRE_Y, CORNER, CORNER_PX, LOCK, OPEN, OPENED, SPREAD } from "./timing";

/* ---- Time ---- */

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-9 * x));
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
/** Fast in, a hair past its place, then back: a part that clicks in. */
const snap = (x: number) => 1 + 1.9 * (x - 1) ** 3 + 0.9 * (x - 1) ** 2;

/** The same "random" numbers at every start. */
function dice(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---- Shapes ---- */

const corner = (r: number, k: number, z: number) => new THREE.Vector3(r * Math.sin((Math.PI / 3) * k), r * Math.cos((Math.PI / 3) * k), z);

function flat(triangles: THREE.Vector3[]) {
  const g = new THREE.BufferGeometry().setFromPoints(triangles);
  g.computeVertexNormals();
  return g;
}

/** One side of the frame: the mark's bevels run along it, mitred at the hexagon's corners. */
function frameSide(k: number) {
  const profile: [number, number][] = [
    [CORNER, -22],
    [CORNER, -5],
    [163.5, 11],
    [160.5, 11],
    [158.4, 8],
    [157.4, 4.5],
    [156, 5],
    [143, -12],
    [143, -22],
  ];
  const t: THREE.Vector3[] = [];
  profile.forEach(([r, z], i) => {
    const [r2, z2] = profile[(i + 1) % profile.length]!;
    const a = corner(r, k, z);
    const b = corner(r, k + 1, z);
    const c = corner(r2, k + 1, z2);
    const d = corner(r2, k, z2);
    t.push(a, c, b, a, d, c);
  });
  // The two cut ends, seen while the side is still flying.
  for (const at of [k, k + 1]) {
    const p = profile.map(([r, z]) => corner(r, at, z));
    for (let i = 1; i < p.length - 1; i++) t.push(p[0]!, ...(at === k ? [p[i + 1]!, p[i]!] : [p[i]!, p[i + 1]!]));
  }
  return flat(t);
}

/**
 * The letter's outline, its upper right quarter: the bar's top, the stem's inner side, the serif,
 * the stem's outer side. Its carved edges are not cut into the shape: the gold's shader works them
 * out from the distance to this outline, as the render does, so they meet as cleanly.
 */
const LETTER: [number, number][] = [
  [0, 12.3],
  [37.2, 12.3],
  [37.2, 79.4],
  [24.5, 105.2],
  [93.5, 65.8],
  [75.8, 54.8],
  [75.8, 0],
];

/** One half of the H: a stem with its serifs and half of the bar, up to under the core's ring. */
function letterHalf(side: number) {
  const upper: [number, number][] = [[20, 12.3], ...LETTER.slice(1, -1)];
  const outline = [...upper, ...upper.map(([x, y]): [number, number] => [x, -y]).reverse()];
  return new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x * side, y))), { depth: 23, bevelEnabled: false });
}

/** The core's radius, and the gold ring that holds it. */
const CORE = 26.9;

/** The ring round the core, with six claws towards the hexagon's corners. */
function setting() {
  const t: THREE.Vector3[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => t.push(a, b, c, a, c, d);
  const spot = (a: number, r: number, z: number) => new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
  const profile: [number, number][] = [
    [CORE - 0.4, -18],
    [CORE - 0.4, 3.8],
    [CORE + 3.3, 6.5],
    [CORE + 6.2, 4.2],
    [CORE + 6.2, -18],
  ];
  const STEPS = 96;
  for (let i = 0; i < STEPS; i++) {
    const a = (i / STEPS) * Math.PI * 2;
    const b = ((i + 1) / STEPS) * Math.PI * 2;
    for (let j = 0; j < profile.length - 1; j++) {
      const [r, z] = profile[j]!;
      const [r2, z2] = profile[j + 1]!;
      quad(spot(a, r, z), spot(a, r2, z2), spot(b, r2, z2), spot(b, r, z));
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * (k + 0.5);
    const put = (r: number, off: number, z: number) => new THREE.Vector3(r * Math.cos(a) - off * Math.sin(a), r * Math.sin(a) + off * Math.cos(a), z);
    // Narrow over the stone, wide and low outside the ring.
    const [r, w, z, r2, w2, z2] = [CORE - 5.5, 1.6, 13.5, CORE + 7.5, 3, 4.5];
    const inner = [put(r, -w, z), put(r, w, z)] as const;
    const outer = [put(r2, -w2, z2), put(r2, w2, z2)] as const;
    const down = (v: THREE.Vector3) => v.clone().setZ(-6);
    quad(inner[0], outer[0], outer[1], inner[1]);
    quad(outer[0], inner[0], down(inner[0]), down(outer[0]));
    quad(inner[1], outer[1], down(outer[1]), down(inner[1]));
    quad(outer[1], outer[0], down(outer[0]), down(outer[1]));
    quad(inner[0], inner[1], down(inner[1]), down(inner[0]));
  }
  return flat(t);
}

/** The ways the stone's front facets face, as in the render. */
const FACETS = [
  [0.0498, 0.0598, 0.997],
  [0.4653, 0.143, 0.8735],
  [0.0319, 0.4741, 0.8799],
  [-0.3651, 0.327, 0.8717],
  [-0.4705, -0.0995, 0.8768],
  [-0.0851, -0.5079, 0.8572],
  [0.2938, -0.3476, 0.8904],
  [0.8266, -0.0179, 0.5625],
  [0.5245, 0.5523, 0.648],
  [-0.0025, 0.8388, 0.5444],
  [-0.4765, 0.6565, 0.5848],
  [-0.7117, 0.2644, 0.6508],
  [-0.6953, -0.3149, 0.6461],
  [-0.3893, -0.6753, 0.6264],
  [0.1109, -0.7908, 0.6019],
  [0.6644, -0.4963, 0.5587],
  [0.9392, 0.2793, 0.1998],
  [0.6421, 0.7409, 0.1968],
  [0.1453, 0.9575, 0.2492],
  [-0.4906, 0.8582, 0.1508],
  [-0.8572, 0.4784, 0.1905],
  [-0.9662, 0.0326, 0.2558],
  [-0.8277, -0.4879, 0.2773],
  [-0.3605, -0.9033, 0.2326],
  [0.199, -0.9515, 0.2345],
  [0.7052, -0.688, 0.1713],
  [0.8982, -0.3555, 0.2585],
].map(([x, y, z]) => new THREE.Vector3(x, y, z));

/** The stone: a ball cut by those facets, front and back. `seam` is how far each point is from its facet's edge. */
function crystal() {
  const roll = dice(7);
  const cuts = [...FACETS, ...FACETS.map((n) => new THREE.Vector3(-n.x, n.y, -n.z))].map((n) => new THREE.Plane(n, -CORE));
  // Every corner is where three facets meet and no other cuts it off.
  const corners = cuts.map(() => [] as THREE.Vector3[]);
  const across = new THREE.Vector3();
  for (let a = 0; a < cuts.length; a++)
    for (let b = a + 1; b < cuts.length; b++)
      for (let c = b + 1; c < cuts.length; c++) {
        const [p, q, r] = [cuts[a]!.normal, cuts[b]!.normal, cuts[c]!.normal];
        const volume = p.dot(across.crossVectors(q, r));
        if (Math.abs(volume) < 1e-4) continue;
        const v = new THREE.Vector3().crossVectors(q, r).add(new THREE.Vector3().crossVectors(r, p)).add(new THREE.Vector3().crossVectors(p, q)).multiplyScalar(CORE / volume);
        if (cuts.every((cut) => cut.distanceToPoint(v) < 0.001)) for (const i of [a, b, c]) corners[i]!.push(v);
      }
  const points: THREE.Vector3[] = [];
  const seam: number[] = [];
  const shade: number[] = [];
  cuts.forEach(({ normal }, i) => {
    const ring = corners[i]!;
    const s = roll();
    if (ring.length < 3) return;
    const middle = ring.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(ring.length);
    const right = ring[0]!.clone().sub(middle).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right);
    const angle = (v: THREE.Vector3) => Math.atan2(v.clone().sub(middle).dot(up), v.clone().sub(middle).dot(right));
    ring.sort((v, w) => angle(v) - angle(w));
    ring.forEach((v, k) => {
      const w = ring[(k + 1) % ring.length]!;
      if (v.distanceTo(w) < 0.01) return;
      points.push(middle, v, w);
      seam.push(new THREE.Line3(v, w).closestPointToPoint(middle, false, across).distanceTo(middle), 0, 0);
      shade.push(s, s, s);
    });
  });
  const g = flat(points);
  g.setAttribute("seam", new THREE.Float32BufferAttribute(seam, 1));
  g.setAttribute("shade", new THREE.Float32BufferAttribute(shade, 1));
  return g;
}

/* ---- Materials ---- */

const NOISE = `
float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float smoke(vec3 p){ return noise3(p) * 0.55 + noise3(p * 2.1 + 7.3) * 0.28 + noise3(p * 4.3 + 1.7) * 0.17; }
float hexa(vec2 p){ p = abs(p); return max(p.x * 1.1547, p.x * 0.57735 + p.y); }
`;

const PLANE_VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

/** Light drawn on a plane, added to what is behind it. */
function lightMaterial(fragment: string, uniforms: Record<string, THREE.IUniform>, vertex = PLANE_VERTEX) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Adds light and leaves the coverage alone (the last pass works out what is see-through).
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
}

/** A facet that catches a lamp head-on would bloom into a white blot: its light has a limit. */
const capped = (most: number) =>
  `{ float peak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); gl_FragColor.rgb *= min(1.0, ${most.toFixed(2)} / max(peak, 0.001)); }`;

/** The height of the letter's face: carved down towards its outline. */
const CARVED = `
float carved(vec2 p){
  p = abs(p);
  vec2 v[${LETTER.length}];
  ${LETTER.map(([x, y], i) => `v[${i}] = vec2(${x.toFixed(2)}, ${y.toFixed(2)});`).join(" ")}
  float d = 1e3;
  for (int i = 0; i < ${LETTER.length - 1}; i++) {
    vec2 a = p - v[i], b = v[i + 1] - v[i];
    d = min(d, length(a - b * clamp(dot(a, b) / dot(b, b), 0.0, 1.0)));
  }
  return min(d * 0.8, 8.8) + 1.2 * smoothstep(11.0, 16.0, d);
}
`;

/** Worn, brushed gold; `sweep` is a band of light that runs across it once. */
function goldMaterial(sweep: THREE.IUniform, hot: THREE.IUniform) {
  const gold = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.7, 0.39), metalness: 1, roughness: 0.2, flatShading: true });
  gold.onBeforeCompile = (s) => {
    s.uniforms.uSweep = sweep;
    s.uniforms.uHot = hot;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 mark; varying vec3 vMark; varying vec3 vAt; varying vec3 vOwn;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvOwn = position; vMark = mark; vAt = (modelMatrix * vec4(position, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vMark; varying vec3 vAt; varying vec3 vOwn; uniform mat3 normalMatrix; uniform float uSweep; uniform float uHot;\n${NOISE}\n${CARVED}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float wear = smoke(vOwn * 0.045);
        float grain = noise3(vOwn * vec3(0.35, 1.9, 0.9));
        diffuseColor.rgb *= 0.86 + 0.22 * wear;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness + (wear - 0.5) * 0.18 + (grain - 0.5) * 0.10, 0.12, 0.7);")
      .replace(
        "#include <normal_fragment_maps>",
        `if (vMark.z > 0.5) {
          vec2 e = vec2(0.35, 0.0);
          vec2 slope = vec2(carved(vMark.xy + e.xy) - carved(vMark.xy - e.xy), carved(vMark.xy + e.yx) - carved(vMark.xy - e.yx)) / 0.7;
          normal = normalize(normalMatrix * vec3(-slope, 1.0));
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `float band = (vAt.x - vAt.y * 0.7) / 300.0 - uSweep;
        totalEmissiveRadiance += vec3(1.0, 0.82, 0.5) * exp(-band * band * 90.0) * (0.55 + grain * 0.7);
        // The frame's inner slope stands in the gold's own reflected light.
        float inner = (1.0 - step(0.5, vMark.z)) * smoothstep(158.0, 155.0, hexa(vMark.xy)) * smoothstep(140.0, 143.0, hexa(vMark.xy));
        totalEmissiveRadiance += vec3(0.30, 0.135, 0.03) * inner * (0.1 + wear * 1.1);
        // The blue of the crystal catches the near edges when everything locks.
        totalEmissiveRadiance += vec3(0.1, 0.55, 1.2) * uHot * exp(-length(vAt) / 70.0);`,
      )
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${capped(1.35)}`);
  };
  return gold;
}

/** A crystal with depth: its surface reflects, and inside it light drifts like smoke in glass. */
function gemMaterial(light: THREE.IUniform, time: THREE.IUniform) {
  const gem = new THREE.MeshStandardMaterial({ color: "#06245c", metalness: 0.35, roughness: 0.08, flatShading: true, envMapIntensity: 1.5 });
  gem.onBeforeCompile = (s) => {
    s.uniforms.uLight = light;
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float seam; attribute float shade;
        varying float vSeam; varying float vShade; varying vec3 vOwn; varying vec3 vEye;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSeam = seam; vShade = shade; vOwn = position;
        // The way from the eye to this point, in the crystal's own space.
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        vEye = transpose(mat3(modelViewMatrix)) * seen.xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vSeam; varying float vShade; varying vec3 vOwn; varying vec3 vEye;
        uniform float uLight; uniform float uTime;
        ${NOISE}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `float crack = 1.0 - smoothstep(0.35, 0.75 + fwidth(vSeam), vSeam);
        float spill = exp(-vSeam * 0.55);
        // Strongest in the middle of what faces the viewer, as the light comes from inside.
        crack *= smoothstep(27.4, 9.4, length(vOwn.xy)) * 0.85 + 0.15;

        // The view bends at each facet, then is followed through the stone.
        vec3 face = normalize(cross(dFdx(vOwn), dFdy(vOwn)));
        vec3 into = normalize(vEye);
        if (dot(face, into) > 0.0) face = -face;
        vec3 bent = refract(into, face, 0.62);
        float inside = 0.0;
        float white = 0.0;
        for (int i = 1; i <= 9; i++) {
          vec3 q = (vOwn + bent * float(i) * 5.2) * 1.75;
          float d = length(q);
          float body = smoothstep(50.0, 12.0, d);
          float veil = smoke(q * 0.062 + vec3(0.0, uTime * 0.35, uTime * 0.2));
          inside += body * smoothstep(0.42, 0.78, veil) * 0.22;
          white += smoothstep(20.0, 2.0, d) * 0.16;
        }
        float pulse = 0.92 + 0.08 * sin(uTime * 6.0 + vShade * 12.0);
        float away = 1.0 - clamp(-dot(face, into), 0.0, 1.0);
        totalEmissiveRadiance += uLight * pulse * (
          vec3(0.42, 1.15, 1.60) * crack * 0.9 +
          vec3(0.04, 0.34, 0.85) * spill * 0.14 +
          vec3(0.05, 0.45, 1.15) * inside * 0.8 +
          vec3(0.30, 1.00, 1.50) * white * 0.1 +
          vec3(0.01, 0.07, 0.24) * (0.4 + vShade) +
          vec3(0.10, 0.50, 1.00) * pow(away, 3.0) * 0.7);`,
      )
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${capped(2.3)}`);
  };
  return gem;
}

/**
 * What the gold and the crystal reflect: a dark studio with a few bright softboxes, the ones the
 * rendered mark was lit with, so the emblem looks the same when that takes its place.
 */
function studio() {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.042, 0.037, 0.034);
  const box = (colour: [number, number, number], light: number, w: number, h: number, at: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...colour).multiplyScalar(light), side: THREE.DoubleSide }));
    m.position.set(...at).setLength(10);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  box([1, 0.93, 0.82], 1.9, 11, 8.4, [-0.75, 0.95, 0.75]); // the key, upper left
  box([1, 0.95, 0.88], 1.5, 18, 3.2, [0.25, 1.2, 0.9]);
  box([0.92, 0.86, 0.84], 1.15, 5.2, 18, [1.3, -0.05, 0.75]);
  box([1, 0.66, 0.36], 1.0, 12, 4.4, [-0.6, -1.1, 0.6]);
  box([1, 0.9, 0.74], 0.75, 9, 9, [-0.22, 0.3, 1]); // a soft one by the camera
  box([1, 0.9, 0.74], 0.45, 4.5, 4.5, [-0.21, 0.29, 0.95]);
  return room;
}

/** What of three's generator is used here besides its public face: where it draws, with which material. */
type Reflections = THREE.PMREMGenerator & { _renderCube?: (target: THREE.WebGLRenderTarget, lod: number, material: THREE.Material) => void };

/**
 * The studio as reflections. Its shaders take the graphics card over 0.1 s to compile, and waiting for them holds
 * up everything drawn in the client's window, its loading screen too (traced). So it is gone through once
 * without drawing, to learn the shaders; they are compiled meanwhile, and only then is it drawn.
 */
async function reflections(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const room = studio();
  const made = new THREE.PMREMGenerator(renderer) as Reflections;
  if (typeof made._renderCube === "function") {
    const camera = new THREE.PerspectiveCamera();
    const later: { target: THREE.WebGLRenderTarget; material: THREE.Material }[] = [];
    made._renderCube = (target, _, material) => {
      if (!later.some((x) => x.material === material)) later.push({ target, material });
    };
    const compile = async (target: THREE.WebGLRenderTarget, what: THREE.Object3D) => {
      renderer.setRenderTarget(target);
      const compiled = renderer.compileAsync(what, camera);
      renderer.setRenderTarget(null);
      await compiled;
    };
    const unused = made.fromScene(room, 0.02);
    const box = new THREE.BoxGeometry();
    await Promise.all(later.map(({ target, material }) => compile(target, new THREE.Mesh(box, material))));
    unused.dispose();
    box.dispose();
    // The generator's own again.
    delete made._renderCube;
  }
  return made.fromScene(room, 0.02).texture;
}

export interface CoreScene {
  resize(width: number, height: number, ratio: number): void;
  /** Where the pointer is, -1 to 1 from the window's middle. */
  point(x: number, y: number): void;
  /**
   * Draws the moment `t` (seconds): at OPEN the emblem flies apart and the cells spread from it.
   * `gone` (0 to 1) puts it out.
   */
  render(t: number, gone?: number): void;
  /** Settles once the graphics card has everything. */
  ready(): Promise<unknown>;
}

export function createCoreScene(canvas: OffscreenCanvas | HTMLCanvasElement): CoreScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: "high-performance",
    // Without a graphics card it would crawl: the plain opening is better there.
    failIfMajorPerformanceCaveat: true,
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 6000);
  scene.environmentIntensity = 1;

  const key = new THREE.DirectionalLight("#fff0d2", 0.35);
  key.position.set(-420, 560, 620);
  const rim = new THREE.DirectionalLight("#4aa8ff", 0.5);
  rim.position.set(560, -300, 160);
  const heart = new THREE.PointLight("#3fb4ff", 0, 420, 1.2);
  heart.position.set(0, 0, 40);
  scene.add(key, rim);

  const core = new THREE.Group();
  core.add(heart);
  scene.add(core);

  const uTime = { value: 0 };
  const uSweep = { value: -2 };
  const uHot = { value: 0 };
  const gold = goldMaterial(uSweep, uHot);

  /* Parts that fly in. Each turns round its own middle on the way. */
  type Part = { home: THREE.Group; rest: THREE.Vector3; from: THREE.Vector3; spin: THREE.Vector3; /** How far out it hangs before the parts shut. */ held: THREE.Vector3; start: number; end: number };
  const parts: Part[] = [];
  const roll = dice(21);
  function addPart(geometry: THREE.BufferGeometry, z: number, from: THREE.Vector3, spin: THREE.Vector3, start: number, end: number, carved = false) {
    geometry.translate(0, 0, z);
    // Where each point is on the mark; z says whether the letter's carving shows there (its face).
    const at = geometry.getAttribute("position");
    const face = geometry.getAttribute("normal");
    geometry.setAttribute("mark", new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), carved && face.getZ(i) > 0.9 ? 1 : 0]).flat(), 3));
    geometry.computeBoundingBox();
    const rest = geometry.boundingBox!.getCenter(new THREE.Vector3());
    // A part round the middle stays exactly there.
    if (Math.hypot(rest.x, rest.y) < 0.01) rest.setX(0).setY(0);
    geometry.translate(-rest.x, -rest.y, -rest.z);
    const home = new THREE.Group();
    home.add(new THREE.Mesh(geometry, gold));
    core.add(home);
    const held = new THREE.Vector3(rest.x * 0.42, rest.y * 0.42, (parts.length % 2 ? 1 : -1) * 34);
    parts.push({ home, rest, from, spin, held, start, end });
  }
  for (let k = 0; k < 6; k++) {
    const out = (Math.PI / 3) * (k + 0.5);
    const start = 0.26 + [0, 3, 1, 4, 2, 5][k]! * 0.065;
    addPart(
      frameSide(k),
      0,
      new THREE.Vector3(Math.sin(out) * 560, Math.cos(out) * 420, k % 2 ? 640 : -900),
      new THREE.Vector3(2.4 + roll() * 2, roll() * 3 - 1.5, (k % 2 ? 1 : -1) * (1.6 + roll())),
      start,
      start + 0.7,
    );
  }
  for (const side of [-1, 1]) {
    addPart(letterHalf(side), -20, new THREE.Vector3(side * 420, side * -260, 560), new THREE.Vector3(side * 2.2, side * 3.2, 0), 0.5, LOCK - 0.2, true);
  }
  addPart(setting(), 0, new THREE.Vector3(0, 0, 700), new THREE.Vector3(1.2, -2.6, 2), 0.62, LOCK - 0.16);
  /** Those the lightning jumps to: not the ring, which is round the core itself. */
  const struck = parts.slice(0, -1);

  /* The glass behind the H. */
  const uGlass = { value: 0 };
  const glass = new THREE.Mesh(
    flat(Array.from({ length: 6 }, (_, k) => [new THREE.Vector3(), corner(146, k + 1, 0), corner(146, k, 0)]).flat()),
    new THREE.ShaderMaterial({
      uniforms: { uOn: uGlass, uTime },
      transparent: true,
      vertexShader: "varying vec3 vAt; void main(){ vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 vAt; uniform float uOn; uniform float uTime;
        ${NOISE}
        void main(){
          float r = length(vAt.xy);
          float h = hexa(vAt.xy);
          float veil = smoke(vec3(vAt.xy * 0.022, uTime * 0.25));
          vec3 c = vec3(0.004, 0.010, 0.024) * (0.5 + veil) + vec3(0.012, 0.13, 0.40) * exp(-r * r / 1500.0);
          c += vec3(0.03, 0.20, 0.48) * smoothstep(2.0, 0.3, abs(h - 128.2)) * 0.6;
          float front = uOn * 172.0;
          c += vec3(0.25, 0.8, 1.6) * smoothstep(24.0, 0.0, abs(h - front)) * (1.0 - uOn);
          gl_FragColor = vec4(c, 0.96 * smoothstep(front, front - 14.0, h));
        }`,
    }),
  );
  glass.position.z = -20;
  glass.renderOrder = -1;
  core.add(glass);

  const uLight = { value: 0 };
  const gem = new THREE.Mesh(crystal(), gemMaterial(uLight, uTime));
  gem.position.z = -10;
  core.add(gem);

  /* The light that runs from the crystal to the frame when everything locks, and dies away. */
  const uRun = { value: 0 };
  const uRunLeft = { value: 1 };
  for (const side of [-1, 1]) {
    const plane = new THREE.PlaneGeometry(1, 40);
    plane.translate(0.5, 0, 0);
    const beam = new THREE.Mesh(
      plane,
      lightMaterial(
        `varying vec2 vUv; uniform float uOn; uniform float uLeft; uniform float uTime;
        ${NOISE}
        void main(){
          float y = abs(vUv.y - 0.5) * 40.0;
          float on = smoothstep(uOn * 1.1, uOn * 1.1 - 0.08, vUv.x) * smoothstep(1.0, 0.97, vUv.x) * smoothstep(0.0, 0.08, vUv.x);
          float flow = 0.7 + 0.6 * noise3(vec3(vUv.x * 9.0 - uTime * 5.0, y * 0.25, uTime));
          vec3 c = vec3(0.75, 1.5, 1.9) * smoothstep(2.6, 0.9, y) * 0.8 + vec3(0.04, 0.34, 0.9) * exp(-y * 0.36) * 0.5;
          gl_FragColor = vec4(c * on * flow * uLeft, 1.0);
        }`,
        { uOn: uRun, uLeft: uRunLeft, uTime },
      ),
    );
    beam.scale.x = 100 * side;
    beam.position.set(24 * side, 0, 22);
    core.add(beam);
  }

  /* Glow round the crystal, with its star and the lens's streak. */
  const uGlow = { uOn: { value: 0 }, uFlash: { value: 0 }, uTime };
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 1500),
    lightMaterial(
      `varying vec2 vUv; uniform float uOn; uniform float uFlash; uniform float uTime;
      ${NOISE}
      void main(){
        vec2 p = (vUv - 0.5) * vec2(2200.0, 1500.0);
        float r = length(p);
        vec2 d = p / max(r, 0.001);
        // Uneven rays that slowly turn, as light does through a broken stone.
        float rays = pow(noise3(vec3(d * 4.5, uTime * 0.35)), 4.0) * 3.0 + pow(noise3(vec3(d * 11.0, uTime * 0.6 + 9.0)), 6.0) * 4.0;
        float veil = 0.5 + smoke(vec3(p * 0.006, uTime * 0.3));
        vec3 c = vec3(0.02, 0.17, 0.50) * exp(-r / 125.0) * 0.3 * uOn * veil;
        c += vec3(0.14, 0.50, 0.95) * rays * exp(-r / (42.0 + 190.0 * uFlash)) * (0.45 * uOn + uFlash * 0.9);
        c += vec3(0.50, 1.00, 1.40) * exp(-r / 62.0) * uFlash * 0.9;
        c += vec3(0.25, 0.60, 1.10) * exp(-abs(p.y) / 2.6) * exp(-abs(p.x) / 330.0) * uFlash * 2.2;
        gl_FragColor = vec4(c, 1.0);
      }`,
      uGlow,
    ),
  );
  glow.position.z = -60;
  glow.renderOrder = -2;
  scene.add(glow);
  // A little of it in front as well: the lens's own glare.
  const flare = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 900),
    lightMaterial(
      `varying vec2 vUv; uniform float uOn; uniform float uFlash; uniform float uTime;
      ${NOISE}
      void main(){
        vec2 p = (vUv - 0.5) * vec2(1600.0, 900.0);
        float r = length(p);
        vec2 d = p / max(r, 0.001);
        float rays = pow(noise3(vec3(d * 7.0, uTime * 0.5 + 4.0)), 5.0) * 4.0;
        vec3 c = vec3(0.10, 0.42, 0.90) * exp(-r / 26.0) * 0.1 * uOn;
        c += vec3(0.35, 0.80, 1.20) * (exp(-r / 48.0) * 0.8 + rays * exp(-r / 90.0) * 0.7) * uFlash;
        c += vec3(0.25, 0.60, 1.10) * exp(-abs(p.y) / 2.2) * exp(-abs(p.x) / 260.0) * uFlash * 1.6;
        gl_FragColor = vec4(c, 1.0);
      }`,
      uGlow,
    ),
  );
  flare.position.z = 70;
  scene.add(flare);

  /* The wave when everything locks. */
  const uWave = { uAt: { value: 0 }, uOn: { value: 0 } };
  const wave = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 3600),
    lightMaterial(
      `varying vec2 vUv; uniform float uAt; uniform float uOn;
      ${NOISE}
      void main(){
        vec2 p = (vUv - 0.5) * 3600.0;
        float r = length(p);
        // Leaves as a hexagon and rounds off on its way.
        float torn = (noise3(vec3(p / max(r, 1.0) * 5.0, uAt * 0.004)) - 0.5) * uAt * 0.05;
        float d = mix(hexa(p), r, smoothstep(200.0, 1100.0, uAt)) - uAt + torn;
        float line = exp(-d * d / 60.0);
        float tail = exp(d / 130.0) * step(d, 0.0) * (0.35 + noise3(vec3(p * 0.012, 3.0)));
        gl_FragColor = vec4((vec3(0.55, 1.1, 1.45) * line + vec3(0.03, 0.2, 0.5) * tail * 0.55) * uOn, 1.0);
      }`,
      uWave,
    ),
  );
  wave.position.z = -30;
  scene.add(wave);

  /* Two rings that turn behind, one of them toothed. */
  const rings = [
    `float tooth = smoothstep(0.35, 0.5, abs(fract(a / 6.28318 * 24.0) - 0.5) * 2.0 - 0.15);
     float edge = 292.0 + 15.0 * tooth;
     float l = smoothstep(1.8, 0.5, abs(r - edge)) + 0.10 * smoothstep(edge + 1.0, edge, r) * smoothstep(262.0, 292.0, r) + 0.6 * smoothstep(1.6, 0.4, abs(r - 262.0));
     vec3 tint = vec3(0.05, 0.28, 0.62);`,
    `float l = smoothstep(2.4, 0.6, abs(r - 352.0)) * step(0.3, fract(a / 6.28318 * 9.0)) + 0.35 * smoothstep(1.4, 0.3, abs(r - 366.0));
     l += smoothstep(6.0, 4.0, length(vec2(r - 366.0, (fract(a / 6.28318 * 3.0) - 0.5) * 766.0)));
     vec3 tint = vec3(0.42, 0.30, 0.13);`,
  ].map((shape, n) => {
    const u = { uOn: { value: 0 }, uTurn: { value: 0 } };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1000, 1000),
      lightMaterial(
        `varying vec2 vUv; uniform float uOn; uniform float uTurn;
        void main(){
          vec2 p = (vUv - 0.5) * 1000.0;
          float r = length(p);
          float a = atan(p.y, p.x) + uTurn + 3.14159;
          a = mod(a, 6.28318);
          ${shape}
          float light = 0.5 + 0.5 * cos(atan(p.y, p.x) * 2.0 - 2.2);
          gl_FragColor = vec4(tint * l * (0.25 + light) * uOn, 1.0);
        }`,
        u,
      ),
    );
    mesh.position.z = n ? -230 : -170;
    scene.add(mesh);
    return { u, mesh };
  });

  /* Energy: arcs that jump from the crystal to the parts. */
  const ARCS = 8;
  const STEPS = 22;
  const arcAt = new THREE.BufferAttribute(new Float32Array(ARCS * STEPS * 18), 3).setUsage(THREE.DynamicDrawUsage);
  const arcSide = new Float32Array(ARCS * STEPS * 6);
  for (let i = 0; i < ARCS * STEPS; i++) arcSide.set([-1, 1, 1, -1, 1, -1], i * 6);
  const arcGeometry = new THREE.BufferGeometry();
  arcGeometry.setAttribute("position", arcAt);
  arcGeometry.setAttribute("side", new THREE.BufferAttribute(arcSide, 1));
  const uArc = { value: 0 };
  const arcs = new THREE.Mesh(
    arcGeometry,
    lightMaterial(
      `varying float vSide; uniform float uOn;
      void main(){
        float d = min(abs(vSide), 1.0);
        gl_FragColor = vec4((vec3(1.2, 1.8, 2.1) * smoothstep(0.26, 0.08, d) + vec3(0.05, 0.4, 1.1) * pow(1.0 - d, 2.5) * 0.8) * uOn, 1.0);
      }`,
      { uOn: uArc },
      "attribute float side; varying float vSide; void main(){ vSide = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    ),
  );
  arcs.frustumCulled = false;
  core.add(arcs);

  function drawArcs(t: number) {
    // A new shape 24 times a second: lightning flickers, it doesn't slide.
    const beat = Math.floor(t * 24);
    const chance = dice(beat * 97 + 5);
    for (let i = 0; i < 4; i++) chance();
    let o = 0;
    for (let a = 0; a < ARCS; a++) {
      const goal = struck[(a * 3 + Math.floor(beat / 3)) % struck.length]!.home.position;
      const reach = goal.length() || 1;
      const width = chance() < 0.75 && reach < 700 ? 5 + chance() * 4 : 0;
      const dir = goal.clone().divideScalar(reach);
      const across = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
      const bend = (chance() - 0.5) * reach * 0.6;
      let drift = 0;
      let last: THREE.Vector3 | null = null;
      for (let i = 0; i <= STEPS; i++) {
        const f = i / STEPS;
        const held = Math.sin(f * Math.PI);
        drift += (chance() - 0.5) * reach * 0.1;
        const p = dir.clone().multiplyScalar(40 + (reach - 40) * f);
        p.addScaledVector(across, held * (bend + drift) + (i % STEPS ? (chance() - 0.5) * reach * 0.04 : 0));
        p.z += 14 + 18 * held;
        if (last) {
          const n = new THREE.Vector3(last.y - p.y, p.x - last.x, 0).normalize().multiplyScalar(width * (1 - f * 0.5));
          for (const [base, s] of [[last, -1], [last, 1], [p, 1], [last, -1], [p, 1], [p, -1]] as const) arcAt.setXYZ(o++, base.x + n.x * s, base.y + n.y * s, base.z);
        }
        last = p;
      }
    }
    arcAt.needsUpdate = true;
  }

  /* Sparks: drawn in while it forms, thrown out when it locks. */
  const SPARKS = 320;
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  sparkGeometry.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: SPARKS * 4 }, roll), 4));
  const uScale = { value: 1 };
  const uLeft = { value: 1 };
  const sparks = new THREE.Points(
    sparkGeometry,
    lightMaterial(
      `varying float vOn; varying float vGold;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(mix(vec3(0.3, 0.95, 1.6), vec3(1.5, 0.85, 0.3), vGold) * pow(max(1.0 - d, 0.0), 2.0) * 1.6 * vOn, 1.0);
      }`,
      { uTime, uScale, uLeft },
      `attribute vec4 seed; uniform float uTime; uniform float uLeft; uniform float uScale; varying float vOn; varying float vGold;
      void main(){
        float a = seed.x * 6.28318;
        float tilt = (seed.y - 0.5) * 1.6;
        float life = fract(seed.z + uTime * (0.45 + seed.w * 0.5));
        float before = step(uTime, ${LOCK.toFixed(3)});
        float gone = max(uTime - ${LOCK.toFixed(3)}, 0.0);
        float r = mix(60.0 + (160.0 + 900.0 * seed.w) * (1.0 - exp(-gone * 2.4)), mix(520.0, 36.0, life * life), before);
        float turn = a + mix(gone * 0.4, life * 2.6, before);
        vec3 p = vec3(cos(turn) * cos(tilt), sin(turn) * cos(tilt), sin(tilt)) * r;
        p.y -= gone * gone * 26.0;
        vOn = mix(exp(-gone * (1.4 + seed.z * 2.0)) * 1.5, smoothstep(0.0, 0.25, life) * smoothstep(0.0, 0.35, uTime), before);
        vOn *= uLeft;
        vGold = step(0.62, seed.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.5 + 8.0 * seed.w * seed.w * seed.w) * uScale * (1200.0 / gl_Position.w);
      }`,
    ),
  );
  sparks.frustumCulled = false;
  scene.add(sparks);

  /* The rims of the cells that turn the client into Hexcore. */
  const PER_PX = CORNER / CORNER_PX;
  const rims = new THREE.Mesh(
    new THREE.InstancedBufferGeometry(),
    lightMaterial(
      `varying vec2 vAt; varying float vOpen; varying float vLight; varying float vGold;
      ${NOISE}
      void main(){
        // 1 is the cell's own edge.
        float d = hexa(vAt) - vOpen;
        vec3 tint = mix(vec3(0.30, 0.95, 1.55), vec3(1.55, 0.98, 0.40), vGold);
        float line = exp(-d * d / 0.0007);
        float glow = exp(-abs(d) / 0.07) * 0.28;
        float inside = step(d, 0.0) * exp(d / 0.35) * 0.16;
        gl_FragColor = vec4(tint * (line * 1.15 + glow + inside) * vLight, 1.0);
      }`,
      {},
      `attribute vec3 cell; attribute vec2 state; varying vec2 vAt; varying float vOpen; varying float vLight; varying float vGold;
      void main(){
        vAt = position.xy; vOpen = state.x; vLight = state.y; vGold = cell.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * ${(CELL * PER_PX).toFixed(3)} + cell.xy, 0.0, 1.0);
      }`,
    ),
  );
  rims.material.depthTest = false;
  rims.frustumCulled = false;
  rims.renderOrder = 5;
  rims.visible = false;
  let cells: ReturnType<typeof makeCells> = [];
  let state = new THREE.InstancedBufferAttribute(new Float32Array(0), 2);
  scene.add(rims);

  function tile(width: number, height: number) {
    cells = makeCells(width, height);
    const quad = new THREE.PlaneGeometry(2.8, 2.8);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    const chance = dice(3);
    g.setAttribute(
      "cell",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(cells.flatMap((c) => [(c.x - width / 2) * PER_PX, (height * CENTRE_Y - c.y) * PER_PX, chance() < 0.22 ? 1 : 0])),
        3,
      ),
    );
    state = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("state", state);
    g.instanceCount = cells.length;
    rims.geometry.dispose();
    rims.geometry = g;
  }

  function lightRims(t: number) {
    const spread = spreadAt(t);
    rims.visible = spread > 0;
    if (!rims.visible) return;
    const out = 1 - inOut(span(t, OPEN + SPREAD, OPENED));
    cells.forEach((c, i) => {
      // Bright while it opens, then an ember that fades, all of them to nothing by the end.
      const since = t - OPEN - c.at * 0.73;
      const light = since <= 0 ? 0 : Math.min(1, since / 0.05) * Math.exp(-Math.max(0, since - 0.1) * 4.5) * out;
      state.setXY(i, openness(c, spread), light);
    });
    state.needsUpdate = true;
  }

  /* ---- Drawing ---- */

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  // A facet seen exactly edge-on can give a pixel that is no number, and the glow would spread it
  // over the whole picture: such pixels are dropped first.
  const sound = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: PLANE_VERTEX,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        bool bad = any(isnan(c)) || any(isinf(c));
        gl_FragColor = bad ? vec4(0.0) : clamp(c, 0.0, 40.0);
      }`,
  });
  sound.material.blending = THREE.NoBlending;
  composer.addPass(sound);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 0.95);
  // The glow adds light only; what is solid stays what it was.
  Object.assign(bloom.blendMaterial, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  composer.addPass(bloom);
  const output = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uFlash: uGlow.uFlash },
    vertexShader: PLANE_VERTEX,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uFlash; varying vec2 vUv;
      vec3 film(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){
        // The lens splits colours a little towards the edges when the light bursts.
        vec2 off = (vUv - vec2(0.5, ${(1 - CENTRE_Y).toFixed(3)})) * 0.007 * uFlash;
        vec4 t = max(texture2D(tDiffuse, vUv), 0.0);
        vec3 c = film(vec3(texture2D(tDiffuse, vUv - off).r, t.g, texture2D(tDiffuse, vUv + off).b) * 0.9);
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0001)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
        // Light over nothing is as see-through as it is faint; solid parts cover.
        gl_FragColor = vec4(c, max(clamp(t.a, 0.0, 1.0), max(c.r, max(c.g, c.b))));
      }`,
  });
  output.material.blending = THREE.NoBlending;
  // The flash uniform is shared, not the copy ShaderPass makes.
  output.uniforms.uFlash = uGlow.uFlash;
  output.material.uniforms.uFlash = uGlow.uFlash;
  composer.addPass(output);

  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };

  function pose(t: number, gone = 0) {
    uTime.value = t;
    // Bursting open, and going out.
    const burst = span(t, OPEN, OPEN + 0.62);
    const here = (1 - span(burst, 0.15, 0.9)) * (1 - gone);
    const lit = outCubic(span(t, 0.05, 0.55)) * here;
    const flash =
      (t < LOCK ? 0 : Math.exp(-(t - LOCK) * 4.2) * span(t, LOCK, LOCK + 0.04) * (1 - gone)) +
      (burst ? Math.exp(-(t - OPEN) * 7) * 0.8 : 0) +
      Math.sin(Math.PI * gone ** 0.6) * 0.75;
    uLeft.value = here;
    const strike = span(t, 0.04, 0.14) * (1 - span(t, 0.14, 0.5));
    uLight.value = lit * (0.85 + 0.3 * span(t, LOCK - 0.3, LOCK)) + flash * 1.1;
    uHot.value = flash * 1.4;
    heart.intensity = lit * 110 + flash * 2600;
    uGlow.uOn.value = lit;
    lightRims(t);
    uGlow.uFlash.value = flash + strike * 0.45;
    // Large while it is alone, then drawn into its setting.
    const size = 1.75 - 0.75 * inOut(span(t, LOCK - 0.55, LOCK - 0.02));
    /** What is left of the stone as the emblem bursts, gone while the flash still covers it. */
    const stone = 1 - outCubic(span(burst, 0.06, 0.4));
    gem.scale.setScalar(Math.max(0.001, size * snap(span(t, 0, 0.5)) * stone));
    gem.visible = gem.scale.x > 0.002;
    // Comes to rest as the render shows it.
    gem.rotation.set((1 - outCubic(span(t, 0, 2.2))) * 2.6, (1 - outCubic(span(t, 0, 2.4))) * -5 + Math.sin(t * 0.7) * 0.12, 0);

    // The parts gather round the crystal, hang there, and all shut at once.
    const shut = span(t, LOCK - 0.17, LOCK) ** 2.6;
    for (const p of parts) {
      const x = span(t, p.start, p.end);
      const left = 1 - outCubic(x);
      const turn = (1 - outCubic(x)) ** 1.15 + (1 - shut) * 0.1;
      p.home.visible = x > 0 && burst < 1;
      p.home.position.copy(p.rest).addScaledVector(p.from, left).addScaledVector(p.held, 1 - shut);
      if (burst) {
        // Straight out from the middle and past the viewer.
        const way = burst ** 1.7;
        const reach = Math.hypot(p.rest.x, p.rest.y);
        if (reach > 1) {
          p.home.position.x += (p.rest.x / reach) * 1350 * way;
          p.home.position.y += (p.rest.y / reach) * 1350 * way;
          p.home.position.z += 950 * way;
        }
        // The stone's setting has nowhere to fly: it goes into the light with the stone, never
        // left hanging empty in the middle.
        else p.home.visible = stone > 0.002;
        p.home.scale.setScalar(reach > 1 ? 1 : Math.max(0.001, stone));
      } else p.home.scale.setScalar(1);
      const tumble = turn - burst * 0.45;
      p.home.rotation.set(p.spin.x * tumble, p.spin.y * tumble, p.spin.z * tumble);
    }

    uGlass.value = outCubic(span(t, LOCK - 0.06, LOCK + 0.4)) * (1 - outCubic(span(burst, 0, 0.3)));
    uRun.value = outExpo(span(t, LOCK - 0.02, LOCK + 0.3)) * (1 - span(burst, 0, 0.2));
    uRunLeft.value = 1 - inOut(span(t, LOCK + 0.2, LOCK + 0.9));
    uWave.uAt.value = 150 + 1500 * outCubic(span(t, LOCK, LOCK + 1));
    uWave.uOn.value = t < LOCK ? 0 : (1 - span(t, LOCK, LOCK + 0.85)) ** 1.5;
    wave.visible = uWave.uOn.value > 0;
    uSweep.value = -1.4 + 2.8 * span(t, LOCK + 0.25, LOCK + 1);
    uArc.value = span(t, 0.2, 0.4) * (1 - span(t, LOCK - 0.04, LOCK + 0.22));
    arcs.visible = uArc.value > 0;
    if (arcs.visible) drawArcs(t);

    // The whole emblem turns to face the viewer, recoils when it locks, then follows the pointer.
    pointer.x += (pointer.toX - pointer.x) * 0.08;
    pointer.y += (pointer.toY - pointer.y) * 0.08;
    const face = 1 - inOut(span(t, 0.15, 1.75));
    const free = span(t, LOCK, LOCK + 0.5);
    const kick = t < LOCK ? 0 : Math.exp(-(t - LOCK) * 6) * Math.sin((t - LOCK) * 22);
    core.rotation.set(face * 0.55 + free * (pointer.y * 0.2 + Math.sin(t * 0.9) * 0.02), face * -0.95 + free * (pointer.x * 0.3 + Math.sin(t * 0.7) * 0.05), face * 0.12);
    core.rotation.z += gone ** 2 * 1.4;
    core.scale.setScalar(Math.max(0.001, (1 + kick * 0.05) * (1 - gone ** 2.2)));

    const behind = outCubic(span(t, 0.1, 0.9)) * (1 - 0.6 * span(t, LOCK, LOCK + 0.8)) * here;
    rings.forEach(({ u, mesh }, n) => {
      u.uOn.value = behind;
      u.uTurn.value = (n ? -0.35 : 0.5) * t + (n ? -0.56 : 0.77) * outExpo(span(t, LOCK - 0.1, LOCK + 0.7));
      mesh.scale.setScalar((0.72 + 0.28 * outCubic(span(t, 0.1, 1))) * (1 + outCubic(burst) * 1.1) * (1 - gone * 0.6));
      mesh.rotation.set(core.rotation.x * 0.5, core.rotation.y * 0.5, 0);
    });
  }

  return {
    resize(width, height, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      const perUnit = CORNER_PX / CORNER;
      camera.aspect = width / height;
      camera.position.set(0, 0, height / perUnit / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      camera.setViewOffset(width, height, 0, height * (0.5 - CENTRE_Y), width, height);
      uScale.value = ratio;
      tile(width, height);
    },
    point(x, y) {
      pointer.toX = x;
      pointer.toY = y;
    },
    render(t, gone = 0) {
      pose(t, gone);
      composer.render();
    },
    async ready() {
      scene.environment = await reflections(renderer);
      // Compiled for the target the passes draw into: for the canvas they are other shaders.
      pose(LOCK, 0);
      renderer.setRenderTarget(composer.renderTarget1);
      const compiled = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      return compiled.then(() => {
        // Then every stretch of the scene is drawn once, passes and all, and waited for: whatever
        // the graphics card still has to prepare must not hold up the animation.
        for (const t of [0.5, 1, LOCK + 0.1, OPEN + 0.2, OPEN + 0.7]) {
          pose(t, 0);
          composer.render();
        }
        const gl = renderer.getContext();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      });
    },
  };
}
