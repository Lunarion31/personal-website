(() => {
// A watercolor meadow behind the masthead, and a page wash that follows the sky over New York.
const root = document.documentElement;
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
const named = {dawn: 6.6, day: 12, golden: 17.3, dusk: 19.6, night: 23};

// Each moment of the day as a palette; the page blends between the two nearest.
const moments = {
  night:  {top:'#d6d0e2', mid:'#e6dde6', low:'#f1e6e0', glow:'#fff6e2', far:'#b9b1c9', mid2:'#a3a7ad', near:'#8b9a89', bloom:['#c9a9b6','#e8dcc8','#b8a3c4']},
  dawn:   {top:'#efd5d8', mid:'#f6e0d8', low:'#fbebd9', glow:'#ffd2ad', far:'#d3bfcc', mid2:'#afb6a1', near:'#91a385', bloom:['#e1aaa0','#f2d6a8','#d2958c']},
  day:    {top:'#dce5e6', mid:'#ecede2', low:'#f6efe0', glow:'#fff3d2', far:'#c2c9c8', mid2:'#a9b99a', near:'#87a27d', bloom:['#e1aaa0','#f4eddf','#e6c38a']},
  golden: {top:'#ecd6c4', mid:'#f5dfc4', low:'#f9e9cf', glow:'#ffd394', far:'#d0b8b4', mid2:'#b6ae8c', near:'#93a17a', bloom:['#d2958c','#e6c38a','#f5c9a3']},
  dusk:   {top:'#d3c0d6', mid:'#e9c9c8', low:'#f5dac8', glow:'#f5b49d', far:'#b8a2bc', mid2:'#9e9a9f', near:'#7f8f7d', bloom:['#bb797b','#e1aaa0','#c98f9e']}
};
const timeline = [[0,'night'],[5,'night'],[6.6,'dawn'],[9,'day'],[15.5,'day'],[17.3,'golden'],[19.6,'dusk'],[21.2,'night'],[24,'night']];

const hex = h => { const n = parseInt(h.slice(1,7),16); return [n>>16&255, n>>8&255, n&255]; };
const css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
const blend = (a, b, u) => a.map((v,i) => v + (b[i]-v)*u);
const ease = u => u*u*(3-2*u);

function nyHour() {
  if (params.has('hour')) return (Number(params.get('hour')) % 24 + 24) % 24;
  if (named[params.get('sky')] !== undefined) return named[params.get('sky')];
  const parts = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', hour:'numeric', minute:'numeric', hourCycle:'h23'}).formatToParts(new Date());
  const get = type => Number(parts.find(p => p.type === type).value);
  return get('hour') + get('minute') / 60;
}

function paletteAt(hour, dark) {
  let i = 0;
  while (i < timeline.length - 2 && timeline[i+1][0] <= hour) i++;
  const [h0, a] = timeline[i], [h1, b] = timeline[i+1];
  const u = ease(h1 === h0 ? 0 : (hour - h0) / (h1 - h0));
  const out = {night: a === 'night' && b === 'night' ? 1 : a === 'night' ? 1-u : b === 'night' ? u : 0};
  for (const key of Object.keys(moments.day)) {
    if (key === 'bloom') out.bloom = moments[a].bloom.map((c,j) => blend(hex(c), hex(moments[b].bloom[j]), u));
    else out[key] = blend(hex(moments[a][key]), hex(moments[b][key]), u);
  }
  if (dark) {
    const ink = hex('#1f0c18');
    for (const key of ['top','mid','low']) out[key] = blend(out[key], ink, .78);
    for (const key of ['far','mid2','near']) out[key] = blend(out[key], ink, .66);
    out.bloom = out.bloom.map(c => blend(c, ink, .35));
    out.glow = blend(out.glow, ink, .45);
  }
  return out;
}

// Seeded so the painting holds still between visits and resizes.
function seeded(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function ridge(rand, width, base, amp) {
  const waves = Array.from({length:4}, (_, i) => ({f:(i+1)*(.6+rand())*Math.PI*2/width, p:rand()*7, a:amp/(i+1.4)}));
  return x => base - waves.reduce((s,w) => s + Math.sin(x*w.f + w.p)*w.a, 0);
}

// Watercolor by layering: each shape is laid down as dozens of nearly clear washes,
// each with its own randomly bled edge, and each broken up by a blotchy mask.
function painter(width, height, rand, s) {
  const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
  function deform(points, rounds, spread) {
    let pts = points;
    for (let r = 0; r < rounds; r++) {
      const next = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i+1) % pts.length], len = Math.hypot(b.x-a.x, b.y-a.y);
        next.push(a);
        next.push({x:(a.x+b.x)/2 + gauss()*len*spread*a.v, y:(a.y+b.y)/2 + gauss()*len*spread*a.v, v:a.v*(.85+rand()*.3)});
      }
      pts = next;
    }
    return pts;
  }
  const blob = (cx, cy, rx, ry, sides = 10) => Array.from({length:sides}, (_, i) => {
    const a = i/sides*Math.PI*2; return {x:cx + Math.cos(a)*rx, y:cy + Math.sin(a)*ry, v:.5 + rand()};
  });
  // Pre-made blotch masks, reused at random offsets.
  const masks = Array.from({length:4}, () => {
    const m = document.createElement('canvas'); m.width = Math.ceil(width*s); m.height = Math.ceil(height*s);
    const c = m.getContext('2d'); c.scale(s, s);
    for (let i = 0; i < 260; i++) {
      const x = rand()*width, y = rand()*height, r = 12 + rand()*Math.min(width, height)*.12;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.65, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(x-r, y-r, r*2, r*2);
    }
    return m;
  });
  const layer = document.createElement('canvas'); layer.width = Math.ceil(width*s); layer.height = Math.ceil(height*s);
  const lc = layer.getContext('2d'); lc.scale(s, s);
  function trace(c, pts) { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (const q of pts) c.lineTo(q.x, q.y); c.closePath(); }
  // Lay one shape down as a stack of translucent glazes.
  function glaze(ctx, shape, color, {layers = 32, alpha = .045, spread = .32, rounds = 3, masked = true, edge = true} = {}) {
    const base = deform(shape, 2, spread);
    for (let k = 0; k < layers; k++) {
      const pts = deform(base, rounds, spread*.85);
      if (!masked || k % 3 === 2) { trace(ctx, pts); ctx.fillStyle = css(color, alpha); ctx.fill(); continue; }
      lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, width + 1, height + 1);
      trace(lc, pts); lc.fillStyle = css(color, alpha*1.6); lc.fill();
      lc.globalCompositeOperation = 'destination-in';
      lc.drawImage(masks[k % 4], (rand()-.5)*width*.5, (rand()-.5)*height*.5, width*1.5, height*1.5);
      ctx.drawImage(layer, 0, 0, layer.width / s, layer.height / s);
    }
    // Pigment settles where the wash dried: a soft dark rim.
    if (edge) {
      ctx.save(); ctx.filter = 'blur(1.4px)'; trace(ctx, deform(base, 2, spread*.6));
      ctx.strokeStyle = css(blend(color, [45,25,40], .35), .16); ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
    }
  }
  return {glaze, blob, deform, gauss, trace};
}

function paperTooth(ctx, width, height, rand, dark) {
  const tile = document.createElement('canvas'); tile.width = tile.height = 192;
  const tc = tile.getContext('2d'), img = tc.createImageData(192, 192);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 222 + rand()*33;
    img.data[i] = img.data[i+1] = img.data[i+2] = v; img.data[i+3] = 255;
  }
  tc.putImageData(img, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = dark ? .3 : .4;
  ctx.fillStyle = ctx.createPattern(tile, 'repeat'); ctx.fillRect(0, 0, width, height); ctx.restore();
}

function paint(canvas, p, width, height, horizon, dark) {
  // Painted at half resolution on purpose: the softness reads as paper, and it paints four times faster.
  const s = .5;
  canvas.width = Math.ceil(width*s); canvas.height = Math.ceil(height*s);
  const ctx = canvas.getContext('2d'); ctx.scale(s, s);
  const rand = seeded(31);
  const {glaze, blob, deform, gauss, trace} = painter(width, height, rand, s);
  const light = p.glow;

  // Sky: wet-in-wet bands rather than a gradient.
  ctx.fillStyle = css(p.low); ctx.fillRect(0, 0, width, height);
  glaze(ctx, blob(width*.5, horizon*.05, width*.8, horizon*.55, 28), p.top, {layers:22, alpha:.06, spread:.1, edge:false});
  glaze(ctx, blob(width*.35, horizon*.55, width*.7, horizon*.3, 28), p.mid, {layers:18, alpha:.05, spread:.1, edge:false});
  const sunX = width*.8, sunY = horizon*(.42 + .25*p.night);
  glaze(ctx, blob(sunX, sunY, width*.22, horizon*.32, 20), light, {layers:20, alpha:.06, spread:.14, edge:false});
  glaze(ctx, blob(sunX, sunY, 30, 30, 8), blend(light, [255,250,235], .5), {layers:16, alpha:.12, spread:.18, masked:false, edge:false});

  if (p.night > .05) {
    const starRand = seeded(7);
    for (let i = 0; i < 80; i++) {
      const x = starRand()*width, y = starRand()*horizon*.8, r = .5 + starRand()*1.1;
      ctx.fillStyle = css(blend(light, [255,255,255], .4), p.night*(.25 + starRand()*.45));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill();
    }
  }

  // Clouds: long loose washes, some lifted lighter than the sky.
  for (let c = 0; c < 6; c++) {
    const cx = rand()*width, cy = horizon*(.15 + rand()*.45), w = 90 + rand()*220;
    const tone = c % 2 ? blend(light, [255,250,240], .4) : blend(p.top, p.far, .35);
    glaze(ctx, blob(cx, cy, w, 10 + rand()*16, 18), tone, {layers:12, alpha:.07, spread:.14, edge:false});
  }

  // Hills, far to near, each a stack of glazes with a bled crest.
  const hill = (line, depth) => {
    const pts = [];
    for (let x = -80; x <= width + 80; x += 44) pts.push({x, y:line(x), v:.4 + rand()*.9});
    pts.push({x:width + 80, y:height + 120, v:.2}, {x:-80, y:height + 120, v:.2});
    return pts;
  };
  const farLine = ridge(rand, width, horizon - 10, 34);
  glaze(ctx, hill(farLine), blend(p.far, p.top, .15), {layers:30, alpha:.05, spread:.08});

  const midLine = ridge(rand, width, horizon + 28, 26);
  glaze(ctx, hill(midLine), p.mid2, {layers:34, alpha:.055, spread:.07});
  // Hedgerows: clustered dabs of a darker green along the middle ridge.
  for (let i = 0; i < 16; i++) {
    const x = rand()*width, y = midLine(x) - 2, w = 18 + rand()*46;
    glaze(ctx, blob(x, y, w, 5 + rand()*7, 10), blend(p.mid2, [52,74,56], .22), {layers:8, alpha:.07, spread:.3, edge:false});
  }

  const nearLine = ridge(rand, width, horizon + 84, 22);
  glaze(ctx, hill(nearLine), blend(p.near, p.low, .12), {layers:36, alpha:.06, spread:.06});
  // A second, warmer glaze low in the meadow, the way a painter would deepen the foreground.
  glaze(ctx, hill(x => nearLine(x) + 70 + Math.sin(x*.004)*20), blend(p.near, p.bloom[0], .18), {layers:20, alpha:.045, spread:.09});

  // Blossoms: tiny bled dabs, clustered in drifts and bigger toward the viewer.
  for (let d = 0; d < 26; d++) {
    const cx = rand()*width, base = nearLine(cx) + 20 + rand()*(height - nearLine(cx) - 40);
    const color = p.bloom[Math.floor(rand()*p.bloom.length)];
    const count = 8 + Math.floor(rand()*18), depth = (base - horizon)/(height - horizon);
    for (let i = 0; i < count; i++) {
      const x = cx + gauss()*40*(.5+depth), y = base + gauss()*10, r = 1.2 + depth*4*rand();
      const pts = deform(blob(x, y, r, r*.75, 6), 2, .3);
      for (let k = 0; k < 3; k++) {
        trace(ctx, deform(pts, 1, .25)); ctx.fillStyle = css(blend(color, light, rand()*.25), .22 + depth*.2); ctx.fill();
      }
    }
  }
  // Dry-brush grass: broken bristle flicks, few and loose.
  ctx.lineCap = 'round';
  for (let i = 0; i < Math.round(width*.35); i++) {
    const x = rand()*width, y = nearLine(x) + 30 + rand()*(height - nearLine(x) - 30), depth = (y - horizon)/(height - horizon);
    const len = 5 + depth*16, lean = gauss()*len*.35;
    ctx.strokeStyle = css(blend(p.near, [34,52,38], .3 + rand()*.3), .12 + depth*.16);
    for (let b = 0; b < 3; b++) {
      if (rand() < .3) continue;
      ctx.lineWidth = .5 + rand()*.9;
      ctx.beginPath(); ctx.moveTo(x + b*1.2, y); ctx.quadraticCurveTo(x + b + lean*.4, y - len*.55, x + b*.6 + lean, y - len*(.7 + rand()*.3)); ctx.stroke();
    }
  }

  paperTooth(ctx, width, height, rand, dark);
}

window.lunarionPaint = {painter: (...a) => painter(...a), seeded, hex, css, blend};

function setWash(p, dark) {
  const s = root.style;
  s.setProperty('--sky-glow', css(p.glow, dark ? .16 : .38));
  s.setProperty('--sky-far', css(p.far, dark ? .22 : .3));
  s.setProperty('--sky-near', css(p.near, dark ? .18 : .2));
  s.setProperty('--sky-bloom', css(p.bloom[0], dark ? .14 : .22));
}

// Pages swap in place under the flower curtain, so the meadow follows whichever page has a masthead.
let header = null, canvas = null;
function attach() {
  header = document.querySelector('.site > header');
  if (header && !canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'painted-meadow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  } else if (!header && canvas) {
    canvas.remove(); canvas = null;
  }
}
attach();

// Tell anything layered over the painting (painted-light.js) where the sun is and what colour the hour is.
function announce(detail) {
  window.lunarionSky = detail;
  dispatchEvent(new CustomEvent('painted-sky', {detail}));
}

let lastKey = '';
function render(force) {
  const dark = root.dataset.theme === 'dark';
  const hour = nyHour();
  const p = paletteAt(hour, dark);
  setWash(p, dark);
  if (typeof drift === 'function' && scrollY > 0) requestAnimationFrame(() => drift(true));
  if (!canvas) { announce(null); return; }
  const width = root.clientWidth;
  const headerBottom = header.getBoundingClientRect().bottom + scrollY;
  const height = Math.round(headerBottom + Math.min(340, innerHeight*.42));
  const horizon = Math.round(headerBottom - Math.min(90, headerBottom*.22));
  announce({width, height, horizon, hour, dark, p, sunX: width*.8, sunY: horizon*(.42 + .25*p.night)});
  const key = ['v1', width, height, dark, Math.round(hour*3)].join(':');
  if (!force && key === lastKey) return;
  lastKey = key;
  canvas.style.height = height + 'px';
  const target = canvas;
  // A painting is slow to make, so keep the latest one and reuse it on the next visit.
  try {
    const saved = JSON.parse(localStorage.getItem('painted-meadow') || 'null');
    if (saved?.key === key) {
      const img = new Image();
      img.onload = () => { if (lastKey !== key) return; target.width = img.width; target.height = img.height; target.getContext('2d').drawImage(img, 0, 0); };
      img.src = saved.data;
      return;
    }
  } catch {}
  const job = () => {
    if (lastKey !== key || canvas !== target) return;
    paint(target, p, width, height, horizon, dark);
    try { localStorage.setItem('painted-meadow', JSON.stringify({key, data: target.toDataURL('image/webp', .92)})); } catch {}
  };
  (window.requestIdleCallback || (f => setTimeout(f, 30)))(job, {timeout: 600});
}

// Reading down the page moves the light along: the wash drifts up to five hours later by the bottom.
let driftQueued = false, lastDrift = -1;
function drift(force) {
  driftQueued = false;
  const room = root.scrollHeight - innerHeight;
  const progress = room > 0 ? Math.min(1, Math.max(0, scrollY / room)) : 0;
  if (!force && Math.abs(progress - lastDrift) < .02) return;
  lastDrift = progress;
  const dark = root.dataset.theme === 'dark';
  setWash(paletteAt((nyHour() + progress * 5) % 24, dark), dark);
}
addEventListener('scroll', () => { if (!driftQueued) { driftQueued = true; requestAnimationFrame(() => drift(false)); } }, {passive: true});

let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => render(), 180); });
new MutationObserver(() => render(true)).observe(root, {attributes:true, attributeFilter:['data-theme']});
setInterval(() => render(), 5*60*1000);
document.fonts?.ready.then(() => render(true));
addEventListener('garden-route-mounted', () => { attach(); lastKey = ''; render(true); });
render(true);

// The painting drifts slower than the page, like a backdrop.
{
  let ticking = false;
  addEventListener('scroll', () => {
    if (!canvas || quiet.matches || ticking) return;
    ticking = true;
    requestAnimationFrame(() => { if (canvas) canvas.style.transform = `translate3d(0,${Math.min(scrollY, 1200)*.35}px,0)`; ticking = false; });
  }, {passive:true});
}
})();
