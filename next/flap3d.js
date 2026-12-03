// The split-flap board, drawn for real: every tile is a pair of thin plastic flaps on a hinge
// in a dark housing, lit by the same sky and sun as the plants, with shadows. flap.js still
// runs the board (hover, keys, sound); it announces each flip with a 'flapflip' event and this
// plays it in 3D. The falling flap carries the old letter's top half on its front and the new
// letter's bottom half on its back, like the real mechanism. If WebGPU/WebGL can't start, the
// HTML board stays as it is.
import * as THREE from 'three/webgpu';
import { loadPlantSky } from './plant-sky.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const root = document.documentElement;
const h1 = document.getElementById('flap-board');
const board = h1?.querySelector('.board');
const tiles = board ? [...board.querySelectorAll('.flap-tile')] : [];
const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));

if (tiles.length && !navigator.connection?.saveData) {
  const ready = () => !root.matches('.pre, .forming, .plants-loading');
  const go = () => start().catch(e => console.warn('flap3d:', e));
  if (ready()) go();
  else new MutationObserver((_, mo) => { if (ready()) { mo.disconnect(); go(); } }).observe(root, { attributes: true, attributeFilter: ['class'] });
}

async function start() {
  await document.fonts.load('400 100px "Geist Mono"').catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.className = 'flap3d';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  // Supersampled (1.5x the screen, up to 3x): the canvas is only the board, so it's cheap.
  renderer.setPixelRatio(Math.min(devicePixelRatio * 1.5, 3));
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  await renderer.init();

  const scene = new THREE.Scene();
  const sky = await loadPlantSky();
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = sky;
  scene.environmentIntensity = .22;
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 1024);
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const camera = new THREE.PerspectiveCamera(18, 1, 1, 10000);

  // One texture per character: the whole tile face (both halves), letter centred. Each half's
  // UVs pick its part of it.
  const texs = new Map();
  const tex = ch => {
    if (texs.has(ch)) return texs.get(ch);
    // Painted at 1024 wide (4x a 256 layout) so the letters stay crisp on Retina screens.
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1456;
    const g = c.getContext('2d');
    g.scale(4, 4);
    let gr = g.createLinearGradient(0, 0, 0, 182); gr.addColorStop(0, '#2e2c28'); gr.addColorStop(1, '#262420');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 182);
    gr = g.createLinearGradient(0, 182, 0, 364); gr.addColorStop(0, '#22201d'); gr.addColorStop(1, '#1b1a17');
    g.fillStyle = gr; g.fillRect(0, 182, 256, 182);
    if (ch.trim()) {
      g.fillStyle = '#eee8da'; g.font = `400 ${256 * .9}px "Geist Mono", ui-monospace, monospace`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(ch, 128, 182 - 256 * .025 + 6);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    texs.set(ch, t);
    return t;
  };
  const mats = new Map();
  const mat = ch => {
    if (!mats.has(ch)) mats.set(ch, new THREE.MeshPhysicalNodeMaterial({ map: tex(ch), roughness: .48, clearcoat: .2, clearcoatRoughness: .5 }));
    return mats.get(ch);
  };

  let cells = [], group = null, M = 0, CW = 0, CH = 0, dims = null;
  // A flap half: a thin rounded card, hinge on y = 0. UVs come from x, y over the full tile.
  function half(tw, th, slot, rad, d, top) {
    const h = th / 2 - slot / 2, s = new THREE.Shape(), r0 = top ? rad * .35 : rad, r1 = top ? rad : rad * .35;
    const y0 = top ? slot / 2 : -th / 2, y1 = y0 + h, x0 = -tw / 2, x1 = tw / 2;
    // r0 on the lower corners, r1 on the upper ones
    s.moveTo(x0 + r0, y0); s.lineTo(x1 - r0, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r0);
    s.lineTo(x1, y1 - r1); s.quadraticCurveTo(x1, y1, x1 - r1, y1);
    s.lineTo(x0 + r1, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r1);
    s.lineTo(x0, y0 + r0); s.quadraticCurveTo(x0, y0, x0 + r0, y0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 4 });
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + tw / 2) / tw, (p.getY(i) + th / 2) / th);
    return geo;
  }

  function build() {
    const t0 = tiles[0].getBoundingClientRect(), br = board.getBoundingClientRect();
    if (!t0.width) return false;
    const tw = t0.width, th = t0.height, gap = tiles[1] ? tiles[1].getBoundingClientRect().left - t0.right : tw * .06;
    const bw = br.width, bh = br.height, slot = Math.max(2, tw * .028), rad = tw * .07, d = tw * .014;
    dims = { tw, th, bw, bh, d };
    if (group) { scene.remove(group); group.traverse(o => o.geometry?.dispose()); }
    group = new THREE.Group(); scene.add(group);
    M = Math.round(tw * .8); CW = bw + M * 2; CH = bh + M * 2;
    Object.assign(canvas.style, { left: -M + 'px', top: -M + 'px', width: CW + 'px', height: CH + 'px' });
    renderer.setSize(CW, CH, false);
    camera.aspect = CW / CH; camera.position.set(0, 0, (CH / 2) / Math.tan(THREE.MathUtils.degToRad(9)));
    camera.near = camera.position.z * .5; camera.far = camera.position.z * 2; camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
    // Light from the top left, as on the rest of the page; the shadow box covers the board.
    sun.position.set(-bw * .35, bh * 1.6, bw * .9); sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -bw * .7, right: bw * .7, top: bh * 1.2, bottom: -bh * 1.2, near: 1, far: bw * 4 });
    sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -.0005;

    // Mounted on the wall: a shallow housing screwed to the page, with the page catching its shadow.
    const depth = tw * .16;
    const housing = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, depth, 4, tw * .14),
      new THREE.MeshPhysicalNodeMaterial({ color: 0x0b0a09, roughness: .62, clearcoat: .15, clearcoatRoughness: .6 }));
    housing.position.z = -depth / 2; housing.receiveShadow = housing.castShadow = true;
    group.add(housing);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(CW * 2, CH * 2), new THREE.ShadowNodeMaterial({ opacity: .45 }));
    wall.position.z = -depth; wall.receiveShadow = true;
    group.add(wall);
    const screw = new THREE.CylinderGeometry(tw * .035, tw * .035, tw * .02, 16).rotateX(Math.PI / 2);
    const nick = new THREE.BoxGeometry(tw * .058, tw * .009, tw * .012);
    const steel = new THREE.MeshStandardNodeMaterial({ color: 0x9a958a, roughness: .35, metalness: 1 });
    const dark = new THREE.MeshStandardNodeMaterial({ color: 0x1a1916, roughness: .8 });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const m = new THREE.Group(), head = new THREE.Mesh(screw, steel), cut = new THREE.Mesh(nick, dark);
      cut.position.z = tw * .006; m.add(head, cut);
      m.position.set(sx * (bw / 2 - tw * .06), sy * (bh / 2 - tw * .055), tw * .01);
      m.rotation.z = (sx * 3 + sy) * .4;
      head.castShadow = true; group.add(m);
      // The bottom-left one is loose: it sits a little proud and crooked. Turn it out (loose()).
      if (sx < 0 && sy < 0) {
        head.material = looseMat; m.scale.setScalar(1.15);
        loose.mesh = m; loose.z = m.position.z + tw * .014 + loose.turns * tw * .01; loose.tw = tw;
        m.position.z = loose.z; m.rotation.set(.12, -.08, .3 - loose.turns * 2.1);
        loose.at = { x: tw * .06, y: bh - tw * .055 };
        if (loose.gone) m.visible = false;
      }
    }
    placeLoose();

    const top = half(tw, th, slot, rad, d, true), bot = half(tw, th, slot, rad, d, false);
    const axle = new THREE.CylinderGeometry(slot * .35, slot * .35, tw * 1.02, 8).rotateZ(Math.PI / 2);
    const axleMat = new THREE.MeshStandardNodeMaterial({ color: 0x050504, roughness: .4, metalness: .6 });
    const prev = cells;
    cells = tiles.map((el, i) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2 - (br.left + bw / 2), y = (br.top + bh / 2) - (r.top + r.height / 2);
      const ch = prev[i]?.ch ?? (el.dataset.char || ' ');
      const cell = new THREE.Group(); cell.position.set(x, y, 1); group.add(cell);
      const sTop = new THREE.Mesh(top, mat(ch)), sBot = new THREE.Mesh(bot, mat(ch));
      sTop.receiveShadow = sBot.receiveShadow = true; sTop.castShadow = true;
      const ax = new THREE.Mesh(axle, axleMat); ax.position.z = d * .5;
      // The falling flap: front shows the old top half; its back (the bottom-half card turned
      // over onto the top) shows the new bottom half.
      const flap = new THREE.Group(); flap.position.z = d + .4; flap.visible = false;
      const fFront = new THREE.Mesh(top, mat(ch)), fBack = new THREE.Mesh(bot, mat(ch));
      fBack.rotation.x = Math.PI;
      fFront.castShadow = fBack.castShadow = true;
      flap.add(fFront, fBack);
      cell.add(sTop, sBot, ax, flap);
      return { ch, sTop, sBot, flap, fFront, fBack, anim: null };
    });
    dirty = true;
    return true;
  }

  // Animations: 0..1 over the flip. The flap falls like a card on a hinge (speeding up), hits
  // the stop, and bounces once.
  const fall = t => t < .78 ? -Math.PI * (t / .78) ** 2 : -Math.PI + .16 * Math.sin((t - .78) / .22 * Math.PI) * (1 - (t - .78) / .22);
  function land(c) {
    if (!c.anim) return;
    c.sBot.material = mat(c.anim.to);
    c.flap.visible = false; c.anim = null;
  }
  h1.addEventListener('flapflip', e => {
    const { i, to, ms } = e.detail, c = cells[i];
    if (!c) return;
    land(c);
    const from = c.ch; c.ch = to;
    if (!ms || reduced || document.hidden) { c.sTop.material = c.sBot.material = mat(to); dirty = true; return; }
    c.sTop.material = mat(to);           // the new top is revealed behind the falling flap
    c.fFront.material = mat(from);
    c.fBack.material = mat(to);
    c.sBot.material = mat(from);
    c.flap.rotation.x = 0; c.flap.visible = true;
    c.anim = { t0: performance.now(), ms, to };
  });

  // The secret: the loose screw. Three turns and it drops out, and the page wipes away to the
  // old site. An invisible button sits over it, so it works by click, tap and keyboard.
  const loose = { mesh: null, turns: 0, z: 0, tw: 0, at: null, anim: null, gone: false };
  // A touch brighter than the others, and it warms up as the pointer comes near.
  const looseMat = new THREE.MeshStandardNodeMaterial({ color: 0xc9c2b2, roughness: .25, metalness: 1, emissive: 0xffa04a, emissiveIntensity: 0 });
  let glow = 0, glowTo = 0;
  addEventListener('pointermove', e => {
    const r = hit.getBoundingClientRect();
    if (!r.width) return;
    const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    glowTo = Math.max(0, 1 - d / 110) ** 2;
  }, { passive: true });
  const hit = document.createElement('button');
  hit.type = 'button'; hit.className = 'screw-hit';
  hit.setAttribute('aria-label', 'A loose screw');
  function placeLoose() {
    if (!loose.at) return;
    hit.style.left = loose.at.x + 'px'; hit.style.top = loose.at.y + 'px';
  }
  hit.addEventListener('click', e => {
    e.stopPropagation();
    if (loose.gone || loose.anim) return;
    loose.turns++;
    loose.anim = { t0: performance.now(), ms: reduced ? 1 : 520, out: loose.turns >= 3, from: loose.mesh.rotation.z, z0: loose.mesh.position.z };
    if (loose.turns >= 3) loose.gone = true;
  });
  function wipe() {
    const w = document.createElement('div');
    w.className = 'legacy-wipe';
    document.body.append(w);
    window.foundEgg?.('screw');
    const go = () => { location.href = '/legacy/'; };
    if (reduced) return go();
    w.getBoundingClientRect();
    w.classList.add('on');
    setTimeout(go, 900);
  }

  let dirty = true;
  h1.prepend(canvas);
  h1.append(hit);
  if (!build()) return;
  await renderer.compileAsync(scene, camera);
  let resizeT = 0;
  new ResizeObserver(() => { clearTimeout(resizeT); resizeT = setTimeout(build, 100); }).observe(board);
  new MutationObserver(() => { dirty = true; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  let lastDraw = 0;
  renderer.setAnimationLoop(now => {
    if (document.hidden || now - lastDraw < 15) return;   // 60 fps at most
    lastDraw = now;
    let busy = false;
    for (const c of cells) {
      if (!c.anim) continue;
      const t = (now - c.anim.t0) / c.anim.ms;
      if (t >= 1) { land(c); busy = true; continue; }
      c.flap.rotation.x = fall(t); busy = true;
    }
    if (Math.abs(glowTo - glow) > .002) {
      glow += (glowTo - glow) * .12; busy = true;
      looseMat.emissiveIntensity = glow * .9;
    }
    if (loose.anim) {
      const a = loose.anim, t = Math.min(1, (now - a.t0) / a.ms), m = loose.mesh;
      busy = true;
      if (!a.out || t < .45) {
        // a turn anticlockwise, backing out a little
        const k = a.out ? t / .45 : t, e = 1 - (1 - k) ** 3;
        m.rotation.z = a.from + 2.1 * e;
        m.position.z = a.z0 + loose.tw * .01 * e;
        if (!a.out && t >= 1) loose.anim = null;
      } else {
        // free: it tips and drops out of the bottom of the board
        const k = (t - .45) / .55;
        m.position.y = -dims.bh / 2 + loose.tw * .055 - k * k * dims.bh * 1.4;
        m.position.z = a.z0 + loose.tw * .03 + k * loose.tw * .4;
        m.rotation.x = .12 + k * 2.4; m.rotation.z += .2;
        if (t >= 1) { loose.anim = null; m.visible = false; wipe(); }
      }
    }
    if (!busy && !dirty) return;
    dirty = false;
    const dark = root.dataset.theme === 'dark';
    renderer.toneMappingExposure = dark ? .72 : .85;
    renderer.render(scene, camera);
    if (!h1.classList.contains('is-3d')) requestAnimationFrame(() => h1.classList.add('is-3d'));
  });
}
