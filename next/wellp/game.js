// Wellp © Princess HYPE, all rights reserved. Her island, props and skies are here with her permission,
// for this site only: see assets/wellp/NOTICE.txt. This rebuild code is mine.
// Wellp, rebuilt for the media page from Princess HYPE's Unity game, with her island, props and skies.
// The island floats in the hero on a glow of her sky. Drag it to spin it (a tilt eases back, as in her
// game). Her sky orbs lie at the bottom of the page (plants.js): click one and the glow takes its colours. Her props
// stand around the page too (plants.js): click one and a copy drops onto the island. Click a prop on the
// island to send it away. The island is saved as you leave it.
// Her island's grass was a stack of shells (BruteForce's grass shader); it's redone here the same way.
import * as THREE from 'three/webgpu';
import { normalWorld, float, vec3, pass, vec4, max } from 'three/tsl';
import { createGrass, loadGrassMaps } from './grass.js?v=4';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

const stage = document.getElementById('wellp-stage');
const SAVE = 'wellp-island';
// Props and orbs clicked while the island is still loading wait here until it can take them.
let waiting = [];
const hold = e => waiting?.push([e.type, e.detail]);
for (const type of ['wellp-gift', 'wellp-sky']) addEventListener(type, hold);
const covered = e => !!e.target.closest?.('a, button, input, textarea, select, label, dialog, [role="dialog"], .chrome');

// Her nine skies (SimpleUnlitGradient materials on the background prefabs), bottom to top.
const SKIES = [
  ['#fff0a5', '#bf5124'],   // Sunset (her default)
  ['#feaebc', '#bed0fe'],   // Pastel
  ['#bd7158', '#6a2c55'],   // Brown and orange
  ['#8ff2f3', '#5eb96e'],   // Nature
  ['#5000dd', '#fb00fe'],   // Vaporwave
  ['#fefefe', '#24c5db'],   // White and blue
  ['#0c1927', '#465bb0'],   // Night
];
// Her props, how tall each stands next to the island (6 wide), and how each sits.
// (Names match data-wellp in plants.js.)
const PROPS = [
  { id: 'sword', name: 'Sword', h: 1.6, tip: Math.PI + .2, face: Math.PI / 2, sink: .15 },
  { id: 'egg', name: 'Egg', h: .9 },
  { id: 'crown', name: 'Crown', h: .55 },
  { id: 'sign', name: 'Sign', h: 2.1, face: Math.PI / 2 },
  { id: 'bust', name: 'Bust', h: 1.6 },
];

async function start() {
  const canvas = document.createElement('canvas');
  canvas.className = 'wellp-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  await renderer.init();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
  camera.position.set(10, 8.6, 10); camera.lookAt(0, -.4, 0);
  scene.add(new THREE.HemisphereLight(new THREE.Color().setRGB(.212, .227, .259, THREE.SRGBColorSpace), new THREE.Color().setRGB(.047, .043, .035, THREE.SRGBColorSpace), Math.PI));   // her scene's ambient
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1, .95686275, .8392157, THREE.SRGBColorSpace), Math.PI); sun.position.set(-2, 9, 6);   // her sun: colour, intensity 1 (× π for three's units); it casts no shadows, since the grass is unlit and wouldn't show them
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); sun.shadow.bias = -.002;
  scene.add(sun);
  // Her camera's post-processing (Camera Profile): bloom, threshold 1, intensity 5, scatter 0.7.
  // That is her glow, and what turns her orange, emissive sand golden at the edges.
  const post = new THREE.PostProcessing(renderer), scenePass = pass(scene, camera);
  const glow = bloom(scenePass, 2.6, .7, .9);
  // Keep the canvas see-through: the island over the page, the glow added where it spills.
  post.outputNode = vec4(scenePass.rgb.add(glow.rgb), max(scenePass.a, glow.rgb.dot(vec3(.3, .5, .2)).clamp(0, 1)));

  // The island, her IslandTest prefab as she built it: the grass floor, two sand floors under it,
  // the water plane in the well and the shadow beneath (exported from Unity, scale 3 as in her scene).
  // Props wear URP Simple Lit in her game: Lambert under her sun, plus each material's emission.
  // Base colours are her materials' numbers (sRGB); emission is HDR, already linear.
  const EMIT = { egg: [.9734455, .32777813, .03433981], gold: [.509434, .0985226, .11069778], jewel: [.4811321, .070354216, .15285347],
    outline: [1.0854453, .17668104, .046080206], sword: [.11320752, .11320752, .11320752], sign: [.11320752, .11320752, .11320752] };
  const hers = src => {
    const m = new THREE.MeshLambertMaterial({ map: src.map || null });
    if (!src.map) m.color.setRGB(src.color.r, src.color.g, src.color.b, THREE.SRGBColorSpace);
    const e = EMIT[src.name]; if (e) m.emissive.setRGB(...e);
    return m;
  };
  const load = n => new GLTFLoader().loadAsync((window.WELLP_ASSETS || '/assets/wellp/') + n + '.glb?v=' + (n === 'crown' ? 2 : 1)).then(g => {
    g.scene.traverse(o => { if (o.isMesh) o.material = hers(o.material); });
    return g.scene;
  });
  const [grassMaps, islandScene, ...props] = await Promise.all([
    loadGrassMaps(), load('game/island'), ...PROPS.map(p => load(p.id))
  ]);
  const part = name => { const o = islandScene.getObjectByName(name); let m = o; if (!o.isMesh) o.traverse(c => { if (c.isMesh) m = c; }); return m.geometry.clone().rotateX(Math.PI / 2).rotateY(Math.PI); };   // (and my export turned it half round)   // her FBX lies on its back; stand it up
  const island = new THREE.Group(); scene.add(island);
  const her = new THREE.Group(); her.scale.setScalar(3); island.add(her);
  const solid = (geo, color, extra = {}) => { geo.translate(0, -.012, 0); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, ...extra })); m.receiveShadow = true; her.add(m); return m; };
  // Her sand layers, in the colours her game shows on screen (her Lit + emission + bloom comes out
  // as a pale yellow over an orange): flat colour, a little darker on the faces turned from her sun.
  const sandLayer = (name, hex) => {
    const m = new THREE.MeshBasicNodeMaterial(), c = new THREE.Color(hex);
    const face = normalWorld.x.greaterThan(.5).select(float(.9), normalWorld.y.greaterThan(.5).select(float(1.04), float(1)));
    m.colorNode = vec3(c.r, c.g, c.b).mul(face);
    solid(part(name), 0xffffff).material = m;
  };
  sandLayer('FirstFloor', 0xf8c766);   // her Floor (top)
  sandLayer('SecondFloor', 0xec8f42);   // her Floor 1 (under)
  const water = part('WaterPlane'); water.computeBoundingBox();
  her.add(new THREE.Mesh(water, new THREE.MeshBasicMaterial({ color: 0x2f8de0 })));   // her WaterWell blue
  const grassGeo = part('GrassFloor'); grassGeo.computeBoundingBox();
  // Where a prop stands: the grass surface right under it (her ground has a mound in the middle),
  // found by casting down onto her grass floor; feet a little in the grass.
  const downRay = new THREE.Raycaster(), rayFrom = new THREE.Vector3(), rayDir = new THREE.Vector3(), rayTurn = new THREE.Quaternion();
  const floorAt = (x, z) => {
    island.updateMatrixWorld(true);
    rayFrom.set(x, 20, z); island.localToWorld(rayFrom);
    rayDir.set(0, -1, 0).applyQuaternion(island.getWorldQuaternion(rayTurn));
    downRay.set(rayFrom, rayDir);
    const hit = downRay.intersectObject(ground, false)[0];
    return hit ? island.worldToLocal(hit.point.clone()).y + .02 : .02;
  };

  const wc = water.boundingBox.getCenter(new THREE.Vector3()), wr = water.boundingBox.getSize(new THREE.Vector3()).x / 2;   // the well, for keeping props out of it
  her.add(createGrass(grassGeo, grassMaps));
  const ground = new THREE.Mesh(grassGeo, new THREE.MeshBasicMaterial({ visible: false })); her.add(ground);   // what props land on

  // A pine grove from Broken Vector's Low Poly Tree Pack (Type 1, its "Cold" colour sheet), round the
  // edge of the grass. All at one scale, so the five sizes stay as the pack made them; lit like her props.
  const sheet = new THREE.TextureLoader().load((window.WELLP_ASSETS || '/assets/wellp/') + 'trees/colorsheet.png?v=2');
  sheet.colorSpace = THREE.SRGBColorSpace; sheet.magFilter = sheet.minFilter = THREE.NearestFilter; sheet.flipY = false;
  const needles = new THREE.MeshLambertMaterial({ map: sheet, emissiveMap: sheet, emissive: 0xffffff, emissiveIntensity: .45 });   // her ambient is dim; a little self-light keeps the greens green
  // The pack's own scene, roughly: a dense grove in the back corner, tall pines behind and saplings
  // in front, with boulders and bushes at their feet (those two are mine; the pack has only trees).
  const PINES = [[5, -2.2, -2.1, .4], [5, -1.2, -2.3, 2.6], [4, -2.3, -1.1, 1.3], [4, -.4, -2.35, 4.1], [4, -1.6, -1.5, 5.2],
    [3, -2.35, -.1, 2], [3, -.9, -1.75, 3.3], [2, -2.1, .75, .9], [2, -2.4, 1.3, 1.7], [1, -1.55, .4, 4.4], [1, -.2, -1.6, 2.4],
    [3, 2.1, 1.6, 1.2], [1, 2.35, .95, 5], [2, -1.9, 2.1, 3.1]];   // size 1–5, x, z, turn
  const PINE_SCALE = .42;
  // Nothing stands in her well: anything that would is nudged out to just past its rim.
  const offEdge = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 2.4;   // and nothing hangs off the side
  const clear = (x, z, gap) => {
    const cx = wc.x * 3, cz = wc.z * 3, d = Math.hypot(x - cx, z - cz), r = wr * 3 + gap;
    return d >= r ? [x, z] : [cx + (x - cx) / (d || 1) * r, cz + (z - cz) / (d || 1) * r];
  };
  Promise.all([1, 2, 3, 4, 5].map(n => new GLTFLoader().loadAsync((window.WELLP_ASSETS || '/assets/wellp/') + 'trees/pine' + n + '.glb?v=1'))).then(gs => {
    for (const [n, px, pz, turn] of PINES) {
      const [x, z] = clear(px, pz, .15 + n * .06); if (offEdge(x, z)) continue;
      const t = gs[n - 1].scene.clone(true);
      t.traverse(o => { if (o.isMesh) { o.material = needles; o.castShadow = o.receiveShadow = true; } });
      const b = new THREE.Box3().setFromObject(t);
      t.scale.setScalar(PINE_SCALE); t.position.set(x, floorAt(x, z) - b.min.y * PINE_SCALE - .04, z); t.rotation.y = turn;
      island.add(t);
    }
    wake();
  });
  // Boulders and bushes: a low-poly ball, its corners pushed about, drawn flat-faced.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lump = (r, squash) => {
    const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position, v = new THREE.Vector3(), key = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const k = v.toArray().map(n => n.toFixed(3)).join();
      if (!key.has(k)) key.set(k, .75 + rnd() * .45);
      v.multiplyScalar(key.get(k)); v.y *= squash; p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); return g;
  };
  const stone = new THREE.MeshLambertMaterial({ color: 0xd9dbd9, flatShading: true });
  const bush = new THREE.MeshLambertMaterial({ color: 0x4f8a43, emissive: 0x16301a, flatShading: true });
  const LUMPS = [['stone', -1.85, -.75, .32, .7], ['stone', -1.6, -.45, .2, .8], ['stone', -1.25, -.85, .36, .65], ['stone', -.95, -.6, .22, .9],
    ['stone', -2.35, .45, .24, .75], ['bush', -1.1, -1.25, .3, .8], ['bush', -2.05, -1.7, .26, .85], ['bush', -1.7, .95, .22, .8],
    ['stone', 2.3, 1.3, .2, .8], ['bush', 1.85, 1.95, .2, .8]];   // kind, x, z, size, squash
  for (const [kind, px, pz, r, sq] of LUMPS) {
    const [x, z] = clear(px, pz, r + .05); if (offEdge(x, z)) continue;
    const m = new THREE.Mesh(lump(r, sq), kind === 'stone' ? stone : bush);
    m.castShadow = m.receiveShadow = true; m.rotation.y = rnd() * 6.28;
    m.position.set(x, floorAt(x, z) + r * sq * .35, z); island.add(m);
  }


  // Her props, each normalised to stand on y = 0 at its height.
  const models = PROPS.map((p, i) => {
    const m = props[i]; m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const posed = new THREE.Group(); posed.add(m); m.rotation.set(0, p.face ?? 0, p.tip ?? 0);
    const b = new THREE.Box3().setFromObject(posed), k = p.h / b.getSize(new THREE.Vector3()).y, c = b.getCenter(new THREE.Vector3());
    posed.scale.setScalar(k); posed.position.set(-c.x * k, -b.min.y * k - (p.sink ?? 0), -c.z * k);
    const unit = new THREE.Group(); unit.add(posed); return unit;
  });
  const placed = [];
  function addProp(kind, x, z, angle, fall = 0) {
    const g = new THREE.Group(); g.add(models[kind].clone(true)); const floor = floorAt(x, z); g.position.set(x, floor + fall, z); g.rotation.y = angle;
    g.userData = { kind, fall: fall > 0, floor }; island.add(g); placed.push(g); return g;
  }
  let sky = 0;
  const save = () => { try { localStorage.setItem(SAVE, JSON.stringify({ sky, props: placed.filter(g => !g.userData.leaving).map(g => [g.userData.kind, +g.position.x.toFixed(2), +g.position.z.toFixed(2), +g.rotation.y.toFixed(2)]) })); } catch {} };
  const paint = () => { const [b, t] = SKIES[sky]; stage.style.setProperty('--sky-a', b); stage.style.setProperty('--sky-b', t); };
  try { const s = JSON.parse(localStorage.getItem(SAVE)); if (s) { sky = s.sky % SKIES.length || 0; for (const [k, x, z, a] of s.props) if (models[k]) addProp(k, x, z, a); } } catch {}
  paint();

  // A prop clicked somewhere on the page drops onto a free spot on the grass.
  addEventListener('wellp-gift', e => {
    const kind = PROPS.findIndex(p => p.id === e.detail); if (kind < 0) return;
    if (placed.length >= 14) placed[0].userData.leaving = true;
    let x = 0, z = 0;
    for (let t = 0; t < 30; t++) {
      x = (Math.random() - .5) * 4.6; z = (Math.random() - .5) * 4.6;
      if (Math.hypot(x - wc.x * 3, z - wc.z * 3) < wr * 3 + .5) continue;   // not in the well
      if (placed.every(g => Math.hypot(g.position.x - x, g.position.z - z) > .9)) break;
    }
    addProp(kind, x, z, Math.random() * 6.28, 7); save(); wake();
  });
  // Her sky orbs live at the bottom of the page (plants.js); clicking one sends its sky here.
  addEventListener('wellp-sky', e => { sky = Number(e.detail) % SKIES.length; paint(); save(); });


  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight, half = 4, aspect = w / h;
    renderer.setSize(w, h, false);
    camera.left = -half * aspect; camera.right = half * aspect; camera.top = half; camera.bottom = -half; camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { resize(); wake(); }).observe(stage); resize();

  // Input. The canvas lets clicks through to the page; only presses on the island itself are taken.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const aim = e => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); };
  const onIsland = e => { aim(e); return ray.intersectObject(island, true).find(h => h.object.visible !== false && h.object.material?.visible !== false); };
  const propAt = h => { let o = h?.object; while (o && !placed.includes(o)) o = o.parent; return o; };
  let drag = null, spin = 0, tilt = 0, settleAt = 0, moved = 0;
  addEventListener('pointerdown', e => {
    if (e.button !== 0 || covered(e)) return;
    const r = canvas.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    const h = onIsland(e); if (!h) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, prop: propAt(h) }; moved = 0; settleAt = 0;
    document.documentElement.classList.add('wellp-dragging');
  });
  addEventListener('pointermove', e => {
    if (!drag) { const r = canvas.getBoundingClientRect(); if (e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left) stage.classList.toggle('grab', !!onIsland(e)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY; wake();
    if (drag.prop) {   // carrying a prop: it follows the pointer over the island, lifted a little
      if (moved < 5) return;
      const g = drag.prop; g.userData.held = true; g.userData.fall = false;
      aim(e); const hit = ray.intersectObject(ground, false)[0];
      g.userData.off = !hit;
      if (hit) { const p = island.worldToLocal(hit.point.clone()); g.position.set(p.x, p.y + .5, p.z); }
      return;
    }
    spin += dx * .008; tilt = Math.max(-.5, Math.min(.5, tilt + dy * .004));
  });
  const release = e => {
    if (!drag) return;
    const g = drag.prop;
    if (g && moved < 5 && e.type === 'pointerup') { g.userData.leaving = true; save(); }   // a click on a prop sends it off
    else if (g?.userData.held) {   // let go: it drops where it is; off the edge or into the well, it's gone
      g.userData.held = false;
      if (g.userData.off || Math.hypot(g.position.x - wc.x * 3, g.position.z - wc.z * 3) < wr * 3) g.userData.leaving = true;
      else { g.userData.floor = floorAt(g.position.x, g.position.z); g.userData.fall = true; g.userData.vy = 0; }
      save();
    }
    drag = null; settleAt = performance.now() + 2000; document.documentElement.classList.remove('wellp-dragging'); wake();
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);   // the browser took the touch over for a scroll

  // Drawn only while something moves and the island is on screen.
  let running = false, onScreen = true, last = performance.now();
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); }).observe(stage);
  function wake() { if (!running && onScreen) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    let busy = !!drag || !!settleAt;
    if (settleAt && now > settleAt) { tilt -= tilt * (1 - Math.pow(.15, dt)); if (Math.abs(tilt) < .002) { tilt = 0; settleAt = 0; } }
    const k = 1 - Math.pow(.0005, dt);
    const tx = tilt * .5, ty = spin, tz = tilt * .5;
    island.rotation.x += (tx - island.rotation.x) * k; island.rotation.y += (ty - island.rotation.y) * k; island.rotation.z += (tz - island.rotation.z) * k;
    if (Math.abs(ty - island.rotation.y) + Math.abs(tx - island.rotation.x) > .0005) busy = true;
    if (!still) island.position.y = Math.sin(now / 1400) * .08;   // it floats
    for (const g of [...placed]) {
      if (g.userData.leaving) {   // up and away, shrinking
        g.position.y += dt * 9; g.scale.multiplyScalar(Math.pow(.02, dt));
        if (g.scale.x < .05) { island.remove(g); placed.splice(placed.indexOf(g), 1); }
        busy = true;
      } else if (g.userData.fall) {   // dropping in, with a small bounce
        g.userData.vy = (g.userData.vy ?? 0) - 30 * dt; g.position.y += g.userData.vy * dt;
        if (g.position.y <= g.userData.floor) { g.position.y = g.userData.floor; g.userData.vy = -g.userData.vy * .3; if (Math.abs(g.userData.vy) < 1.2) { g.userData.fall = false; g.userData.vy = 0; } }
        busy = true;
      }
    }
    post.render();
    running = false; if (busy || !still) wake();   // the float keeps it gently alive
  }
  stage.classList.add('playing');
  wake();
  const early = waiting; waiting = null;
  for (const type of ['wellp-gift', 'wellp-sky']) removeEventListener(type, hold);
  for (const [type, detail] of early) dispatchEvent(new CustomEvent(type, { detail }));
}

if (stage) start().catch(error => { console.warn('wellp:', error); stage.classList.add('failed'); });
