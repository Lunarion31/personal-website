// The big red button. Three chances to back out, then a 1.4 million triangle banana (a ffish.asia
// CC0 scan, every triangle kept) spins in the middle of the page at turbo settings: supersampled
// past the screen's resolution and lit by the plants' sky. Nothing downloads until the third yes.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadPlantSky } from '../plant-sky.js';

const button = document.getElementById('banana-button');
const section = document.getElementById('banana');

// It's hidden under the games list. Hold the last game for a moment (a red line fills under it)
// and the button rises out from underneath. The only hint: hovering that row says "hold".
{
  const list = document.getElementById('game-list');
  const HOLD = 1100;
  let row = null, t0 = 0, raf = 0;
  const stop = () => { cancelAnimationFrame(raf); raf = 0; row?.style.removeProperty('--hold'); row?.classList.remove('is-holding'); row = null; };
  const tick = now => {
    const k = Math.min(1, (now - t0) / HOLD);
    row.style.setProperty('--hold', k.toFixed(3));
    if (k < 1) { raf = requestAnimationFrame(tick); return; }
    stop(); reveal();
  };
  function reveal() {
    if (!section?.hidden) return;
    list.classList.add('banana-found');
    section.hidden = false;
    section.classList.add('is-rising');
    requestAnimationFrame(() => section.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  list?.addEventListener('pointerdown', e => {
    const li = e.target.closest('li');
    if (e.button || !li || li !== list.lastElementChild || !section?.hidden) return;
    row = li; row.classList.add('is-holding'); t0 = performance.now(); raf = requestAnimationFrame(tick);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) list?.addEventListener(type, () => { if (row) stop(); });
  addEventListener('scroll', () => { if (row) stop(); }, { passive: true });
  list?.addEventListener('contextmenu', e => { if (row) e.preventDefault(); });   // a long press on touch shouldn't open a menu
}
const TRIS = '1,368,937';
const WARNINGS = [
  ['This button renders a banana. A very detailed one.', 'Render it'],
  [`It's ${TRIS} triangles. Your fans will notice.`, 'Still yes'],
  ['Last chance. It downloads 17 MB and nothing about it is optimized.', 'Show me the banana'],
];

// The button itself, drawn for real: a brushed-steel bezel and a domed red cap with a clearcoat,
// lit by the plants' sky. It only renders while it's moving (or the page theme changes), so
// sitting on the page costs nothing. The CSS cap underneath stays as the fallback.
let pressTo = () => {};
async function buttonIn3D() {
  const canvas = document.createElement('canvas');
  canvas.className = 'banana-3d';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio * 1.5, 3));
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;   // AgX washes a saturated red out to pink
  await window.pageSettled;
  await renderer.init();
  const scene = new THREE.Scene();
  const sky = await loadPlantSky();
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = sky; scene.environmentIntensity = .7;
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.8); sun.position.set(-2, 5, 3); scene.add(sun);
  const rim = new THREE.DirectionalLight(0xffffff, .8); rim.position.set(3, 2, -3); scene.add(rim);

  // Bezel: a lathed steel ring with a shallow well the cap sits in.
  const ring = [[0, 0], [1.32, 0], [1.4, .06], [1.4, .26], [1.34, .34], [1.18, .38], [1.08, .3], [1.02, .18], [0, .18]].map(([x, y]) => new THREE.Vector2(x, y));
  const steel = new THREE.MeshPhysicalNodeMaterial({ color: 0x8d8a83, metalness: 1, roughness: .32, clearcoat: .3, clearcoatRoughness: .4 });
  const bezel = new THREE.Mesh(new THREE.LatheGeometry(ring, 96), steel);
  // Cap: a straight-sided plunger with a domed, rounded top, in glossy red plastic.
  const capPts = [];
  capPts.push(new THREE.Vector2(0, 0), new THREE.Vector2(.98, 0), new THREE.Vector2(.98, .32));
  for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI / 2; capPts.push(new THREE.Vector2(.98 - .16 + Math.cos(a) * .16, .32 + Math.sin(a) * .16 * (1 - i / 48))); }
  for (let i = 1; i <= 24; i++) { const t = i / 24; capPts.push(new THREE.Vector2(.82 * (1 - t), .47 + Math.sin(t * Math.PI / 2) * .2)); }
  const red = new THREE.MeshPhysicalNodeMaterial({ color: 0xa00804, roughness: .38, clearcoat: 1, clearcoatRoughness: .04 });
  red.envMapIntensity = .35;   // the sky's reflection washes red out to pink; the clearcoat keeps the shine
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 96), red);
  const button3d = new THREE.Group(); button3d.add(bezel, cap); scene.add(button3d);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 50);
  camera.position.set(0, 4.6, 4.4); camera.lookAt(0, .2, 0);

  let size = 0;
  const fit = () => {
    const w = button.clientWidth * 1.5;
    if (w === size) return; size = w;
    renderer.setSize(w, w, false);
  };
  // Press depth eases toward its target; the cap rests raised and sinks into the well when pressed.
  let depth = 0, want = 0, hover = 0, hoverWant = 0, raf = 0;
  const draw = () => {
    depth += (want - depth) * .35; hover += (hoverWant - hover) * .2;
    cap.position.y = .12 - depth * .22 + hover * .02;
    renderer.render(scene, camera);
    raf = Math.abs(want - depth) > .002 || Math.abs(hoverWant - hover) > .002 ? requestAnimationFrame(draw) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  pressTo = v => { want = v; kick(); };
  button.addEventListener('pointerenter', () => { hoverWant = 1; kick(); });
  button.addEventListener('pointerleave', () => { hoverWant = 0; kick(); });
  button.addEventListener('pointerdown', () => pressTo(1));
  addEventListener('resize', () => { fit(); kick(); });
  fit();
  button.append(canvas);
  button.classList.add('is-3d');
  draw();
}

if (button) {
  new IntersectionObserver((entries, io) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    buttonIn3D().catch(e => console.warn('banana button:', e));
  }, { rootMargin: '300px' }).observe(button);
  const press = on => { button.classList.toggle('is-pressed', on); pressTo(on ? 1 : 0); };
  let step = 0, note = null;
  const close = () => { if (!note) return; const n = note; note = null; n.classList.remove('on'); setTimeout(() => n.remove(), 400); };
  function warn() {
    close();
    const [text, yes] = WARNINGS[step];
    note = document.createElement('aside');
    note.className = 'eggs-note plants-note banana-note';
    note.setAttribute('role', 'dialog');
    note.setAttribute('aria-label', `Warning ${step + 1} of 3`);
    note.innerHTML = `<div><p class="mono banana-count">Warning ${step + 1} of 3</p><p></p>`
      + '<div class="plants-note-choices"><button type="button" data-yes></button><button type="button" data-no>Back off</button></div></div>';
    note.querySelector('p:not(.banana-count)').textContent = text;
    note.querySelector('[data-yes]').textContent = yes;
    document.body.append(note);
    note.querySelector('[data-yes]').addEventListener('click', () => { step++; if (step < 3) warn(); else { close(); step = 0; show(); } });
    note.querySelector('[data-no]').addEventListener('click', () => { step = 0; close(); press(false); });
    requestAnimationFrame(() => requestAnimationFrame(() => note?.classList.add('on')));
    note.querySelector('[data-no]').focus({ preventScroll: true });
  }
  button.addEventListener('click', () => { press(true); warn(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && note) { step = 0; close(); press(false); } });
}

let stage = null;
async function show() {
  if (stage) return;
  stage = document.createElement('div');
  stage.className = 'banana-stage';
  stage.setAttribute('role', 'dialog');
  stage.setAttribute('aria-label', 'The banana');
  stage.innerHTML = '<canvas></canvas><p class="mono banana-hud">Loading the banana… <span data-pct>0%</span></p>'
    + '<button type="button" class="pill ghost banana-close">Put it away</button>';
  document.body.append(stage);
  document.documentElement.classList.add('banana-open');
  requestAnimationFrame(() => requestAnimationFrame(() => stage?.classList.add('on')));
  const hud = stage.querySelector('.banana-hud'), canvas = stage.querySelector('canvas');
  let renderer = null, alive = true;
  const shut = () => {
    if (!stage) return;
    alive = false;
    const s = stage; stage = null;
    s.classList.remove('on');
    document.documentElement.classList.remove('banana-open');
    button?.classList.remove('is-pressed'); pressTo(0);
    removeEventListener('keydown', onKey);
    setTimeout(() => { renderer?.setAnimationLoop(null); renderer?.dispose(); s.remove(); button?.focus({ preventScroll: true }); }, 500);
  };
  const onKey = e => { if (e.key === 'Escape') shut(); };
  addEventListener('keydown', onKey);
  stage.querySelector('.banana-close').addEventListener('click', shut);
  stage.querySelector('.banana-close').focus({ preventScroll: true });

  try {
    renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio * 1.5, 3));   // turbo: past the screen's own resolution
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.toneMapping = THREE.AgXToneMapping;
    await renderer.init();
    const scene = new THREE.Scene();
    const sky = await loadPlantSky();
    sky.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = sky; scene.environmentIntensity = .9;
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2); sun.position.set(-3, 5, 4); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .01, 100);

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync('/assets/banana/banana.glb', e => {
      if (e.total && hud.firstChild) hud.querySelector('[data-pct]').textContent = Math.round(e.loaded / e.total * 100) + '%';
    });
    if (!alive) return;
    // Centre it and fit it to the view, whatever units the scan came in.
    const banana = gltf.scene, box = new THREE.Box3().setFromObject(banana), size = box.getSize(new THREE.Vector3());
    banana.position.sub(box.getCenter(new THREE.Vector3()));
    const spin = new THREE.Group(); spin.add(banana); scene.add(spin);
    const r = size.length() / 2;
    camera.position.set(0, r * .25, r / Math.tan(THREE.MathUtils.degToRad(15)) * 1.1);
    camera.near = r * .05; camera.far = r * 20; camera.updateProjectionMatrix(); camera.lookAt(0, 0, 0);

    const fit = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); };
    addEventListener('resize', fit);
    let last = performance.now(), frames = 0, fps = 0, shown = 0;
    hud.textContent = `${TRIS} triangles`;
    renderer.setAnimationLoop(now => {
      if (!alive) { removeEventListener('resize', fit); return; }
      spin.rotation.y += .006; spin.rotation.x = Math.sin(now / 2400) * .18;
      renderer.render(scene, camera);
      frames++;
      if (now - last > 500) { fps = Math.round(frames * 1000 / (now - last)); frames = 0; last = now; }
      if (now - shown > 500) { shown = now; hud.textContent = `${TRIS} triangles · ${fps} fps`; }
    });
  } catch (e) {
    console.warn('banana:', e);
    hud.textContent = 'The banana could not be rendered on this device. Probably for the best.';
  }
}
