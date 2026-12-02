// A first-person flight from planet to planet. Every section of the page stands on its own world.
//
// The page stays an ordinary scrolling document. Before each section an empty .flight spacer is inserted;
// scrolling through it flies the camera from the world it stands on to the next one. A world first shows as
// a faint point of light, grows into a globe, and gains continents, mountains, clouds and glow as the camera
// closes in (the terrain shader adds octaves of detail with proximity). On the final descent crystals, trees
// or stone pillars rise out of the ground, the camera levels out at dawn with the star on the horizon, and
// only then does the section fade in as a glass panel. Taking off fades it out again.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------------------------------------
// The worlds
// ---------------------------------------------------------------------------------------------------------
const WORLDS = [
  { sel: '#news', also: [], R: 95, water: 0.34, ampFrac: 0.07, freq: 2.2, ridge: 0.55, seed: [12.3, 4.1, 7.7],
    colors: { deep: '#03122b', shallow: '#0a4a70', low: '#1a2a3b', mid: '#2c4257', high: '#5b6d7f', peak: '#d3e2ef',
              atm: '#4f9dff', glow: '#3df5ff' },
    glowMode: 1, glowAmt: 1.5, clouds: 0.35, aurora: 1.0, feature: 'spires' },
  { sel: '#about', also: ['.quote-section'], R: 110, water: 0.3, ampFrac: 0.06, freq: 2.6, ridge: 0.3, seed: [3.7, 18.2, 9.4],
    colors: { deep: '#022129', shallow: '#0a5a56', low: '#163d21', mid: '#2a5d2b', high: '#5c6c43', peak: '#bccaa3',
              atm: '#5fe0c0', glow: '#7dffb0' },
    glowMode: 1, glowAmt: 1.2, clouds: 0.55, aurora: 0.65, feature: 'trees' },
  { sel: '#publications', also: [], R: 100, water: 0, ampFrac: 0.085, freq: 2.0, ridge: 0.8, seed: [21.1, 2.9, 14.6],
    colors: { deep: '#000000', shallow: '#000000', low: '#231a3c', mid: '#3b2b62', high: '#6a55a2', peak: '#ddd0ff',
              atm: '#a98bff', glow: '#f08cff' },
    glowMode: 0, glowAmt: 1.6, clouds: 0.15, aurora: 0.8, feature: 'crystals', ring: true },
  { sel: '#book', also: [], R: 105, water: 0, ampFrac: 0.05, freq: 1.6, ridge: 0.25, seed: [8.8, 11.5, 30.2],
    colors: { deep: '#000000', shallow: '#000000', low: '#7a3c13', mid: '#b4622a', high: '#da9555', peak: '#f4d09a',
              atm: '#ff9a5a', glow: '#ffc44d' },
    glowMode: 0, glowAmt: 1.1, clouds: 0.1, aurora: 0.25, feature: 'pillars' },
  { sel: '#cv', also: [], R: 95, water: 0.28, ampFrac: 0.07, freq: 2.4, ridge: 0.7, seed: [16.4, 27.3, 5.1],
    colors: { deep: '#7fa6c4', shallow: '#bcd9ee', low: '#a7c2d6', mid: '#d6e5f0', high: '#eef6fb', peak: '#ffffff',
              atm: '#9fd8ff', glow: '#4fc3ff' },
    glowMode: 0, glowAmt: 1.4, clouds: 0.3, aurora: 1.0, feature: 'shards' },
  { sel: '#daretoact', also: ['.partners-section', 'footer'], R: 115, water: 0.72, ampFrac: 0.05, freq: 2.3, ridge: 0.2,
    seed: [25.9, 13.7, 19.3],
    colors: { deep: '#021530', shallow: '#0b6a8f', low: '#cbbb8c', mid: '#3c6b3a', high: '#5e6c4b', peak: '#d0d7c5',
              atm: '#5cb6ff', glow: '#2dffd8' },
    glowMode: 1, glowAmt: 1.7, clouds: 0.5, aurora: 0.55, feature: 'orbs' }
];
const SUN = new THREE.Vector3(0.18, 0.0, -1).normalize();
const SUN_COL = new THREE.Color(1.0, 0.82, 0.64);
const SPACING = 7000, RISE = 4200, EYE = 1.3;

// ---------------------------------------------------------------------------------------------------------
// Noise, identical in JavaScript and GLSL so that objects can be placed on the shader's terrain
// ---------------------------------------------------------------------------------------------------------
const fract = (x) => x - Math.floor(x);
function hash3(x, y, z) {
  x = fract(x * 0.3183099 + 0.1) * 17; y = fract(y * 0.3183099 + 0.1) * 17; z = fract(z * 0.3183099 + 0.1) * 17;
  return fract(x * y * z * (x + y + z));
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  const x00 = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * fx, x10 = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * fx;
  const x01 = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * fx, x11 = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * fx;
  const y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}
function fbm(x, y, z, oct) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < 9; i++) {
    const w = Math.min(1, Math.max(0, oct - i));
    if (w <= 0) break;
    s += a * w * noise3(x, y, z); n += a * w;
    x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; z = z * 2.03 + 3.1; a *= 0.5;
  }
  return s / Math.max(n, 1e-4);
}
function ridged(x, y, z, oct) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < 9; i++) {
    const w = Math.min(1, Math.max(0, oct - i));
    if (w <= 0) break;
    let v = 1 - Math.abs(2 * noise3(x, y, z) - 1); v *= v;
    s += a * w * v; n += a * w;
    x = x * 2.11 + 5.3; y = y * 2.11 + 1.3; z = z * 2.11 + 7.9; a *= 0.5;
  }
  return s / Math.max(n, 1e-4);
}
function terrain(W, d, oct) {
  const px = d.x * W.freq + W.seed[0], py = d.y * W.freq + W.seed[1], pz = d.z * W.freq + W.seed[2];
  const w = fbm(px * 0.5, py * 0.5, pz * 0.5, 3);
  const h = fbm(px + w * 1.7, py + w * 1.7, pz + w * 1.7, oct);
  const r = ridged(px * 0.8 + w, py * 0.8 + w, pz * 0.8 + w, Math.max(oct - 1, 1));
  return h + (r - h) * W.ridge;
}
const GLSL_NOISE = /* glsl */`
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0)), f.x), f.y), f.z);
}
float fbm(vec3 p, float oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 9; i++) {
    float w = clamp(oct - float(i), 0.0, 1.0);
    if (w <= 0.0) break;
    s += a * w * noise(p); n += a * w;
    p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5;
  }
  return s / max(n, 1e-4);
}
float ridged(vec3 p, float oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 9; i++) {
    float w = clamp(oct - float(i), 0.0, 1.0);
    if (w <= 0.0) break;
    float v = 1.0 - abs(2.0 * noise(p) - 1.0); v *= v;
    s += a * w * v; n += a * w;
    p = p * 2.11 + vec3(5.3, 1.3, 7.9); a *= 0.5;
  }
  return s / max(n, 1e-4);
}
`;
const GLSL_TERRAIN = /* glsl */`
uniform float uFreq, uRidge; uniform vec3 uSeed;
float terrain(vec3 d, float oct) {
  vec3 p = d * uFreq + uSeed;
  float w = fbm(p * 0.5, 3.0);
  float h = fbm(p + vec3(w * 1.7), oct);
  float r = ridged(p * 0.8 + vec3(w), max(oct - 1.0, 1.0));
  return mix(h, r, uRidge);
}
`;

// ---------------------------------------------------------------------------------------------------------
// Renderer, camera, post-processing
// ---------------------------------------------------------------------------------------------------------
const root = document.documentElement;
const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02040b);
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 60000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.55, 0.5, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const sunLight = new THREE.DirectionalLight(SUN_COL, 2.4);
sunLight.position.copy(SUN);
scene.add(sunLight);
const hemi = new THREE.HemisphereLight(0x335577, 0x080808, 0.6);
scene.add(hemi);

const uTime = { value: 0 };
const uPR = { value: pixelRatio };

function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW = glowTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);

// ---------------------------------------------------------------------------------------------------------
// Deep space: nebula, stars, dust, the star
// ---------------------------------------------------------------------------------------------------------
const nebula = new THREE.Mesh(
  new THREE.SphereGeometry(1, 48, 32),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uFade: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GLSL_NOISE + /* glsl */`
      uniform float uFade; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float n = fbm(d * 2.2 + vec3(4.0, 1.0, 7.0), 5.0);
        float m = fbm(d * 4.5 + vec3(9.0, 3.0, 2.0), 4.0);
        vec3 col = mix(vec3(0.16, 0.05, 0.30), vec3(0.02, 0.20, 0.30), m) * pow(smoothstep(0.42, 0.85, n), 2.0) * 0.55;
        float band = exp(-pow(dot(d, normalize(vec3(0.3, 1.0, 0.2))) / 0.2, 2.0));
        col += vec3(0.20, 0.18, 0.30) * band * (0.25 + 0.75 * fbm(d * 7.0, 4.0)) * 0.22;
        gl_FragColor = vec4(col * uFade + vec3(0.004, 0.006, 0.014), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
);
nebula.scale.setScalar(30000);
nebula.renderOrder = -10;
scene.add(nebula);

function makeStars(n) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n);
  const tints = [[0.75, 0.85, 1.0], [1.0, 0.95, 0.85], [0.85, 0.9, 1.0], [1.0, 0.8, 0.65]];
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pos.set([r * Math.cos(a), u, r * Math.sin(a)], i * 3);
    col.set(tints[Math.floor(Math.random() * tints.length)], i * 3);
    size[i] = Math.random() < 0.02 ? 3.2 + Math.random() * 2.5 : 0.8 + Math.pow(Math.random(), 3) * 2.4;
    ph[i] = Math.random() * 6.28;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec3 aCol; attribute float aSize; attribute float aPh;
      uniform float uTime, uPR; varying vec3 vCol; varying float vTw;
      void main() {
        vCol = aCol; vTw = 0.7 + 0.3 * sin(uTime * (0.8 + aPh * 0.3) + aPh * 7.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 25000.0, 1.0);
        gl_PointSize = aSize * uPR * (0.85 + 0.3 * vTw);
      }`,
    fragmentShader: /* glsl */`
      uniform float uFade; varying vec3 vCol; varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = 1.0 - smoothstep(0.0, 0.5, d); a *= a;
        gl_FragColor = vec4(vCol * a * vTw * uFade * 1.6, 1.0);
      }`
  });
  const p = new THREE.Points(g, m);
  p.renderOrder = -8; p.frustumCulled = false;
  return p;
}
const stars = makeStars(7000);
scene.add(stars);

// dust drifting past the camera; the field scales with the distance to the nearest world so the
// sense of motion stays the same in deep space and just above the ground
const dust = (() => {
  const n = 1600, pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPR, uScale: { value: 100 }, uFade: { value: 1 }, uCol: { value: new THREE.Color(0.55, 0.7, 1.0) } },
    vertexShader: /* glsl */`
      uniform float uPR, uScale; varying float vA;
      void main() {
        float box = 600.0 * uScale / 100.0;
        vec3 rel = mod(position * box - cameraPosition + box * 0.5, box) - box * 0.5;
        vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.0);
        float dd = length(rel) / box;
        vA = (1.0 - smoothstep(0.2, 0.5, dd)) * smoothstep(0.0, 0.04, dd);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(1.6 * uPR * (box * 0.08) / -mv.z, 0.5, 4.0 * uPR);
      }`,
    fragmentShader: /* glsl */`
      uniform float uFade; uniform vec3 uCol; varying float vA;
      void main() {
        float a = (1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5))) * vA * uFade * 0.55;
        gl_FragColor = vec4(uCol * a, 1.0);
      }`
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; p.renderOrder = 5;
  scene.add(p);
  return p;
})();

const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
  map: glowTexture([[0, 'rgba(255,250,240,1)'], [0.06, 'rgba(255,236,200,1)'], [0.16, 'rgba(255,190,120,0.45)'], [0.45, 'rgba(255,140,80,0.08)'], [1, 'rgba(255,120,60,0)']]),
  color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
}));
sunSprite.renderOrder = 6;
scene.add(sunSprite);

// the sky seen from the ground: horizon glow, darker zenith where the stars still show
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1, 48, 32),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false,
    uniforms: { uUp: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: SUN }, uSunCol: { value: SUN_COL },
                uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uAmt: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uUp, uSun, uSunCol, uHorizon, uZenith; uniform float uAmt; varying vec3 vDir;
      void main() {
        vec3 v = normalize(vDir);
        float e = dot(v, uUp), s = max(dot(v, uSun), 0.0);
        vec3 col = mix(uHorizon, uZenith, smoothstep(-0.03, 0.5, e));
        col += uSunCol * pow(s, 4.0) * 0.28 * (1.0 - smoothstep(-0.05, 0.4, e));   // dawn glow along the horizon
        col += uSunCol * (pow(s, 900.0) * 8.0 + pow(s, 40.0) * 0.5 + pow(s, 8.0) * 0.07) * (0.5 + 0.5 * smoothstep(-0.12, 0.15, e));
        float a = uAmt * mix(1.0, 0.5, smoothstep(0.1, 0.9, e));
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
);
sky.scale.setScalar(1800);
sky.renderOrder = -5;
scene.add(sky);

// ---------------------------------------------------------------------------------------------------------
// Planets
// ---------------------------------------------------------------------------------------------------------
const PLANET_GEO = new THREE.IcosahedronGeometry(1, 96);
const CLOUD_GEO = new THREE.IcosahedronGeometry(1, 40);

const PLANET_VS = GLSL_NOISE + GLSL_TERRAIN + /* glsl */`
uniform float uR, uAmp, uSea, uDetail;
varying vec3 vWorld; varying vec3 vDir;
void main() {
  vec3 d = normalize(position);
  float h = terrain(d, 1.0 + 4.0 * uDetail);
  float disp = (max(h, uSea) - 0.5) * uAmp * uDetail;
  vec4 wp = modelMatrix * vec4(d * (uR + disp), 1.0);
  vWorld = wp.xyz; vDir = d;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const PLANET_FS = GLSL_NOISE + GLSL_TERRAIN + /* glsl */`
uniform float uR, uAmp, uSea, uDetail, uTime, uGlowMode, uGlowAmt, uInside, uOutside;
uniform vec3 uCenter, uSun, uSunCol;
uniform vec4 uLevels;
uniform vec3 uDeep, uShallow, uLow, uMid, uHigh, uPeak, uAtm, uGlow;
varying vec3 vWorld; varying vec3 vDir;
vec3 bump(vec3 N0, vec3 sp, float H) {
  vec3 dpdx = dFdx(sp), dpdy = dFdy(sp);
  float dhx = dFdx(H), dhy = dFdy(H);
  vec3 r1 = cross(dpdy, N0), r2 = cross(N0, dpdx);
  float det = dot(dpdx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N0 - g);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 N0 = d;
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  float near = clamp(1.6 - log2(1.0 + dist / (uR * 0.08)) * 0.25, 0.35, 1.0);
  float oct = 2.0 + 6.5 * uDetail * near;
  float h = terrain(d, oct);
  bool water = h < uSea;
  vec3 sp = uCenter + d * uR;
  float Hs = (max(h, uSea) - 0.5) * uAmp * uDetail;
  vec3 N;
  float depth = 0.0;
  vec3 alb;
  if (water) {
    float wv = (noise(vWorld * 0.9 + vec3(0.0, uTime * 0.35, 0.0)) + 0.5 * noise(vWorld * 2.3 - vec3(uTime * 0.5, 0.0, 0.0))) * 0.05;
    wv *= 1.0 - smoothstep(8.0, 60.0, dist);
    N = bump(N0, sp, wv);
    depth = clamp((uSea - h) / 0.08, 0.0, 1.0);
    alb = mix(uShallow, uDeep, depth);
  } else {
    float micro = (noise(vWorld * 2.2 + uSeed) - 0.5) * 0.14 * (1.0 - smoothstep(4.0, 30.0, dist));
    N = bump(N0, sp, Hs + micro);
    alb = mix(uLow, uMid, smoothstep(uLevels.x, uLevels.y, h));
    alb = mix(alb, uHigh, smoothstep(uLevels.y, uLevels.z, h));
    alb = mix(alb, uPeak, smoothstep(uLevels.z, uLevels.w, h));
    float slope = 1.0 - dot(N, N0);
    alb = mix(alb, uHigh * 0.45 + uLow * 0.25, smoothstep(0.05, 0.25, slope));
    alb *= 0.8 + 0.4 * noise(vWorld * 0.7 + uSeed);
  }
  float sd = dot(N0, uSun);
  float dayF = smoothstep(-0.14, 0.2, sd);
  float dif = max(dot(N, uSun), 0.0) * dayF;
  vec3 amb = uAtm * (0.04 + 0.22 * smoothstep(-0.25, 0.35, sd)) + vec3(0.01);
  vec3 col = alb * (uSunCol * dif * 1.6 + amb);
  if (water) {
    vec3 Hh = normalize(uSun + V);
    float nh = max(dot(N, Hh), 0.0);
    float spec = pow(nh, 160.0) * 5.0 + pow(nh, 18.0) * 0.2;
    float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0);
    col = mix(col, uAtm * (0.12 + 0.6 * dayF), fr * 0.6) + uSunCol * spec * dayF;
  }
  // the mystical part: veins of light, glowing seas, luminous shores, strongest where it is dark
  vec3 gp = d * uFreq * 1.7 + uSeed;
  float e = 0.0;
  if (uGlowMode < 0.5) {
    if (!water) e = smoothstep(0.86, 0.97, ridged(gp * 1.6, 2.0 + 2.0 * uDetail));
  } else if (water) {
    e = smoothstep(0.45, 0.85, fbm(gp * 2.0 + vec3(uTime * 0.02), 3.0)) * (1.0 - 0.6 * depth);
  }
  e += (1.0 - smoothstep(0.0, 0.012, abs(h - uSea))) * 0.7 * step(0.0, uSea);
  col += uGlow * e * uGlowAmt * (0.2 + 0.8 * (1.0 - dif)) * (0.35 + 0.65 * uDetail);
  // the limb glows when seen from space
  float rim = pow(1.0 - max(dot(N0, V), 0.0), 3.0);
  col += uAtm * rim * (0.1 + 0.9 * dayF) * uOutside;
  // aerial perspective on the ground
  float fog = (1.0 - exp(-dist / (uR * 0.32))) * uInside;
  float sunV = pow(max(dot(-V, uSun), 0.0), 6.0);
  vec3 fogCol = mix(uAtm * 0.4, uSunCol * 1.2, sunV * 0.7);
  col = mix(col, fogCol, fog * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const HALO_FS = /* glsl */`
uniform vec3 uCenter, uAtm, uSun; uniform float uR, uOutside;
varying vec3 vWorld;
void main() {
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 oc = cameraPosition - uCenter;
  float tc = -dot(oc, V);
  vec3 cp = oc + V * max(tc, 0.0);
  float x = (length(cp) - uR) / (uR * 0.13);
  if (x < 0.0) discard;
  float g = exp(-x * 3.4) * (1.0 - smoothstep(0.8, 1.0, x));
  float sf = 0.2 + 1.1 * smoothstep(-0.35, 0.6, dot(normalize(cp), uSun));
  gl_FragColor = vec4(uAtm * g * sf * 1.7 * uOutside, 1.0);
}`;
const CLOUD_FS = GLSL_NOISE + /* glsl */`
uniform vec3 uCenter, uSun, uAtm, uSeed; uniform float uTime, uAmt, uInside, uDetail;
varying vec3 vWorld;
void main() {
  vec3 d = normalize(vWorld - uCenter);
  float a = uTime * 0.004;
  vec3 q = vec3(cos(a) * d.x + sin(a) * d.z, d.y, -sin(a) * d.x + cos(a) * d.z);
  float c = fbm(q * 3.2 + uSeed + vec3(fbm(q * 1.5 + uSeed, 3.0)), 2.0 + 4.0 * uDetail);
  c = smoothstep(0.52, 0.78, c) * uAmt;
  float sd = dot(d, uSun);
  vec3 col = mix(uAtm, vec3(1.0), 0.72) * (0.06 + 1.25 * max(sd + 0.05, 0.0));
  gl_FragColor = vec4(col, c * 0.85 * (1.0 - 0.88 * uInside) * smoothstep(0.0, 0.25, uDetail));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const WORLD_VS = `varying vec3 vWorld; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;

const col3 = (hex) => new THREE.Color(hex);

function seededRandom(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; }

function buildWorld(W, i) {
  W.index = i;
  W.C = new THREE.Vector3(i * SPACING, (i % 2) * RISE, ((i % 3) - 1) * 900);
  W.amp = W.R * W.ampFrac;
  // sea level and colour bands from the actual height distribution of this terrain
  const hs = [], rnd = seededRandom(1000 + i * 77), v = new THREE.Vector3();
  for (let k = 0; k < 2500; k++) {
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    hs.push(terrain(W, v.set(r * Math.cos(a), u, r * Math.sin(a)), 5));
  }
  hs.sort((a, b) => a - b);
  const q = (f) => hs[Math.min(hs.length - 1, Math.floor(f * hs.length))];
  W.sea = W.water > 0 ? q(W.water) : -10;
  const base = W.water > 0 ? W.sea : q(0.05);
  W.levels = new THREE.Vector4(base, q(Math.max(0.55, W.water + 0.2)), q(0.84), q(0.965));

  const c = W.colors;
  W.uni = {
    uR: { value: W.R }, uAmp: { value: W.amp }, uSea: { value: W.sea }, uDetail: { value: 0 },
    uFreq: { value: W.freq }, uRidge: { value: W.ridge }, uSeed: { value: new THREE.Vector3(...W.seed) },
    uTime, uGlowMode: { value: W.glowMode }, uGlowAmt: { value: W.glowAmt }, uInside: { value: 0 }, uOutside: { value: 1 },
    uCenter: { value: W.C }, uSun: { value: SUN }, uSunCol: { value: SUN_COL }, uLevels: { value: W.levels },
    uDeep: { value: col3(c.deep) }, uShallow: { value: col3(c.shallow) }, uLow: { value: col3(c.low) }, uMid: { value: col3(c.mid) },
    uHigh: { value: col3(c.high) }, uPeak: { value: col3(c.peak) }, uAtm: { value: col3(c.atm) }, uGlow: { value: col3(c.glow) }
  };
  W.group = new THREE.Group();
  W.group.position.copy(W.C);
  scene.add(W.group);

  W.mesh = new THREE.Mesh(PLANET_GEO, new THREE.ShaderMaterial({ uniforms: W.uni, vertexShader: PLANET_VS, fragmentShader: PLANET_FS }));
  W.mesh.frustumCulled = false;
  W.group.add(W.mesh);

  W.halo = new THREE.Mesh(new THREE.SphereGeometry(W.R * 1.14, 96, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCenter: { value: W.C }, uAtm: W.uni.uAtm, uSun: { value: SUN }, uR: { value: W.R }, uOutside: { value: 1 } },
    vertexShader: WORLD_VS, fragmentShader: HALO_FS
  }));
  W.halo.renderOrder = 2;
  W.group.add(W.halo);

  if (W.clouds > 0) {
    W.cloud = new THREE.Mesh(CLOUD_GEO, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uCenter: { value: W.C }, uSun: { value: SUN }, uAtm: W.uni.uAtm, uSeed: { value: new THREE.Vector3(W.seed[2], W.seed[0], W.seed[1]) },
                  uTime, uAmt: { value: W.clouds }, uInside: { value: 0 }, uDetail: W.uni.uDetail },
      vertexShader: WORLD_VS, fragmentShader: CLOUD_FS
    }));
    W.cloud.scale.setScalar(W.R + W.amp * 0.55);
    W.cloud.renderOrder = 1;
    W.group.add(W.cloud);
  }

  // a point of light while the world is still far away
  W.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col3(c.atm).multiplyScalar(1.6), blending: THREE.AdditiveBlending,
                                                         depthWrite: false, transparent: true, sizeAttenuation: false }));
  W.marker.scale.setScalar(0.035);
  W.marker.renderOrder = 3;
  W.group.add(W.marker);

  findSite(W);
  if (W.ring) addRing(W);
  addFeatures(W);
  addMotes(W);
  if (W.aurora > 0) addAurora(W);
}

// where the camera lands: on dry ground, dawn light (the star about ten degrees above the horizon),
// facing towards the star but a little off it, with as clear a view to the horizon as possible
function findSite(W) {
  const i = W.index, sgn = i % 2 ? -1 : 1;
  const nIdeal = new THREE.Vector3(0, sgn * 0.985, 0).addScaledVector(SUN, 0.174).normalize();
  const rnd = seededRandom(500 + i * 31);
  let best = null;
  const d = new THREE.Vector3(), f = new THREE.Vector3(), tmp = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let k = 0; k < 260; k++) {
    const cone = k < 140 ? 0.28 : 0.7;
    if (k === 0) d.copy(nIdeal);
    else {
      d.copy(nIdeal).add(tmp.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).multiplyScalar(cone)).normalize();
    }
    const h0 = terrain(W, d, 5);
    if (W.water > 0 && h0 < W.sea + 0.015) continue;
    f.copy(SUN).addScaledVector(d, -SUN.dot(d)).normalize().applyAxisAngle(d, (i % 2 ? -1 : 1) * 0.42);
    const g0 = W.R + (Math.max(h0, W.sea) - 0.5) * W.amp;
    const eye = d.clone().multiplyScalar(g0 + EYE);
    let block = -1;
    for (const s of [2, 4, 7, 11, 16, 23, 32, 45]) {
      dir.copy(eye).addScaledVector(f, s).normalize();
      const g = W.R + (Math.max(terrain(W, dir, 5), W.sea) - 0.5) * W.amp;
      tmp.copy(dir).multiplyScalar(g).sub(eye);
      block = Math.max(block, tmp.dot(d) / tmp.length());
    }
    if (!best || block < best.block) best = { block, n: d.clone(), f: f.clone(), g0 };
  }
  const n = best.n, fw = best.f;
  const S = {
    n, f: fw, right: new THREE.Vector3().crossVectors(fw, n).normalize(),
    ground: W.C.clone().addScaledVector(n, best.g0),
    eye: W.C.clone().addScaledVector(n, best.g0 + EYE)
  };
  const look = S.eye.clone().addScaledVector(fw, 100).addScaledVector(n, 10.5);
  S.q = quatLook(S.eye, look, n);
  S.look = look;
  W.site = S;
}
function quatLook(eye, target, up) {
  const m = new THREE.Matrix4().lookAt(eye, target, up);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
function groundAt(W, dirWorld) {
  const h = terrain(W, dirWorld, 5);
  return { h, r: W.R + (Math.max(h, W.sea) - 0.5) * W.amp, water: W.water > 0 && h < W.sea };
}

function addRing(W) {
  const S = W.site;
  const normal = S.right.clone().addScaledVector(S.n, 0.35).normalize();
  const geo = new THREE.RingGeometry(W.R * 1.5, W.R * 2.55, 256, 4);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uCenter: { value: W.C }, uSun: { value: SUN }, uR: { value: W.R }, uCol: { value: col3('#e6dcff') } },
    vertexShader: `varying vec3 vWorld; varying vec3 vLocal; void main() { vLocal = position; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: GLSL_NOISE + /* glsl */`
      uniform vec3 uCenter, uSun, uCol; uniform float uR; varying vec3 vWorld; varying vec3 vLocal;
      void main() {
        float r = length(vLocal.xy) / uR;
        float band = 0.45 + 0.3 * sin(r * 85.0) + 0.45 * noise(vec3(r * 40.0, 0.0, 3.0));
        band *= smoothstep(1.5, 1.6, r) * (1.0 - smoothstep(2.38, 2.55, r)) * smoothstep(0.015, 0.05, abs(r - 2.06));
        vec3 p = vWorld - uCenter;
        float b = dot(p, uSun), c = dot(p, p) - uR * uR;
        float sh = (b < 0.0 && b * b - c > 0.0) ? 0.1 : 1.0;
        gl_FragColor = vec4(uCol * (0.06 + 1.1 * sh), clamp(band, 0.0, 1.0) * 0.7);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  ring.renderOrder = 2;
  W.group.add(ring);
}

// things that grow out of the ground as the camera comes down
function featureGeometry(type) {
  switch (type) {
    case 'trees': return new THREE.ConeGeometry(0.8, 1, 7).translate(0, 0.5, 0);
    case 'pillars': return new THREE.CylinderGeometry(0.75, 1.0, 1, 7).translate(0, 0.5, 0);
    case 'spires': return new THREE.CylinderGeometry(0.12, 0.6, 1, 5).translate(0, 0.5, 0);
    case 'orbs': return new THREE.SphereGeometry(0.35, 16, 12);
    default: return new THREE.OctahedronGeometry(1, 0).scale(0.45, 0.5, 0.45).translate(0, 0.3, 0);
  }
}
function featureMaterial(W) {
  const c = W.colors, glow = col3(c.glow);
  switch (W.feature) {
    case 'trees': return new THREE.MeshStandardMaterial({ color: col3('#1c4a2b'), emissive: glow, emissiveIntensity: 0.05, roughness: 0.9, flatShading: true });
    case 'pillars': return new THREE.MeshStandardMaterial({ color: col3('#a65e2c'), roughness: 0.95, flatShading: true });
    case 'spires': return new THREE.MeshStandardMaterial({ color: col3('#16283a'), emissive: glow, emissiveIntensity: 0.35, roughness: 0.6, flatShading: true });
    case 'orbs': return new THREE.MeshStandardMaterial({ color: col3('#0a2a2a'), emissive: glow, emissiveIntensity: 3.0, roughness: 0.4 });
    case 'shards': return new THREE.MeshStandardMaterial({ color: col3('#cfeaff'), emissive: glow, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1, flatShading: true });
    default: return new THREE.MeshStandardMaterial({ color: col3('#3a2370'), emissive: glow, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.2, flatShading: true });
  }
}
function addFeatures(W) {
  const S = W.site, type = W.feature;
  const spec = {
    trees:    { n: 170, rMin: 5, rMax: 60, sx: [1.0, 1.9], sy: [3, 7.5] },
    pillars:  { n: 28,  rMin: 16, rMax: 90, sx: [2.0, 4.2], sy: [6, 22] },
    spires:   { n: 70,  rMin: 6, rMax: 60, sx: [0.8, 1.6], sy: [4, 13] },
    crystals: { n: 95,  rMin: 5, rMax: 55, sx: [0.8, 1.9], sy: [3, 9] },
    shards:   { n: 95,  rMin: 5, rMax: 55, sx: [0.6, 1.4], sy: [2, 6.5] },
    orbs:     { n: 80,  rMin: 4, rMax: 50, sx: [0.6, 1.5], sy: [0.6, 1.5] }
  }[type];
  const rnd = seededRandom(900 + W.index * 13);
  const items = [];
  const p = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let guard = 0;
  while (items.length < spec.n && guard++ < spec.n * 20) {
    const a = rnd() * Math.PI * 2, r = spec.rMin + (spec.rMax - spec.rMin) * Math.sqrt(rnd());
    const ca = Math.cos(a), sa = Math.sin(a);
    if (ca > 0.82 && r < 30 && type !== 'pillars') continue;          // keep the view straight ahead open
    p.copy(S.ground).addScaledVector(S.f, ca * r).addScaledVector(S.right, sa * r);
    dir.copy(p).sub(W.C).normalize();
    const g = groundAt(W, dir);
    if (g.water && type !== 'orbs') continue;
    const sx = spec.sx[0] + (spec.sx[1] - spec.sx[0]) * rnd(), sy = spec.sy[0] + (spec.sy[1] - spec.sy[0]) * rnd();
    const base = W.C.clone().addScaledVector(dir, g.r);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, rnd() * Math.PI * 2))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (rnd() - 0.5) * (type === 'crystals' || type === 'shards' ? 0.5 : 0.1)));
    items.push({ base, dir: dir.clone(), q, sx, sy: type === 'orbs' ? sx : sy, hover: type === 'orbs' ? 1.2 + rnd() * 6 : 0,
                 delay: rnd() * 0.6, ph: rnd() * 6.28 });
  }
  const mesh = new THREE.InstancedMesh(featureGeometry(type), featureMaterial(W), items.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  W.features = { mesh, items, grown: -1 };
  // a few glowing spores among the trees
  if (type === 'trees') {
    const orbs = [];
    for (let k = 0; k < 45; k++) {
      const a = rnd() * Math.PI * 2, r = 4 + 40 * Math.sqrt(rnd());
      p.copy(S.ground).addScaledVector(S.f, Math.cos(a) * r).addScaledVector(S.right, Math.sin(a) * r);
      dir.copy(p).sub(W.C).normalize();
      const g = groundAt(W, dir);
      orbs.push({ base: W.C.clone().addScaledVector(dir, g.r), dir: dir.clone(), q: new THREE.Quaternion(), sx: 0.25 + rnd() * 0.3,
                  sy: 0.25 + rnd() * 0.3, hover: 0.8 + rnd() * 4, delay: rnd() * 0.6, ph: rnd() * 6.28 });
    }
    const m2 = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x062a1a, emissive: col3(W.colors.glow), emissiveIntensity: 3.2 }), orbs.length);
    m2.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m2.frustumCulled = false;
    scene.add(m2);
    W.spores = { mesh: m2, items: orbs, grown: -1 };
  }
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function updateFeatures(F, grow, t, floaty) {
  if (!F) return;
  F.mesh.visible = grow > 0.001;
  if (!F.mesh.visible) { F.grown = grow; return; }
  if (!floaty && Math.abs(grow - F.grown) < 0.001) return;
  F.grown = grow;
  for (let k = 0; k < F.items.length; k++) {
    const it = F.items[k];
    const g0 = Math.min(1, Math.max(0, (grow - it.delay) / 0.4));
    const g = g0 * g0 * (3 - 2 * g0);
    let lift;
    if (it.hover) lift = (it.hover + Math.sin(t * 0.7 + it.ph) * 0.35) * g;          // orbs rise out of the ground and hover
    else lift = -(1 - g) * it.sy * 0.6;                                               // the rest grow up out of it
    _p.copy(it.base).addScaledVector(it.dir, lift);
    const sc = it.hover ? 0.2 + 0.8 * g : g;
    _s.set(it.sx * Math.max(sc, 0.0001), it.sy * Math.max(sc, 0.0001), it.sx * Math.max(sc, 0.0001));
    _m.compose(_p, it.q, _s);
    F.mesh.setMatrixAt(k, _m);
  }
  F.mesh.instanceMatrix.needsUpdate = true;
}

// motes of light rising around the landing site
function addMotes(W) {
  const n = 320, off = new Float32Array(n * 3), spd = new Float32Array(n), ph = new Float32Array(n);
  const rnd = seededRandom(300 + W.index * 7);
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2, r = 3 + 40 * Math.sqrt(rnd());
    off.set([Math.cos(a) * r, rnd() * 16, Math.sin(a) * r], k * 3);
    spd[k] = 0.15 + rnd() * 0.5; ph[k] = rnd() * 6.28;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(off, 3));
  g.setAttribute('aSpd', new THREE.BufferAttribute(spd, 1));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const S = W.site;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR, uAmt: { value: 0 }, uCol: W.uni.uGlow, uG: { value: S.ground }, uF: { value: S.f }, uN: { value: S.n }, uRt: { value: S.right } },
    vertexShader: /* glsl */`
      attribute float aSpd; attribute float aPh;
      uniform float uTime, uPR; uniform vec3 uG, uF, uN, uRt; varying float vA;
      void main() {
        float y = mod(position.y + uTime * aSpd, 16.0);
        vec3 p = uG + uF * (position.z + sin(uTime * 0.3 + aPh) * 0.7) + uRt * (position.x + cos(uTime * 0.23 + aPh) * 0.7) + uN * (y + 0.2);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = smoothstep(0.0, 2.0, y) * (1.0 - smoothstep(10.0, 16.0, y)) * (0.6 + 0.4 * sin(uTime * 2.0 + aPh * 5.0));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((1.5 + aSpd * 5.0) * uPR * 14.0 / -mv.z, 1.0, 14.0 * uPR);
      }`,
    fragmentShader: /* glsl */`
      uniform float uAmt; uniform vec3 uCol; varying float vA;
      void main() {
        float a = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uCol * a * a * vA * uAmt * 2.2, 1.0);
      }`
  });
  W.motes = new THREE.Points(g, m);
  W.motes.frustumCulled = false; W.motes.renderOrder = 4; W.motes.visible = false;
  scene.add(W.motes);
}

// aurora curtains over the horizon ahead
function addAurora(W) {
  const S = W.site;
  const geo = new THREE.CylinderGeometry(80, 80, 40, 220, 1, true, -1.35, 2.7);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uAmt: { value: 0 }, uGlow: W.uni.uGlow, uAtm: W.uni.uAtm, uSeed: { value: W.index * 3.7 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GLSL_NOISE + /* glsl */`
      uniform float uTime, uAmt, uSeed; uniform vec3 uGlow, uAtm; varying vec2 vUv;
      void main() {
        float x = vUv.x, y = vUv.y;
        float wave = sin(x * 9.0 + uTime * 0.12) * 0.04;
        float n1 = noise(vec3(x * 50.0 + wave * 40.0, uTime * 0.1, uSeed));
        float n2 = noise(vec3(x * 240.0, y * 2.0 - uTime * 0.45, uSeed + 5.0));
        float rays = pow(n1, 2.4) * (0.45 + 0.55 * n2);
        float v = smoothstep(0.0, 0.16, y) * pow(1.0 - y, 1.7);
        float side = smoothstep(0.0, 0.14, x) * (1.0 - smoothstep(0.86, 1.0, x));
        vec3 col = mix(uGlow, uAtm * 1.1 + vec3(0.25, 0.0, 0.35), smoothstep(0.15, 0.95, y));
        gl_FragColor = vec4(col * rays * v * side * uAmt * 1.5, 1.0);
      }`
  });
  const m = new THREE.Mesh(geo, mat);
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(S.n, S.f), S.n, S.f);
  m.quaternion.setFromRotationMatrix(basis);
  m.position.copy(S.eye).addScaledVector(S.n, 26);
  m.renderOrder = 4; m.visible = false; m.frustumCulled = false;
  scene.add(m);
  W.auroraMesh = m;
}

WORLDS.forEach(buildWorld);

// ---------------------------------------------------------------------------------------------------------
// Flight paths
// ---------------------------------------------------------------------------------------------------------
// A leg runs along a cubic Bezier from one landing to the next: straight up off the ground, across space,
// and down onto the next site from above and behind it. Progress along the leg is measured in "effort":
// each step counts in proportion to its length divided by the distance to the nearest surface, so the
// camera covers deep space quickly and slows smoothly as a world fills the view.
const START = WORLDS[0].C.clone().add(new THREE.Vector3(-1, 0.62, 0.38).normalize().multiplyScalar(8200));

function makeLeg(A, B) {
  const P0 = A.site ? A.site.eye.clone() : START.clone();
  const P1 = A.site ? A.site.eye.clone().addScaledVector(A.site.n, A.R * 1.1) : START.clone().lerp(B.C, 0.35);
  const P2 = B.site.eye.clone().addScaledVector(B.site.n, B.R * 0.9).addScaledVector(B.site.f, -B.R * 1.3);
  const P3 = B.site.eye.clone();
  const N = 900, pos = [], E = new Float32Array(N + 1);
  const bez = (t) => {
    const u = 1 - t;
    return new THREE.Vector3()
      .addScaledVector(P0, u * u * u).addScaledVector(P1, 3 * u * u * t).addScaledVector(P2, 3 * u * t * t).addScaledVector(P3, t * t * t);
  };
  for (let k = 0; k <= N; k++) pos.push(bez(k / N));
  for (let k = 1; k <= N; k++) {
    const p = pos[k];
    const dA = A.site ? Math.max(p.distanceTo(A.C) - A.R, 0) : p.distanceTo(START) + 400;
    const dB = Math.max(p.distanceTo(B.C) - B.R, 0);
    E[k] = E[k - 1] + pos[k].distanceTo(pos[k - 1]) / (Math.min(dA, dB) + 0.9);
  }
  for (let k = 0; k <= N; k++) E[k] /= E[N];
  const qA = A.site ? A.site.q.clone() : quatLook(START, B.C, new THREE.Vector3(0, 1, 0));
  const nA = A.site ? A.site.n.clone() : new THREE.Vector3(0, 1, 0);
  const T = B.C.clone().sub(A.site ? A.C : START).normalize();
  const a = nA.clone().addScaledVector(T, -nA.dot(T)), b = B.site.n.clone().addScaledVector(T, -B.site.n.dot(T));
  const roll = Math.atan2(new THREE.Vector3().crossVectors(a, b).dot(T), a.dot(b));
  return { A, B, pos, E, N, qA, qB: B.site.q, nA, T, roll };
}
const legs = WORLDS.map((W, i) => makeLeg(i ? WORLDS[i - 1] : { site: null }, W));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(), _tg = new THREE.Vector3();
function poseOnLeg(L, t, outPos, outQ) {
  // effort t -> sample position
  let lo = 0, hi = L.N;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.E[mid] < t) lo = mid; else hi = mid; }
  const span = L.E[hi] - L.E[lo] || 1, f = Math.min(1, Math.max(0, (t - L.E[lo]) / span));
  outPos.copy(L.pos[lo]).lerp(L.pos[hi], f);
  // looking: from the ground view, up and round towards the next world, and level again over the new ground
  // closing in, the gaze moves from the planet's centre to the horizon ahead of the landing site,
  // so the descent is a glide towards the horizon rather than a dive at the ground
  const B = L.B, alt = outPos.distanceTo(B.C) - B.R;
  const glide = smooth(B.R * 2.6, B.R * 0.3, alt);
  _up.copy(L.nA).applyAxisAngle(L.T, L.roll * smooth(0.12, 0.85, t)).lerp(B.site.n, glide).normalize();
  _tg.copy(B.C).lerp(B.site.look, glide);
  _q2.copy(quatLook(outPos, _tg, _up));
  outQ.copy(L.qA).slerp(_q2, smooth(0.0, 0.2, t));
  _q1.copy(outQ);
  outQ.copy(_q1).slerp(L.qB, Math.max(smooth(0.9, 0.995, t), smooth(B.R * 0.12, B.R * 0.03, alt)));
}

// ---------------------------------------------------------------------------------------------------------
// The page: spacers to fly through, sections that appear on landing
// ---------------------------------------------------------------------------------------------------------
const spacers = WORLDS.map((W) => {
  const el = document.querySelector(W.sel);
  const sp = document.createElement('div');
  sp.className = 'flight';
  sp.setAttribute('aria-hidden', 'true');
  el.parentNode.insertBefore(sp, el);
  return sp;
});
const groups = [{ els: [document.querySelector('.hero')], world: -1 }].concat(WORLDS.map((W, i) => ({
  els: [W.sel].concat(W.also).map((s) => document.querySelector(s)).filter(Boolean), world: i
})));
groups.forEach((g) => g.els.forEach((el) => el.setAttribute('data-world-fade', '')));

function scrollProgress() {
  const vh = window.innerHeight, y = window.scrollY;
  let P = 0;
  for (const sp of spacers) {
    const r = sp.getBoundingClientRect(), top = r.top + y;
    P += Math.min(1, Math.max(0, (y - (top - 0.2 * vh)) / Math.max(1, r.height)));
  }
  return P;
}
function applySections(P) {
  for (const g of groups) {
    let a;
    if (g.world < 0) a = 1 - smooth(0.0, 0.05, P);
    else {
      const arrive = Math.min(1, Math.max(0, P - g.world)), leave = Math.min(1, Math.max(0, P - g.world - 1));
      a = smooth(0.955, 1.0, arrive) * (1 - smooth(0.0, 0.045, leave));
    }
    for (const el of g.els) {
      if (el._a !== undefined && Math.abs(el._a - a) < 0.002) continue;
      el._a = a;
      el.style.opacity = a.toFixed(3);
      el.style.transform = a > 0.999 ? '' : 'translateY(' + ((1 - a) * 36).toFixed(1) + 'px)';
      el.style.visibility = a < 0.005 ? 'hidden' : '';
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------------------------------------
let P = scrollProgress(), last = performance.now(), bank = 0;
const camPos = new THREE.Vector3(), camQ = new THREE.Quaternion(), prevFwd = new THREE.Vector3(0, 0, -1), fwd = new THREE.Vector3();
const _v = new THREE.Vector3(), _bankQ = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
let slowFrames = 0, frameCount = 0, dustScale = 100;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  uTime.value += dt;
  const t = uTime.value;

  // smoothed progress: scrolling sets where the flight should be, the camera eases towards it
  const target = scrollProgress();
  P += (target - P) * (1 - Math.exp(-dt * 2.6));
  if (Math.abs(target - P) < 1e-4) P = target;

  const li = Math.min(legs.length - 1, Math.max(0, Math.floor(P)));
  const lt = Math.min(1, Math.max(0, P - li));
  poseOnLeg(legs[li], lt, camPos, camQ);

  // bank into turns while cruising, breathe gently while standing
  fwd.set(0, 0, -1).applyQuaternion(camQ);
  const turn = _v.crossVectors(prevFwd, fwd).dot(_up.set(0, 1, 0).applyQuaternion(camQ)) / Math.max(dt, 1e-3);
  prevFwd.copy(fwd);
  const cruise = smooth(0.05, 0.2, lt) * (1 - smooth(0.8, 0.95, lt));
  bank += (Math.max(-0.35, Math.min(0.35, -turn * 0.6)) * cruise - bank) * (1 - Math.exp(-dt * 3));
  camQ.multiply(_bankQ.setFromAxisAngle(Z, bank));
  const standing = lt > 0.999 || lt < 0.001 ? 1 : 0;
  if (standing && li >= 0) {
    camQ.multiply(_bankQ.setFromEuler(new THREE.Euler(Math.sin(t * 0.45) * 0.004, Math.sin(t * 0.31) * 0.006, 0)));
  }
  camera.position.copy(camPos);
  camera.quaternion.copy(camQ);

  // nearest world: sky, fog, light
  let near = WORLDS[0], alt = Infinity;
  for (const W of WORLDS) { const a = camPos.distanceTo(W.C) - W.R; if (a < alt) { alt = a; near = W; } }
  const inside = 1 - smooth(near.R * 0.02, near.R * 0.4, alt);
  sky.position.copy(camPos);
  sky.material.uniforms.uAmt.value = inside;
  sky.material.uniforms.uUp.value.copy(camPos).sub(near.C).normalize();
  sky.material.uniforms.uHorizon.value.copy(near.uni.uAtm.value).multiplyScalar(0.3);
  sky.material.uniforms.uZenith.value.copy(near.uni.uAtm.value).multiplyScalar(0.018).add(new THREE.Color(0.002, 0.002, 0.008));
  nebula.position.copy(camPos); stars.position.copy(camPos);
  nebula.material.uniforms.uFade.value = 1 - inside * 0.7;
  stars.material.uniforms.uFade.value = 1 - inside * 0.62;
  dustScale += (Math.min(400, Math.max(0.6, alt * 0.5)) - dustScale) * (1 - Math.exp(-dt * 2));
  dust.material.uniforms.uScale.value = dustScale;
  dust.material.uniforms.uFade.value = 1 - inside * 0.6;
  hemi.color.copy(near.uni.uAtm.value).multiplyScalar(0.7);
  hemi.groundColor.copy(near.uni.uLow.value).multiplyScalar(0.25);

  // the star, hidden behind any world in front of it
  sunSprite.position.copy(camPos).addScaledVector(SUN, 1500);
  sunSprite.scale.setScalar(250);
  let occl = 1;
  for (const W of WORLDS) {
    _v.copy(W.C).sub(camPos);
    const b = _v.dot(SUN);
    if (b > 0) { const d2 = Math.sqrt(Math.max(0, _v.lengthSq() - b * b)); occl = Math.min(occl, smooth(W.R * 0.96, W.R * 1.04, d2)); }
  }
  sunSprite.material.opacity = occl * (1 - inside * 0.45);

  // worlds: detail rises as the camera closes in
  const halfH = window.innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  WORLDS.forEach((W, i) => {
    const dist = camPos.distanceTo(W.C);
    const detail = 1 - smooth(W.R * 1.6, W.R * 20, dist);
    W.uni.uDetail.value = detail;
    const show = dist < W.R * 90;
    W.mesh.visible = show; W.halo.visible = show && dist > W.R * 1.02;
    if (W.cloud) W.cloud.visible = show && detail > 0.01;
    const me = W === near ? inside : 0;
    W.uni.uInside.value = me;
    W.uni.uOutside.value = 1 - me * 0.92;
    W.halo.material.uniforms.uOutside.value = smooth(W.R * 1.25, W.R * 2.2, dist);
    if (W.cloud) W.cloud.material.uniforms.uInside.value = me;
    const px = W.R / dist * halfH;
    W.marker.material.opacity = 1 - smooth(1.5, 9, px);
    W.marker.visible = W.marker.material.opacity > 0.01;

    const arrive = Math.min(1, Math.max(0, P - i)), leave = Math.min(1, Math.max(0, P - i - 1));
    const grow = smooth(0.84, 0.995, arrive);
    const landed = smooth(0.9, 1.0, arrive) * (1 - smooth(0.0, 0.12, leave));
    const closeBy = dist < W.R * 3;
    updateFeatures(W.features, closeBy ? grow : 0, t, W.feature === 'orbs');
    updateFeatures(W.spores, closeBy ? grow : 0, t, true);
    W.motes.visible = landed > 0.002;
    W.motes.material.uniforms.uAmt.value = landed;
    if (W.auroraMesh) { W.auroraMesh.visible = landed > 0.002; W.auroraMesh.material.uniforms.uAmt.value = landed * W.aurora; }
  });

  // depth range follows the altitude
  const nearPlane = Math.min(20, Math.max(0.04, alt * 0.02));
  if (Math.abs(camera.near - nearPlane) / nearPlane > 0.1) { camera.near = nearPlane; camera.updateProjectionMatrix(); }

  applySections(P);
  composer.render();

  // keep it fluid: lower the resolution on slow machines
  frameCount++;
  if (dt > 0.026) slowFrames++;
  if (frameCount % 90 === 0) {
    if (slowFrames > 45 && pixelRatio > 0.7) setPixelRatio(pixelRatio - 0.25);
    slowFrames = 0;
  }
  if (!root.classList.contains('world-ready') && frameCount > 2) root.classList.add('world-ready');
  requestAnimationFrame(frame);
}

function setPixelRatio(pr) {
  pixelRatio = pr; uPR.value = pr;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
}
window.addEventListener('resize', resize);
resize();
applySections(P);
requestAnimationFrame(frame);
