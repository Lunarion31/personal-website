// Greenery: Poly Haven CC0 scans (fern, calathea, anthurium, sorrel, a weed, periwinkle vines,
// celandine and wildflowers) growing in "beds" pinned to
// page elements. Mark an element with data-plants:
//   data-plants="band"     a strip of plants growing up from just above its top edge, a big grove
//                          at one end and smaller ones along it (section headers)
//   data-plants="corners"  two clumps at its bottom corners (the hero)
//   data-plants="ceiling"  clumps hanging down from its top edge in the two top corners (the hero)
//   data-plants-avoid=".a, .b"  fixed elements (the header) the leaves fade out around, so text stays readable
//   data-plants="cover"    plants rooted at data-plants-root (or just below the element) growing up
//                          over it (the name board; front layer only)
//   data-plants="creep"    like cover, but the plants grow in as it scrolls into view (the footer name)
//   data-plants="floor"    a bed across its whole width, rooted just below its bottom edge and
//                          clipped to its box (contact cards; front layer only)
//   data-plants-layer="front"  draw this bed on a second canvas above the page content, for
//                          beds inside opaque areas like the footer
//   (MODELS: size scales a small species up; front keeps it ahead of the taller leaves so it isn't buried)
//   planBeds arranges every bed; PLANTING is what grows in each season.
//   data-plants-fill=".85" plant a band closer together (0..1); on corners and ceiling beds it
//                          carries the planting across the whole width
//   data-plants-h="180"    how tall the bed grows, in px (optional)
//   data-plants-sink="30"  push the roots down past the edge, so an opaque element hides them
// Fixed WebGPU layers follow their beds as you scroll.
// Falls back to WebGL2, respects the Off setting and Save-Data, and waits for the landing
// to finish before it appears. Soft finish: depth of field, a gentle glow, a warm grade
// and film grain.
import * as THREE from 'three/webgpu';
import { positionLocal, positionView, vertexColor, time, sin, vec3, vec4, float, uniform, instanceIndex, bufferAttribute, instancedBufferAttribute, pass, mix, luminance, max, materialColor, materialRoughness, materialMetalness, positionWorld, normalWorld, smoothstep, mrt, output, diffuseColor, normalView, vec2, abs, min, length, screenCoordinate, step, uv, texture } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadPlantSky } from './plant-sky.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { plantDepthOfField } from './plant-dof.js?v=2';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

const BASE = '/assets/plants/';
const MODELS = [                       // what goes where is in PLANTING, below
  { id: 'fern_02' },
  { id: 'calathea_orbifolia_01' },
  { id: 'anthurium_botany_01' },
  { id: 'shrub_sorrel_01' },
  { id: 'weed_plant_02' },
  { id: 'periwinkle_plant' },
  { id: 'flower_gazania', size: .3 },   // orange daisies hanging from the ceilings (its models are ~1.5 m tall)
  { id: 'flower_hydrangea', size: 1.8, maps: ['diff', 'diff2'] },   // blue and purple lacecap hydrangea sprigs among them (ffish.asia CC0 scan, textured)
  { id: 'flower_hydrangea_big', size: 1.9, maps: ['diff'] },   // and mophead hydrangea, H. macrophylla (ffish.asia CC0 scan, textured)
  { id: 'celandine_01', size: 1.5, front: true },        // small yellow star flowers (trial)
  { id: 'flower_ursinia' },
  { id: 'flower_empodium' },
  { id: 'tree_fir', snowy: true },   // December only: nine firs (LOLIPOP's "Fir trees pack" on Fab), needles and a flat bark strip baked into one atlas
  { id: 'snow_pile', maps: [], frost: false, tone: .78 },   // December only: two snow piles (Quixel Megascans scans on Fab), dimmed to stay out of the glow pass
  { id: 'snow_bank', maps: [], frost: false, tone: .78 },   // December only: a long snow embankment with rocks (Quixel Megascans scan on Fab), laid end to end along the bands
  { id: 'poinsettia' },   // December only: red poinsettias ("Poinsettia" by Lassi Kaukonen, CC BY, Sketchfab) at the ends of the beds, where the hydrangeas go the rest of the year
  { id: 'moss_01', size: 2.4, front: true },   // moss cushions (Poly Haven CC0 strands, scattered by the old scripts/build-moss.py); unused in December now
  { id: 'fir_bough', back: true },   // December only: three clumps of fir sprigs hanging from the hero's ceiling, cards cut from LOLIPOP's 4K branch atlas (the firs' own)
  { id: 'holly_hang' },
  { id: 'flower_daffodil' },      // spring only: rush daffodils (Quixel Megascans on Fab)
  { id: 'flower_poppy', size: .8 },   // spring only: field poppies (Quixel Megascans on Fab)
  { id: 'flower_lily_valley' },   // spring only: lily of the valley (Quixel Megascans on Fab)
  { id: 'flower_azalea', maps: [] },        // spring only: an azalea sprig hanging from the ceilings (Fab)
  { id: 'snail_vine', maps: [] },           // spring only: snail vine trailing from the ceilings (Fab)
  { id: 'cherry_branch', size: 1.2, maps: ['diff'] },   // spring only: Yoshino cherry branches in blossom (Fab; untextured, so a two-tone swatch), stood upright at 0.45 m
  { id: 'palm_tree', size: 1.05 },     // summer only: a fan palm (Fab), bark and fronds packed into one atlas
  { id: 'beach_rocks', size: .32, maps: [], frost: false, tone: .8 },   // summer only: a scanned cluster of shore rocks (Fab)
  { id: 'beach_sand', size: .22, maps: [], frost: false, tone: .4 },    // summer only: a scanned sand drift (Fab), laid along the bands like December's snow bank   // December only: three holly sprigs hanging from the ceilings (floraZia's CC0 Ilex twigs wearing Zacxophone's scanned holly leaf), one atlas
];
const CUTOUT = new Set(['moss_01', 'celandine_01', 'flower_gazania', 'tree_fir', 'fir_bough', 'palm_tree', 'flower_daffodil', 'flower_poppy', 'flower_lily_valley', 'snail_vine']);   // leaf cards whose diffuse carries an alpha cut-out (PNG)
const HYDRANGEAS = ['flower_hydrangea', 'flower_hydrangea_big'].map(id => MODELS.findIndex(m => m.id === id));
const PINE = MODELS.findIndex(m => m.id === 'tree_fir');
const SNOW = MODELS.findIndex(m => m.id === 'snow_pile');
const BANK = MODELS.findIndex(m => m.id === 'snow_bank');
const POINSETTIA = MODELS.findIndex(m => m.id === 'poinsettia');
// Summer (?season=summer, experimental): the same wood as December's, but palms on sand among shore rocks.
const coast = window.season === 'summer';
const PALM = MODELS.findIndex(m => m.id === 'palm_tree');
const CHERRY = MODELS.findIndex(m => m.id === 'cherry_branch');
const ROCKS = MODELS.findIndex(m => m.id === 'beach_rocks');
const SAND = MODELS.findIndex(m => m.id === 'beach_sand');
const meadow = window.season === 'spring';
// What each season plants, by its place in the bed. Beds are planted like a border: `back` is the
// tall row behind (December and summer stand trees there instead), `middle` the ferns and flowers,
// `front` the low edging. `hang` is for ceilings (`heroHang`, the hero's own). The board's bed is
// packed dense, so it draws from the cheapest models (3k-6k triangles; anthurium is 67k): `board`
// beside the letters, `word` under them, where a fern would cover them. Numbers are how often each is picked.
const PLANTING = window.december ? {
  middle: { fern_02: 1 },
  front: { shrub_sorrel_01: 5, celandine_01: 3 },   // no ground moss: the snow covers the floor, and the room goes to trees
  heroHang: { holly_hang: 1, fir_bough: 1 },
  hang: { fern_02: 8, moss_01: 6 },
  board: { fern_02: 4, shrub_sorrel_01: 6 }, word: { shrub_sorrel_01: 4 },
} : meadow ? {   // a meadow after the rain
  back: { flower_poppy: 5, flower_daffodil: 3, fern_02: 3 },
  middle: { flower_daffodil: 5, flower_lily_valley: 4, flower_poppy: 2, fern_02: 1 },
  front: { celandine_01: 3, shrub_sorrel_01: 3, flower_lily_valley: 1 },
  hang: { cherry_branch: 10, flower_azalea: 3, snail_vine: 3, flower_gazania: 1, fern_02: 2 },
  board: { flower_lily_valley: 4, flower_daffodil: 3, shrub_sorrel_01: 3 }, word: { shrub_sorrel_01: 4, flower_lily_valley: 1 },
} : {
  back: { fern_02: 6, calathea_orbifolia_01: 5, anthurium_botany_01: 2 },
  middle: { fern_02: 5, calathea_orbifolia_01: 3, flower_ursinia: 3, flower_empodium: 4, periwinkle_plant: 1 },
  front: { shrub_sorrel_01: 5, flower_empodium: 3, weed_plant_02: 3, celandine_01: 3, flower_ursinia: 2 },
  hang: { fern_02: 8, calathea_orbifolia_01: 4, anthurium_botany_01: 2, weed_plant_02: 1, flower_gazania: 12, flower_hydrangea: 5, flower_hydrangea_big: 4 },
  board: { fern_02: 5, shrub_sorrel_01: 2, flower_empodium: 10 }, word: { shrub_sorrel_01: 2, flower_empodium: 10 },
};
const REF = .4;                        // a 0.4 m plant fills the bed's full height

const root = document.documentElement;
const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
const qualityKey = 'jamie-plant-quality';
// Plant quality, picked in the command palette: off, low (the default), full, or gpu
// ("I paid for the GPU": supersampled, sharper shadows and a denser planting).
let quality = new URLSearchParams(location.search).get('plant-quality');
try { quality = localStorage.getItem(qualityKey) ?? quality; } catch {}
if (quality === 'optimized') quality = 'low';   // the old name
if (!['off', 'low', 'full', 'gpu'].includes(quality)) quality = 'low';
const fullQuality = quality === 'full' || quality === 'gpu', gpuQuality = quality === 'gpu';
const skip = quality === 'off' || navigator.connection?.saveData;
const all = [...document.querySelectorAll('[data-plants]')];
const layers = [all.filter(el => el.dataset.plantsLayer !== 'front'), all.filter(el => el.dataset.plantsLayer === 'front')];

// Rochester's weather (weather.js): how wet the leaves are, how much snow sits on them, and how
// hard the wind blows. Shared by both layers; eased in draw() so a change washes over.
const wetU = uniform(0), snowU = uniform(0), windU = uniform(1);
const wx = { wet: 0, snow: 0, wind: 1, sun: 1, night: false, first: true };
function readWeather() {
  const w = window.siteWeather || { kind: 'off', amount: 0, wind: 10 };
  const wetKind = w.kind === 'rain' || w.kind === 'storm';
  wx.wet = wetKind ? .6 + .4 * (w.kind === 'storm' ? 1 : w.amount) : w.kind === 'fog' ? .3 : 0;
  // December (december.js) snows when the sky is dry, so a light frost settles on the leaves too.
  const festive = window.december && ['clear', 'cloudy', 'fog'].includes(w.kind);
  wx.snow = w.kind === 'snow' ? .55 + .35 * w.amount : festive ? .62 : 0;
  wx.wind = w.kind === 'off' ? 1 : Math.min(2.2, Math.max(.6, .6 + w.wind / 30));
  wx.sun = { clear: 1.1, cloudy: .55, rain: .42, storm: .3, snow: .65, fog: .45 }[w.kind] ?? 1;
  wx.night = !!w.night;
}
readWeather();
document.addEventListener('siteweather', readWeather);
// Night mode for the plants (a palette toggle): the sun and sky go almost dark, the hanging lights
// come on, and GPU mode's bounce light is turned up so the glow between the leaves shows.
let plantNight = false;
try { plantNight = localStorage.getItem('jamie-plant-night') === '1'; } catch {}
addEventListener('plants-night', e => { plantNight = !!e.detail; });

// The first time someone lands on a page with plants (on a device that would draw them), a note
// asks whether to keep them: they're the heaviest thing on the site. The answer is remembered
// (as the plant quality: "low" to keep, "off" to drop) and can be changed later in the palette.
// Turning them off takes effect at once, whether or not the plants have appeared yet.
let optedOut = false;
const live = [];   // each layer's renderer and element, so opting out can tear them down
window.plantRenderStats = () => live.map(({ stats }) => ({ ...stats }));
addEventListener('plants-off', () => {
  optedOut = true;
  for (const { dispose } of live.splice(0)) dispose();
  root.classList.remove('plants-loading');
  document.getElementById('plants-quality')?.setAttribute('hidden', '');
});
function askAboutPlants() {
  let asked = true;
  try { asked = localStorage.getItem(qualityKey) !== null; } catch {}
  if (asked || new URLSearchParams(location.search).has('plant-quality')) return;
  const note = document.createElement('aside');
  note.className = 'eggs-note plants-note';
  note.setAttribute('role', 'dialog');
  note.setAttribute('aria-label', 'Plants');
  note.innerHTML = `<div>
      <p>The plants here are real 3D models, and they're the heaviest thing on the site. On a slower device, turn them off.</p>
      <div class="plants-note-choices"><button type="button" data-keep>Keep them</button><button type="button" data-off>Turn them off</button></div>
      <span class="eggs-tally">You can change this any time with <kbd>⌘K</kbd>.</span>
    </div>`;
  const answer = level => {
    try { localStorage.setItem(qualityKey, level); } catch {}
    note.classList.remove('on');
    setTimeout(() => note.remove(), 500);
    if (level === 'off') dispatchEvent(new Event('plants-off'));
  };
  note.querySelector('[data-keep]').addEventListener('click', () => answer('low'));
  note.querySelector('[data-off]').addEventListener('click', () => answer('off'));
  document.body.append(note);
  requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add('on')));
}
if (!skip && all.length) askAboutPlants();

const modelPath = id => BASE + id + '/' + id;
// Every plant file's address: the small textures on Low, and a version so browsers can keep the files
// for good (vercel.json). Change a file in assets/plants and the number has to go up.
const plantFile = url => /^(blob|data):/.test(url) ? url : (fullQuality ? url : url.replace(/_1k\.(jpg|png)$/, '_web.webp')) + '?v=2';
// The models are packed small for the download: meshopt, with whole-number positions. Each packed mesh
// sits on a node of its own that scales it back to size. unpack() does that to the vertices once, so
// everything after it works with plain geometry.
const gltfLoader = manager => new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
function unpack(scene) {
  const packed = [], done = new Set();
  scene.traverse(o => { if (o.userData.packed) packed.push(o); });
  for (const node of packed) {
    const size = node.scale.x, from = node.position.toArray();
    node.traverse(({ geometry }) => {
      if (!geometry || done.has(geometry)) return;
      done.add(geometry);
      for (const [name, a] of Object.entries(geometry.attributes)) {
        const n = a.itemSize, plain = new Float32Array(a.count * n), place = name === 'position';
        for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) {
          const v = a.getComponent(i, c);
          plain[i * n + c] = place ? v * size + from[c] : v;
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(plain, n));
      }
      geometry.boundingBox = geometry.boundingSphere = null;
    });
    node.scale.setScalar(1);
    node.position.set(0, 0, 0);
  }
  return scene;
}
// December's garland, bow, holly and glitter ball (the front layer hangs them).
let trims;
const loadTrims = () => trims ??= Promise.all(['garland', 'bow', 'holly_sprig', 'ball']
  .map(name => gltfLoader().loadAsync('/assets/xmas/' + name + '.glb?v=3').then(g => unpack(g.scene))))
  .catch(error => { trims = undefined; throw error; });
const warmedModels = new Map();
const modelLoads = new Map();
const plantIdle = () => new Promise(resolve => {
  if (window.requestIdleCallback) requestIdleCallback(resolve, { timeout: 250 });
  else setTimeout(resolve, 0);
});

if (!skip && all.length) {
  const toggle = document.getElementById('plants-quality');
  if (toggle) {
    toggle.hidden = false;
    toggle.setAttribute('aria-pressed', String(fullQuality));
    toggle.addEventListener('click', () => {
      const next = fullQuality ? 'low' : 'full';
      try {
        localStorage.setItem(qualityKey, next);
      } catch {
        const url = new URL(location.href);
        url.searchParams.set('plant-quality', next);
        location.replace(url);
        return;
      }
      // Multisampling is a renderer creation setting. Reload to rebuild both layers once.
      location.reload();
    });
  }
  root.classList.add('plants-loading');
  startPlants();
}

function waitForReveal() {
  return new Promise(resolve => {
    const observer = new MutationObserver(check);
    function check() {
      if (!optedOut && root.matches('.pre, .forming, .vt-morph')) return;
      observer.disconnect();
      removeEventListener('plants-off', check);
      resolve();
    }
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    addEventListener('plants-off', check);
    check();
  });
}

async function startPlants() {
  let mounted = waitForReveal();
  try {
    await plantIdle();
    if (optedOut) return;
    const plans = layers.map(planBeds);
    if (root.classList.contains('pre')) preloadAssets(plans);
    const assets = Promise.all([loadPlantSky(), loadModels(plans)]);
    // Once the plants are in, fetch the decorations while the back layer gets ready.
    if (window.december && layers[1].length && document.querySelector('[data-garland], [data-sprig]')) assets.then(loadTrims).catch(() => {});
    for (const [front, beds] of layers.entries()) {
      if (!beds.length || optedOut) continue;
      if (front && layers[0].length) await plantIdle();
      if (optedOut) break;
      const mount = await grow(beds, Boolean(front), assets);
      if (mount) mounted = mounted.then(mount).catch(error => console.warn('plants:', error));
    }
  } catch (error) {
    console.warn('plants:', error);
  } finally {
    warmedModels.clear();
    if (!optedOut) await mounted;
    root.classList.remove('plants-loading');
  }
}

function preloadAssets(plans) {
  loadPlantSky().catch(() => {});
  for (const index of usedModels(plans)) {
    const { id } = MODELS[index];
    const path = modelPath(id);
    const urls = [plantFile(path + '.gltf'), plantFile(path + '.bin')];
    for (const map of MODELS[index].maps || ['diff', 'nor_gl', 'arm']) {
      urls.push(plantFile(`${BASE}${id}/textures/${id}_${map}_1k.${map === 'diff' && CUTOUT.has(id) ? 'png' : 'jpg'}`));
    }
    // Keep the response bodies for the loader itself. The HTTP cache and a preload hint
    // cannot guarantee reuse across Three's file and image requests.
    warmedModels.set(index, Promise.all(urls.map(async url => {
      try {
        const response = await fetch(url, { priority: 'low' });
        if (response.ok) return [new URL(url, location.href).href, await response.blob()];
      } catch {} // Let the loader make its normal request if warming failed.
      return null;
    })));
  }
}

function usedModels(plans) {
  return new Set(plans.flatMap(plan => plan.picks.map(pick => pick.model)));
}

async function loadModels(plans) {
  const models = new Map();
  await Promise.all([...usedModels(plans)].map(async index => {
    // One dropped file would leave the whole page bare, so each model gets a second try.
    const again = () => new Promise(r => setTimeout(r, 800)).then(() => loadModel(index));
    if (!modelLoads.has(index)) modelLoads.set(index, loadModel(index).catch(again).catch(error => {
      modelLoads.delete(index);
      throw error;
    }));
    models.set(index, await modelLoads.get(index));
  }));
  return models;
}

async function loadModel(index) {
  const warmed = await warmedModels.get(index);
  warmedModels.delete(index);
  const bodies = new Map((warmed || []).filter(Boolean));
  const objectURLs = new Map();
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    const filename = plantFile(url);
    const key = new URL(filename, location.href).href;
    if (!bodies.has(key)) return filename;
    if (!objectURLs.has(key)) objectURLs.set(key, URL.createObjectURL(bodies.get(key)));
    return objectURLs.get(key);
  });
  try {
    const gltf = await gltfLoader(manager).loadAsync(modelPath(MODELS[index].id) + '.gltf');
    unpack(gltf.scene);
    const variants = [];
    gltf.scene.traverse(src => {
      if (!src.isMesh) return;
      const geo = src.geometry.clone();
      geo.computeBoundingBox();
      const b = geo.boundingBox, height = b.max.y - b.min.y;
      geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      variants.push({ geo, height, material: src.material });
    });
    return variants;
  } finally {
    for (const url of objectURLs.values()) URL.revokeObjectURL(url);
  }
}

function bedHeight(el, r = el.getBoundingClientRect()) {
  const kind = el.dataset.plants;
  return Number(el.dataset.plantsH) || (kind === 'corners' ? 280 : kind === 'floor' ? r.height * .36 : kind === 'cover' ? r.height * 1.25 : kind === 'creep' ? r.height * .7 : 170);
}

// Arranges every bed. Nothing is scattered: each bed gets a few groves, one of them clearly the
// biggest, with the ground falling away between them. A grove is a tall plant with shorter ones at
// its shoulders and the bed's flowers gathered at its foot. Plants of a kind grow in drifts, the
// tall ones stay behind the low ones, and the tall ones keep clear of whatever is written above.
function planBeds(beds) {
  const picks = [], forest = !!window.december;
  let seed = 7;
  const rand = (a = 0, b = 1) => a + (((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * (b - a);
  const modelOf = id => MODELS.findIndex(m => m.id === id);
  const lerp = (a, b, t) => a + (b - a) * t;

  // The lines of text on the page (and the terminal panels), so a bed can tell how much open room it has above it.
  let written = null;
  const roomAbove = (el, bottom) => {
    if (!written) {
      written = [];
      const range = document.createRange();
      for (const panel of document.querySelectorAll('main figure')) written.push({ el: panel, r: panel.getBoundingClientRect() });
      for (const part of document.querySelectorAll('main, footer')) {
        const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const node = walk.currentNode;
          if (!node.data.trim() || node.parentElement.closest('[aria-hidden="true"], [hidden], script, style, textarea, dialog')) continue;
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) if (r.width > 4) written.push({ el: node.parentElement, r });
        }
      }
    }
    const avoid = el.dataset.plantsAvoid;
    const near = written.filter(t => t.r.bottom < bottom - 20 && t.r.bottom > bottom - 420 && !(avoid && t.el.closest(avoid)));
    return (x, half) => near.reduce((room, { r }) => r.right + 8 > x - half && r.left - 8 < x + half ? Math.min(room, bottom - r.bottom - 14) : room, 420);
  };

  let cards = 0, main = 0;
  beds.forEach((el, bi) => {
    const kind = el.dataset.plants, box = el.getBoundingClientRect(), w = box.width || 1, h = bedHeight(el, box);
    const hero = !!el.closest('.hero'), fill = Number(el.dataset.plantsFill) || 0;   // data-plants-fill: how full the middle is, 0..1
    const hang = kind === 'ceiling', creep = kind === 'creep';
    const foot = kind === 'band' && !!el.closest('[data-plants="corners"]');   // the low edge in front of a footer's wood
    // December stands firs in its ground beds, summer palms. The floor under them is a little
    // sparser than the usual beds', to pay for them (1-13k triangles apiece).
    const wood = (forest || coast) && (kind === 'band' || kind === 'corners' || creep);
    const small = w < 600 ? .74 : 1;   // the biggest things are a little smaller on a phone
    const px = n => n / w;   // screen pixels to u, so a grove is the same size on a phone
    const add = (id, variant, plant) => picks.push({ model: typeof id === 'number' ? id : modelOf(id), variant,
      plant: { bed: bi, ry: rand(0, 6.283), ...plant, ...(creep && !plant.still ? { wait: rand(0, 1), g: 0 } : {}) } });

    const lit = 'plantsLights' in el.dataset ? .12 : 0;   // a bed with bulbs in it: the snow and the flowers sit back from them, or they bleach
    // A Wellp prop, or summer's beach chair, gets a clearing to stand in.
    const gift = el.dataset.wellpAt ? { u: Number(el.dataset.wellpAt), half: px(Math.min(80, 34 + Number(el.dataset.wellpSize || 60) * .3)) }
      : coast && 'coast' in el.dataset ? { u: .16, half: px(90) } : null;
    const cleared = u => gift && Math.abs(u - gift.u) < gift.half;

    const room = kind === 'band' || (kind === 'corners' && fill) ? roomAbove(el, kind === 'band' ? box.top : box.bottom) : () => Infinity;

    // How much to shrink something this tall (a share of the bed's height) standing at u, so it stays
    // under whatever is written there; `least` is as far as it goes.
    const under = (u, tall, half, least) => Math.max(least, Math.min(1, room(box.left + u * w, half) / (tall * h)));

    // The groves: where, how big (1 is the bed's full height), how far they spread, and which way they lean.
    let groves = [], floor = .3, from = -.03, to = 1.03;
    const grove = (u, s, spread = 170, lean = u < .5 ? 1 : -1) => {
      if (gift && Math.abs(u - gift.u) < gift.half + px(60)) u = gift.u + (gift.u > .5 ? -1 : 1) * (gift.half + px(80));
      groves.push({ u, s, r: px(spread), lean });
    };
    const nameEnd = creep ? Math.min(.86, parseFloat(getComputedStyle(el).fontSize) * 2.3 / w) : 0;   // where the footer's name stops
    if (kind === 'band' && !foot) {
      // The big grove goes to the end with more open room above it. If they're much the same, across
      // from the Wellp prop, or else the other end from the band before.
      const half = Math.min(190, w / 4), left = room(box.left + half, half), right = room(box.right - half, half);
      main = Math.abs(left - right) > 50 ? +(right > left) : gift ? +(gift.u < .5) : 1 - main;
      const side = (u, end) => end ? 1 - u : u;
      grove(side(Math.min(px(190), .19), main), 1, 200);
      grove(side(Math.min(px(80), .07), 1 - main), .78, 170);
      // One more in between on a wide window, off the middle, and another for every 620px after that.
      const more = Math.floor((w - 280) / 620);
      for (let j = 0; j < more; j++) grove(side(lerp(.16, .94, (j + .62) / (more + .1)), main), j & 1 ? .8 : .66, 150, j & 1 ? -1 : 1);
      floor = .3 + fill * .2;
    } else if (foot) {
      grove(.2, .8, 220); grove(.86, 1, 200); floor = .45;
    } else if (kind === 'corners' && fill) {   // a wood with a valley in the middle
      grove(px(110), 1, 260); grove(1 - px(70), .86, 240);
      if (w > 700) { grove(.27, .66, 190, -1); grove(.76, .6, 180); }
      if (w > 1100) grove(.55, .4, 160);
      floor = .3;
    } else if (kind === 'corners') {   // the hero: both edges, nothing under the text and the board
      grove(-px(6), .86, 190); grove(1.005, 1, 230); floor = 0;
    } else if (kind === 'cover') {   // the board: low under the letters, a mound past them
      grove(.9, 1, w * .17); floor = 0; from = .16; to = 1.06;
    } else if (creep) {   // the footer's name: low under the letters, the grove in the open space after them
      grove(lerp(nameEnd, 1.02, .5), 1, Math.max(120, (1 - nameEnd) * w * .5), -1); grove(-px(14), .5, 90); floor = .3;
    } else if (kind === 'floor') {   // the cards: one low corner each, zigzagging across the grid
      grove(cards++ & 1 ? .94 : .06, 1, Math.min(w * .5, 210)); floor = .16; from = .03; to = .97;
    }
    const rise = u => groves.reduce((top, g) => Math.max(top, g.s * Math.exp(-(((u - g.u) / g.r) ** 2))), 0);

    // n places along the bed, evenly spread with a little slack, closer together where `dense` is higher.
    const places = (n, dense) => {
      const steps = 240, sum = [0], out = [];
      for (let i = 0; i < steps; i++) sum.push(sum[i] + Math.max(0, dense(lerp(from, to, (i + .5) / steps))));
      for (let j = 0, i = 0; j < n; j++) {
        const at = (j + rand(.12, .88)) / n * sum[steps];
        while (i < steps - 1 && sum[i + 1] < at) i++;
        out.push(lerp(from, to, (i + (at - sum[i]) / (sum[i + 1] - sum[i] || 1)) / steps));
      }
      return out;
    };
    // Which plant goes here: each stretch of a row is mostly one kind, so they read as drifts.
    const drift = (set, stretch) => {
      const names = Object.keys(set), kinds = new Map(), off = rand();
      const draw = not => {
        const others = names.filter(n => n !== not || names.length === 1);
        let r = rand(0, others.reduce((a, n) => a + set[n], 0));
        return others.find(n => (r -= set[n]) <= 0) || others[0];
      };
      return u => {
        const zone = Math.floor(u * w / stretch + off + (rand() < .2 ? (rand() < .5 ? 1 : -1) : 0));
        if (!kinds.has(zone)) kinds.set(zone, draw(kinds.get(zone - 1)));
        return kinds.get(zone);
      };
    };

    const count = Math.round((wood ? .7 : 1) * (gpuQuality ? 1.35 : 1) * w / (fill ? 20 - fill * 8 : kind === 'corners' || kind === 'floor' ? 30 : kind === 'cover' ? 15 : creep ? 22 : hang ? (forest && hero ? 23 : 16) : 24));   // December's hero ceiling: fewer, so the holly reads in front of the fir

    if (hang) {
      // Longest at the outer corners, shorter toward the middle, with a gentle scallop along the hem.
      const reach = fill ? .5 : Math.max(.28, Math.min(.36, px(150))), set = hero && PLANTING.heroHang || PLANTING.hang, kindAt = drift(set, forest && hero ? 46 : 120);
      const edge = u => Math.min(1, Math.max(0, Math.min(u, 1 - u)) / reach);   // 0 at a corner, 1 where the leaves stop
      for (const u of places(count, u => fill ? 1 : Math.max(0, 1 - edge(u) * .55) * (Math.min(u, 1 - u) < reach ? 1 : 0))) {
        const hem = (fill ? lerp(1, .45, edge(u) ** .8) : lerp(1, .4, edge(u) ** 1.2)) * (1 + .13 * Math.sin(u * w / 46));
        add(kindAt(u), rand(), { u, z: rand(-.4, .2), rise: hem * rand(.78, 1), most: fill ? 1.45 : 1.15 });
      }
    } else if (kind === 'cover') {
      const mound = drift(PLANTING.board, 90), word = drift(PLANTING.word, 120);
      for (const u of places(count, u => u < .66 ? .8 : .7 + rise(u) * .5)) {
        const letters = u < .66, id = (letters ? word : mound)(u);
        // The board's flowers stand half again as tall, up where they show over its edge.
        const k = letters ? lerp(.3, .52, (u - .16) / .5) * rand(.85, 1.1) : lerp(.42, 1, rise(u)) * rand(.82, 1.08);
        add(id, rand(), { u, z: letters ? rand(-.3, .2) : lerp(.2, -.3, rise(u) * rand(.5, 1)), k: k * (id === 'flower_empodium' ? 1.5 : 1) });
      }
    } else {
      const top = wood || !PLANTING.back ? 0 : .3;   // the share of the bed that's back row
      if (top) {
        const kindAt = drift(PLANTING.back, 150);
        for (const u of places(Math.round(count * top), u => floor + rise(u))) if (!cleared(u)) {
          const s = Math.max(floor, rise(u));
          const tall = lerp(.3, 1, s) * rand(.86, 1.08) * (creep && u < nameEnd ? .55 : 1);
          add(kindAt(u), rand(0, .62), { u, z: rand(-.4, -.18), rise: tall * under(u, tall, 45, .5), most: 1.2 });
        }
      }
      const middle = drift(PLANTING.middle, 130), front = drift(PLANTING.front, 100);
      const mid = Math.round(count * (wood ? forest ? .2 : .42 : .32)), low = Math.round(count * (1 - top)) - mid;
      for (const u of places(mid, u => floor * (forest ? .3 : 1) + rise(u) * 1.2)) if (!cleared(u)) {
        const tall = lerp(.24, .62, Math.max(floor, rise(u))) * rand(.8, 1.1) * (creep && u < nameEnd ? .7 : 1);
        add(middle(u), rand(), { u, z: rand(-.16, .02), rise: tall * under(u, tall, 45, .5), most: 1.2 });
      }
      for (const u of places(low, u => floor * (forest ? .5 : 1) + rise(u))) {
        if (cleared(u) && rand() < .7) continue;
        add(front(u), rand(), { u, z: rand(.04, .22), rise: lerp(.16, .36, Math.max(floor, rise(u))) * rand(.75, 1.15), most: 1.4 });
      }
    }

    // Summer and spring: a row of palms, or cherry branches in blossom, behind the split-flap board,
    // tallest at the far end and stepping down toward the text. They go in the hero's corner bed
    // (behind the page), spaced across the board's span.
    const board = (coast || meadow) && kind === 'corners' && hero && document.querySelector('.hero [data-plants="cover"]');
    if (board) {
      const b = board.getBoundingClientRect(), left = (b.left - box.left) / w, right = (b.right - box.left) / w;
      const n = Math.max(3, Math.round(b.width / (meadow ? 140 : 220)));
      for (let j = 0; j < n; j++) {
        const t = (j + .5) / n, step = 1.1 - t * (meadow ? .5 : .26) + (j & 1 ? -.08 : .04);
        add(meadow ? CHERRY : PALM, rand(), { u: lerp(left, right, t) + rand(-.02, .02), z: rand(-.45, -.3), k: (meadow ? 1.16 : .37) * step });
      }
    }

    if (wood) {
      // One stand of trees, each [px from the middle toward the lean, height as a share of the bed's,
      // z, young]. If there's writing above any of them the whole stand is shorter, down to a point.
      const stand = (g, trees) => {
        trees = trees.map(([x, tall, z, young]) => [g.u + px(x * rand(.88, 1.12)) * g.lean, tall * rand(.94, 1.06), z, young]).filter(([u]) => !cleared(u));
        const fit = Math.min(...trees.map(([u, tall]) => under(u, tall, tall * h * .2, .48)), 1);
        for (const [u, tall, z, young] of trees) add(coast ? PALM : PINE, young ? rand(.68, .99) : rand(0, .65), { u, z, rise: tall * fit, most: 9, least: .1, still: true });
      };
      const up = coast ? 1.25 : 1;   // palms carry their crowns high
      for (const g of groves) {
        const s = g.s * up, t = creep ? g.s * 1.18 : s * (fill && kind === 'corners' ? 1.16 * small : 1.4);   // the footer's canvas is cut off just above that
        // The hero's left stand steps down behind the board; its right one frames the text.
        if (hero) stand(g, [[0, (g.lean > 0 ? 1.02 : 1.2) * up, -.1], [66, .8 * up, -.18], [28, .5, -.02, true], [128, .52, -.1, true]]);
        else if (foot) stand(g, [[60, .55 * s, -.05, true], [-90, .42 * s, -.02, true]]);
        else stand(g, [[0, t, -.08], [58 + 26 * g.s, t * .62, -.03], [-46 - 36 * g.s, t * .78, -.17], [104 + 44 * g.s, t * .34, 0, true],
          ...(g.s > .9 ? [[-168, t * .54, -.09], [36, t * .5, -.24]] : [])]);
      }
      // A snowdrift in the open past each grove, on the side it leans to, and low ones around its feet.
      const drifts = coast ? ROCKS : SNOW, mounds = [];
      for (const g of groves) {
        const mound = g.u + px(140 + 130 * g.s) * g.lean;
        if (mounds.every(m => Math.abs(m - mound) > px(260))) {
          mounds.push(mound);
          add(drifts, rand(.55, .95), { u: mound, z: rand(-.02, .04), k: lerp(.55, .95, g.s), still: true });
        }
        add(drifts, rand(0, .45), { u: g.u - px(60) * g.lean, z: rand(.03, .1) - lit, k: lerp(.8, 1.15, g.s), still: true });
        add(drifts, rand(0, .45), { u: g.u + px(70) * g.lean, z: rand(-.02, .03), k: lerp(.8, 1.1, g.s), still: true });
      }
      // The bands between sections lie on a snow embankment: copies end to end along the front,
      // overlapping a little, each turned a touch so the joins don't line up.
      if (kind === 'band' || creep || (coast && kind === 'corners')) {
        const n = Math.max(2, Math.ceil(w / 230));
        for (let j = 0; j <= n; j++) add(coast ? SAND : BANK, 0, { u: j / n + rand(-.03, .03), z: rand(.16, .22), k: rand(1.25, 1.45), ry: (j & 1 ? Math.PI : 0) + rand(-.12, .12), still: true });
      }
    }

    // The colour: one bunch of hydrangeas per bed (poinsettias in December), big, middle and small,
    // at the foot of the main grove, and a single one answering it from the next.
    const flower = (u, size, z) => {
      if (cleared(u)) return;
      size *= small * under(u, size * small, size * h * .5, .6); z -= lit;
      add(forest ? POINSETTIA : HYDRANGEAS[(picks.length + bi) % 2], rand(), forest ? { u, z, rise: size, most: 9, least: .1 } : { u, z, k: size * .9 });
    };
    if (hang) {
      if (forest && !hero) return;
      flower(.115, .62, .1); flower(.165, .46, .14); flower(.89, .54, .1);
    } else if (kind === 'cover') {
      flower(.9, .66, -.02); flower(.955, .5, .08); flower(.83, .38, .12);
    } else if (kind === 'floor') {
      const g = groves[0];
      flower(g.u + px(18) * g.lean, .84, -.02);
      if (cards % 2) { flower(g.u + px(52) * g.lean, .62, .06); }
    } else if (groves.length) {
      const [g, other] = kind === 'corners' && hero ? [groves[1], groves[0]] : foot ? [groves[1], groves[0]] : groves;
      const by = hero ? 34 : creep ? Math.min(104, (1 - nameEnd) * w * .3) : 104, gap = 60 * small;
      flower(g.u + px(by) * g.lean, .68, .06); flower(g.u + px(by + gap) * g.lean, .48, .14); flower(g.u + px(by - gap) * g.lean, .4, .17);
      if (other && w > 600) flower(other.u + px(hero ? 20 : 74) * other.lean, .5, .1);
    }
  });
  return { picks, rand };
}

async function grow(beds, front, assets) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const layer = document.createElement('div');
  layer.className = 'plants-layer' + (front ? ' front' : '');
  const canvas = document.createElement('canvas');
  canvas.className = 'plants-canvas' + (front ? ' front' : '');
  layer.setAttribute('aria-hidden', 'true');
  layer.append(canvas);

  // GPU mode already supersamples the scene. Its final fullscreen triangle
  // needs neither an MSAA resolve nor a depth attachment on the canvas.
  const renderer = new THREE.WebGPURenderer({
    canvas, alpha: true, antialias: fullQuality && !gpuQuality, depth: !gpuQuality,
  });
  // A pixel budget per layer. Low: ~2.4 MP at up to 1.25× (soft foliage and its blur don't need
  // every pixel, and both layers render the whole viewport). Full: the screen's own density.
  // GPU: rendered half again past the screen's density and scaled down, for the cleanest edges.
  // The front layer (the garlands, the card holly, the beds over the page) holds the sharp, close
  // things, so on Low it gets a bigger budget: up to the screen's own density, ~6.5 MP.
  const ratio = () => gpuQuality ? Math.min(devicePixelRatio * 1.5, 3)
    : fullQuality ? devicePixelRatio
    : front ? Math.max(.6, Math.min(devicePixelRatio, 2, Math.sqrt(6.5e6 / (innerWidth * innerHeight))))
    : Math.max(.6, Math.min(devicePixelRatio, 1.25, Math.sqrt(2.4e6 / (innerWidth * innerHeight))));
  renderer.setPixelRatio(ratio());
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  await window.pageSettled;   // let a page transition finish before the GPU spins up
  const [[sky, models]] = await Promise.all([assets, renderer.init()]);
  // r181 removed the renderer wrapper. Keep the same fence for each backend.
  const backend = renderer.backend;
  const waitForGPU = () => backend.isWebGPUBackend
    ? backend.device.queue.onSubmittedWorkDone()
    : backend.utils._clientWaitAsync();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .05, 20);
  camera.position.set(0, 0, 1.6);

  // Three caches the lighting node by texture identity. Give each renderer its own
  // texture wrapper so it builds its own lighting map from the same decoded sky.
  scene.environment = sky.clone();
  scene.environment.mapping = THREE.EquirectangularReflectionMapping;

  // December: cold moonlight instead of warm sun, so the fairy lights do the warm work.
  const sun = new THREE.DirectionalLight(window.december ? 0xc9d7f2 : coast ? 0xffc47e : 0xfff1dc, 2.4);   // summer: a low golden-hour sun
  sun.position.set(-1.2, 1.6, 1.4);
  sun.castShadow = true;
  const shadowSize = gpuQuality ? 4096 : fullQuality ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.radius = 4;
  sun.shadow.bias = -.0004;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 1.2, bottom: -1.2, near: .1, far: 6 });
  scene.add(sun);

  // December, back layer: a fir wood in the distance behind the whole page. Three ranks of a
  // light fir (3k triangles, the pack's LOD2) stand along the bottom of the window, each further back, smaller
  // and lost deeper in cold fog (the depth of field blurs them too). The fog starts behind the
  // beds, so it never touches them. They drift a little as you scroll, the near rank most.
  let treeline = null;
  const RANKS = [{ z: -1.6, n: 11, f: [.15, .22] }, { z: -3.6, n: 16, f: [.12, .17] }, { z: -6.8, n: 24, f: [.09, .13] }];
  const woodTrees = [];
  if (!front && window.december) {
    let r = 11;
    const rr = (a, b) => a + ((r = (r * 16807) % 2147483647) / 2147483647) * (b - a);
    const share = fullQuality ? 1 : .75;
    RANKS.forEach((rank, ri) => {
      const n = Math.round(rank.n * share);
      for (let i = 0; i < n; i++) woodTrees.push({ ri, u: (i + rr(.1, .9)) / n * 1.1 - .05, f: rr(...rank.f), ry: rr(0, 6.283), dz: rr(-.3, .3) });
    });
    const farManager = new THREE.LoadingManager();
    farManager.setURLModifier(plantFile);
    gltfLoader(farManager).loadAsync(modelPath('tree_fir_far') + '.gltf').then(gltf => {
      let src = null; unpack(gltf.scene).traverse(o => { if (o.isMesh && !src) src = o; });
      if (!src || disposedLayer) return;
      // Unlit silhouettes: the tree's own colours, dimmed, sinking into the haze with distance.
      const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, map: src.material.map, alphaTest: .5 });
      // Near rank: dark, its snow catching a little light. Far rank: almost all haze.
      const far = smoothstep(2.8, 8.6, positionView.z.negate());
      const up = normalWorld.y.mul(.25).add(.75);   // a touch of shape: tops a little lighter
      // Snow on the up-facing needles, then the haze.
      const snowed = mix(materialColor.rgb, vec3(.62, .66, .72), smoothstep(.7, .98, normalWorld.y).mul(.35));
      mat.colorNode = vec4(mix(snowed.mul(hazeU.w).mul(up), hazeU.xyz, far.mul(.72).add(.12)), materialColor.a);
      treeline = new THREE.InstancedMesh(src.geometry, mat, woodTrees.length);
      treeline.frustumCulled = false;
      treeline.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(treeline);
      // The tree can arrive before the render loop is set up below; that first frame draws it anyway.
      if (loopReady) wake(true);
    }).catch(error => console.warn('plants: no treeline', error));
  }
  let disposedLayer = false, loopReady = false;
  const hazeU = uniform(new THREE.Vector4(.1, .13, .17, .45));   // haze colour (rgb) and how bright the trees are (w)
  function standWood() {
    if (!treeline) return;
    const dark = root.dataset.theme === 'dark';
    if (dark) hazeU.value.set(.068, .088, .12, .26); else hazeU.value.set(.74, .79, .84, .75);
    const span = Math.max(1, document.documentElement.scrollHeight - H);
    const p = Math.min(1, Math.max(0, scrollY / span)) - .5;
    woodTrees.forEach((t, i) => {
      const rank = RANKS[t.ri], z = rank.z + t.dz, halfH = (camera.position.z - z) * tan, halfW = halfH * camera.aspect;
      const s = t.f * 2 * halfH / .6;
      dummy.position.set((t.u * 2 - 1) * halfW, -halfH * 1.04 + p * halfH * (.12 - t.ri * .04), z);
      dummy.rotation.set(0, t.ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix(); treeline.setMatrixAt(i, dummy.matrix);
    });
    treeline.instanceMatrix.needsUpdate = true;
  }

  // December, front layer (over the page, so nothing covers them): garlands swagged across the top
  // of the sections marked data-garland.
  // Each swag is a strand of fir sprigs with fairy lights (norvedem's garland, bent into the curve)
  // pinned at both ends with a red bow
  // (cut from Jerovdl's wreath, CC BY) over two holly sprigs fanned out behind it (floraZia's scanned
  // Ilex twigs and berries, CC0, wearing Zacxophone's scanned holly leaf); a glitter ball (kons127, CC BY)
  // hangs from each dip on a thread. data-garland="kiss" hangs mistletoe from the middle dip
  // instead. All of it sits in the plants' scene, so it gets the same moonlight, fog and blur.
  const garlandEls = front && window.december ? [...document.querySelectorAll('[data-garland]')] : [];
  // data-garland-pin=".hero-planter": pin the bows to the face of that element instead of to the wall
  // with tacks and ribbon, so the whole garland hangs from it. The planter sits under this canvas, so
  // an invisible stand-in for it (depth only, no colour) hides the hero's plants that root behind it,
  // and the garland, a little nearer the camera, draws over it.
  const garlandTop = el => {
    const pin = el.dataset.garlandPin && document.querySelector(el.dataset.garlandPin);
    if (!pin) return el.getBoundingClientRect().top + 22 + (Number(el.dataset.garlandDrop) || 0);
    const p = pin.getBoundingClientRect();
    return p.top + p.height * .55;   // the middle of the planter's face
  };
  // Everything shrinks on narrower windows (down to 55% on a phone), and the swags get shorter to match.
  const garlandUnit = () => Math.min(1, Math.max(.55, innerWidth / 1400));
  const garlandCount = el => Math.max(2, Math.round(el.getBoundingClientRect().width / (400 * garlandUnit())));
  const garlandOn = el => { const t = garlandTop(el); return t < H + 40 && t + 300 > 0; };
  // December: a pair of holly sprigs tucked over the top-left corner of each project card (data-sprig).
  const sprigEls = front && window.december ? [...document.querySelectorAll('[data-sprig]')] : [];
  const sprigOn = el => { const r = el.getBoundingClientRect(); return r.top > -280 && r.top < H + 150; };   // they reach about 210px down from the corner
  const sprigs = [];
  const garlands = [];   // { el, kiss, n, swags: [], pins: [], balls: [], threads: [], mistletoe }
  let garlandParts = null, dressed = null;   // dressed: settles once the decorations are hung
  // Late sun through a window, low from the upper left: the faces turned toward it warm up, most of
  // all inside a broad shaft of light that falls across the page on a slant (in world space, so the
  // garland passes through it as you scroll). Added as light, so it brightens what's there rather
  // than glowing, and it stays under the glow pass.
  const sunU = uniform(.5);
  const sunDir = vec3(-.62, .62, .48).normalize();
  const d = positionWorld.x.mul(.8).add(positionWorld.y.mul(.6)).add(.15);
  const shaft = d.mul(d).mul(-3.2).exp().mul(.7).add(.3);
  function sunlit(mat, base = null) {
    const facing = normalWorld.dot(sunDir).max(0);
    mat.emissiveNode = (base ?? materialColor.rgb).mul(vec3(1, .66, .36)).mul(facing.mul(facing.add(.35))).mul(shaft).mul(sunU);
    return mat;
  }
  // A standard material as a node material, so the sun can go on it.
  function toNode(s) {
    return new THREE.MeshStandardNodeMaterial({
      map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap,
      color: s.color, roughness: s.roughness, metalness: s.metalness, side: THREE.DoubleSide, alphaTest: s.transparent ? .5 : s.alphaTest,
    });
  }
  const lightsU = uniform(1.4);
  if (garlandEls.length || sprigEls.length) {
    dressed = loadTrims().then(([swag, bow, holly, ball]) => {
      if (disposedLayer) return;
      // Snow settles on whatever faces up (needles, the tops of the bows and leaves), like the
      // plants' own frost, with a little always lying there in December.
      const frost = snowU.max(.4).mul(smoothstep(.45, .95, normalWorld.y)).mul(.7);
      for (const part of [swag, bow, holly]) part.traverse(o => {
        if (!o.isMesh) return;
        const mat = toNode(o.material);
        mat.colorNode = vec4(mix(materialColor.rgb, vec3(.52, .55, .6), frost), materialColor.a);   // the plants' snow: dim enough to stay out of the glow pass
        mat.roughnessNode = mix(materialRoughness, float(.9), frost);
        mat.metalnessNode = mix(materialMetalness, float(0), frost);
        sunlit(mat, mat.colorNode.rgb);
        // The garland's fairy lights glow on their own (its emissive map), on top of the sun.
        if (o.material.emissiveMap) mat.emissiveNode = mat.emissiveNode.add(texture(o.material.emissiveMap).rgb.mul(lightsU));
        o.material = mat;
        o.frustumCulled = false;
      });
      ball.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
      // The ball's glitter is grey; each one takes a colour: deep red, old gold, frosted white.
      const tints = [0x9c1a22, 0xc08a2e, 0xdfe6ee].map(c => {
        const clone = ball.clone(true);
        clone.traverse(o => { if (o.isMesh) { const m = toNode(o.material); m.color.set(c); m.metalness = .12; m.roughness = .32; m.metalnessMap = null; o.material = sunlit(m); } });
        return clone;
      });
      const thread = new THREE.MeshBasicMaterial({ color: 0x8c8678 });
      const threadGeo = new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, -.5, 0);
      const brass = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: .85, roughness: .32 });
      const ribbon = new THREE.MeshStandardMaterial({ color: 0x8e1219, roughness: .55, side: THREE.DoubleSide });
      const tackGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);   // a domed head, facing out
      const strapGeo = new THREE.BoxGeometry(1, 1, .2).translate(0, -.5, 0);
      // Three pairs of sprigs, taken in turn along each garland.
      garlandParts = { swag, bow, hollies: [...holly.children], tints, thread, threadGeo, brass: sunlit(toNode(brass)), ribbon: sunlit(toNode(ribbon)), tackGeo, strapGeo };
      hangGarlands(true);
      wake(true);
    }).catch(error => console.warn('plants: no garlands', error));
  }
  // Summer (?season=summer): a low sun in the hero's sky, and on the footer's beach a beach chair
  // (silla de playa, Fab) and a beach ball (Fab) you can kick.
  // The props, orbs and beach ball are drawn on a canvas that lets clicks through, so their presses
  // are caught on the window. A press on something above them (a link, the header, the palette) isn't theirs.
  const covered = e => !!e.target.closest?.('a, button, input, textarea, select, label, dialog, [role="dialog"], .chrome');
  const coastEl = !front && coast ? document.querySelector('[data-coast]') : null;
  let coastParts = null;
  if (coastEl) {
    const load = name => new GLTFLoader().loadAsync('/assets/summer/' + name + '.glb?v=1');
    Promise.all(['chair', 'ball'].map(load)).then(([chair, ball]) => {
      if (disposedLayer) return;
      const fit = (o, size, axis = 'x') => {   // scale to a unit size along one axis, resting on y = 0
        const box = new THREE.Box3().setFromObject(o), dim = box.getSize(new THREE.Vector3());
        const k = size / dim[axis]; o.scale.multiplyScalar(k);
        o.position.y = -box.min.y * k; const g = new THREE.Group(); g.add(o); return g;
      };
      for (const part of [chair.scene, ball.scene]) part.traverse(o => { if (o.isMesh) o.material = sunlit(toNode(o.material)); });
      // The sun: a hot disc low on the horizon with a soft halo, both glowing on their own.
      const sunDisc = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.6, .52, .16) }));
      const r = uv().sub(.5).length().mul(2);
      const haloMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      haloMat.colorNode = vec3(1, .42, .14); haloMat.opacityNode = float(1).sub(r).max(0).pow(2.6).mul(.4);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat); halo.scale.setScalar(5.5); halo.position.z = -.01;
      sunDisc.add(halo, disc);
      // The ball spins about its own centre (its group's origin), so rolling turns it in place.
      const spin = ball.scene, box = new THREE.Box3().setFromObject(spin), k = 1 / box.getSize(new THREE.Vector3()).x;
      spin.scale.multiplyScalar(k); spin.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-k));
      const ballGroup = new THREE.Group(), roller = new THREE.Group(); roller.add(spin); ballGroup.add(roller);
      coastParts = { sun: sunDisc, chair: fit(chair.scene, 1, 'x'), ball: ballGroup, roller, vx: 0, vy: 0, x: .26, y: 0, last: performance.now() };   // x: across the footer, 0..1; y: height off the sand, px
      for (const o of [sunDisc, coastParts.chair, coastParts.ball]) scene.add(o);
      wake(true);
    }).catch(error => console.warn('plants: no coast', error));
    // The ball can be kicked: press on it and it hops away from the pointer, bounces on the sand
    // and off the footer's ends, and rolls to a stop.
    addEventListener('pointerdown', e => {
      const P = coastParts; if (!P || !P.ballAt || covered(e)) return;
      const [bx, by, br] = P.ballAt;
      if (Math.hypot(e.clientX - bx, e.clientY - by) > br * 1.3) return;
      const dir = e.clientX < bx ? 1 : -1;
      P.vx = dir * (420 + Math.random() * 160);   // px/s, replacing whatever it had: a kick, not a push
      P.vy = 380 + Math.random() * 100;   // a proper hop
      wake(true);
    }, { signal });
  }
  function placeCoast() {
    const P = coastParts; if (!P) return;
    // The sun hangs low in the hero's sky, top right, behind the ceiling's leaves.
    const hero = document.querySelector('.hero')?.getBoundingClientRect();
    P.sun.visible = !!hero && hero.bottom > 0;
    const r = coastEl.getBoundingClientRect(), on = r.top > -40 && r.top - 300 < H;
    for (const o of [P.chair, P.ball]) o.visible = on;
    const now = performance.now(), dt = Math.min(.15, (now - P.last) / 1000); P.last = now;   // real time (fixed steps below), so a slow frame doesn't put it in slow motion
    // Screen pixels to the scene on a plane at depth z.
    const plane = z => { const hh = (camera.position.z - z) * tan; return { z, hw: hh * camera.aspect, hh, px: 2 * hh / H }; };
    const at = (x, y, o, q) => o.position.set((x / W * 2 - 1) * q.hw, -(y / H * 2 - 1) * q.hh, q.z);
    if (P.sun.visible) { const q = plane(-1.6); at(hero.left + hero.width * .74, hero.top + hero.height * .3, P.sun, q); P.sun.scale.setScalar(34 * q.px); }
    if (!on) return;
    const near = plane(.2), u = Math.min(1, Math.max(.55, innerWidth / 1400));
    at(r.left + r.width * .16, r.top - 14, P.chair, near);
    P.chair.scale.setScalar(150 * u * near.px); P.chair.rotation.set(.05, .6 - Math.PI, 0);   // turned half round (clockwise seen from above)
    // The ball rolls: friction, a bounce off each end, and spin to match the distance it travels.
    // Fixed small steps, so a slow frame can't throw it through a wall.
    const size = 38 * u, rad = size / 2, minX = rad / r.width, maxX = 1 - rad / r.width;
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      P.vy -= 900 * h; P.y += P.vy * h;
      // It bounces on the sand, each bounce about 40% as high as the last, and loses a little
      // speed each time it lands; once the bounces are tiny it settles into a roll.
      if (P.y <= 0) { P.y = 0; if (Math.abs(P.vy) > 40) { P.vy = -P.vy * .64; P.vx *= .85; } else P.vy = 0; }
      if (P.y === 0) P.vx *= Math.pow(.35, h);   // rolling on sand slows it; in the air it keeps its speed
      if (Math.abs(P.vx) < 4) P.vx = 0;
      P.x += P.vx * h / r.width;
      if (P.x < minX) { P.x = minX; P.vx = Math.abs(P.vx) * .6; }
      if (P.x > maxX) { P.x = maxX; P.vx = -Math.abs(P.vx) * .6; }
      P.roller.rotation.z -= P.vx * h / rad;   // rolls exactly as far as it travels
    }
    const bx = r.left + r.width * P.x, by = r.top - 10 - P.y - rad;   // the group sits at the ball's centre
    at(bx, by, P.ball, near); P.ball.scale.setScalar(size * near.px);
    P.ballAt = [bx, by, rad];
  }
  // Wellp's props (Princess HYPE's game; the bust is fil0s0v's Helios, CC BY), left around the site.
  // Any element with data-wellp="sword|egg|crown|sign|bust" holds one on its top edge:
  // data-wellp-at (0..1 across it), data-wellp-size (px tall), data-wellp-turn (radians).
  // Press one and it hops and turns a full circle, like it does when you drop it in the game.
  const wellpEls = front ? [] : [...document.querySelectorAll('[data-wellp]')];
  const wellpProps = [];
  let held = null;   // the prop being dragged
  if (wellpEls.length) {
    // Her look: the props wear URP's Simple Lit in her game, lit only by her sun and her scene's
    // ambient, with each material's emission on top (her bloom picks up the egg's). So they're
    // shaded here by hand, apart from the plants' lights. Colours from her materials: base colours
    // are sRGB (her project is linear), emission is HDR and already linear.
    const EMIT = { egg: [.9734455, .32777813, .03433981], gold: [.509434, .0985226, .11069778], jewel: [.4811321, .070354216, .15285347], outline: [1.0854453, .17668104, .046080206],
      sword: [.11320752, .11320752, .11320752], sign: [.11320752, .11320752, .11320752] };
    const srgb = c => new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace);
    const lin = (r, g, b) => { const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); return vec3(c.r, c.g, c.b); };
    const sunDir = vec3(-2, 9, 6).normalize(), sunCol = lin(1, .95686275, .8392157), sky = lin(.212, .227, .259), ground = lin(.047, .043, .035);
    const hers = src => {
      const m = new THREE.MeshBasicNodeMaterial();
      const base = src.map ? texture(src.map).rgb : (c => vec3(c.r, c.g, c.b))(srgb(src.color));
      const n = normalWorld, lambert = max(n.dot(sunDir), 0);
      const ambient = mix(ground, sky, n.y.mul(.5).add(.5));
      const e = EMIT[src.name] || [0, 0, 0];
      m.colorNode = base.mul(ambient.add(sunCol.mul(lambert))).add(vec3(...e));
      return m;
    };
    const STAND = { sword: [Math.PI + .26, Math.PI / 2], sign: [0, Math.PI / 2] };   // her sword goes in blade first; both show their flat side
    const names = [...new Set(wellpEls.map(el => el.dataset.wellp))];
    Promise.all(names.map(n => new GLTFLoader().loadAsync((window.WELLP_ASSETS || '/assets/wellp/') + n + '.glb?v=' + (n === 'crown' ? 2 : 1)).then(g => [n, g.scene]))).then(list => {
      if (disposedLayer) return;
      const scenes = Object.fromEntries(list);
      for (const el of wellpEls) {
        const src = scenes[el.dataset.wellp]; if (!src) continue;
        const model = src.clone(true);
        model.traverse(o => { if (o.isMesh) { o.material = hers(o.material); o.frustumCulled = false; } });
        const [tip, face] = STAND[el.dataset.wellp] ?? [0, 0];
        const posed = new THREE.Group(); posed.add(model); model.rotation.set(0, face, tip);
        const box = new THREE.Box3().setFromObject(posed), dim = box.getSize(new THREE.Vector3()), k = 1 / dim.y;
        posed.scale.setScalar(k); posed.position.set(-box.getCenter(new THREE.Vector3()).x * k, -box.min.y * k, -box.getCenter(new THREE.Vector3()).z * k);
        const spin = new THREE.Group(); spin.add(posed);
        const group = new THREE.Group(); group.add(spin); scene.add(group);
        wellpProps.push({ el, group, spin, hop: 0, vy: 0, turn: 0, at: null });
      }
      wake(true);
    }).catch(error => console.warn('plants: no wellp props', error));
    // Grab one to drag it around; let go and it falls back onto its shelf where you dropped it,
    // with a bounce. Let go over the island (media page) and it gets a copy. A plain click hops
    // it and gives the island a copy, as before.
    const propAt = e => wellpProps.find(P => {
      if (!P.at) return false;
      const [x, y0, w, h] = P.at;
      return e.clientX > x - w / 2 && e.clientX < x + w / 2 && e.clientY > y0 - h && e.clientY < y0;
    });
    addEventListener('pointerdown', e => {
      if (e.button !== 0 || covered(e)) return;
      const P = propAt(e); if (!P) return;
      e.preventDefault();
      held = { P, t: performance.now(), dx: P.at[0] - e.clientX, dy: P.at[1] - e.clientY, px: e.clientX, py: e.clientY, pt: performance.now(), vx: 0, vy: 0, moved: 0 };
      document.documentElement.style.cursor = 'grabbing'; wake(true);
    }, { signal });
    addEventListener('pointermove', e => {
      if (!held) { const on = !covered(e) && !!propAt(e); if (on !== !!propAt.hover) document.documentElement.style.cursor = on ? 'grab' : ''; propAt.hover = on; return; }
      const now = performance.now(), dt = Math.max(.008, (now - held.pt) / 1000);
      held.vx = held.vx * .5 + (e.clientX - held.px) / dt * .5; held.vy = held.vy * .5 + (e.clientY - held.py) / dt * .5;
      held.moved += Math.abs(e.clientX - held.px) + Math.abs(e.clientY - held.py);
      held.px = e.clientX; held.py = e.clientY; held.pt = now;
      const P = held.P; P.dragX = e.clientX + held.dx; P.dragY = e.clientY + held.dy; P.vy = 0; P.vx = 0; wake(true);
    }, { signal });
    addEventListener('pointerup', e => {
      if (!held) return;
      const { P } = held, click = held.moved < 6 && performance.now() - held.t < 400;
      document.documentElement.style.cursor = '';
      const gift = () => dispatchEvent(new CustomEvent('wellp-gift', { detail: P.el.dataset.wellp }));   // the island on the media page catches it (wellp/game.js)
      const island = document.getElementById('wellp-stage')?.getBoundingClientRect();
      if (click) { if (P.hop <= 0) { P.vy = 420; P.turn = Math.PI * 2; gift(); } }
      else if (island && e.clientX > island.left && e.clientX < island.right && e.clientY > island.top && e.clientY < island.bottom) {
        gift(); P.ox = 0; P.hop = 0; P.vx = 0; P.vy = 0; P.turn = Math.PI * 2;   // given away: back home
      } else {   // thrown: it keeps the pointer's speed (capped) and falls
        const k = Math.min(1, 1400 / (Math.hypot(held.vx, held.vy) || 1));
        P.vx = held.vx * k; P.vy = -held.vy * k;
      }
      P.dragX = P.dragY = undefined; held = null; wake(true);
    }, { signal });
    // The browser took the touch over (a scroll, say): it just drops.
    addEventListener('pointercancel', () => {
      if (!held) return;
      document.documentElement.style.cursor = '';
      held.P.vx = held.P.vy = 0; held.P.dragX = held.P.dragY = undefined; held = null; wake(true);
    }, { signal });
    signal.addEventListener('abort', () => { held = null; document.documentElement.style.cursor = ''; });
  }
  // Wellp's sky orbs (Princess HYPE's game): Unity's sphere with her SimpleUnlitGradient shader,
  // lerp(_TopColor, _BottomColor, uv.y), unlit. They lie on the bed marked data-wellp-orbs. Grab one
  // to drag and throw it; they bounce, roll and knock into each other, and the plants lean out of
  // their way. A plain click makes it hop and gives the island its sky (wellp/game.js listens).
  // Her skies, [_TopColor, _BottomColor] from her LinearGradient materials (same order as game.js).
  const WELLP_SKIES = [
    [[.7490196, .31752107, .14117648], [1, .9296257, .6462264]],          // Sunset
    [[.74509805, .8157825, .99607843], [.99607843, .68235296, .7372549]],  // Pastel
    [[.41509432, .17426129, .3348165], [.7411765, .4448194, .34509805]],   // Brown and orange
    [[.36663404, .7264151, .4317008], [.56181026, .9497269, .9528302]],    // Nature
    [[.9843137, 0, .99607843], [.31517437, 0, .8666667]],                  // Vaporwave
    [[.14117648, .77254903, .85882354], [.99607843, .99607843, .99607843]], // White and blue
    [[.27450985, .35892498, .6901961], [.046279818, .09828247, .1509434]], // Night
  ];
  const orbBed = front ? null : document.querySelector('[data-wellp-orbs]');
  const orbs = [];   // { mesh, n, x (px across the bed), y (px above it), vx, vy, roll }
  let orbHeld = null, orbStir = false, orbFloor = null;   // orbFloor: the screen y they roll on
  if (orbBed) {
    const geo = new THREE.SphereGeometry(.5, 40, 24);
    const lin = rgb => { const c = new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace); return vec3(c.r, c.g, c.b); };
    WELLP_SKIES.forEach(([top, bottom], n) => {
      const m = new THREE.MeshBasicNodeMaterial();
      m.colorNode = mix(lin(top), lin(bottom), uv().y);   // her shader: top colour at the sphere's foot
      const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; scene.add(mesh);
      orbs.push({ mesh, n, x: 0, y: 260 + n * 70, vx: 0, vy: 0, roll: 0, spread: .08 + n * .085 });   // they drop in from above
    });
    const ORB = () => 54 * Math.min(1, Math.max(.7, innerWidth / 1400));   // diameter, px
    const hit = e => { const r = orbBed.getBoundingClientRect(), d = ORB(); return orbs.find(o => o.at && Math.hypot(e.clientX - o.at[0], e.clientY - o.at[1]) < d * .6) && orbs.filter(o => o.at).sort((a, b) => Math.hypot(e.clientX - a.at[0], e.clientY - a.at[1]) - Math.hypot(e.clientX - b.at[0], e.clientY - b.at[1]))[0]; };
    addEventListener('pointerdown', e => {
      if (e.button !== 0 || covered(e)) return;
      const o = hit(e); if (!o) return;
      e.preventDefault();
      orbHeld = { o, t: performance.now(), sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, pt: performance.now(), vx: 0, vy: 0, moved: 0 };
      document.documentElement.classList.add('orb-holding'); wake(true);
    }, { signal });
    addEventListener('pointermove', e => {
      if (!orbHeld) { document.documentElement.classList.toggle('orb-hover', !covered(e) && !!hit(e)); return; }
      const H0 = orbHeld, now = performance.now(), dt = Math.max(.008, (now - H0.pt) / 1000);
      H0.vx = H0.vx * .5 + (e.clientX - H0.px) / dt * .5; H0.vy = H0.vy * .5 + (e.clientY - H0.py) / dt * .5;
      H0.moved += Math.abs(e.clientX - H0.px) + Math.abs(e.clientY - H0.py);
      H0.px = e.clientX; H0.py = e.clientY; H0.pt = now; wake(true);
    }, { signal });
    addEventListener('pointerup', () => {
      const H0 = orbHeld; if (!H0) return;
      orbHeld = null; document.documentElement.classList.remove('orb-holding');
      const o = H0.o;
      if (H0.moved < 6 && performance.now() - H0.t < 400) {   // a click: a hop, and its sky for the island
        o.vy = 420 + Math.random() * 120; o.vx = (Math.random() - .5) * 260;
        dispatchEvent(new CustomEvent('wellp-sky', { detail: o.n }));
      } else {   // a throw
        const cap = 1600, k = Math.min(1, cap / (Math.hypot(H0.vx, H0.vy) || 1));
        o.vx = H0.vx * k; o.vy = -H0.vy * k;
      }
      wake(true);
    }, { signal });
    addEventListener('pointercancel', () => {
      if (!orbHeld) return;
      orbHeld = null; document.documentElement.classList.remove('orb-holding'); wake(true);
    }, { signal });
    signal.addEventListener('abort', () => { orbHeld = null; document.documentElement.classList.remove('orb-holding', 'orb-hover'); });
  }
  function placeOrbs() {
    if (!orbs.length) return;
    const r = orbBed.getBoundingClientRect(), on = r.width > 0 && r.top > -300 && r.top - 400 < H;
    for (const o of orbs) o.mesh.visible = on;
    if (!on) { for (const o of orbs) o.at = null; orbStir = false; orbFloor = null; return; }
    const d = ORB_D(), rad = d / 2, ground = r.top - 10 - Number(orbBed.dataset.wellpOrbs || 0), now = performance.now();   // data-wellp-orbs: how far above the bed they roll, px
    orbFloor = r.top - 10;
    const dt = Math.min(.25, (now - (placeOrbs.last ?? now)) / 1000); placeOrbs.last = now;   // real time, in 1/120 s steps below
    if (!orbs[0].placed) for (const o of orbs) { o.x = r.width * o.spread; o.placed = true; }
    let moving = false;
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (const o of orbs) {
        if (orbHeld?.o === o) {   // held: follows the pointer, and holds still against the ground
          o.x = orbHeld.px - r.left; o.y = Math.max(0, ground - orbHeld.py - rad);
          o.vx = o.vy = 0; continue;
        }
        o.vy -= 1400 * h; o.x += o.vx * h; o.y += o.vy * h;
        if (o.y <= 0) { o.y = 0; if (Math.abs(o.vy) > 60) { o.vy = -o.vy * .55; o.vx *= .88; } else o.vy = 0; }
        if (o.y === 0) o.vx *= Math.pow(.4, h);
        if (Math.abs(o.vx) < 3 && o.y === 0) o.vx = 0;
        if (o.x < rad) { o.x = rad; o.vx = Math.abs(o.vx) * .6; }
        if (o.x > r.width - rad) { o.x = r.width - rad; o.vx = -Math.abs(o.vx) * .6; }
        if (o.y > ground + 400) { o.y = ground + 400; o.vy = Math.min(0, o.vy); }   // not off the top of the screen
        o.roll -= o.vx * h / rad;
      }
      // Knocks: equal masses, so along the line between two centres they swap speeds.
      for (let i = 0; i < orbs.length; i++) for (let j = i + 1; j < orbs.length; j++) {
        const a = orbs[i], b = orbs[j], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
        if (dist >= d || dist < .01) continue;
        const nx = dx / dist, ny = dy / dist, push = (d - dist) / 2;
        const aHeld = orbHeld?.o === a, bHeld = orbHeld?.o === b;
        if (!aHeld) { a.x -= nx * push * (bHeld ? 2 : 1); a.y = Math.max(0, a.y - ny * push * (bHeld ? 2 : 1)); }
        if (!bHeld) { b.x += nx * push * (aHeld ? 2 : 1); b.y = Math.max(0, b.y + ny * push * (aHeld ? 2 : 1)); }
        const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
        if (va - vb > 0) {
          const ex = (vb - va) * .9;
          if (!aHeld) { a.vx += ex * nx; a.vy += ex * ny; }
          if (!bHeld) { b.vx -= ex * nx; b.vy -= ex * ny; }
          if (aHeld) { b.vx += 300 * nx; b.vy += 300 * ny; }
          if (bHeld) { a.vx -= 300 * nx; a.vy -= 300 * ny; }
        }
      }
    }
    const z = .3, hh = (camera.position.z - z) * tan, hw = hh * camera.aspect, px = 2 * hh / H;
    for (const o of orbs) {
      if (o.vx || o.vy || o.y > 0 || orbHeld?.o === o) moving = true;
      const sx = r.left + o.x, sy = ground - o.y - rad;
      o.mesh.position.set((sx / W * 2 - 1) * hw, -(sy / H * 2 - 1) * hh, z);
      o.mesh.scale.setScalar(d * px);
      o.mesh.rotation.set(0, 0, o.roll);
      o.at = [sx, sy, rad, Math.abs(o.vx) + Math.abs(o.vy)];
    }
    orbStir = moving;
    if (moving) wake(true);
  }
  const ORB_D = () => 54 * Math.min(1, Math.max(.7, innerWidth / 1400));
  function placeWellp() {
    if (!wellpProps.length) return;
    const z = .36, hh = (camera.position.z - z) * tan, hw = hh * camera.aspect, px = 2 * hh / H;   // in front of the beds' leaves
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const P of wellpProps) {
      const r = P.el.getBoundingClientRect(), on = r.width > 0 && r.top > -200 && r.top - 300 < H;
      P.group.visible = on; if (!on) { P.at = null; continue; }
      const size = Number(P.el.dataset.wellpSize || 60) * Math.min(1, Math.max(.6, innerWidth / 1400));
      // A hop: up, down, a small bounce, and the turn eases out over the same time.
      // Real time in small fixed steps, so a slow frame doesn't put it in slow motion.
      const now = performance.now(), dt = Math.min(.15, (now - (P.last ?? now)) / 1000); P.last = now;
      const home = r.left + r.width * Number(P.el.dataset.wellpAt || .9);
      P.ox ??= 0; P.vx ??= 0;
      if (P.dragX !== undefined) {   // held: follows the pointer, never below its shelf
        P.ox = P.dragX - home; P.hop = Math.max(0, r.top - P.dragY);
      } else for (let left = dt; left > 0 && (P.vy || P.vx || P.hop > 0); left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        P.vy -= 1500 * h; P.hop += P.vy * h; P.ox += P.vx * h;
        if (P.hop <= 0) { P.hop = 0; P.vy = Math.abs(P.vy) > 120 ? -P.vy * .3 : 0; P.vx *= Math.pow(.02, h); if (Math.abs(P.vx) < 4) P.vx = 0; }
        const lo = r.left + size * .35 - home, hi = r.right - size * .35 - home;   // the shelf's ends
        if (P.ox < lo) { P.ox = lo; P.vx = Math.abs(P.vx) * .4; }
        if (P.ox > hi) { P.ox = hi; P.vx = -Math.abs(P.vx) * .4; }
      }
      if (P.turn > .001) { const step = still ? P.turn : P.turn * (1 - Math.pow(.002, dt)); P.spin.rotation.y += step; P.turn -= step; }
      if (P.vy || P.vx || P.hop > 0 || P.turn > .001 || P.dragX !== undefined) wake(true);
      const x = home + P.ox, y = r.top - ((still && P.dragX === undefined) ? 0 : P.hop);
      P.group.position.set((x / W * 2 - 1) * hw, -(y / H * 2 - 1) * hh, z);
      P.group.scale.setScalar(size * px);
      P.group.rotation.z = P.dragX !== undefined ? Math.max(-.5, Math.min(.5, -(held?.vx || 0) / 2500)) : P.hop > 0 ? -P.vx / 3000 : 0;   // swings with the drag
      P.group.rotation.y = Number(P.el.dataset.wellpTurn || 0);
      P.at = [x, y, size * .7, size];
    }
  }
  // Mistletoe, built here: forked green stems, pairs of blunt leaves at the tips, pearly berries.
  function makeMistletoe() {
    const group = new THREE.Group();
    let r = 5;
    const rr = (a, b) => a + ((r = (r * 16807) % 2147483647) / 2147483647) * (b - a);
    const stem = sunlit(new THREE.MeshStandardNodeMaterial({ color: 0x7c8a4c, roughness: .7 }));
    const leaf = sunlit(new THREE.MeshStandardNodeMaterial({ color: 0x6f8244, roughness: .6, side: THREE.DoubleSide }));
    const berry = sunlit(new THREE.MeshStandardNodeMaterial({ color: 0xc4c3b6, roughness: .25 }));
    const leafGeo = new THREE.SphereGeometry(1, 14, 8).scale(.5, .016, .17).translate(.5, 0, 0);
    const berryGeo = new THREE.SphereGeometry(.022, 12, 8);
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * .3 + rr(-.1, .1), out = rr(.16, .26), tw = rr(-.5, .5);
      const tip = new THREE.Vector3(Math.cos(a) * out, Math.sin(a) * out, Math.sin(tw) * .08);
      const mid = tip.clone().multiplyScalar(.5).add(new THREE.Vector3(0, -.03, rr(-.03, .03)));
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), mid, tip);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, .0065, 5), stem));
      for (const side of [-1, 1]) {
        const l = new THREE.Mesh(leafGeo, leaf);
        l.position.copy(tip);
        l.rotation.set(rr(-.6, .6), rr(-.4, .4), a + side * .5);
        l.scale.setScalar(rr(.13, .17) / .5 * .5);
        group.add(l);
      }
      for (let j = 0; j < 2; j++) {
        const b = new THREE.Mesh(berryGeo, berry);
        b.position.copy(mid).lerp(tip, rr(.3, .9)).add(new THREE.Vector3(rr(-.02, .02), rr(-.02, .02), .02));
        group.add(b);
      }
    }
    return group;
  }
  // Lay the garlands out for the page as it is now: how many swags fit, and where the pins go.
  function hangGarlands(rebuild = false) {
    if (!garlandParts) return;
    const P = garlandParts;
    if (rebuild || garlands.some(g => g.n !== garlandCount(g.el))) {
      for (const g of garlands) for (const o of [...g.swags, ...g.pins, ...g.balls, ...g.threads, g.mistletoe, g.shield]) if (o) scene.remove(o);
      garlands.length = 0;
      for (const el of garlandEls) {
        const kiss = el.dataset.garland === 'kiss', n = garlandCount(el);
        const g = { el, kiss, n, swags: [], pins: [], balls: [], threads: [], mistletoe: null };
        for (let i = 0; i < n; i++) {
          g.swags.push(P.swag.clone());
        }
        for (let i = 0; i <= n; i++) {
          const pin = new THREE.Group(), holly = P.hollies[(i + garlands.length) % P.hollies.length].clone(), bow = P.bow.clone();
          holly.name = 'holly'; bow.name = 'bow';
          // Pinned to the wall: a brass tack, and the bow tied on below it by a short loop of ribbon.
          const tack = new THREE.Mesh(P.tackGeo, P.brass), loop = new THREE.Group();
          tack.name = 'tack'; loop.name = 'loop';
          for (const side of [-1, 1]) { const strap = new THREE.Mesh(P.strapGeo, P.ribbon); strap.rotation.z = side * .32; loop.add(strap); }
          pin.add(holly, loop, bow, tack);
          g.pins.push(pin);
        }
        const middle = Math.floor((n - 1) / 2);
        for (let i = 0; i < n; i++) {
          if (kiss && i === middle) { g.mistletoe = makeMistletoe(); continue; }
          g.balls.push(P.tints[(i + garlands.length) % 3].clone());
          g.threads.push(new THREE.Mesh(P.threadGeo, P.thread));
        }
        if (g.mistletoe) g.threads.push(new THREE.Mesh(P.threadGeo, new THREE.MeshStandardMaterial({ color: 0xa3161d, roughness: .5 })));
        if (el.dataset.garlandPin) {
          g.shield = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ colorWrite: false }));
          g.shield.renderOrder = -10;
          g.shield.frustumCulled = false;
        }
        for (const o of [...g.swags, ...g.pins, ...g.balls, ...g.threads, g.mistletoe, g.shield]) if (o) scene.add(o);
        garlands.push(g);
      }
    }
    // Screen pixels to the scene, on the plane the garlands hang in.
    const z = .52, halfH = (camera.position.z - z) * tan, halfW = halfH * camera.aspect, px = 2 * halfH / H;
    const at = (x, y, o) => o.position.set((x / W * 2 - 1) * halfW, -(y / H * 2 - 1) * halfH, z);
    for (const g of garlands) {
      const r = g.el.getBoundingClientRect(), on = garlandOn(g.el), pinned = !!g.el.dataset.garlandPin;
      for (const o of [...g.swags, ...g.pins, ...g.balls, ...g.threads, g.mistletoe, g.shield]) if (o) o.visible = on;
      if (!on) continue;
      const span = r.width / g.n, top = garlandTop(g.el), u = garlandUnit();
      if (g.shield) {
        const p = document.querySelector(g.el.dataset.garlandPin).getBoundingClientRect(), sz = .5;   // past the nearest leaves (the moss and celandine root up to z .35 and spread past it)
        const sh = (camera.position.z - sz) * tan, sw = sh * camera.aspect, spx = 2 * sh / H;
        g.shield.position.set(((p.left + p.right) / 2 / W * 2 - 1) * sw, -((p.top + p.bottom) / 2 / H * 2 - 1) * sh, sz);
        g.shield.scale.set(p.width * spx, (p.height - 3) * spx, 1);
        g.shield.position.y -= 1.5 * spx;   // leave the lit lip showing
      }   // data-garland-drop: hang it lower, clear of what's above
      const wide = span * px / .648 * 1.1, deep = wide * .62;   // a little shallower than the wreath's own curve
      // The wind rocks each swag about the line between its two pins (so the pins stay put), and
      // swings the balls and the mistletoe on their threads. Still for reduced motion.
      sunU.value = root.dataset.theme === 'dark' ? 2.6 : 1.7;
      const t = reduced ? 0 : performance.now() / 1000, gust = reduced ? 0 : Math.min(2, windU.value);
      g.swags.forEach((s, i) => {
        at(r.left + (i + .5) * span, top, s); s.scale.set(wide, deep, wide * .6);
        s.rotation.x = Math.sin(t * .7 + i * 1.9) * .1 * gust;
      });
      const swing = (thread, thing, x, y, drop, i, extra = 0) => {
        const a = (Math.sin(t * 1.1 + i * 2.3) * .07 + Math.sin(t * .43 + i) * .04) * gust;
        at(x, y, thread); thread.rotation.z = a;
        at(x + Math.sin(a) * (drop + extra), y + Math.cos(a) * (drop + extra), thing); thing.rotation.z = a;
      };
      g.pins.forEach((pin, i) => {
        at(r.left + i * span, top + (pinned ? 0 : 4), pin);
        const holly = pin.getObjectByName('holly'), bow = pin.getObjectByName('bow');
        const tack = pin.getObjectByName('tack'), loop = pin.getObjectByName('loop');
        // Pinned: the tack goes straight through the bow's knot, and there's no loop.
        tack.scale.setScalar(7 * u * px); tack.position.set(0, (pinned ? -2 : 30) * u * px, pinned ? .06 : .03);
        loop.visible = !pinned;
        loop.position.set(0, 30 * px, .045);
        loop.children.forEach(strap => strap.scale.set(5 * px, 28 * px, 5 * px));
        // The sprigs fan up and out from behind the knot (turned half round), clear of the swags' needles.
        holly.scale.setScalar(190 * u * px / 6.09);
        holly.rotation.set(1.45, Math.PI + (i % 2 ? .15 : -.15), i % 2 ? .08 : -.08);
        // On the planter, the sprigs (which tip back as they fan up) stay in front of its depth stand-in at
        // z .5, or it cuts them off along its edge; still behind the bow's knot.
        holly.position.set(0, -6 * px, pinned ? .002 : -.02);
        bow.scale.setScalar(58 * u * px / .279);
        bow.position.set(0, pinned ? 0 : 2 * px, .02);
      });
      const dip = top + .27 * deep / px, middle = Math.floor((g.n - 1) / 2);
      let b = 0;
      for (let i = 0; i < g.n; i++) {
        const x = r.left + (i + .5) * span;
        if (g.kiss && i === middle) {
          const drop = 40 * u, last = g.threads[g.threads.length - 1];
          last.scale.set(1.6 * px, (drop + 6) * px, 1.6 * px);
          g.mistletoe.scale.setScalar(120 * u * px / .5);
          swing(last, g.mistletoe, x, dip - 6, drop + 6, i + 7);
          continue;
        }
        const drop = (8 + ((i * 37) % 3) * 7) * u, ball = g.balls[b], th = g.threads[b++];
        th.scale.set(.7 * px, (drop + 4) * px, .7 * px);
        ball.scale.setScalar(30 * u * px / .08);
        swing(th, ball, x, dip - 4, drop + 4, i);
      }
    }
    hangSprigs(P);
  }
  // The card sprigs: the pair's fork points down and in across the card, so one sprig runs along the
  // top edge and the other down the side, both a little past the corner. They rock in the wind.
  function hangSprigs(P) {
    if (sprigs.length !== sprigEls.length) {
      sprigEls.forEach((el, i) => {
        const holly = P.hollies[(i + 1) % P.hollies.length].clone();
        // Close the pair from its 120-odd degrees to about 65, so each sprig runs just inside an edge.
        holly.children.forEach(c => { c.rotation.y -= .45; });
        sprigs.push({ el, holly });
        scene.add(holly);
      });
    }
    const z = .52, halfH = (camera.position.z - z) * tan, halfW = halfH * camera.aspect, px = 2 * halfH / H;
    const t = reduced ? 0 : performance.now() / 1000, gust = reduced ? 0 : Math.min(2, windU.value), u = garlandUnit();
    sprigs.forEach(({ el, holly }, i) => {
      holly.visible = sprigOn(el);
      if (!holly.visible) return;
      const r = el.getBoundingClientRect(), x = r.left + 10 * u, y = r.top + 10 * u;
      holly.position.set((x / W * 2 - 1) * halfW, -(y / H * 2 - 1) * halfH, z);
      holly.scale.setScalar(210 * u * px / 6.09);
      holly.rotation.set(1.45, Math.PI * .25 + (i % 2 ? .06 : -.06), Math.sin(t * .8 + i * 1.7) * .03 * gust);
    });
  }

  // Every variant of every model, stood on the origin, with a cut-out leaf material and wind.
  const byModel = [];
  const makeVariants = (list, model) => list.map(({ geo, height, material: s }) => {
    const mat = new THREE.MeshStandardNodeMaterial({
      map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap,
      aoMap: s.aoMap, vertexColors: !s.map && s.vertexColors, side: s.side === THREE.FrontSide ? THREE.FrontSide : THREE.DoubleSide,   // one-sided scans (the snow bank) stay one-sided, so their open underside shows nothing
      alphaTest: .5, transparent: false,
    });
    mat.envMapIntensity = .9;
    // Wet leaves darken and turn glossy; snow settles on the faces that look up.
    // The firs always carry some snow on their up-facing needles; more while it snows.
    const settled = model.snowy ? snowU.max(.35).mul(smoothstep(.75, .98, normalWorld.y)).mul(.5)
      : model.frost === false ? float(0) : snowU.mul(smoothstep(.6, .95, normalWorld.y)).mul(.55);
    // The hydrangea scans (ffish.asia, materials named QS1411-…) are pale enough to trip the glow
    // pass. Three-quarters brightness leaves about half the glow.
    const tone = model.tone || (/^QS1411/.test(s.name) ? .75 : 1);
    mat.colorNode = vec4(mix(materialColor.rgb.mul(float(1).sub(wetU.mul(.32))).mul(tone), vec3(.5, .53, .57), settled), materialColor.a);
    mat.roughnessNode = mix(mix(materialRoughness, float(.14), wetU), float(.85), settled);
    return { geo, height, mat, mesh: null, wind: null, plants: [] };
  });
  let rand, variants = [];
  function plant(plan, loaded) {
    rand = plan.rand;
    for (const [index, list] of loaded) {
      if (byModel[index]) continue;
      byModel[index] = makeVariants(list, MODELS[index]);
      for (const v of byModel[index]) {
        v.size = MODELS[index].size || 1;
        v.front = !!MODELS[index].front;
        v.back = !!MODELS[index].back;
        v.snowy = !!MODELS[index].snowy;
        v.facing = /^(snow_(bank|pile)|beach_(sand|rocks))$/.test(MODELS[index].id);
      }
    }
    // Keep the original variant order, since the front offsets and light placement use it.
    variants = byModel.flat();
    for (const v of variants) {
      v.plants = [];
      if (v.mesh) { scene.remove(v.mesh); v.mesh.dispose(); v.mesh = null; }
    }
    for (const { model, variant, plant } of plan.picks) {
      const list = byModel[model];
      list[Math.floor(variant * list.length)].plants.push(plant);
    }
    for (const v of variants) for (const p of v.plants) {
      // rise: how much of the bed's height it should fill, whichever variant it drew. Kept near the
      // plant's natural size, so a seedling isn't blown up into a tree.
      p.k = p.rise ? Math.min(p.most ?? 1.5, Math.max(p.least ?? .4, p.rise * REF / v.height / v.size)) * v.size : p.k * v.size;
      if (v.front) p.z = .2 + rand(0, .15);
      // Backdrops (the fir boughs) hang behind everything else in the bed, turned to face the
      // camera, since their sprig cards seen edge-on are thin pale smears.
      if (v.back) { p.z = rand(-.55, -.38); p.ry = rand(-.4, .4); p.k *= 1.15; }
    }
    for (const v of variants) {
      if (!v.plants.length) continue;
      v.mesh = new THREE.InstancedMesh(v.geo, v.mat, v.plants.length);
      v.mesh.castShadow = v.mesh.receiveShadow = true;
      v.mesh.frustumCulled = false;
      v.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (!reduced) {
        // Keep a plant's wind phase when it moves to a different slot in the visible batch.
        v.wind = new THREE.InstancedBufferAttribute(new Float32Array(v.plants.length), 1).setUsage(THREE.DynamicDrawUsage);
        v.flinch = new THREE.InstancedBufferAttribute(new Float32Array(v.plants.length), 1).setUsage(THREE.DynamicDrawUsage);
        if (orbBed) {   // Wellp's orbs: the nearest one, in this plant's own space (x, y, z, radius), and a shiver
          v.orb = new THREE.InstancedBufferAttribute(new Float32Array(v.plants.length * 4).fill(0).map((_, i) => i % 4 === 1 ? -1e4 : i % 4 === 3 ? 1e-3 : 0), 4).setUsage(THREE.DynamicDrawUsage);
          v.shiver = new THREE.InstancedBufferAttribute(new Float32Array(v.plants.length), 1).setUsage(THREE.DynamicDrawUsage);
          v.orbAxis = new THREE.InstancedBufferAttribute(new Float32Array(v.plants.length * 3).map((_, i) => i % 3 === 2 ? 1 : 0), 3).setUsage(THREE.DynamicDrawUsage);
        }
        const height = uniform(v.height);
        const h = positionLocal.y.div(height).clamp(0, 1);
        const phase = bufferAttribute(v.wind, 'float');
        // Shy plants (mimosa): a flinching plant folds its leaves in toward the stem and droops,
        // the outer, higher parts most, so it closes from the tips.
        const f = bufferAttribute(v.flinch, 'float');
        const reach = h.mul(h).mul(f);
        const folded = vec3(positionLocal.x.mul(float(1).sub(reach.mul(.62))), positionLocal.y.mul(float(1).sub(reach.mul(.42))), positionLocal.z.mul(float(1).sub(reach.mul(.62))));
        const sway = sin(time.mul(.9).add(phase)).mul(.6).add(sin(time.mul(2.1).add(phase.mul(.5))).mul(.15));
        // An orb pressing in: each vertex near it is pushed out to its surface and a little down,
        // so the stems and leaves it touches part around it while the rest of the plant stays put.
        // Roots don't move (h), so a stem bends rather than slides; give = 0 for parts that stay
        // rigid (a fir's trunk). After a knock, the touched parts shiver on their own phases and settle.
        const orbPush = (pos, give) => {
          // Measured across the screen, not in depth: the camera's axis (in this plant's space) is
          // taken out, so whatever covers the orb on screen moves out of its circle, whether it
          // stands in front of the orb or behind it.
          const o = instancedBufferAttribute(v.orb, 'vec4'), axis = instancedBufferAttribute(v.orbAxis, 'vec3');
          const raw = pos.sub(o.xyz), rel = raw.sub(axis.mul(raw.dot(axis))), dist = length(rel);
          const touch = smoothstep(o.w.mul(1.5), o.w.mul(.5), dist).mul(give.clamp(0, 1).pow(.7));
          const out = rel.div(dist.max(1e-4));
          pos = pos.add(out.mul(o.w.mul(1.05).sub(dist).max(0).add(o.w.mul(.15))).mul(touch)).sub(vec3(0, o.w.mul(.18).mul(touch), 0));
          const sh = instancedBufferAttribute(v.shiver, 'float');
          const near = smoothstep(o.w.mul(3), o.w, dist).mul(give);
          const jit = sin(time.mul(17).add(positionLocal.x.mul(53)).add(positionLocal.y.mul(31))).mul(sh).mul(near).mul(height.mul(.012));
          return pos.add(vec3(jit, jit.mul(.3), jit.mul(.7)));
        };
        if (v.snowy) {
          // Firs: the trunk stands still and the needles move. The bark sits in the atlas's bottom
          // strip (uv.y > .97), so only needle cards move, the branch tips (far from the trunk) most,
          // each patch on its own phase so the tree ripples rather than swings.
          const needles = step(uv().y, .968);
          const reach = length(positionLocal.xz).div(height.mul(.3)).clamp(0, 1);
          const local = positionLocal.x.add(positionLocal.z).mul(60).add(positionLocal.y.mul(25));
          const flutter = sin(time.mul(2.4).add(phase).add(local)).mul(.55).add(sin(time.mul(.8).add(phase).add(local.mul(.3))));
          const amt = needles.mul(reach).mul(windU.add(.25)).mul(height.mul(.012));
          const fluttered = positionLocal.add(vec3(flutter.mul(amt), flutter.mul(amt).mul(.4), sin(time.mul(1.9).add(phase).add(local.mul(1.3))).mul(amt)));
          v.mat.positionNode = v.orb ? orbPush(fluttered, needles.mul(reach.max(h))) : fluttered;   // boughs give, the trunk doesn't
        } else {
          let pos = folded.add(vec3(sway.mul(windU).mul(h.mul(h)).mul(height.mul(.08)), 0, sway.mul(windU).mul(h).mul(height.mul(.03))));
          if (v.orb) pos = orbPush(pos, h);
          v.mat.positionNode = pos;
        }
        v.mat.needsUpdate = true;
      }
      scene.add(v.mesh);
    }
    stringUp();
    bloomUp();
  }

  // Fairy lights: loose warm motes floating among the hanging and corner leaves, each on its
  // own slow drift. They live in the same scene, so a few of them light the leaves near them
  // and the glow pass blooms them. Brightest in dark mode.
  const glowU = uniform(3);
  const twinkle = sin(time.mul(1.6).add(float(instanceIndex).mul(2.39))).mul(.22)
    .add(sin(time.mul(.37).add(float(instanceIndex).mul(5.1))).mul(.12)).add(.86);
  const bulbMat = new THREE.MeshBasicNodeMaterial();
  bulbMat.colorNode = vec3(1, .62, .28).mul(glowU).mul(twinkle);
  // December: the lights turn red, green and white and take turns, each bulb stepping to the next
  // colour every second and a bit, with a soft dip at each change (never a strobe). Reduced motion
  // keeps each bulb on one colour.
  const XMAS = [[1, .1, .08], [.12, 1, .28], [1, .93, .86]];
  const stepU = uniform(0), dipU = uniform(1);
  if (window.december) {
    const k = float(instanceIndex).add(stepU), slot = k.sub(k.div(3).floor().mul(3));   // 0, 1 or 2
    const red = float(1).sub(step(.5, slot)), green = step(.5, slot).mul(float(1).sub(step(1.5, slot))), white = step(1.5, slot);
    const hue = vec3(...XMAS[0]).mul(red).add(vec3(...XMAS[1]).mul(green)).add(vec3(...XMAS[2]).mul(white));
    bulbMat.colorNode = hue.mul(glowU.mul(.5)).mul(dipU)   // at half the usual glow: saturated bulbs bloom much harder than the warm ones.mul(sin(time.mul(.37).add(float(instanceIndex).mul(5.1))).mul(.08).add(1));
  }
  function xmasStep() {
    if (!window.december || reduced) return;
    const beat = performance.now() / 1000 / 1.3;
    stepU.value = Math.floor(beat);
    const f = beat % 1;
    dipU.value = .3 + .7 * Math.min(1, f / .12, (1 - f) / .06);
  }
  let motes = [], bulbs = null, lamps = [];
  function stringUp() {
    if (bulbs) { scene.remove(bulbs); bulbs.dispose(); }
    lamps.forEach(l => scene.remove(l)); lamps = [];
    motes = [];
    beds.forEach((el, bi) => {
      const kind = el.dataset.plants;
      if (!(kind === 'creep' || ((kind === 'ceiling' || kind === 'corners') && el.closest('.hero, [data-plants-lights]')))) return;   // the hero and the footer name
      const creep = kind === 'creep', lit = 'plantsLights' in el.dataset;   // a footer asking for lights gets a fuller string, out in front
      for (let k = 0, n = creep ? 26 : lit ? 30 : 10; k < n; k++) {
        const side = k & 1, a = creep ? rand(0, .5) : rand(.01, lit ? .3 : .26);
        motes.push({ bed: bi, hang: kind === 'ceiling', u: side ? 1 - a : a, v: rand(.1, .6), z: lit ? rand(.08, .22) : rand(-.15, .15), s: lit ? rand(3.2, 4.6) : 3,
          ax: rand(8, 22), ay: rand(6, 16), fx: rand(.05, .14), fy: rand(.06, .17), p: rand(0, 6.283), q: rand(0, 6.283) });
      }
    });
    if (!motes.length) return;
    bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), bulbMat, motes.length);
    bulbs.frustumCulled = false;
    bulbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(bulbs);
    // Every tenth bulb is a real light, taking the left and right ends in turn (the odd ones hang on the right).
    for (let i = 0; i < motes.length; i += 10) { const l = new THREE.PointLight(0xffa04a, 0, .22, 2); l.mote = i + (i / 10 & 1); lamps.push(l); scene.add(l); }
  }
  // A secret with no hint: between 2 and 4 am in Rochester, pale flowers open in the beds that
  // grow up from the ground, glowing faintly among the leaves. Gone by morning.
  const nightGarden = () => {
    if (/[?&]night-garden\b/.test(location.search)) return true;
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    return hour >= 2 && hour < 4;
  };
  let blooming = nightGarden(), blooms = null, hearts = null, flowers = [];
  const bloomTimer = setInterval(() => {
    const next = nightGarden();
    if (next !== blooming) { blooming = next; wake(); }
    if (blooming) window.foundEgg?.('garden');
  }, 60000);
  const bloomHint = blooming ? setTimeout(() => window.foundEgg?.('garden'), 6000) : 0;
  const petalGeo = (() => {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 120; i++) {               // five rounded petals: a rose curve, r = |cos(2.5θ)|
      const th = i / 120 * Math.PI * 2, r = .35 + .65 * Math.abs(Math.cos(2.5 * th));
      i ? shape.lineTo(Math.cos(th) * r, Math.sin(th) * r) : shape.moveTo(r, 0);
    }
    return new THREE.ShapeGeometry(shape, 1);
  })();
  const bloomU = uniform(0);
  const petalMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  petalMat.colorNode = vec3(.78, .86, 1).mul(bloomU).mul(sin(time.mul(.7).add(instanceIndex.toFloat())).mul(.12).add(.9));
  const heartMat = new THREE.MeshBasicNodeMaterial();
  heartMat.colorNode = vec3(1, .86, .55).mul(bloomU.mul(1.3));
  function bloomUp() {
    if (blooms) { scene.remove(blooms, hearts); blooms.dispose(); hearts.dispose(); blooms = hearts = null; }
    flowers = [];
    beds.forEach((el, bi) => {
      const kind = el.dataset.plants;
      if (!['corners', 'band', 'floor', 'creep'].includes(kind)) return;
      for (let k = 0, n = kind === 'band' ? 9 : 5; k < n; k++) {
        const edge = rand(.02, .22);   // corner beds only grow at their two ends
        flowers.push({ bed: bi, u: kind === 'corners' ? (k & 1 ? 1 - edge : edge) : rand(.03, .97), v: rand(.25, .7), z: rand(-.1, .12), s: rand(7, 12), r: rand(0, 6.283), tilt: rand(-.5, .5), p: rand(0, 6.283) });
      }
    });
    if (!flowers.length) return;
    blooms = new THREE.InstancedMesh(petalGeo, petalMat, flowers.length);
    hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), heartMat, flowers.length);
    for (const m of [blooms, hearts]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  }
  function openBlooms(rects) {
    if (!blooms) return;
    bloomU.value += ((blooming ? 1.7 : 0) - bloomU.value) * .05;
    const open = bloomU.value > .02, t = reduced ? 0 : performance.now() / 1000;
    flowers.forEach((f, i) => {
      const b = rects[f.bed];
      if (!open || !b.on || b.hang || (b.grow ?? 1) < .8) { blooms.setMatrixAt(i, hidden); hearts.setMatrixAt(i, hidden); return; }
      const sx = b.r.left + f.u * b.r.width + Math.sin(t * .4 + f.p) * 2;
      const sy = b.base - f.v * b.h;
      const halfH = (camera.position.z - f.z) * tan, px = 2 / H * halfH;
      dummy.position.set((sx / W * 2 - 1) * halfH * camera.aspect, -(sy / H * 2 - 1) * halfH, f.z);
      dummy.rotation.set(f.tilt, 0, f.r + t * .03);
      dummy.scale.setScalar(f.s * px * Math.min(1, bloomU.value / 1.7));
      dummy.updateMatrix(); blooms.setMatrixAt(i, dummy.matrix);
      dummy.position.z += .002; dummy.scale.setScalar(f.s * .22 * px * Math.min(1, bloomU.value / 1.7));
      dummy.updateMatrix(); hearts.setMatrixAt(i, dummy.matrix);
    });
    blooms.instanceMatrix.needsUpdate = hearts.instanceMatrix.needsUpdate = true;
  }
  // The pull-cord bulb (toys.js) is a real light in dark mode: a warm point light at the bead, so
  // the leaves near it catch its glow. Its reach is set in screen pixels so it looks the same at
  // any window size. A slight flicker, unless motion is reduced.
  const bead = document.querySelector('#cord .cord-bead');
  const cordLight = new THREE.PointLight(0xffcf96, 0, 1, 1);
  scene.add(cordLight);
  let cordOn = 0;
  function lightCord() {
    if (!bead) return;
    const dark = root.dataset.theme === 'dark';
    cordOn += ((dark ? 1 : 0) - cordOn) * .08;
    if (cordOn < .01) { cordLight.intensity = 0; return; }
    const b = bead.getBoundingClientRect();
    const sx = b.left + b.width / 2, sy = b.top + b.height * .6;
    const z = .02, halfH = (camera.position.z - z) * tan, px = 2 / H * halfH;
    cordLight.position.set((sx / W * 2 - 1) * halfH * camera.aspect, -(sy / H * 2 - 1) * halfH, z);
    cordLight.distance = 380 * px;
    const t = performance.now() / 1000;
    const flicker = reduced ? 1 : 1 + Math.sin(t * 13.1) * .025 + Math.sin(t * 29.7) * .015;
    // Linear falloff (decay 1) so it doesn't blow out up close: about 1.1 at 160px, gone by 380px.
    cordLight.intensity = 1.1 * 160 * px * cordOn * flicker;
  }

  function hangLights(rects, dark) {
    lightCord();
    if (!bulbs) return;
    glowU.value = dark ? 4.2 : 1.8;
    const t = reduced ? 0 : performance.now() / 1000;
    motes.forEach((m, i) => {
      const b = rects[m.bed];
      if (!b.on || (b.grow ?? 1) < .6) { bulbs.setMatrixAt(i, hidden); return; }   // the footer's come on once its plants are up
      const sx = b.r.left + m.u * b.r.width + Math.sin(t * m.fx * 6.283 + m.p) * m.ax;
      const sy = (m.hang ? b.base + m.v * b.h : b.base - m.v * b.h * .8) + Math.sin(t * m.fy * 6.283 + m.q) * m.ay;
      const halfH = (camera.position.z - m.z) * tan;
      dummy.position.set((sx / W * 2 - 1) * halfH * camera.aspect, -(sy / H * 2 - 1) * halfH, m.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(m.s / H * 2 * halfH);
      dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix);
    });
    xmasStep();
    for (const l of lamps) {
      const lb = rects[motes[l.mote].bed], on = lb.on && (lb.grow ?? 1) >= .6;
      if (window.december) l.color.setRGB(...XMAS[(l.mote + stepU.value) % 3]);
      bulbs.getMatrixAt(l.mote, mtx); l.position.setFromMatrixPosition(mtx).z += .03;
      l.intensity = on ? (dark ? .5 : .15) : 0;
    }
    bulbs.instanceMatrix.needsUpdate = true;
  }
  const mtx = new THREE.Matrix4();

  // Place every plant on its bed's edge as it sits on screen right now.
  const dummy = new THREE.Object3D(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const orbLocal = new THREE.Vector3(), orbTurn = new THREE.Quaternion();
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let W = 0, H = 0, clip = '';
  // The caption under the hero ("After Michelangelo…") asks you to move the pointer; when you do,
  // the plants behind it shy away like a mimosa: they fold fast and open again slowly.
  const shy = reduced ? null : document.querySelector('.hero-hint');
  let pointer = null, shyNear = false, shyBox = null;
  if (shy) {
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pointer = [e.clientX, e.clientY]; }, { passive: true, signal });
    document.addEventListener('pointerleave', () => { pointer = null; }, { signal });
  }
  function shyState() {
    if (!shy) return;
    const b = shy.getBoundingClientRect();
    shyBox = b.width ? b : null;
    const pad = 30;
    shyNear = !!(shyBox && pointer && pointer[0] > b.left - pad && pointer[0] < b.right + pad && pointer[1] > b.top - pad && pointer[1] < b.bottom + pad);
  }
  // Does a plant's rough footprint (rooted at sx, base; this tall) cross the caption?
  const behindShy = (sx, base, tall, hang) => {
    if (!shyBox) return false;
    const top = hang ? base : base - tall, bottom = hang ? base + tall : base, half = tall * .45;
    return sx + half > shyBox.left - 10 && sx - half < shyBox.right + 10 && bottom > shyBox.top - 10 && top < shyBox.bottom + 10;
  };
  let flinching = false, growing = false, lastLayout = null;

  function bedRects() {
    return beds.map(el => {
      const r = el.getBoundingClientRect(), kind = el.dataset.plants;
      const h = bedHeight(el, r);
      const sink = Number(el.dataset.plantsSink) || 0;
      const rootEl = (kind === 'cover' || kind === 'creep') && el.dataset.plantsRoot ? el.closest(el.dataset.plantsRoot) : null;
      if (rootEl) return { r, h, base: rootEl.getBoundingClientRect().bottom + 4, hang: false, cover: true,
        grow: kind === 'creep' ? Math.min(1, Math.max(0, (H - r.top) / (r.height * 1.1))) : 1, on: r.bottom + 200 > 0 && r.top - 200 < H };
      const base = (kind === 'corners' ? r.bottom : kind === 'floor' ? r.bottom + 2 : kind === 'ceiling' ? r.top - 8 : r.top - 10) + sink;
      const hang = kind === 'ceiling';
      return { r, h, base, hang, on: hang ? base + h * 1.4 > 0 && base - 40 < H : base + 40 > 0 && base - h * 1.4 < H };
    });
  }

  function place(rects) {
    // Wind runs on the GPU. Static beds can keep their instance buffers until
    // the layout changes or an interaction needs a fresh pose.
    const changed = !lastLayout || rects.some((bed, i) => {
      const prev = lastLayout[i];
      return bed.on !== prev.on || bed.base !== prev.base || bed.h !== prev.h || bed.grow !== prev.grow
        || bed.r.left !== prev.r.left || bed.r.top !== prev.r.top
        || bed.r.width !== prev.r.width || bed.r.height !== prev.r.height;
    });
    if (!changed && !flinching && !shyNear && !growing && !orbStir) return;
    lastLayout = rects;
    flinching = growing = false;
    if (front) {
      // Clip to the boxes (1 px in from the border), so roots and stray leaves stay inside.
      // Beds that root behind the hero's planter stop at its top lip, so their stems go into it
      // (the planter sits under this canvas, so the December garland can hang in front of it).
      const ledge = document.querySelector('.hero-planter')?.getBoundingClientRect();
      const d = rects.map(({ r, cover, base, h }) => cover
        ? `M${r.left - 140} ${base - h * 1.3}H${r.right + 140}V${ledge && ledge.height && base > ledge.top && base - ledge.bottom < 40 ? ledge.top + 3 : base}H${r.left - 140}Z`
        : `M${r.left + 1} ${r.top + 1}H${r.right - 1}V${r.bottom - 1}H${r.left + 1}Z`).join('')
        + garlandEls.map(el => {
          const t = garlandTop(el);
          return `M-20 ${t - 60}H${W + 20}V${t + 320}H-20Z`;
        }).join('')
        + sprigEls.map(el => {   // and a square around each card's sprig-dressed corner
          const c = el.getBoundingClientRect();
          return `M${c.left - 160} ${c.top - 160}H${c.left + 260}V${c.top + 260}H${c.left - 160}Z`;
        }).join('');
      if (d !== clip) canvas.style.clipPath = `path('${clip = d}')`;
    }
    for (const v of variants) {
      if (!v.mesh) continue;
      let count = 0, windChanged = false, flinchChanged = false, orbChanged = false;
      v.plants.forEach((p, i) => {
        const b = rects[p.bed];
        if (!b.on) return;
        const d = camera.position.z - p.z, halfH = d * tan, halfW = halfH * camera.aspect;
        const sx = b.r.left + p.u * b.r.width;
        dummy.position.set((sx / W * 2 - 1) * halfW, -(b.base / H * 2 - 1) * halfH, p.z);
        const rz = b.hang ? Math.PI : 0;   // hanging plants grow down
        // Snow on the ground (banks, piles) tips toward the camera, so it's always seen a little from
        // above; a band high on the screen would otherwise show the scans' open undersides.
        const tip = v.facing ? Math.atan2(dummy.position.y, d) + .18 : 0;
        dummy.rotation.set(tip, p.ry, rz);
        let k = p.k;
        if (p.wait !== undefined) {
          // Grows in as the bed comes into view, each plant a little after the last; stays grown.
          const target = Math.min(1, Math.max(0, b.grow * 1.6 - p.wait * .6));
          p.g = Math.max(p.g, Math.min(p.g + (reduced ? 1 : .02), target));
          if (p.g < target) growing = true;
          if (p.g < .01) return;
          k *= 1 - (1 - p.g) ** 3;
        }
        dummy.scale.setScalar(b.h / H * 2 * halfH * k / REF);
        dummy.updateMatrix();
        if (v.wind) {
          const phase = Math.fround(i * 1.7);
          if (v.wind.getX(count) !== phase) {
            v.wind.setX(count, phase);
            windChanged = true;
          }
        }
        if (v.flinch) {
          const want = shyNear && behindShy(sx, b.base, b.h * k * v.height / REF, b.hang) ? 1 : 0;
          p.f = (p.f || 0) + (want - (p.f || 0)) * (want > (p.f || 0) ? .22 : .014);   // ~0.3 s to close, ~4 s to open
          if (p.f < .002) p.f = 0;
          if (p.f) flinching = true;
          const offset = Math.fround(p.f);
          if (v.flinch.getX(count) !== offset) {
            v.flinch.setX(count, offset);
            flinchChanged = true;
          }
        }
        if (v.orb) {
          // The nearest orb, moved into this plant's space: same depth as the plant, so on screen it
          // presses into whatever it overlaps.
          let best = null, bd = Infinity;
          if (orbFloor !== null && Math.abs(b.base - orbFloor) < b.h * 1.6) for (const o of orbs) {
            if (!o.at) continue;
            const dd = Math.hypot(o.at[0] - sx, o.at[1] - (b.base - b.h * k * .4));
            if (dd < bd) { bd = dd; best = o; }
          }
          let ox = 0, oy = -1e4, oz = 0, orad = 1e-3, shake = (p.sh || 0) * .94;
          if (best && bd < b.h * 1.5 + best.at[2]) {
            const pxw = 2 * halfH / H;
            orbLocal.set((best.at[0] / W * 2 - 1) * halfW, -(best.at[1] / H * 2 - 1) * halfH, p.z).sub(dummy.position)
              .applyQuaternion(orbTurn.copy(dummy.quaternion).invert()).divideScalar(dummy.scale.x);
            ox = orbLocal.x; oy = orbLocal.y; oz = orbLocal.z; orad = best.at[2] * pxw / dummy.scale.x;
            orbLocal.set(0, 0, 1).applyQuaternion(orbTurn);   // the camera's axis, in this plant's space
            if (v.orbAxis.getX(count) !== Math.fround(orbLocal.x) || v.orbAxis.getZ(count) !== Math.fround(orbLocal.z)) { v.orbAxis.setXYZ(count, orbLocal.x, orbLocal.y, orbLocal.z); orbChanged = true; }
            if (best.at[3] > 120 && bd < best.at[2] * 2.2) shake = Math.max(shake, Math.min(1, best.at[3] / 700));   // knocked
          }
          if (shake < .01) shake = 0; else flinching = true;
          p.sh = shake;
          if (v.orb.getW(count) !== Math.fround(orad) || v.orb.getX(count) !== Math.fround(ox) || v.orb.getY(count) !== Math.fround(oy)) { v.orb.setXYZW(count, ox, oy, oz, orad); orbChanged = true; }
          if (v.shiver.getX(count) !== Math.fround(shake)) { v.shiver.setX(count, shake); orbChanged = true; }
        }
        v.mesh.setMatrixAt(count++, dummy.matrix);
      });
      v.mesh.count = count;
      v.mesh.visible = count > 0;
      if (!count) continue;
      v.mesh.instanceMatrix.clearUpdateRanges();
      v.mesh.instanceMatrix.addUpdateRange(0, count * 16);
      v.mesh.instanceMatrix.needsUpdate = true;
      for (const attr of [windChanged && v.wind, flinchChanged && v.flinch, orbChanged && v.orb, orbChanged && v.shiver, orbChanged && v.orbAxis]) {
        if (!attr) continue;
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  function size() {
    lastLayout = null;
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(ratio());
    renderer.setSize(W, H, false);
    if (holeRatio) holeRatio.value = renderer.getPixelRatio();
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  // Fade leaves around the header and caption. The holes are cut in the finishing shader (see
  // post.outputNode): a soft rounded rectangle per element, its rectangle passed in as a uniform.
  // (A CSS mask-image pointing at a blurred SVG mask did the same, but the browser re-rasterised it
  // for the whole window on every scroll frame while the caption moved, which made scrolling the
  // hero crawl.)
  const avoidSel = [...new Set(beds.map(el => el.dataset.plantsAvoid).filter(Boolean))].join(',');
  const avoid = avoidSel ? [...document.querySelectorAll(avoidSel)].slice(0, 6) : [];
  const OFF = [-1e5, -1e5, 0, 0];
  const holeU = avoid.map(() => uniform(new THREE.Vector4(...OFF)));
  let holeRatio = null;   // the canvas pixel ratio, for the shader to turn pixels into CSS px
  function holes() {
    avoid.forEach((target, i) => {
      const b = target.getBoundingClientRect();
      const v = holeU[i].value;
      if (!b.width || b.bottom < -60 || b.top > H + 60) { v.set(...OFF); return; }
      // Centre and half-size of the padded rectangle, in CSS pixels from the canvas's top left.
      v.set(b.left + b.width / 2, b.top + b.height / 2, b.width / 2 + 22, b.height / 2 + 18);
    });
  }
  size();
  const plan = planBeds(beds);
  const missing = [...usedModels([plan])].some(index => !models.has(index));
  plant(plan, missing ? await loadModels([plan]) : models);
  const bedWidths = () => innerWidth + ':' + beds.map(el => Math.round(el.getBoundingClientRect().width)).join();
  let resizeT = 0, resizeVersion = 0, plantedAt = bedWidths();
  function resize() {
    const version = ++resizeVersion;
    clearTimeout(resizeT);
    resizeT = setTimeout(async () => {
      // Only the height changed (a phone's address bar sliding away): the beds are as wide as they
      // were, so the same plants stay and only the canvas is refitted.
      const widths = bedWidths();
      if (widths === plantedAt) { size(); holes(); wake(true); return; }
      const plan = planBeds(beds);
      try {
        const loaded = await loadModels([plan]);
        if (optedOut || version !== resizeVersion) return;
        plantedAt = widths; size(); plant(plan, loaded); holes(); wake(true);
      } catch (error) { console.warn('plants:', error); }
    }, 200);
  }

  // Finishing pass. The effects write an opaque background, so alpha is rebuilt from the
  // plants' coverage plus the brightness of the blur and glow around them.
  const post = new THREE.PostProcessing(renderer);
  // r181 GTAO needs single-sample depth. GPU mode still supersamples the canvas.
  const scenePass = pass(scene, camera, fullQuality && !gpuQuality ? {} : { samples: 0 });
  let color = scenePass.getTextureNode('output');
  // Full and GPU modes: screen-space global illumination (SSGI). Leaves shade each other where they
  // crowd (its alpha is ambient occlusion) and light bounces between them, so the inner foliage picks
  // up green from the leaves around it. Full runs it at half width and height (a quarter of the
  // pixels; the bounce light is soft anyway). Falls back to plain ambient occlusion (GTAO) if SSGI fails.
  let gi = null;
  if (fullQuality) {
    const lit = scenePass.getTextureNode('output');
    try {
      const { ssgi } = await import('three/addons/tsl/display/SSGINode.js');
      scenePass.setMRT(mrt({ output, diffuseColor, normal: normalView }));
      const albedo = scenePass.getTextureNode('diffuseColor');
      gi = ssgi(lit, scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera);
      gi.sliceCount.value = 2; gi.stepCount.value = 8; gi.radius.value = 4;
      gi.giIntensity.value = 1.2; gi.aoIntensity.value = .6;
      gi.useTemporalFiltering = false;   // no TAA here, and the wind would smear it anyway
      if (!gpuQuality) { const full = gi.setSize.bind(gi); gi.setSize = (w, h) => full(Math.ceil(w / 2), Math.ceil(h / 2)); }   // r181's SSGI has no resolution scale of its own
      color = vec4(lit.rgb.mul(gi.a.mul(.4).add(.6)).add(albedo.rgb.mul(gi.rgb)), lit.a);
    } catch (e) {
      console.warn('plants: no SSGI, using AO', e);
      try {
        scenePass.setMRT(null);
        const { ao } = await import('three/addons/tsl/display/GTAONode.js');
        const occ = ao(scenePass.getTextureNode('depth'), null, camera);
        occ.radius.value = .12; occ.resolutionScale = .5;
        color = vec4(lit.rgb.mul(occ.getTextureNode().r.mul(.4).add(.6)), lit.a);
      } catch (e2) { console.warn('plants: no AO', e2); }
    }
  }
  const soft = (fullQuality ? plantDepthOfField : dof)(color, scenePass.getViewZNode(), uniform(1.5), uniform(.55), uniform(front ? .8 : 1.3));
  const glow = bloom(soft, .22, .4, .72);
  let rgb = soft.rgb.add(glow.rgb);
  rgb = mix(vec3(luminance(rgb)), rgb, 1.15).mul(vec3(1.05, 1.0, .92));
  const alpha = max(color.a, luminance(rgb).mul(4)).clamp(0, 1);
  const grained = film(vec4(rgb, 1), float(.14)).rgb;
  let keep = float(1);
  if (holeU.length) {
    const ratioU = uniform(renderer.getPixelRatio());
    holeRatio = ratioU;
    const p = screenCoordinate.xy.div(ratioU);
    for (const h of holeU) {
      // Rounded-box distance (radius 18), faded over ±28px like the old 14px blur.
      const q = abs(p.sub(h.xy)).sub(h.zw).add(18);
      const d = length(max(q, vec2(0))).add(min(max(q.x, q.y), 0)).sub(18);
      keep = keep.mul(smoothstep(-28, 28, d));
    }
  }
  post.outputNode = vec4(grained.mul(alpha.greaterThan(.001).select(float(1), float(0))).mul(keep), alpha.mul(keep));

  // 60 fps while the page moves (the beds follow their elements); otherwise half rate, which
  // is plenty for the slow wind and halves the GPU work.
  const frameReady = window.makeFrameGate();
  let moved = 0, frameY = scrollY, offset = 0;
  let pending = false, running = false, dirty = true, disposed = false;
  let nightEase = plantNight ? 1 : 0;
  let flashActive = false;
  const stats = { layer: front ? 'front' : 'back', frames: 0, visible: false, running: false };

  function alignFrame(y) {
    const next = frameY - y;
    if (next === offset) return;
    offset = next;
    canvas.style.transform = next ? `translate3d(0, ${next}px, 0)` : '';
  }

  function stop() {
    if (!running) return;
    running = stats.running = false;
    renderer.setAnimationLoop(null);
    // In r181 a null callback alone leaves Three's internal rAF running.
    renderer._animation.stop();
  }

  loopReady = true;
  function wake(moving = false) {
    if (!loopReady) return;   // props can finish loading before the setup below them; the first frame draws them anyway
    dirty = true;
    if (moving) moved = performance.now();
    if (running || disposed || document.hidden || !layer.isConnected) return;
    running = stats.running = true;
    renderer.setAnimationLoop(tick);
    renderer._animation.start();
  }

  const unsettled = (value, target) => Math.abs(value - target) > .0001;
  function needsAnotherFrame(rects) {
    if (!reduced) return true;
    // Reduced motion freezes the positions, but the existing light and bloom shaders
    // still vary with time. Only keep those running where they are actually visible.
    const lit = motes.some(m => rects[m.bed].on && (rects[m.bed].grow ?? 1) >= .6);
    const flowerLight = bloomU.value > .02 && flowers.some(f => {
      const bed = rects[f.bed];
      return bed.on && !bed.hang && (bed.grow ?? 1) >= .8;
    });
    return lit || flowerLight
      || unsettled(wetU.value, wx.wet) || unsettled(snowU.value, wx.snow) || unsettled(windU.value, wx.wind)
      || unsettled(nightEase, plantNight ? 1 : 0)
      || (bead && unsettled(cordOn, root.dataset.theme === 'dark' ? 1 : 0))
      || (blooms && unsettled(bloomU.value, blooming ? 1.7 : 0))
      || flashActive;
  }

  function draw(y, rects) {
    if (holeU.length) holes();   // the holes move with the page; keep them in step with this frame
    shyState();
    place(rects);
    const dark = root.dataset.theme === 'dark';
    hangLights(rects, dark || wx.night || plantNight);
    openBlooms(rects);
    const ease = wx.first ? 1 : .03;
    wx.first = false;
    wetU.value += (wx.wet - wetU.value) * ease;
    snowU.value += (wx.snow - snowU.value) * ease;
    windU.value += (wx.wind - windU.value) * ease;
    const flashAt = window.siteWeather?.flash;
    flashActive = Boolean(flashAt && performance.now() - flashAt < 500);
    const flash = flashActive ? 2.2 : 1;
    nightEase += ((plantNight ? 1 : 0) - nightEase) * .05;
    sun.intensity = (dark ? 1.4 : 2.4) * wx.sun * (wx.night ? .5 : 1) * flash * (1 - .88 * nightEase) * (window.december ? .72 : 1);
    scene.environmentIntensity = (1 - .8 * nightEase) * (window.december ? .75 : 1);
    standWood();
    hangGarlands();
    placeCoast();
    placeWellp();
    placeOrbs();
    if (gi) gi.giIntensity.value = 1.2 + 2 * nightEase;
    renderer.toneMappingExposure = dark ? .75 : 1;
    post.render();
    stats.frames++;
    frameY = y;
    alignFrame(y);
    layer.style.visibility = '';
  }

  // The home footer is solid black: once it fills the window, nothing on the back layer can be seen.
  const lid = front ? null : document.querySelector('footer.dark');
  const lidded = () => {
    const r = lid?.getBoundingClientRect();
    return !!r && r.top <= 0 && r.bottom >= H - 1;
  };

  function visibleRects() {
    const rects = bedRects();
    stats.visible = !lidded() && (rects.some(bed => bed.on) || !!treeline || garlandEls.some(garlandOn) || sprigEls.some(sprigOn));   // the distant wood is always in view, until the footer covers it
    if (stats.visible) return rects;
    layer.style.visibility = 'hidden'; // hide the old frame without drawing a blank one
    return null;
  }

  function tick(time) {
    if (document.hidden || disposed) { stop(); return; }
    const now = time ?? performance.now(), y = scrollY;
    const idle = y === frameY && now - moved > 400;
    if (pending || !frameReady(now, idle ? 30 : 60)) {
      alignFrame(y);
      return;
    }
    const rects = visibleRects();
    if (!rects) { stop(); return; }
    if (flinching || shyNear) moved = now;
    dirty = false;
    draw(y, rects);
    pending = true;
    const animate = needsAnotherFrame(rects);
    if (!animate) stop();
    waitForGPU().then(() => {
      pending = false;
      if (dirty && !running) wake();
    }, error => {
      stop();
      console.warn('plants:', error);
    });
  }

  function disposeLayer() {
    disposed = disposedLayer = true;
    stop();
    listeners.abort();
    clearInterval(bloomTimer);
    clearTimeout(bloomHint);
    clearTimeout(resizeT);
    layer.remove();
    post.dispose();
    soft.dispose();
    renderer.dispose();
  }

  function cancelWarmup() {
    if (!optedOut) return false;
    disposeLayer();
    return true;
  }

  // The decorations get built with the plants below. Don't hold the plants up for them, though: on a
  // slow connection they join in when they arrive.
  if (dressed) await Promise.race([dressed, new Promise(resolve => setTimeout(resolve, 4000))]);
  if (cancelWarmup()) return;

  // Upload before compiling, once per distinct texture on this renderer.
  const textures = new Set([scene.environment]);
  for (const { mesh, mat } of variants) {
    if (!mesh) continue;
    for (const map of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) {
      if (map) textures.add(map);
    }
  }
  let uploads = 0;
  for (const texture of textures) {
    if (uploads++ % 4 === 0) await plantIdle();
    if (cancelWarmup()) return;
    renderer.initTexture(texture);
  }

  // Include offscreen beds and unlit blooms in the compile. Draw the complete post chain once
  // on the detached canvas, since r181's PostProcessing has no public precompile method.
  const meshes = [...variants.map(v => v.mesh), bulbs, blooms, hearts].filter(Boolean);
  const initial = meshes.map(({ count, visible }) => ({ count, visible }));
  // Whatever else is in the scene (the garlands and holly, Wellp's props, the far wood) takes its turn
  // too, one of each material. Left showing, all of it was built in the first plant's turn: a freeze
  // of most of a second.
  const shown = new Map(), others = [], materials = new Set();
  scene.traverse(o => {
    if (!o.isMesh || meshes.includes(o)) return;
    shown.set(o, o.visible);
    for (let up = o.parent; up && up !== scene; up = up.parent) if (!shown.has(up)) shown.set(up, up.visible);
    if (materials.has(o.material)) return;
    materials.add(o.material);
    others.push(o);
  });
  for (const o of shown.keys()) o.visible = !o.isMesh;
  for (const mesh of meshes) {
    mesh.count = 1;
    mesh.visible = false;
  }
  try {
    // Prepare the post passes before the lighting pass so their setup work is separate.
    await plantIdle();
    if (!optedOut) {
      post.render();
      await waitForGPU();
    }
    // The first lit draw generates the sky's filtered lighting map. Compiling a mesh
    // first can cache that map without rendering into it, leaving the foliage unlit.
    if (meshes.length) {
      await plantIdle();
      if (!optedOut) {
        meshes[0].visible = true;
        post.render();
        await waitForGPU();
        meshes[0].visible = false;
      }
    }
    // Three awaits GPU pipelines but still builds the TSL shaders on the main thread.
    // Give the browser time to paint between mesh compiles, even when the intro was skipped.
    for (const mesh of [...meshes.slice(1), ...others]) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (optedOut) break;
      mesh.visible = true;
      // r181's compileAsync reads the default depth flag even for a render
      // target. Match the scene pass depth during its pipeline warmup.
      const canvasDepth = renderer.depth;
      renderer.depth = scenePass.renderTarget.depthBuffer;
      try {
        await scenePass.compileAsync(renderer);
      } finally {
        renderer.depth = canvasDepth;
      }
      mesh.visible = false;
    }
    for (const mesh of [...meshes, ...shown.keys()]) mesh.visible = true;
    await plantIdle();
    if (!optedOut) {
      post.render();
      await waitForGPU();
    }
  } catch (error) {
    disposeLayer();
    throw error;
  } finally {
    meshes.forEach((mesh, index) => {
      mesh.count = initial[index].count;
      mesh.visible = initial[index].visible;
    });
    for (const [o, visible] of shown) o.visible = visible;
    if (!disposed) renderer._animation.stop();
  }
  if (cancelWarmup()) return;

  return mount;
  async function mount() {
    await waitForReveal();
    if (cancelWarmup()) return;
    if (W !== innerWidth || H !== innerHeight) size();
    nightEase = plantNight ? 1 : 0;
    holes();
    const first = visibleRects();
    if (first) {
      try {
        draw(scrollY, first);
        await waitForGPU();
      } catch (error) {
        disposeLayer();
        throw error;
      }
    }
    if (cancelWarmup()) return;
    alignFrame(scrollY);
    document.body.append(layer);
    requestAnimationFrame(() => canvas.classList.add('on'));

    const invalidate = () => wake();
    const scroll = () => wake(true);
    if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { if (!disposed) wake(); });
    addEventListener('scroll', scroll, { passive: true, signal });
    addEventListener('resize', resize, { signal });
    addEventListener('plants-night', invalidate, { signal });
    document.addEventListener('siteweather', invalidate, { signal });
    document.addEventListener('siteweatherflash', invalidate, { signal });
    document.addEventListener('visibilitychange', () => document.hidden ? stop() : invalidate(), { signal });
    const lighting = new MutationObserver(invalidate);
    lighting.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (bead) lighting.observe(bead.parentElement, { attributes: true, attributeFilter: ['style'] });
    const layout = new ResizeObserver(invalidate);
    layout.observe(document.body);
    for (const bed of beds) layout.observe(bed);
    live.push({ stats, dispose() {
      lighting.disconnect();
      layout.disconnect();
      disposeLayer();
    } });
    // A transition already in progress continues, but a quiet reduced-motion layer
    // needs only its first frame. An empty layer wakes on scroll or layout changes.
    if (first && needsAnotherFrame(first)) wake();
  }
}
