// Greenery: Poly Haven CC0 scans (fern, calathea, anthurium, sorrel, a weed, periwinkle vines,
// moss, celandine and two wildflowers) growing in "beds" pinned to
// page elements. Mark an element with data-plants:
//   data-plants="band"     a strip of plants growing up from just above its top edge,
//                          thick at the two ends and thinner across the middle (section headers)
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
//   data-plants-fill=".85" fill in a band's thin middle (0..1), and plant it closer together;
//                          on corners and ceiling beds it spreads the clumps across the whole width
//   data-plants-h="180"    how tall the bed grows, in px (optional)
//   data-plants-sink="30"  push the roots down past the edge, so an opaque element hides them
// Fixed WebGPU layers follow their beds as you scroll.
// It falls back to WebGL2 and stays off on touch, small screens and Save-Data, and it waits
// for the landing to finish before it appears. Soft finish: depth of field, a gentle glow, a
// warm grade and film grain.
import * as THREE from 'three/webgpu';
import { positionLocal, time, sin, vec3, vec4, float, uniform, instanceIndex, bufferAttribute, pass, mix, luminance, max, materialColor, materialRoughness, normalWorld, smoothstep, mrt, output, diffuseColor, normalView } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

const BASE = '/assets/plants/';
const SKY = BASE + 'sky_1k.hdr';
const MODELS = [                       // weight = how often it's picked; hang = the same, for beds that hang
  { id: 'fern_02', weight: 14, hang: 8 },
  { id: 'calathea_orbifolia_01', weight: 9, hang: 4 },
  { id: 'anthurium_botany_01', weight: 5, hang: 2 },
  { id: 'shrub_sorrel_01', weight: 5, hang: 0 },
  { id: 'weed_plant_02', weight: 3, hang: 1 },
  { id: 'periwinkle_plant', weight: 2, hang: 12 },   // the trailing vine: mostly hangs from ceilings
  { id: 'celandine_01', weight: 3, hang: 0, size: 1.5, front: true },        // small yellow star flowers (trial)
  { id: 'moss_01', weight: 4, hang: 0, size: 2.4, front: true },             // low moss cushions at the roots (trial; scripts/build-moss.py)
  { id: 'flower_ursinia', weight: 6, hang: 0 },
  { id: 'flower_empodium', weight: 6, hang: 0 },
];
const CUTOUT = new Set(['moss_01', 'celandine_01']);   // leaf cards whose diffuse carries an alpha cut-out (PNG)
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
const skip = quality === 'off' || matchMedia('(pointer: coarse)').matches || innerWidth < 760 || navigator.connection?.saveData;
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
  wx.snow = w.kind === 'snow' ? .55 + .35 * w.amount : 0;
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
addEventListener('plants-off', () => {
  optedOut = true;
  for (const { renderer, layer } of live.splice(0)) { renderer.setAnimationLoop(null); layer.remove(); renderer.dispose(); }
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
const siteTexture = url => fullQuality ? url : url.replace(/_1k\.(jpg|png)$/, '_web.webp');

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
  if (root.classList.contains('pre')) {
    if (window.requestIdleCallback) requestIdleCallback(preloadAssets, { timeout: 500 });
    else setTimeout(preloadAssets, 0);
  }
  const ready = () => !root.matches('.pre, .forming, .vt-morph');
  const observer = new MutationObserver(startWhenReady);

  function startWhenReady() {
    if (!ready()) return;
    observer.disconnect();
    const start = async () => {
      if (!ready()) return observer.observe(root, { attributes: true, attributeFilter: ['class'] });
      const assets = loadAssets();
      try {
        for (const [front, beds] of layers.entries()) {
          if (!beds.length || optedOut) continue;
          await grow(beds, Boolean(front), assets);
          // Give the browser a paint between the first frame of each layer.
          await new Promise(requestAnimationFrame);
        }
      } catch (e) {
        console.warn('plants:', e);
      } finally {
        root.classList.remove('plants-loading');
      }
    };
    if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 250 });
    else setTimeout(start, 0);
  }

  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  startWhenReady();
}

function preloadAssets() {
  if (!root.classList.contains('pre')) return;
  const urls = [SKY];
  for (const { id } of MODELS) {
    const model = modelPath(id);
    urls.push(model + '.gltf', model + '.bin');
    for (const map of ['diff', 'nor_gl', 'arm']) {
      urls.push(siteTexture(`${BASE}${id}/textures/${id}_${map}_1k.${map === 'diff' && CUTOUT.has(id) ? 'png' : 'jpg'}`));
    }
  }
  // Warm the browser's fetch cache without parsing models or decoding textures during the intro.
  const links = document.createDocumentFragment();
  for (const url of urls) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.setAttribute('fetchpriority', 'low');
    link.href = url;
    links.append(link);
  }
  document.head.append(links);
}

async function loadAssets() {
  const manager = new THREE.LoadingManager();
  // The full-size source files are still used by the button and favicon renderers.
  manager.setURLModifier(siteTexture);
  const loader = new GLTFLoader(manager);
  const [sky, ...gltfs] = await Promise.all([
    new HDRLoader().loadAsync(SKY),
    ...MODELS.map(({ id }) => loader.loadAsync(modelPath(id) + '.gltf')),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;

  const models = gltfs.map(gltf => {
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
  });
  return { sky, models };
}

async function grow(beds, front, assets) {
  const layer = document.createElement('div');
  layer.className = 'plants-layer' + (front ? ' front' : '');
  const canvas = document.createElement('canvas');
  canvas.className = 'plants-canvas' + (front ? ' front' : '');
  layer.setAttribute('aria-hidden', 'true');
  layer.append(canvas);

  const renderer = new THREE.WebGPURenderer({ canvas, alpha: true, antialias: fullQuality });
  // A pixel budget per layer. Low: ~2.4 MP at up to 1.25× (soft foliage and its blur don't need
  // every pixel, and both layers render the whole viewport). Full: the screen's own density.
  // GPU: rendered half again past the screen's density and scaled down, for the cleanest edges.
  const ratio = () => gpuQuality ? Math.min(devicePixelRatio * 1.5, 3)
    : fullQuality ? devicePixelRatio
    : Math.max(.6, Math.min(devicePixelRatio, 1.25, Math.sqrt(2.4e6 / (innerWidth * innerHeight))));
  renderer.setPixelRatio(ratio());
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const [{ sky, models }] = await Promise.all([assets, renderer.init()]);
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

  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(-1.2, 1.6, 1.4);
  sun.castShadow = true;
  const shadowSize = gpuQuality ? 4096 : fullQuality ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.radius = 4;
  sun.shadow.bias = -.0004;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 1.2, bottom: -1.2, near: .1, far: 6 });
  scene.add(sun);

  // Every variant of every model, stood on the origin, with a cut-out leaf material and wind.
  const byModel = models.map(list => list.map(({ geo, height, material: s }) => {
    const mat = new THREE.MeshStandardNodeMaterial({
      map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap,
      aoMap: s.aoMap, side: THREE.DoubleSide, alphaTest: .5, transparent: false,
    });
    mat.envMapIntensity = .9;
    // Wet leaves darken and turn glossy; snow settles on the faces that look up.
    const settled = snowU.mul(smoothstep(.6, .95, normalWorld.y)).mul(.55);
    mat.colorNode = vec4(mix(materialColor.rgb.mul(float(1).sub(wetU.mul(.32))), vec3(.5, .53, .57), settled), materialColor.a);
    mat.roughnessNode = mix(mix(materialRoughness, float(.14), wetU), float(.85), settled);
    return { geo, height, mat, mesh: null, wind: null, plants: [] };
  }));
  byModel.forEach((list, mi) => list.forEach(v => { v.size = MODELS[mi].size || 1; v.front = !!MODELS[mi].front; }));
  const variants = byModel.flat();
  const weightOf = (m, hang) => hang ? m.hang : m.weight;

  let seed = 7;
  const rand = (a = 0, b = 1) => a + (((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * (b - a);
  const pick = (hang = false) => {
    let w = rand(0, MODELS.reduce((a, m) => a + weightOf(m, hang), 0)), mi = 0;
    while (w > weightOf(MODELS[mi], hang)) w -= weightOf(MODELS[mi++], hang);
    const list = byModel[mi];
    return list[Math.floor(rand(0, list.length))];
  };

  // Plants per bed. u is 0..1 across the element; bands favour the ends but keep a thin middle.
  function plant() {
    seed = 7;
    for (const v of variants) { v.plants = []; if (v.mesh) { scene.remove(v.mesh); v.mesh.dispose(); v.mesh = null; } }
    beds.forEach((el, bi) => {
      const kind = el.dataset.plants, box = el.getBoundingClientRect(), w = box.width;
      const fill = Number(el.dataset.plantsFill) || 0;   // data-plants-fill: how full a band's middle is, 0..1
      const count = Math.round((gpuQuality ? 1.35 : 1) * w / (fill ? 20 - fill * 8 : kind === 'corners' ? 30 : kind === 'floor' ? 30 : kind === 'cover' ? 26 : kind === 'creep' ? 22 : kind === 'ceiling' ? 16 : 20));
      for (let k = 0; k < count; k++) {
        let u = rand();
        if ((kind === 'corners' || kind === 'ceiling') && fill) u = rand() < fill ? -.03 + u * 1.06 : u < .5 ? Math.pow(u * 2, 1.4) * .3 : 1 - Math.pow((1 - u) * 2, 1.4) * .3;
        else if (kind === 'corners') u = u < .5 ? Math.pow(u * 2, 1.7) * .2 : 1 - Math.pow((1 - u) * 2, 1.7) * .2;
        else if (kind === 'floor') u = .03 + u * .94;
        else if (kind === 'cover') u = -.06 + u * 1.12;
        else if (kind === 'creep') u = -.03 + u * 1.06;
        else if (kind === 'ceiling') u = u < .5 ? u * .56 : 1 - (1 - u) * .56;   // the outer 28% each side
        else {
          const edge = 1 - Math.min(u, 1 - u) * 2;
          if (rand() > Math.max(fill, .3 + .7 * Math.pow(edge, 1.5))) continue;
        }
        const edge = 1 - Math.min(u, 1 - u) * 2;
        if (kind === 'ceiling') { pick(true).plants.push({ bed: bi, u, z: rand(-.4, .2), k: rand(.55, 1) * (.45 + Math.max(edge, fill * .8) * .55), ry: rand(0, 6.283) }); continue; }
        if (kind === 'creep') { pick().plants.push({ bed: bi, u, z: rand(-.3, .2), k: rand(.4, .95), ry: rand(0, 6.283), wait: rand(0, 1), g: 0 }); continue; }
        if (kind === 'cover') { const word = u < .66;
          if (u < .16) continue;   // nothing in front of the first tile, so the j stays clear   // keep it low under the letters of 'jamie'
          pick().plants.push({ bed: bi, u, z: rand(-.3, .2), k: word ? rand(.32, .55) : rand(.55, 1), ry: rand(0, 6.283) }); continue; }
        pick().plants.push({ bed: bi, u, z: rand(-.4, .25), k: rand(.55, 1) * (kind === 'corners' ? 1 : .55 + edge * .45), ry: rand(0, 6.283) });
      }
    });
    for (const v of variants) for (const p of v.plants) {
      p.k *= v.size;
      if (v.front) p.z = .2 + rand(0, .15);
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
        const height = uniform(v.height);
        const h = positionLocal.y.div(height).clamp(0, 1);
        const phase = bufferAttribute(v.wind, 'float');
        // Shy plants (mimosa): a flinching plant folds its leaves in toward the stem and droops,
        // the outer, higher parts most, so it closes from the tips.
        const f = bufferAttribute(v.flinch, 'float');
        const reach = h.mul(h).mul(f);
        const folded = vec3(positionLocal.x.mul(float(1).sub(reach.mul(.62))), positionLocal.y.mul(float(1).sub(reach.mul(.42))), positionLocal.z.mul(float(1).sub(reach.mul(.62))));
        const sway = sin(time.mul(.9).add(phase)).mul(.6).add(sin(time.mul(2.1).add(phase.mul(.5))).mul(.15));
        v.mat.positionNode = folded.add(vec3(sway.mul(windU).mul(h.mul(h)).mul(height.mul(.08)), 0, sway.mul(windU).mul(h).mul(height.mul(.03))));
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
  let motes = [], bulbs = null, lamps = [];
  function stringUp() {
    if (bulbs) { scene.remove(bulbs); bulbs.dispose(); }
    lamps.forEach(l => scene.remove(l)); lamps = [];
    motes = [];
    beds.forEach((el, bi) => {
      const kind = el.dataset.plants;
      if (!(kind === 'creep' || ((kind === 'ceiling' || kind === 'corners') && el.closest('.hero, [data-plants-lights]')))) return;   // the hero and the footer name
      const creep = kind === 'creep', lit = 'plantsLights' in el.dataset;   // a footer asking for lights gets a fuller string, out in front
      for (let k = 0, n = creep ? 26 : lit ? 30 : 18; k < n; k++) {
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
    for (let i = 0; i < motes.length; i += 6) { const l = new THREE.PointLight(0xffa04a, 0, .22, 2); l.mote = i; lamps.push(l); scene.add(l); }
  }
  // A secret with no hint: between 2 and 4 am in Rochester, pale flowers open in the beds that
  // grow up from the ground, glowing faintly among the leaves. Gone by morning.
  const nightGarden = () => {
    if (/[?&]night-garden\b/.test(location.search)) return true;
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    return hour >= 2 && hour < 4;
  };
  let blooming = nightGarden(), blooms = null, hearts = null, flowers = [];
  setInterval(() => { blooming = nightGarden(); if (blooming) window.foundEgg?.('garden'); }, 60000);
  if (blooming) setTimeout(() => window.foundEgg?.('garden'), 6000);   // once the flowers have opened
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
    const dark = root.dataset.theme === 'dark';
    cordOn += ((dark ? 1 : 0) - cordOn) * .08;
    if (!bead || cordOn < .01) { cordLight.intensity = 0; return cordOn > .01; }
    const b = bead.getBoundingClientRect();
    const sx = b.left + b.width / 2, sy = b.top + b.height * .6;
    const z = .02, halfH = (camera.position.z - z) * tan, px = 2 / H * halfH;
    cordLight.position.set((sx / W * 2 - 1) * halfH * camera.aspect, -(sy / H * 2 - 1) * halfH, z);
    cordLight.distance = 380 * px;
    const t = performance.now() / 1000;
    const flicker = reduced ? 1 : 1 + Math.sin(t * 13.1) * .025 + Math.sin(t * 29.7) * .015;
    // Linear falloff (decay 1) so it doesn't blow out up close: about 1.1 at 160px, gone by 380px.
    cordLight.intensity = 1.1 * 160 * px * cordOn * flicker;
    return true;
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
    for (const l of lamps) {
      const lb = rects[motes[l.mote].bed], on = lb.on && (lb.grow ?? 1) >= .6;
      bulbs.getMatrixAt(l.mote, mtx); l.position.setFromMatrixPosition(mtx).z += .03;
      l.intensity = on ? (dark ? .5 : .15) : 0;
    }
    bulbs.instanceMatrix.needsUpdate = true;
  }
  const mtx = new THREE.Matrix4();

  // Place every plant on its bed's edge as it sits on screen right now.
  const dummy = new THREE.Object3D(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let W = 0, H = 0, clip = '';
  // The caption under the hero ("After Michelangelo…") asks you to move the pointer; when you do,
  // the plants behind it shy away like a mimosa: they fold fast and open again slowly.
  const shy = reduced ? null : document.querySelector('.hero-hint');
  let pointer = null, shyNear = false, shyBox = null;
  if (shy) {
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pointer = [e.clientX, e.clientY]; }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer = null; });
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
  let flinching = false;

  function place() {
    shyState();
    flinching = false;
    const rects = beds.map(el => {
      const r = el.getBoundingClientRect(), kind = el.dataset.plants;
      const h = Number(el.dataset.plantsH) || (kind === 'corners' ? 280 : kind === 'floor' ? r.height * .36 : kind === 'cover' ? r.height * 1.25 : kind === 'creep' ? r.height * .7 : 170);
      const sink = Number(el.dataset.plantsSink) || 0;
      const rootEl = (kind === 'cover' || kind === 'creep') && el.dataset.plantsRoot ? el.closest(el.dataset.plantsRoot) : null;
      if (rootEl) return { r, h, base: rootEl.getBoundingClientRect().bottom + 4, hang: false, cover: true,
        grow: kind === 'creep' ? Math.min(1, Math.max(0, (H - r.top) / (r.height * 1.1))) : 1, on: r.bottom + 200 > 0 && r.top - 200 < H };
      const base = (kind === 'corners' ? r.bottom : kind === 'floor' ? r.bottom + 2 : kind === 'ceiling' ? r.top - 8 : r.top - 10) + sink;
      const hang = kind === 'ceiling';
      return { r, h, base, hang, on: hang ? base + h * 1.4 > 0 && base - 40 < H : base + 40 > 0 && base - h * 1.4 < H };
    });
    if (front) {
      // Clip to the boxes (1 px in from the border), so roots and stray leaves stay inside.
      const d = rects.map(({ r, cover, base, h }) => cover
        ? `M${r.left - 140} ${base - h * 1.3}H${r.right + 140}V${base}H${r.left - 140}Z`
        : `M${r.left + 1} ${r.top + 1}H${r.right - 1}V${r.bottom - 1}H${r.left + 1}Z`).join('');
      if (d !== clip) canvas.style.clipPath = `path('${clip = d}')`;
    }
    let any = false;
    for (const v of variants) {
      if (!v.mesh) continue;
      let count = 0;
      v.plants.forEach((p, i) => {
        const b = rects[p.bed];
        if (!b.on) return;
        const d = camera.position.z - p.z, halfH = d * tan, halfW = halfH * camera.aspect;
        const sx = b.r.left + p.u * b.r.width;
        dummy.position.set((sx / W * 2 - 1) * halfW, -(b.base / H * 2 - 1) * halfH, p.z);
        const rz = b.hang ? Math.PI : 0;   // hanging plants grow down
        dummy.rotation.set(0, p.ry, rz);
        let k = p.k;
        if (p.wait !== undefined) {
          // Grows in as the bed comes into view, each plant a little after the last; stays grown.
          p.g = Math.max(p.g, Math.min(1, p.g + (reduced ? 1 : .02), Math.max(0, b.grow * 1.6 - p.wait * .6)));
          if (p.g < .01) return;
          k *= 1 - (1 - p.g) ** 3;
        }
        dummy.scale.setScalar(b.h / H * 2 * halfH * k / REF);
        dummy.updateMatrix();
        if (v.wind) v.wind.setX(count, i * 1.7);
        if (v.flinch) {
          const want = shyNear && behindShy(sx, b.base, b.h * k * v.height / REF, b.hang) ? 1 : 0;
          p.f = (p.f || 0) + (want - (p.f || 0)) * (want > (p.f || 0) ? .22 : .014);   // ~0.3 s to close, ~4 s to open
          if (p.f < .002) p.f = 0;
          if (p.f) flinching = true;
          v.flinch.setX(count, p.f);
        }
        v.mesh.setMatrixAt(count++, dummy.matrix);
      });
      v.mesh.count = count;
      v.mesh.visible = count > 0;
      if (!count) continue;
      any = true;
      v.mesh.instanceMatrix.clearUpdateRanges();
      v.mesh.instanceMatrix.addUpdateRange(0, count * 16);
      v.mesh.instanceMatrix.needsUpdate = true;
      for (const attr of [v.wind, v.flinch]) {
        if (!attr) continue;
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count);
        attr.needsUpdate = true;
      }
    }
    hangLights(rects, root.dataset.theme === 'dark' || wx.night || plantNight);
    openBlooms(rects);
    return any;
  }

  function size() {
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(ratio());
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  // Soft holes in the canvas around fixed text named by data-plants-avoid, so leaves fade out
  // around the header instead of covering it.
  const avoidSel = [...new Set(beds.map(el => el.dataset.plantsAvoid).filter(Boolean))].join(',');
  // Text that scrolls (the media footer) gets holes too, so the mask is redrawn as the page moves,
  // on a quarter-size canvas to keep that cheap.
  let lastMask = '';
  function holes() {
    if (!avoidSel) return;
    const q = 4, m = document.createElement('canvas'); m.width = Math.ceil(W / q); m.height = Math.ceil(H / q);
    const g = m.getContext('2d');
    g.scale(1 / q, 1 / q);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'destination-out';
    g.filter = `blur(${14 / q}px)`;
    let any = false;
    for (const a of document.querySelectorAll(avoidSel)) {
      const b = a.getBoundingClientRect();
      if (!b.width || b.bottom < -40 || b.top > H + 40) continue;
      any = true;
      g.beginPath(); g.roundRect(b.left - 22, b.top - 18, b.width + 44, b.height + 36, 18); g.fill();
    }
    const url = any ? `url(${m.toDataURL()})` : '';
    if (url === lastMask) return;
    lastMask = url;
    layer.style.maskImage = layer.style.webkitMaskImage = url || 'none';
    layer.style.maskSize = layer.style.webkitMaskSize = '100% 100%';
  }
  const movingHoles = avoidSel && [...document.querySelectorAll(avoidSel)].some(a => !a.closest('.chrome'));
  if (movingHoles) { let hq = 0; addEventListener('scroll', () => { if (!hq) hq = requestAnimationFrame(() => { hq = 0; holes(); }); }, { passive: true }); }
  size(); plant(); holes();
  if (document.fonts?.status === 'loading') document.fonts.ready.then(holes);
  let resizeT = 0;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { size(); plant(); holes(); }, 200); });

  // Finishing pass. The effects write an opaque background, so alpha is rebuilt from the
  // plants' coverage plus the brightness of the blur and glow around them.
  const post = new THREE.PostProcessing(renderer);
  // r181 GTAO needs single-sample depth. GPU mode still supersamples the canvas.
  const scenePass = pass(scene, camera, fullQuality && !gpuQuality ? {} : { samples: 0 });
  let color = scenePass.getTextureNode('output');
  // GPU mode: screen-space global illumination (SSGI). Leaves shade each other where they crowd
  // (its alpha is ambient occlusion) and light bounces between them, so the inner foliage picks up
  // green from the leaves around it. Falls back to plain ambient occlusion (GTAO) if SSGI fails.
  let gi = null;
  if (gpuQuality) {
    const lit = scenePass.getTextureNode('output');
    try {
      const { ssgi } = await import('three/addons/tsl/display/SSGINode.js');
      scenePass.setMRT(mrt({ output, diffuseColor, normal: normalView }));
      const albedo = scenePass.getTextureNode('diffuseColor');
      gi = ssgi(lit, scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera);
      gi.sliceCount.value = 2; gi.stepCount.value = 8; gi.radius.value = 4;
      gi.giIntensity.value = 1.2; gi.aoIntensity.value = .6;
      gi.useTemporalFiltering = false;   // no TAA here, and the wind would smear it anyway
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
  const soft = dof(color, scenePass.getViewZNode(), uniform(1.5), uniform(.55), uniform(front ? .8 : 1.3));
  const glow = bloom(soft, .22, .4, .72);
  let rgb = soft.rgb.add(glow.rgb);
  rgb = mix(vec3(luminance(rgb)), rgb, 1.15).mul(vec3(1.05, 1.0, .92));
  const alpha = max(color.a, luminance(rgb).mul(4)).clamp(0, 1);
  const grained = film(vec4(rgb, 1), float(.14)).rgb;
  post.outputNode = vec4(grained.mul(alpha.greaterThan(.001).select(float(1), float(0))), alpha);

  // Full rate while the page moves (the beds follow their elements); otherwise half rate, which
  // is plenty for the slow wind and halves the GPU work.
  let wasEmpty = false, moved = 0, lastFrame = 0;
  let frameY = scrollY, offset = 0;
  const stir = () => { moved = performance.now(); };
  let nightEase = plantNight ? 1 : 0;
  function alignFrame(y) {
    const next = frameY - y;
    if (next === offset) return;
    offset = next;
    canvas.style.transform = next ? `translate3d(0, ${next}px, 0)` : '';
  }
  function draw(y) {
    const any = place();
    if (!any && wasEmpty) {
      frameY = y;                         // an empty frame already fits the new position
      alignFrame(y);
      return;
    }
    wasEmpty = !any;
    const dark = root.dataset.theme === 'dark';
    const ease = wx.first ? 1 : .03;
    wx.first = false;
    wetU.value += (wx.wet - wetU.value) * ease;
    snowU.value += (wx.snow - snowU.value) * ease;
    windU.value += (wx.wind - windU.value) * ease;
    const flash = window.siteWeather?.flash && performance.now() - window.siteWeather.flash < 500 ? 2.2 : 1;
    nightEase += ((plantNight ? 1 : 0) - nightEase) * (wx.first ? 1 : .05);
    sun.intensity = (dark ? 1.4 : 2.4) * wx.sun * (wx.night ? .5 : 1) * flash * (1 - .88 * nightEase);
    scene.environmentIntensity = 1 - .8 * nightEase;
    if (gi) gi.giIntensity.value = 1.2 + 2 * nightEase;
    renderer.toneMappingExposure = dark ? .75 : 1;
    post.render();
    frameY = y;
    alignFrame(y);
    return true;
  }

  // Paint the page before the first render builds the lighting and effects shaders.
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  draw(scrollY);
  await waitForGPU();
  if (optedOut) { renderer.dispose(); return; }
  alignFrame(scrollY);
  document.body.append(layer);
  live.push({ renderer, layer });
  // Render the first visible frame on the next paint so the opacity transition can run.
  requestAnimationFrame(() => canvas.classList.add('on'));
  addEventListener('scroll', stir, { passive: true }); addEventListener('resize', stir);
  let pending = false;
  renderer.setAnimationLoop(now => {
    if (document.hidden) return;
    const y = scrollY;
    // GPU backpressure may skip a draw. Move the last frame with its beds in the meantime.
    // 60 fps at most (high-refresh screens would otherwise double it); 30 when nothing moves.
    if (pending || now - lastFrame < 15 || (y === frameY && now - moved > 400 && now - lastFrame < 30)) {
      alignFrame(y);
      return;
    }
    lastFrame = now;
    if (flinching || shyNear) moved = now;
    if (draw(y)) {
      pending = true;
      waitForGPU().then(() => { pending = false; }, error => {
        renderer.setAnimationLoop(null);
        console.warn('plants:', error);
      });
    }
  });
}
