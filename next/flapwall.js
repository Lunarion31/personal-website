// The 404 page: the whole screen is a split-flap wall. Every tile keeps flipping to random
// letters and digits, except three in the dead centre that hold 4 0 4. There is no way out on
// screen. One tile, somewhere different each visit, never moves; click it (or tab to it) and it
// spells H O M E, the wall clears outward from it, and you're taken home.
// Same flap mechanism as the name board (flap3d.js): the falling flap carries the old top half on
// its front and the new bottom half on its back.
import * as THREE from 'three/webgpu';
import { loadPlantSky } from './plant-sky.js';

const root = document.documentElement;
const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const pick = s => s[Math.floor(Math.random() * s.length)];

start().catch(e => console.warn('flapwall:', e));

async function start() {
  await document.fonts.load('400 100px "Geist Mono"').catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.className = 'flapwall';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080807);
  const sky = await loadPlantSky();
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = sky;
  scene.environmentIntensity = .22;
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const camera = new THREE.PerspectiveCamera(18, 1, 1, 100000);

  // One texture per character: the whole tile face, letter centred.
  const texs = new Map(), mats = new Map();
  const tex = (ch, warm) => {
    const key = ch + (warm ? '*' : '');
    if (texs.has(key)) return texs.get(key);
    const c = document.createElement('canvas'); c.width = 256; c.height = 364;
    const g = c.getContext('2d');
    let gr = g.createLinearGradient(0, 0, 0, 182); gr.addColorStop(0, '#2e2c28'); gr.addColorStop(1, '#262420');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 182);
    gr = g.createLinearGradient(0, 182, 0, 364); gr.addColorStop(0, '#22201d'); gr.addColorStop(1, '#1b1a17');
    g.fillStyle = gr; g.fillRect(0, 182, 256, 182);
    if (ch.trim()) {
      g.fillStyle = warm ? '#ffd9a0' : '#eee8da'; g.font = `400 ${256 * .9}px "Geist Mono", ui-monospace, monospace`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(ch, 128, 182 - 256 * .025 + 6);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    texs.set(key, t);
    return t;
  };
  const mat = (ch, warm = false) => {
    const key = ch + (warm ? '*' : '');
    if (!mats.has(key)) {
      const m = new THREE.MeshPhysicalNodeMaterial({ map: tex(ch, warm), roughness: .48, clearcoat: .2, clearcoatRoughness: .5 });
      mats.set(key, m);
    }
    return mats.get(key);
  };

  function half(tw, th, slot, rad, d, top) {
    const h = th / 2 - slot / 2, s = new THREE.Shape(), r0 = top ? rad * .35 : rad, r1 = top ? rad : rad * .35;
    const y0 = top ? slot / 2 : -th / 2, y1 = y0 + h, x0 = -tw / 2, x1 = tw / 2;
    s.moveTo(x0 + r0, y0); s.lineTo(x1 - r0, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r0);
    s.lineTo(x1, y1 - r1); s.quadraticCurveTo(x1, y1, x1 - r1, y1);
    s.lineTo(x0 + r1, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r1);
    s.lineTo(x0, y0 + r0); s.quadraticCurveTo(x0, y0, x0 + r0, y0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 4 });
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + tw / 2) / tw, (p.getY(i) + th / 2) / th);
    return geo;
  }

  // The exit: an invisible button over the one still tile.
  const exitBtn = document.createElement('button');
  exitBtn.type = 'button'; exitBtn.className = 'wall-exit';
  exitBtn.setAttribute('aria-label', 'Home');
  document.body.append(exitBtn);

  let cells = [], group = null, W = 0, H = 0, dims = null, exit = -1, leaving = false;
  function build() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.position.set(0, 0, (H / 2) / Math.tan(THREE.MathUtils.degToRad(9)));
    camera.near = camera.position.z * .5; camera.far = camera.position.z * 2; camera.updateProjectionMatrix();
    sun.position.set(-W * .3, H * 1.2, W * .8);
    Object.assign(sun.shadow.camera, { left: -W * .6, right: W * .6, top: H * .7, bottom: -H * .7, near: 1, far: W * 4 });
    sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -.0005;

    // Odd column count, so 404 sits dead centre. Tiles about the hero board's size.
    let cols = Math.round(W / 92); if (cols % 2 === 0) cols++; cols = Math.max(7, cols);
    const pitch = W / cols, tw = pitch * .9, th = tw * 1.42, rowPitch = th + pitch * .1;
    let rows = Math.ceil(H / rowPitch) + 1; if (rows % 2 === 0) rows++;
    const slot = Math.max(2, tw * .028), rad = tw * .07, d = tw * .014;
    dims = { tw, th, pitch, rowPitch, cols, rows };

    if (group) { scene.remove(group); group.traverse(o => o.geometry?.dispose()); }
    group = new THREE.Group(); scene.add(group);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.2, H * 1.2), new THREE.MeshStandardNodeMaterial({ color: 0x0b0a09, roughness: .7 }));
    wall.position.z = -tw * .05; wall.receiveShadow = true; group.add(wall);
    const top = half(tw, th, slot, rad, d, true), bot = half(tw, th, slot, rad, d, false);

    const midR = (rows - 1) / 2, midC = (cols - 1) / 2;
    const fixed = new Map([[midR * cols + midC - 1, '4'], [midR * cols + midC, '0'], [midR * cols + midC + 1, '4']]);
    // The exit has to be a tile you can see: in the open band across the middle, clear of the plants
    // at the sides, the ceiling and the floor. Away from the 404 if there's room, else a row off it,
    // else (a very short window) beside it.
    const away = [], near = [];
    for (let r = 0; r < rows; r++) for (let c = Math.ceil(cols * .3); c <= Math.floor(cols * .7); c++) {
      const off = Math.abs(r - midR);
      if (!off || off * rowPitch > H * .25 || off * rowPitch + th / 2 > H / 2) continue;
      (off > 1 ? away : near).push(r * cols + c);
    }
    const pool = away.length ? away : near.length ? near : [midR * cols + midC - 2, midR * cols + midC + 2];
    exit = pool[Math.floor(Math.random() * pool.length)];

    cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = (c - midC) * pitch, y = (midR - r) * rowPitch;
      const ch = fixed.get(i) ?? pick(CHARS), warm = fixed.has(i);
      const cell = new THREE.Group(); cell.position.set(x, y, 1); group.add(cell);
      const sTop = new THREE.Mesh(top, mat(ch, warm)), sBot = new THREE.Mesh(bot, mat(ch, warm));
      sTop.receiveShadow = sBot.receiveShadow = true;
      const flap = new THREE.Group(); flap.position.z = d + .4; flap.visible = false;
      const fFront = new THREE.Mesh(top, mat(ch)), fBack = new THREE.Mesh(bot, mat(ch));
      fBack.rotation.x = Math.PI; fFront.castShadow = fBack.castShadow = true;
      flap.add(fFront, fBack);
      cell.add(sTop, sBot, flap);
      cells.push({ ch, sTop, sBot, flap, fFront, fBack, anim: null, still: fixed.has(i) || i === exit,
        next: performance.now() + Math.random() * 2500, x, y });
    }
    // Put the exit button over the still tile (screen px).
    const e = cells[exit];
    Object.assign(exitBtn.style, { left: W / 2 + e.x - tw / 2 + 'px', top: H / 2 - e.y - th / 2 + 'px', width: tw + 'px', height: th + 'px' });
  }

  const fall = t => t < .78 ? -Math.PI * (t / .78) ** 2 : -Math.PI + .16 * Math.sin((t - .78) / .22 * Math.PI) * (1 - (t - .78) / .22);
  function flip(c, to, ms = 200, now = performance.now()) {
    if (c.anim) land(c);
    const from = c.ch; c.ch = to;
    if (reduced) { c.sTop.material = c.sBot.material = mat(to); return; }
    c.sTop.material = mat(to); c.fFront.material = mat(from); c.fBack.material = mat(to); c.sBot.material = mat(from);
    c.flap.rotation.x = 0; c.flap.visible = true;
    c.anim = { t0: now, ms, to };
  }
  function land(c) { if (!c.anim) return; c.sBot.material = mat(c.anim.to); c.flap.visible = false; c.anim = null; }

  // Leaving: the exit tile spells HOME, then the wall clears outward from it.
  exitBtn.addEventListener('click', () => {
    if (leaving) return;
    leaving = true;
    const e = cells[exit], t0 = performance.now();
    if (reduced) { location.href = '/'; return; }
    [...'HOME'].forEach((ch, k) => setTimeout(() => flip(e, ch, 180), k * 260));
    let far = 0;
    cells.forEach(c => {
      if (c === e) return;
      const d = Math.hypot(c.x - e.x, c.y - e.y) / dims.pitch;
      far = Math.max(far, d);
      c.clearAt = t0 + 1300 + d * 70;
    });
    setTimeout(() => { location.href = '/'; }, 1300 + far * 70 + 500);
  });

  document.body.prepend(canvas);
  build();
  let resizeT = 0;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (!leaving) build(); }, 150); });
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // Back would show the cleared wall, with no exit
  root.classList.add('wall-on');

  const frameReady = window.makeFrameGate();
  renderer.setAnimationLoop(now => {
    if (document.hidden || !frameReady(now)) return;
    for (const c of cells) {
      if (c.anim) {
        const t = (now - c.anim.t0) / c.anim.ms;
        if (t >= 1) land(c); else c.flap.rotation.x = fall(t);
      }
      if (c.clearAt && now >= c.clearAt) { c.clearAt = 0; flip(c, ' ', 200, now); continue; }
      if (!leaving && !c.still && !reduced && now >= c.next) {
        flip(c, pick(CHARS), 200, now);
        c.next = now + 600 + Math.random() * 3200;
      }
    }
    renderer.render(scene, camera);
  });
}
