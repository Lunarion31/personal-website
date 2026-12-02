(() => {
// The three doorway tiles as little pen-and-watercolor scenes: each object lives somewhere.
const kit = window.lunarionPaint;
if (!kit) return;
const {painter, seeded, hex, css, blend} = kit;
const INK = hex('#26101c');

function rectPts(x, y, w, h, step = 7) {
  const pts = [], add = (px, py) => pts.push([px, py]);
  for (let i = 0; i < w; i += step) add(x + i, y);
  for (let i = 0; i < h; i += step) add(x + w, y + i);
  for (let i = 0; i < w; i += step) add(x + w - i, y + h);
  for (let i = 0; i < h; i += step) add(x, y + h - i);
  return pts;
}
function polyPts(list, step = 7) {
  const pts = [];
  list.forEach(([x, y], i) => {
    const [nx, ny] = list[(i + 1) % list.length], n = Math.max(1, Math.round(Math.hypot(nx - x, ny - y) / step));
    for (let k = 0; k < n; k++) pts.push([x + (nx - x) * k / n, y + (ny - y) * k / n]);
  });
  return pts;
}
function circlePts(cx, cy, r, n = 18) { return Array.from({length: n}, (_, i) => [cx + Math.cos(i / n * Math.PI * 2) * r, cy + Math.sin(i / n * Math.PI * 2) * r]); }
function crescentPts(c1, c2, r) {
  const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]), h = Math.sqrt(Math.max(0, r * r - d * d / 4));
  const m = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2], ux = (c2[0] - c1[0]) / d, uy = (c2[1] - c1[1]) / d;
  const p1 = [m[0] - uy * h, m[1] + ux * h], p2 = [m[0] + uy * h, m[1] - ux * h];
  const arc = (c, from, to, through, n) => {
    const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]), a1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
    let delta = ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    const t = ((through - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (t > delta) delta -= 2 * Math.PI;
    return Array.from({length: n + 1}, (_, i) => [c[0] + Math.cos(a0 + delta * i / n) * r, c[1] + Math.sin(a0 + delta * i / n) * r]);
  };
  const far = Math.atan2(c1[1] - c2[1], c1[0] - c2[0]);
  return [...arc(c1, p1, p2, far, 16), ...arc(c2, p2, p1, far, 12).slice(1, -1)];
}

function paintTile(tile, index) {
  const object = tile.querySelector('canvas[data-object]');
  if (!object) return;
  const tr = tile.getBoundingClientRect(), or = object.getBoundingClientRect();
  const w = Math.round(tr.width), h = Math.round(tr.height);
  if (!w || !h) return;
  const s = Math.min(devicePixelRatio || 1, 2);
  let scene = tile.querySelector('.tile-scene'), art = tile.querySelector('.tile-object');
  if (!scene) {
    scene = document.createElement('canvas'); scene.className = 'tile-scene'; scene.setAttribute('aria-hidden', 'true');
    art = document.createElement('canvas'); art.className = 'tile-object'; art.setAttribute('aria-hidden', 'true');
    tile.prepend(scene); tile.append(art);
  }
  // The object layer sits exactly where the original still life was, so hover motion still works.
  const ox = or.left - tr.left, oy = or.top - tr.top;
  Object.assign(art.style, {left: ox + 'px', top: oy + 'px', width: or.width + 'px', height: or.height + 'px'});
  const k = Math.min(or.width / 400, or.height / 150);
  const center = [ox + or.width / 2, oy + or.height / 2];

  scene.width = Math.ceil(w * s); scene.height = Math.ceil(h * s);
  art.width = Math.ceil(or.width * s); art.height = Math.ceil(or.height * s);
  const ctx = scene.getContext('2d'); ctx.scale(s, s);
  const actx = art.getContext('2d'); actx.scale(s, s); actx.translate(-ox, -oy);
  const rand = seeded(101 + index * 17);
  const P = painter(w, h, rand, s);
  const objP = painter(w, h, rand, s);
  const toPts = list => list.map(([x, y]) => ({x, y, v: .5 + rand() * .8}));
  const blob = (x, y, rx, ry, n = 14) => P.blob(x, y, rx, ry, n);

  // Local still-life coordinates (a 400x150 box centred on 0,0) mapped into the tile.
  const at = (rot = 0, tx = 0, ty = 0) => ([x, y]) => {
    const c = Math.cos(rot), sn = Math.sin(rot), X = x * c - y * sn + tx, Y = x * sn + y * c + ty;
    return [center[0] + X * k, center[1] + Y * k];
  };

  // Paint one object part: wash, shadow side, lit side, then a wobbly ink line.
  function part(c, list, color, {ink = .55, shade = .5, layers = 6} = {}) {
    const base = hex(color), pts = toPts(list);
    objP.glaze(c, pts, base, {layers, alpha: .2, spread: .012, rounds: 2, edge: false});
    objP.glaze(c, pts, base, {layers: 3, alpha: .3, spread: .01, rounds: 1, masked: false, edge: false});
    const xs = list.map(p => p[0]), ys = list.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    c.save(); objP.trace(c, pts); c.clip();
    if (shade) objP.glaze(c, objP.blob(x1, y1, (x1 - x0) * .9, (y1 - y0) * .8, 10), blend(base, INK, .45), {layers: 4, alpha: .06 * shade, spread: .25, masked: false, edge: false});
    objP.glaze(c, objP.blob(x0 + (x1 - x0) * .25, y0, (x1 - x0) * .6, (y1 - y0) * .45, 10), blend(base, [255, 248, 232], .55), {layers: 4, alpha: .08, spread: .25, masked: false, edge: false});
    c.restore();
    if (ink) {
      c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        objP.trace(c, objP.deform(pts, 1, .012));
        c.strokeStyle = css(INK, ink * (pass ? .35 : .7)); c.lineWidth = pass ? .6 : 1; c.stroke();
      }
      c.restore();
    }
  }
  const glow = (c, x, y, r, color, a) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(hex(color), a)); g.addColorStop(.45, css(hex(color), a * .45)); g.addColorStop(1, css(hex(color), 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const shadow = (x, y, rx, ry) => P.glaze(ctx, blob(x, y, rx, ry, 16), INK, {layers: 6, alpha: .045, spread: .2, masked: false, edge: false});
  const ground = oy + or.height * .5 + 56 * k;

  const kind = object.dataset.object;
  if (kind === 'telescope') {
    // Night on a hill: violet sky, a moon glow, stars, a grassy crest the tripod stands on.
    ctx.fillStyle = '#2f1626'; ctx.fillRect(0, 0, w, h);
    P.glaze(ctx, blob(w * .5, h * .1, w * 1.05, h * .8), hex('#5a2c48'), {layers: 18, alpha: .07, spread: .12, edge: false});
    P.glaze(ctx, blob(w * .4, h * .35, w * .95, h * .7), hex('#6e3a5c'), {layers: 14, alpha: .035, spread: .15, edge: false});
    const moon = at()([71, -41]);
    glow(ctx, moon[0], moon[1], 120 * k + 40, '#f2cf9a', .22);
    const sr = seeded(5);
    for (let i = 0; i < 46; i++) {
      const x = sr() * w, y = sr() * ground * .85, r = .4 + sr() * 1;
      ctx.fillStyle = `rgba(250,236,210,${.25 + sr() * .5})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    const hill = [];
    for (let x = -30; x <= w + 30; x += 22) hill.push({x, y: ground - 10 + Math.pow((x - w * .5) / w, 2) * 70 - Math.sin(x * .012) * 6, v: .5 + rand()});
    hill.push({x: w + 30, y: h + 40, v: .2}, {x: -30, y: h + 40, v: .2});
    P.glaze(ctx, hill, hex('#3c3a3c'), {layers: 22, alpha: .07, spread: .05});
    P.glaze(ctx, hill.map(p => ({...p, y: p.y + 22})), hex('#24161f'), {layers: 14, alpha: .07, spread: .06, edge: false});
    ctx.lineCap = 'round';
    for (let i = 0; i < 140; i++) {
      const x = rand() * w, y = ground - 8 + Math.pow((x - w * .5) / w, 2) * 70 + rand() * 30, len = 3 + rand() * 7;
      ctx.strokeStyle = `rgba(${rand() < .5 ? '120,130,110' : '90,70,80'},${.2 + rand() * .3})`; ctx.lineWidth = .6 + rand() * .6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 1, y - len * .6, x + (rand() - .5) * 4, y - len); ctx.stroke();
    }
    shadow(at()([-10, 57])[0] + 8, at()([-10, 57])[1] + 2, 58 * k, 7 * k);

    const A = at(), B = at(-.44, -8, 0);
    for (const [fx, fy] of [[-45, 57], [-7, 49], [32, 57]]) {
      const dx = fx + 8, dy = fy - 4, len = Math.hypot(dx, dy), nx = -dy / len * 2.2, ny = dx / len * 2.2;
      part(actx, polyPts([[-8 + nx, 4 + ny], [fx + nx, fy + ny], [fx - nx, fy - ny], [-8 - nx, 4 - ny]], 6).map(A), '#c19b72', {ink: .45, shade: .3, layers: 4});
    }
    part(actx, rectPts(-33, -12, 74, 22).map(B), '#ab7886', {shade: .9});
    part(actx, rectPts(-49, -5, 19, 9, 5).map(B), '#dbc197');
    part(actx, rectPts(-53, -8, 6, 15, 5).map(B), '#ae8970');
    part(actx, rectPts(-23, -12, 5, 22, 5).map(B), '#dfb782', {shade: .3, layers: 4});
    part(actx, rectPts(24, -12, 5, 22, 5).map(B), '#dfb782', {shade: .3, layers: 4});
    part(actx, rectPts(36, -16, 9, 30, 5).map(B), '#ebc79b');
    part(actx, rectPts(45, -13, 3, 24, 4).map(B), '#adc8bd', {shade: .2, layers: 4});
    part(actx, circlePts(-8, 5, 5, 10).map(A), '#e7c28d', {layers: 4});
    part(actx, crescentPts([69, -39], [74, -44], 13).map(A), '#f0d3a0', {ink: .3, shade: .15});
    actx.fillStyle = '#f4ddab';
    for (const [x, y, r] of [[46, -52, 2], [86, -23, 1.6], [57, -18, 1.2]]) {
      const [X, Y] = A([x, y]), R = r * k;
      const g = actx.createRadialGradient(X, Y, 0, X, Y, R * 5); g.addColorStop(0, 'rgba(255,240,205,.5)'); g.addColorStop(1, 'rgba(255,240,205,0)');
      actx.fillStyle = g; actx.fillRect(X - R * 5, Y - R * 5, R * 10, R * 10);
      actx.fillStyle = '#fbe9c2'; actx.beginPath(); actx.moveTo(X, Y - R * 1.8); actx.lineTo(X + R, Y); actx.lineTo(X, Y + R * 1.8); actx.lineTo(X - R, Y); actx.fill();
    }
  }

  if (kind === 'computer') {
    // A desk at night: green wall, warm lamplight, a wooden top, a little plant.
    ctx.fillStyle = '#26302b'; ctx.fillRect(0, 0, w, h);
    P.glaze(ctx, blob(w * .5, h * .3, w * 1.05, h * .85), hex('#3d4c43'), {layers: 16, alpha: .06, spread: .12, edge: false});
    const lamp = at()([-10, -20]);
    glow(ctx, lamp[0] + 20 * k, lamp[1] - 10 * k, 170 * k + 50, '#f1cd92', .2);
    // Window frame with a sliver of night sky, left side.
    const wx = w * .08, wy = h * .1, ww = Math.min(w * .18, 90), wh = (ground - wy) * .62;
    P.glaze(ctx, toPts(rectPts(wx, wy, ww, wh, 10)), hex('#2c2b45'), {layers: 10, alpha: .12, spread: .02, edge: true});
    for (let i = 0; i < 10; i++) { ctx.fillStyle = `rgba(245,230,200,${.3 + rand() * .5})`; ctx.beginPath(); ctx.arc(wx + 6 + rand() * (ww - 12), wy + 6 + rand() * (wh * .6), .5 + rand() * .8, 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(30,20,20,.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2 + 1, wy + wh); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2 + 1); ctx.stroke();
    // Desk.
    const desk = toPts([[-30, ground], [w + 30, ground - 4], [w + 30, h + 40], [-30, h + 40]]);
    P.glaze(ctx, desk, hex('#6b4c36'), {layers: 20, alpha: .08, spread: .03});
    for (let i = 0; i < 26; i++) {
      const y = ground + 4 + rand() * (h - ground); ctx.strokeStyle = `rgba(${rand() < .5 ? '60,38,26' : '150,110,80'},${.12 + rand() * .15})`;
      ctx.lineWidth = .6 + rand(); ctx.beginPath(); ctx.moveTo(rand() * w * .3, y); ctx.bezierCurveTo(w * .4, y + (rand() - .5) * 6, w * .6, y + (rand() - .5) * 6, w * (.7 + rand() * .3), y + (rand() - .5) * 4); ctx.stroke();
    }
    glow(ctx, lamp[0], ground + 14, 110 * k + 20, '#f1cd92', .1);
    shadow(at()([4, 54])[0] + 10 * k, at()([4, 54])[1] + 2, 75 * k, 6 * k);
    // A small potted plant to the right.
    const px = w * .84, pot = toPts(polyPts([[px - 16, ground - 26], [px + 16, ground - 26], [px + 12, ground], [px - 12, ground]], 5));
    shadow(px + 6, ground + 1, 22, 4);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * .38, len = 26 + rand() * 18, lx = px + Math.cos(a) * len * .5, ly = ground - 30 + Math.sin(a) * len * .7;
      P.glaze(ctx, blob(lx, ly, 6 + rand() * 3, len * .42, 10).map(p => { const dx = p.x - lx, dy = p.y - ly, r = a + Math.PI / 2; return {...p, x: lx + dx * Math.cos(r) - dy * Math.sin(r), y: ly + dx * Math.sin(r) + dy * Math.cos(r)}; }),
        hex(i % 2 ? '#6f8f6a' : '#8aa57f'), {layers: 6, alpha: .14, spread: .12, masked: false, edge: true});
    }
    part(ctx, pot.map(p => [p.x, p.y]), '#b9785e', {shade: .7});

    const A = at(-.06);
    part(actx, rectPts(-51, -50, 102, 85).map(A), '#a69b85', {shade: .8});
    part(actx, rectPts(-54, -54, 99, 84).map(A), '#ddceb4', {shade: .6});
    part(actx, rectPts(-43, -43, 78, 50).map(A), '#867d70', {shade: .4});
    part(actx, rectPts(-39, -39, 70, 42).map(A), '#2a3a32', {ink: .2, shade: .3});
    // Phosphor glow on the screen.
    const sc = A([-4, -18]);
    glow(actx, sc[0], sc[1], 34 * k, '#9fc28a', .22);
    actx.save(); const t = A([-32, -13]); actx.translate(t[0], t[1]); actx.rotate(-.06);
    actx.font = `${18 * k}px 'Geist Mono', monospace`; actx.shadowColor = 'rgba(187,215,160,.8)'; actx.shadowBlur = 6 * k;
    actx.fillStyle = '#c6e0aa'; actx.fillText('>_', 0, 0); actx.restore();
    part(actx, rectPts(0, 17, 28, 3, 4).map(A), '#6c655a', {ink: .2, shade: 0, layers: 3});
    part(actx, rectPts(-42, 30, 76, 7, 6).map(A), '#918776', {shade: .5});
    part(actx, polyPts([[-54, 39], [43, 39], [60, 54], [-69, 54]]).map(A), '#c3b59b', {shade: .5});
    for (let r = 0; r < 2; r++) for (let kk = 0; kk < 11; kk++) {
      const pts = rectPts(-48 + kk * 8 - r * 3, 41 + r * 6, 6, 3, 3).map(A);
      actx.fillStyle = css(hex('#655e54'), .55 + rand() * .3); actx.beginPath(); pts.forEach(([x, y], i) => i ? actx.lineTo(x + (rand() - .5) * .4, y) : actx.moveTo(x, y)); actx.fill();
    }
  }

  if (kind === 'cartridge') {
    // A shelf: dusky violet wall, a plank, books leaning, a sprig in a jar.
    ctx.fillStyle = '#2b2639'; ctx.fillRect(0, 0, w, h);
    P.glaze(ctx, blob(w * .5, h * .3, w * 1.05, h * .85), hex('#463e5c'), {layers: 16, alpha: .06, spread: .12, edge: false});
    const light = at()([0, -10]);
    glow(ctx, light[0], light[1], 150 * k + 40, '#d9c4e0', .12);
    const shelfY = ground + 4;
    P.glaze(ctx, toPts([[-20, shelfY], [w + 20, shelfY - 2], [w + 20, shelfY + 9], [-20, shelfY + 10]]), hex('#7a6152'), {layers: 14, alpha: .12, spread: .01});
    P.glaze(ctx, blob(w / 2, shelfY + 22, w * .55, 12, 18), INK, {layers: 8, alpha: .06, spread: .15, masked: false, edge: false});
    // Books leaning on the left.
    let bx = w * .06;
    const books = ['#8a6a7a', '#b08f6a', '#5f6f78', '#7e5a63', '#a9a08a'];
    books.forEach((color, i) => {
      const bw = 10 + rand() * 8, bh = 44 + rand() * 30, lean = i === books.length - 1 ? .22 : 0;
      const c = Math.cos(lean), sn = Math.sin(lean), base = [bx, shelfY];
      const pts = [[0, 0], [bw, 0], [bw, -bh], [0, -bh]].map(([x, y]) => [base[0] + x * c - y * sn, base[1] + x * sn + y * c]);
      part(ctx, polyPts(pts, 6), color, {shade: .6, layers: 5});
      ctx.strokeStyle = 'rgba(240,220,190,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pts[3][0] + 2, pts[3][1] + 8); ctx.lineTo(pts[2][0] - 2, pts[2][1] + 8); ctx.stroke();
      bx += bw + 1 + (lean ? 6 : 0);
    });
    // A jar with a sprig on the right.
    const jx = w * .86;
    shadow(jx + 4, shelfY + 1, 18, 3);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * .3, len = 30 + rand() * 16;
      ctx.strokeStyle = 'rgba(120,140,100,.75)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(jx, shelfY - 20); ctx.quadraticCurveTo(jx + Math.cos(a) * len * .4, shelfY - 20 + Math.sin(a) * len * .6, jx + Math.cos(a) * len * .7, shelfY - 20 + Math.sin(a) * len); ctx.stroke();
      const fx = jx + Math.cos(a) * len * .7, fy = shelfY - 20 + Math.sin(a) * len;
      P.glaze(ctx, blob(fx, fy, 3.5, 3.5, 8), hex(i % 2 ? '#e1aaa0' : '#f2d6a8'), {layers: 5, alpha: .25, spread: .2, masked: false, edge: true});
    }
    part(ctx, polyPts([[jx - 11, shelfY - 26], [jx + 11, shelfY - 26], [jx + 12, shelfY], [jx - 12, shelfY]], 5), '#9fb7c2', {shade: .4, ink: .4});
    shadow(at()([2, 58])[0] + 6, shelfY + 1, 50 * k, 4);

    const A = at(.12);
    part(actx, rectPts(-46, -54, 96, 112).map(A), '#80778d', {shade: .8});
    part(actx, rectPts(-49, -58, 94, 112).map(A), '#c4b9c5', {shade: .5});
    part(actx, rectPts(-39, -47, 74, 12, 6).map(A), '#93879c', {shade: .3});
    part(actx, rectPts(-37, -29, 72, 61).map(A), '#564559', {shade: .4});
    part(actx, rectPts(-33, -25, 64, 50).map(A), '#3a3550', {ink: .25, shade: .2});
    part(actx, circlePts(12, -10, 8, 12).map(A), '#e8c68d', {ink: .3, shade: .1});
    part(actx, polyPts([[-33, 19], [-11, -6], [1, 10], [12, 0], [31, 20], [31, 25], [-33, 25]], 5).map(A), '#a28ca7', {ink: .35, shade: .3});
    actx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const [x0, y0] = A([-33, 39 + i * 4]), [x1, y1] = A([-3 - rand() * 6, 39 + i * 4]);
      actx.strokeStyle = 'rgba(70,58,80,.6)'; actx.lineWidth = 1.3 * k + .4;
      actx.beginPath(); actx.moveTo(x0, y0); actx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + (rand() - .5), x1, y1); actx.stroke();
    }
  }

  // Darken the foot of the tile so the label always reads.
  const g = ctx.createLinearGradient(0, h * .55, 0, h);
  g.addColorStop(0, 'rgba(20,8,16,0)'); g.addColorStop(1, 'rgba(20,8,16,.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  tile.classList.add('is-painted');
}

function paintAll() {
  if (document.documentElement.classList.contains('textmode-active')) return;
  document.querySelectorAll('.destination-shelf a').forEach((tile, i) => {
    try { paintTile(tile, i); } catch (e) { tile.classList.remove('is-painted'); }
  });
}

// A flower pressed flat under the sidebar glass, and tape on the first card.
function pressFlower() {
  const aside = document.querySelector('.layout > aside');
  if (!aside || aside.querySelector('.pressed-flower')) return;
  const W = 120, H = 170, s = Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement('canvas'); c.className = 'pressed-flower'; c.setAttribute('aria-hidden', 'true');
  c.width = W * s; c.height = H * s; Object.assign(c.style, {width: W + 'px', height: H + 'px', right: '-8px', top: '62px', transform: 'rotate(14deg) scale(.76)', transformOrigin: 'top right'});
  const ctx = c.getContext('2d'); ctx.scale(s, s);
  const rand = seeded(77), P = painter(W, H, rand, s);
  // Stem and leaves first, flattened and slightly translucent like dried plant.
  ctx.strokeStyle = 'rgba(120,128,92,.75)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(62, 162); ctx.bezierCurveTo(58, 130, 66, 100, 60, 62); ctx.stroke();
  const leaf = (x, y, len, rot) => {
    const pts = P.blob(0, -len / 2, len * .22, len / 2, 12).map(p => ({...p, x: x + p.x * Math.cos(rot) - p.y * Math.sin(rot), y: y + p.x * Math.sin(rot) + p.y * Math.cos(rot)}));
    P.glaze(ctx, pts, hex('#93a27a'), {layers: 6, alpha: .16, spread: .1, masked: false, edge: true});
  };
  leaf(60, 126, 34, -1.0); leaf(62, 108, 28, .95); leaf(61, 146, 22, .7);
  const cx = 60, cy = 52;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + .3, len = 25 + rand() * 6;
    const pts = P.blob(0, -len / 2, len * .36, len / 2, 14).map(p => ({...p, x: cx + p.x * Math.cos(a) - p.y * Math.sin(a), y: cy + p.x * Math.sin(a) + p.y * Math.cos(a)}));
    P.glaze(ctx, pts, hex(i % 2 ? '#d99a98' : '#e3aea6'), {layers: 7, alpha: .14, spread: .14, edge: true});
    ctx.strokeStyle = 'rgba(150,80,90,.22)'; ctx.lineWidth = .6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * len * .8, cy - Math.cos(a) * len * .8); ctx.stroke();
  }
  P.glaze(ctx, P.blob(cx, cy, 5, 5, 10), hex('#c99a4e'), {layers: 5, alpha: .3, spread: .2, masked: false, edge: false});
  for (let i = 0; i < 9; i++) { ctx.fillStyle = 'rgba(120,70,40,.55)'; ctx.beginPath(); ctx.arc(cx + (rand() - .5) * 7, cy + (rand() - .5) * 7, .7, 0, 7); ctx.fill(); }
  aside.append(c);
}
function tape() {
  const card = document.querySelector('#languages');
  if (!card || card.querySelector('.washi')) return;
  const t = document.createElement('span'); t.className = 'washi'; t.setAttribute('aria-hidden', 'true'); card.append(t);
}
function details() { try { pressFlower(); tape(); } catch {} }
details();
addEventListener('garden-route-mounted', details);
const later = f => (window.requestIdleCallback || (g => setTimeout(g, 40)))(f, {timeout: 800});
let timer, lastWidth = 0;
addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (innerWidth !== lastWidth) { lastWidth = innerWidth; later(paintAll); } }, 250); });
addEventListener('garden-route-mounted', () => later(paintAll));
document.fonts?.ready.then(() => { lastWidth = innerWidth; later(paintAll); });
})();
