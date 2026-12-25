// Native controls for Atmospher. Enhance a scene once, then use normal DOM events.
(function (dom) {
'use strict';
// Give transitions more time without changing spring damping or gesture thresholds.
const durationScale = 1.2;
let nextId = 0;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

// A damped oscillator for each independent degree of freedom. Keep velocity
// when a gesture interrupts a return, and substep slow frames for stability.
function spring(value) {
  return { value, target:value, velocity:0 };
}
function advance(s, dt, frequency = 31, damping = .72) {
  while (dt > 0) {
    const h = Math.min(dt, 1/180);
    s.velocity += ((s.target - s.value) * frequency ** 2 - 2*damping*frequency*s.velocity) * h;
    s.value += s.velocity*h;
    dt -= h;
  }
  if (Math.abs(s.value-s.target) < .001 && Math.abs(s.velocity) < .03) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  return true;
}

// Red and green encode inverse sampling offsets. A broad magnifying center
// transitions into a steep curved rim, then back to neutral outside the pill.
const fields = new Map();
function lensField(slider) {
  if (fields.has(slider)) return fields.get(slider);
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(240,144);
  for (let i=0; i<240*144; i++) {
    const x = (i%240 + .5 - 120)/72, y = (Math.floor(i/240)+.5-72)/72;
    const dx = x - clamp(x,-2/3,2/3);
    const d = Math.hypot(dx,y);
    const edge = Math.exp(-((d-.82)**2)/.013);
    const fade = clamp((1-d)*12,0,1);
    const horizontal = slider ? 7*x + 54*dx*edge : 31*x + 47*dx*edge;
    const vertical = slider ? y*(6 + 17*edge) : y*(40 + 52*edge);
    pixels.data.set([128-fade*horizontal,128-fade*vertical,0,255],i*4);
  }
  ctx.putImageData(pixels,0,0);
  fields.set(slider,canvas.toDataURL());
  return fields.get(slider);
}
// Keep glyphs out of the displacement map. Magnify each label as a unit
// above the moving WebGL surface, so only the backdrop is refracted.
// The check starts as a dot and grows along its path. Each frame is drawn once
// into a strip that every checkbox shares; CSS then steps through it.
let checkSheet;
const CHECK_FRAMES = 32;
function glassCheck() {
  if (checkSheet !== undefined) return checkSheet;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size*CHECK_FRAMES; canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return checkSheet = '';
  const [a,b,c] = [[8,16.5],[13.5,22],[24,11]];
  const first = Math.hypot(b[0]-a[0],b[1]-a[1]), second = Math.hypot(c[0]-b[0],c[1]-b[1]);
  g.strokeStyle = 'white';
  g.lineCap = g.lineJoin = 'round';
  for (let frame = 1; frame < CHECK_FRAMES; frame++) {
    const t = frame/(CHECK_FRAMES-1);
    const born = Math.min(t/.18,1), run = clamp((t-.18)/.82,0,1);
    const grown = (first+second)*run*run*(3-2*run);
    const along = (from,to,f) => [from[0]+(to[0]-from[0])*f, from[1]+(to[1]-from[1])*f];
    g.setTransform(size/32,0,0,size/32,frame*size,0);
    g.lineWidth = 3.6*born;
    g.beginPath();
    g.moveTo(...a);
    if (grown <= first) g.lineTo(...along(a,b,Math.max(grown,.01)/first));
    else { g.lineTo(...b); g.lineTo(...along(b,c,(grown-first)/second)); }
    g.stroke();
  }
  return checkSheet = `url("${canvas.toDataURL()}")`;
}

function createTabLens(list, scene, words) {
  const tabs = [...list.querySelectorAll(':scope > button')];
  const properties = ['--lg-x-lens','--lg-w-lens','--lg-h-lens','--lg-solid'];
  function unbend() {
    words?.delete(list);
    for (const tab of tabs) tab.style.removeProperty('clip-path');
  }
  // Cut the lens out of the HTML labels and hand those words to the backdrop,
  // where the glass bends them. Outside the lens they stay ordinary text.
  function bendLabels(x,w,h,zooms) {
    const bounds = scene.getBoundingClientRect(), rect = list.getBoundingClientRect();
    const r = h/2;
    // The track's own colour goes underneath, so the lens doesn't punch a hole in it.
    const track = { color: getComputedStyle(list).backgroundColor, w: rect.width, h: rect.height, r: rect.height/2,
      x: rect.left-bounds.left-scene.clientLeft, y: rect.top-bounds.top-scene.clientTop };
    words.set(list, [track, ...tabs.map((tab,i) => {
      const tw = tab.offsetWidth, th = tab.offsetHeight;
      const left = x-w/2-tab.offsetLeft, right = left+w;
      const top = list.clientHeight/2-tab.offsetTop-r, bottom = top+h;
      tab.style.clipPath = `path(evenodd, "M-60 -60H${tw+60}V${th+60}H-60Z M${left+r} ${top}H${right-r}` +
        `A${r} ${r} 0 0 1 ${right-r} ${bottom}H${left+r}A${r} ${r} 0 0 1 ${left+r} ${top}Z")`;
      const css = getComputedStyle(tab);
      return { text: tab.textContent.trim(), scale: zooms[i], color: css.color,
        font: `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`,
        x: rect.left-bounds.left-scene.clientLeft+list.clientLeft+tab.offsetLeft+tw/2,
        y: rect.top-bounds.top-scene.clientTop+list.clientTop+tab.offsetTop+th/2 };
    })]);
  }
  function hide() {
    if (!list.classList.contains('lg-open')) return;
    unbend();
    list.classList.remove('lg-open','lg-sliding');
    for (const name of properties) list.style.removeProperty(name);
    for (const tab of tabs) tab.style.removeProperty('--lg-zoom');
  }
  return {
    draw(x,w,h,amount,plain) {
      if (amount < .005) return hide();
      list.classList.toggle('lg-sliding',!!plain);
      // On a click the pill turns see-through as it travels, over steady labels:
      // glass without the zoom, the bending text or the colour changes.
      const travel = plain ? amount : 0;
      if (plain) { unbend(); amount = 0; }
      const zooms = tabs.map(tab => {
        const distance = Math.abs(x - tab.offsetLeft - tab.offsetWidth/2);
        const t = clamp(1-distance/(w*.73),0,1);
        return 1 + .105*amount*t*t*(3-2*t);
      });
      if (!list.classList.contains('lg-open')) list.classList.add('lg-open');
      list.style.setProperty('--lg-x-lens', x+'px');
      list.style.setProperty('--lg-w-lens', w+'px');
      list.style.setProperty('--lg-h-lens', h+'px');
      list.style.setProperty('--lg-solid', 1-(plain ? .72*travel : amount));
      tabs.forEach((tab,i) => tab.style.setProperty('--lg-zoom',zooms[i]));
      if (words && !plain) bendLabels(x,w,h,zooms);
    },
    destroy: hide
  };
}

function createLens(el) {
  const id = 'lg-optics-' + ++nextId;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  svg.setAttribute('aria-hidden','true');
  svg.innerHTML = `<filter id="${id}" x="-50%" y="-100%" width="200%" height="300%"
      primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
    <feFlood flood-color="rgb(128,128,0)" result="flat"/>
    <feImage preserveAspectRatio="none" result="lens"/>
    <feComposite in="lens" in2="flat" operator="over" result="field"/>
    <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale="0"/>
  </filter>`;
  const slider = el.matches('input.lg-slider');
  const map = svg.querySelector('feImage');
  map.setAttribute('href', lensField(slider));
  const bend = svg.querySelector('feDisplacementMap');
  const rim = document.createElement('div');
  rim.className = slider ? 'lg-lens lg-range-lens' : 'lg-lens';
  rim.setAttribute('aria-hidden','true');
  document.body.append(svg,rim);
  function hide() {
    rim.hidden = true;
    el.classList.remove('lg-open');
    el.style.removeProperty('--lg-filter');
    el.style.removeProperty('--lg-solid');
  }
  hide();
  return {
    draw(x,w,h,amount) {
      if (amount < .005) return hide();
      const rect = el.getBoundingClientRect();
      const left = x - w/2, top = (rect.height-h)/2;
      map.setAttribute('x',left);
      map.setAttribute('y',top);
      map.setAttribute('width',w);
      map.setAttribute('height',h);
      bend.setAttribute('scale',amount*h*(slider ? .86 : .66));
      if (slider) rim.style.setProperty('--lg-open',amount);
      if (!slider) el.style.setProperty('--lg-solid',String(1-amount));
      if (!el.classList.contains('lg-open')) {
        el.style.setProperty('--lg-filter','url(#'+id+')');
        el.classList.add('lg-open');
      }
      rim.hidden = false;
      Object.assign(rim.style,{width:w+'px',height:h+'px',opacity:slider ? 1 : amount,
        transform:'translate3d('+(rect.left+left)+'px,'+(rect.top+top)+'px,0)'});
    },
    destroy() { hide(); svg.remove(); rim.remove(); }
  };
}

// How far the view shifts, in CSS px, at a distance inside the edge of a flat-topped slab:
// Snell's law into the curved top, out through the flat base, then across the gap to the page.
function edgeShift(distance, {edge, thickness, gap, ior, profile}) {
  const u = 1 - Math.min(Math.max(distance/edge, 0), 1);
  if (u <= 0) return 0;
  const w = Math.max(1 - u**profile, 1e-4);
  const tilt = Math.atan(Math.min(1.6, thickness/edge * u**(profile-1) * w**(1/profile-1)));
  const inside = tilt - Math.asin(Math.sin(tilt)/ior);
  const out = Math.asin(Math.min(ior*Math.sin(inside), .95));
  return thickness * w**(1/profile) * Math.tan(inside) + gap*Math.tan(out);
}

// Glass over the live page. The full renderer can only bend a backdrop it is handed;
// here the browser bends whatever is really behind the element, including scrolling
// content, video and other canvases. Only Chromium runs SVG filters on a backdrop,
// so elsewhere the element is left as it is and live() reports false.
function live(element, options = {}) {
  // The same finishes and proportions as the full renderer: flat slabs, or a full
  // lens for round icon buttons.
  const core = globalThis.Atmospher;
  const finish = core?.materials[options.finish ?? 'clear'];
  if (core && !finish) throw new Error('Unknown glass finish: ' + options.finish);
  const material = finish ?? {tint: [1,1,1,0], rounding: 1, thickness: 1, gap: 1, glow: 0};
  const [deep, thick, high] = options.lens ? [1,1,1] : [.3,.4,.6];
  const P = {edge: 48*material.rounding*deep, thickness: 34*material.thickness*thick, gap: 14*material.gap*high,
    ior: 1.5, profile: 3.2, dispersion: .006, ...options};
  // Tinted glass filters the light coming through it.
  const tint = [0,1,2].map(c => 1 - material.tint[3]*(1-material.tint[c]));
  if (!globalThis.navigator?.userAgentData?.brands.some(b => b.brand === 'Chromium')) {
    return {live: false, update() {}, destroy() {}};
  }
  const id = 'lg-live-' + ++nextId;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','0');
  svg.setAttribute('height','0');
  svg.setAttribute('aria-hidden','true');
  svg.style.position = 'absolute';
  // Each colour bends by a slightly different amount, which gives the edge its fringe.
  // The browser reads one pixel per bend, so each colour is bent twice, half a
  // pixel apart, and averaged. More passes look little better and drop frames.
  const samples = [[-.25,-.25],[.25,.25]];
  // Every step stays fully opaque: fading each sample to a quarter and adding them
  // up would leave only a quarter of the colour levels, which shows as speckle.
  let passes = '';
  const join = (a, b, k, result) => `<feComposite in="${a}" in2="${b}" operator="arithmetic" k2="${k}" k3="${k}" result="${result}"/>`;
  for (let sample = 0; sample < samples.length; sample++) {
    for (let c = 0; c < 3; c++) {
      const keep = [0,1,2].map(row => [0,1,2].map(col => row === c && col === c ? tint[c] : 0).join(' ')+' 0 0').join('  ');
      passes += `<feDisplacementMap in="SourceGraphic" in2="map${sample}" data-channel="${c}" xChannelSelector="R" yChannelSelector="G" result="s${sample}c${c}b"/>
        <feColorMatrix in="s${sample}c${c}b" values="${keep}  0 0 0 1 0" result="s${sample}c${c}"/>`;
    }
    passes += join(`s${sample}c0`, `s${sample}c1`, 1, `s${sample}rg`) + join(`s${sample}rg`, `s${sample}c2`, 1, `s${sample}`);
  }
  passes += join('s0','s1',.5,'all');
  // Local patch (Jamie's site): without a colour fringe every channel bends the same way, so one bend per sample and one tint
  // do the job. Splitting the channels costs over half the frame on a large panel.
  if (!P.dispersion) {
    const tinted = [0,1,2].map(row => [0,1,2].map(col => row === col ? tint[row] : 0).join(' ')+' 0 0').join('  ');
    passes = samples.map((_,i) => `<feDisplacementMap in="SourceGraphic" in2="map${i}" data-channel="1" xChannelSelector="R" yChannelSelector="G" result="s${i}"/>`).join('')
      + join('s0','s1',.5,'mixed') + `<feColorMatrix in="mixed" values="${tinted}  0 0 0 1 0" result="all"/>`;
  }
  svg.innerHTML = `<filter id="${id}" x="0" y="0" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
    ${samples.map((_,i) => `<feImage x="0" y="0" preserveAspectRatio="none" result="map${i}"/>`).join('')}${passes}
  </filter>`;
  document.body.append(svg);
  const filter = svg.querySelector('filter'), images = [...svg.querySelectorAll('feImage')];
  const bends = [...svg.querySelectorAll('feDisplacementMap')];
  const previous = {filter: element.style.backdropFilter, image: element.style.backgroundImage, size: element.style.backgroundSize};
  // The light on the edge comes from the real renderer: it draws this same piece
  // over black, where the only thing left to see is what the glass reflects.
  const stage = document.createElement('canvas');
  stage.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none';
  let renderer, built = '';
  function light(width, height, radius, shape, ratio) {
    if (!core) return '';
    stage.style.width = width+'px';
    stage.style.height = height+'px';
    document.body.append(stage);
    renderer ??= core.create(stage);
    const black = document.createElement('canvas');
    black.width = Math.round(width*ratio);
    black.height = Math.round(height*ratio);
    const paint = black.getContext('2d');
    paint.fillRect(0,0,black.width,black.height);
    const piece = {...material,
      thickness: shape.thickness/core.defaults.thick, rounding: shape.edge/core.defaults.round, gap: shape.gap/core.defaults.gap};
    renderer.render({background: black, dpr: ratio, settings: {ior: shape.ior, profile: shape.profile, sharp: 1, rim: .4},
      shapes: [{x: width/2, y: height/2, w: width, h: height, r: radius, material: piece}]});
    paint.drawImage(stage,0,0,black.width,black.height);
    stage.remove();
    const frame = paint.getImageData(0,0,black.width,black.height), d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      const alpha = Math.max(d[i],d[i+1],d[i+2]);
      for (let c = 0; c < 3; c++) d[i+c] = alpha ? d[i+c]*255/alpha : 0;
      d[i+3] = alpha;
    }
    paint.putImageData(frame,0,0);
    return black.toDataURL();
  }
  function update() {
    const width = element.offsetWidth, height = element.offsetHeight;
    if (!width || !height) return;
    built = width+'x'+height;
    const corner = getComputedStyle(element).borderTopLeftRadius;
    const half = Math.min(width, height)/2;
    const radius = Math.min(corner.endsWith('%') ? parseFloat(corner)/100*width : parseFloat(corner) || 0, half);
    const shape = {...P, edge: Math.max(1, Math.min(P.edge, half))};
    let peak = 1;
    for (let d = 0; d <= shape.edge; d += .25) peak = Math.max(peak, edgeShift(d, shape));
    const scale = 2*peak*(1+P.dispersion*3);
    const canvas = document.createElement('canvas');
    // A map as sharp as the screen keeps the bent edge from turning into steps.
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    const columns = canvas.width = Math.round(width*ratio), rows = canvas.height = Math.round(height*ratio);
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(columns, rows);
    for (const node of [filter, ...images]) {
      node.setAttribute('width', width);
      node.setAttribute('height', height);
    }
    // Local patch (Jamie's site): the bend only depends on how far a pixel is from the edge, so it's
    // worked out once for a couple of thousand distances and looked up. Everything further in than the edge
    // is flat and doesn't bend at all: that's filled in one go, and each row skips straight across it.
    const steps = 2048, bend = new Float64Array(steps+2);
    for (let k = 0; k <= steps+1; k++) bend[k] = edgeShift(shape.edge*k/steps, shape);
    const shiftAt = distance => {
      if (distance >= shape.edge) return 0;
      const at = distance/shape.edge*steps, k = at | 0;
      return bend[k] + (bend[k+1]-bend[k])*(at-k);
    };
    const border = Math.ceil(Math.max(shape.edge, radius)*ratio)+1;
    const still = new Uint32Array(pixels.data.buffer);
    samples.forEach(([sx,sy], sample) => {
      still.fill(0xff808080);
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        if (x === border && y >= border && y < rows-border && columns > border*2) x = columns-border;
        // Signed distance to the rounded rectangle, and the direction out of it.
        const px = (x+.5+sx)/ratio-width/2, py = (y+.5+sy)/ratio-height/2;
        const qx = Math.abs(px)-width/2+radius, qy = Math.abs(py)-height/2+radius;
        const ox = Math.max(qx,0), oy = Math.max(qy,0), outer = Math.hypot(ox,oy);
        const distance = radius - outer - Math.min(Math.max(qx,qy),0);
        const nx = outer ? ox/outer : +(qx > qy), ny = outer ? oy/outer : +(qy >= qx);
        const shift = distance < 0 ? 0 : shiftAt(distance);
        // A convex edge pulls the view in from nearer the middle.
        const i = (y*columns+x)*4;
        pixels.data[i] = Math.round(255*(.5 - Math.sign(px)*nx*shift/scale));
        pixels.data[i+1] = Math.round(255*(.5 - Math.sign(py)*ny*shift/scale));
        pixels.data[i+2] = 128;
        pixels.data[i+3] = 255;
      }
      ctx.putImageData(pixels,0,0);
      images[sample].setAttribute('href', canvas.toDataURL());
    });
    bends.forEach(node => node.setAttribute('scale', scale*(1+(node.dataset.channel-1)*P.dispersion*3)));
    element.style.backdropFilter = `url(#${id})`;
    const shine = light(width, height, radius, shape, ratio);
    if (shine) {
      element.style.backgroundImage = `url(${shine})`;
      element.style.backgroundSize = '100% 100%';
    }
  }
  // Local patch (Jamie's site): an observer always reports once when it starts, which built the whole
  // piece a second time straight after the first. Only a real change of size builds it again.
  const size = new ResizeObserver(() => { if (element.offsetWidth+'x'+element.offsetHeight !== built) update(); });
  size.observe(element, {box: 'border-box'});
  update();
  return {
    live: true,
    update,
    destroy() {
      size.disconnect();
      svg.remove();
      renderer?.destroy?.();
      Object.assign(element.style, {backdropFilter: previous.filter, backgroundImage: previous.image, backgroundSize: previous.size});
    }
  };
}

function mount(scene, options) {
  const events = new AbortController();
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: events.signal });
  const sliders = [...scene.querySelectorAll('input.lg-slider')];
  const switches = [...scene.querySelectorAll('input.lg-switch')];
  const lists = [...scene.querySelectorAll('.lg-tabs')];
  for (const el of [...switches, ...lists, ...scene.querySelectorAll('.lg-button,.lg-checkbox,.lg-badge,.lg-card,.lg-toast,.lg-options')]) {
    el.dataset.glass ??= 'smoke';
  }
  for (const el of switches) el.setAttribute('role', 'switch');

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const counters = new Map();
  for (const output of scene.querySelectorAll('output.lg-value[for]')) {
    const slider = sliders.find(el => el.id && output.htmlFor.contains(el.id));
    if (slider) counters.set(slider,output);
  }

  // Match places from the right so crossing 9/10 or 99/100 preserves units.
  // The outgoing glyph is generated by CSS, keeping output.value accurate.
  function roll(input) {
    const output = counters.get(input);
    if (!output) return;
    const value = input.value;
    const previous = output.dataset.lgLast;
    const suffix = output.dataset.suffix || '';
    if (previous === value && output.value === value + suffix) return;
    const direction = Number(value) > Number(previous) ? 1 : -1;
    // Keep a running roll alive through bursts of input instead of
    // replacing the digit and restarting its animation on every event.
    if (previous?.length !== value.length || output.children.length !== value.length) {
      output.replaceChildren(...Array.from(value, () => document.createElement('span')),suffix);
    }
    Array.from(value).forEach((char,i) => {
      const glyph = output.children[i];
      const old = previous?.at(i-value.length);
      if (glyph.textContent !== char) glyph.textContent = char;
      if (old && old !== char && !motion.matches && !glyph.hasAttribute('data-old')) {
        glyph.dataset.old = old;
        glyph.style.setProperty('--lg-sign',direction);
        const finish = () => {
          delete glyph.dataset.old;
          glyph.removeEventListener('animationend',finish);
          glyph.removeEventListener('animationcancel',finish);
        };
        glyph.addEventListener('animationend',finish);
        glyph.addEventListener('animationcancel',finish);
      }
    });
    output.dataset.lgLast = value;
  }
  // While held, a slider is drawn under the pointer rather than on its current
  // step, so coarse steps don't make it hop. Its value still only takes real steps.
  const held = new Map();
  function follow(input, clientX) {
    const rect = input.getBoundingClientRect();
    if (rect.width <= 50) return;
    const fraction = clamp((clientX-rect.left-25)/(rect.width-50), 0, 1);
    held.set(input, getComputedStyle(input).direction === 'rtl' ? 1-fraction : fraction);
    update(input);
  }
  function update(input) {
    const min = input.min === '' ? 0 : Number(input.min);
    const max = input.max === '' ? 100 : Number(input.max);
    const actual = max > min ? (input.valueAsNumber - min) / (max - min) : 0;
    const percent = 100 * (held.get(input) ?? actual);
    const travel = (input.clientWidth-50) * (getComputedStyle(input).direction === 'rtl' ? -1 : 1);
    input.style.setProperty('--lg-glide', (percent/100 - actual)*travel + 'px');
    input.style.setProperty('--lg-progress', percent + '%');
    input.style.setProperty('--lg-inset', (25 - percent*.5) + 'px');
    input.classList.toggle('lg-empty', percent === 0);
    shape(input, percent/100);
    roll(input);
  }
  // The bar over the glass is one rounded shape split into two colours, so
  // there is no joint between separate pieces to show up as a line.
  function shape(input, fraction) {
    const width = input.clientWidth;
    if (width < 50) return;
    const css = getComputedStyle(input), rtl = css.direction === 'rtl';
    const fill = css.getPropertyValue('--lg-fill').trim() || 'rgba(33,134,255,.66)';
    const at = Math.round(25 + (width-50)*(rtl ? 1-fraction : fraction));
    // Both ends of the fill are round, the moving one too, over a full-length rail.
    const clear = 'rgba(255,255,255,.24)';
    const start = rtl ? at-6 : 19, end = rtl ? width-19 : at+6;
    const capsule = (x,w,color) => `<rect x="${x}" width="${w}" height="12" rx="6" fill="${color}"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="12">` +
      capsule(19,width-38,clear) + (fraction === 0 ? '' : capsule(start,end-start,fill)) + '</svg>';
    input.style.setProperty('--lg-shape', `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0/100% 100% no-repeat`);
  }
  const widths = new ResizeObserver(entries => { for (const entry of entries) update(entry.target); });
  for (const slider of sliders) widths.observe(slider);
  for (const slider of sliders) {
    listen(slider, 'input', () => update(slider));
    listen(slider, 'lg-sync', () => update(slider));
    update(slider);
  }
  const sync = () => sliders.forEach(update);
  for (const form of new Set(sliders.map(el => el.form).filter(Boolean))) {
    listen(form, 'reset', () => queueMicrotask(sync));
  }

  const indicators = new Map();
  function positionIndicator(list) {
    const tab = list.querySelector(':scope > [aria-selected=true]');
    if (!tab || !tab.offsetWidth) return;
    list.style.setProperty('--lg-x', tab.offsetLeft + 'px');
    list.style.setProperty('--lg-width', tab.offsetWidth + 'px');
  }
  const sizes = new ResizeObserver(entries => {
    for (const list of new Set(entries.map(e => e.target.parentElement))) {
      if (indicators.has(list)) positionIndicator(list);
    }
  });
  for (const list of lists) {
    list.setAttribute('role', 'tablist');
    const tabs = [...list.querySelectorAll(':scope > button')];
    const panels = tabs.map(tab => {
      const id = tab.getAttribute('aria-controls');
      const panel = scene.ownerDocument.getElementById(id);
      if (!panel || !scene.contains(panel)) throw new Error('Missing tab panel: ' + id);
      tab.type = 'button';
      tab.id ||= 'lg-tab-' + ++nextId;
      tab.setAttribute('role', 'tab');
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      return panel;
    });
    const indicator = document.createElement('span');
    indicator.className = 'lg-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    list.prepend(indicator);
    indicators.set(list, indicator);
    tabs.forEach(tab => sizes.observe(tab));
    function select(active, notify) {
      if (!active || active.disabled) return;
      const changed = active.getAttribute('aria-selected') !== 'true';
      tabs.forEach((tab, i) => {
        const selected = active === tab;
        tab.tabIndex = selected ? 0 : -1;
        tab.setAttribute('aria-selected', String(selected));
        panels[i].hidden = !selected;
      });
      positionIndicator(list);
      if (notify && changed) active.dispatchEvent(new CustomEvent('lg-change', {
        bubbles: true, detail: { tab: active, panel: panels[tabs.indexOf(active)] }
      }));
    }
    select(tabs.find(t => !t.disabled && t.getAttribute('aria-selected') === 'true') ||
      tabs.find(t => !t.disabled), false);
    for (const tab of tabs) {
      listen(tab, 'click', () => select(tab, true));
      listen(tab, 'keydown', event => {
        const enabled = tabs.filter(t => !t.disabled);
        const index = enabled.indexOf(tab);
        const direction = getComputedStyle(list).direction === 'rtl' ? -1 : 1;
        const keys = { Home: 0, End: enabled.length - 1,
          ArrowLeft: index - direction, ArrowRight: index + direction };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        const target = enabled[(keys[event.key] + enabled.length) % enabled.length];
        select(target, true);
        target.focus();
      });
    }
  }
  const lifts = new Map();
  // Opt-in: tab labels bend through the moving lens.
  const words = options?.bendLabels ? new Map() : null;
  // Untinted glass, so the words stay bright as they pass through.
  if (words) for (const list of lists) indicators.get(list).dataset.glass = 'clear';
  // A slider's track is a rod of glass under its coloured fill.
  for (const el of sliders) el.dataset.glass ??= 'clear';
  const foreground = new Set([...sliders,...counters.values()].filter(el => !el.hasAttribute('data-glass')));
  const surfaces = new Map(indicators);
  const renderer = dom.mount(scene, {...options, lifts, foreground, surfaces,
    ink: words && (() => [...words.values()].flat())});
  // Run before the host's input handler changes the backdrop. Browsers may
  // flush mutation observers between listeners on the same input event.
  scene.addEventListener('input', event => {
    if (sliders.includes(event.target)) renderer.deferBackdrop();
  }, {capture:true, signal:events.signal});
  // Animate the measured surface along with its DOM content.
  const animations = new Map();
  function pop(el, from = .86,duration=300) {
    if (motion.matches || !el.animate) return;
    const current = getComputedStyle(el).scale;
    animations.get(el)?.cancel();
    const frames = [{scale:String(from)},{scale:'1.035',offset:.58},{scale:'1'}];
    if(el.matches('.lg-checkbox')) {
      frames[0].offset=.22;
      frames.unshift({scale:current==='none'?'1':current});
    }
    const animation = el.animate(frames,
      {duration:duration*durationScale,easing:'cubic-bezier(.22,.61,.36,1)'});
    animations.set(el,animation);
    renderer.track(animation);
    animation.finished.then(()=>{ if (animations.get(el)===animation) animations.delete(el); },()=>{});
  }
  const boxes = scene.querySelectorAll('.lg-checkbox');
  const beadSheet = boxes.length && glassCheck();
  for (const input of boxes) if (beadSheet) {
    input.style.setProperty('--lg-check-sheet',beadSheet);
    input.classList.add('lg-bead');
  }
  for (const input of scene.querySelectorAll('.lg-checkbox')) {
    listen(input,'change',()=>pop(input,.925));
  }

  const dismissers = [], menuResets = [];
  for (const group of scene.querySelectorAll('.lg-dropdown,.lg-menu')) {
    const trigger = group.querySelector(':scope > button');
    const panel = group.querySelector(':scope > .lg-options');
    if (!trigger || !panel) continue;
    const dropdown = group.classList.contains('lg-dropdown');
    const choices = () => [...panel.querySelectorAll('button:not(:disabled)')];
    const items = [...panel.querySelectorAll('button')];
    const field = group.querySelector('input[type=hidden]');
    const text = trigger.querySelector('[data-label]') || trigger;
    trigger.id ||= 'lg-trigger-' + ++nextId;
    panel.id ||= 'lg-options-' + ++nextId;
    trigger.type = 'button';
    trigger.setAttribute('aria-controls',panel.id);
    trigger.setAttribute('aria-haspopup','menu');
    panel.setAttribute('role','menu');
    panel.setAttribute('aria-labelledby',trigger.id);
    for (const item of items) {
      item.type='button';
      item.tabIndex=-1;
      item.setAttribute('role', dropdown ? 'menuitemradio' : 'menuitem');
    }
    function choose(item) {
      if (!item) return;
      for(const option of items) option.setAttribute('aria-checked',String(option===item));
      text.textContent=item.textContent.trim();
      if(field) field.value=item.value;
    }
    if(dropdown) {
      const initial=items.find(i=>i.getAttribute('aria-checked')==='true') || choices()[0];
      choose(initial);
      if(trigger.form) listen(trigger.form,'reset',()=>queueMicrotask(()=>choose(initial)));
    }
    // Keep the trigger in layout and drive a single WebGL silhouette from
    // its resting bounds to the menu bounds. The options keep native hit areas.
    const shell = document.createElement('span');
    shell.className='lg-morph';
    shell.setAttribute('aria-hidden','true');
    group.append(shell);
    surfaces.set(panel,null);
    const expansion = spring(0), breadth = spring(0);
    let width, height, center, up;
    function finishClosed(){
      panel.hidden=true;
      panel.inert=false;
      surfaces.delete(trigger);
      group.classList.remove('lg-expanded');
      group.style.removeProperty('--lg-label');
      shell.hidden=true;
    }
    function morph(dt){
      // The rim widens first. Height follows, then the sides tuck back in.
      // Both springs retain velocity when an opening is interrupted.
      const opening = expansion.target === 1;
      const vertical = advance(expansion,dt/durationScale,opening ? 15 : 18,.71);
      const horizontal = advance(breadth,dt/durationScale,opening ? 22 : 14,.67);
      const moving = vertical || horizontal;
      poseChanged=true;
      if(!moving && !expansion.target){finishClosed();return false}
      const t=expansion.value, start=group.offsetHeight;
      const h=start+(height-start)*t;
      const spread=breadth.value;
      const w=group.offsetWidth+(width-group.offsetWidth)*spread + 17*(spread-t);
      Object.assign(shell.style,{
        width:w+'px',height:h+'px',top:(up?start-h:0)+'px',
        left:((group.offsetWidth/2)*(1-t)+center*t-w/2)+'px',
        borderRadius:(start/2+(20-start/2)*t)+'px'
      });
      group.style.setProperty('--lg-label',clamp(1-t*2.3,0,1));
      const progress=clamp(t,0,1);
      shell.style.setProperty("--lg-expansion",progress);
      items.forEach((item,i)=>{
        const rank=up ? items.length-i-1 : i;
        const start=.19+.36*rank/Math.max(1,items.length-1);
        const f=clamp((progress-start)/.45,0,1);
        item.style.opacity=f*f*(3-2*f);
        item.style.translate='0 '+((up?1:-1)*(1-f)*10)+'px';
      });
      if (!opening && t<.16) panel.hidden=true;
      const cut=Math.max(0,height-h);
      panel.style.clipPath='inset('+(up?cut:0)+'px 0 '+(up?0:cut)+'px 0 round 18px)';
      return moving;
    }
    function transition(target){
      breadth.target=expansion.target=target;
      if(motion.matches || !scene.hasAttribute('data-glass-ready')){
        breadth.value=expansion.value=target;
        breadth.velocity=expansion.velocity=0;
        if(target) morph(0); else finishClosed();
      } else {
        morph(0);
        wake(morph);
      }
    }
    function close(focus=false) {
      if(!expansion.target) return;
      expansion.target=0;
      panel.inert=true;
      trigger.setAttribute('aria-expanded','false');
      group.classList.remove('lg-showing');
      transition(0);
      if(focus) trigger.focus({preventScroll:true});
    }
    panel.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    finishClosed();
    function settleMenu(){
      breadth.value=expansion.value=expansion.target;
      breadth.velocity=expansion.velocity=0;
      if(expansion.target) morph(0); else finishClosed();
    }
    menuResets.push(settleMenu);
    dismissers.push(()=>{
      panel.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      group.classList.remove('lg-showing');
      expansion.target=0;
      finishClosed();
      shell.remove();
    });
    function layoutMenu(){
      const bounds=scene.getBoundingClientRect(), anchor=group.getBoundingClientRect();
      const below=Math.min(bounds.bottom,innerHeight)-anchor.top-5;
      const above=anchor.bottom-Math.max(0,bounds.top)-5;
      up=below<panel.scrollHeight && above>below;
      panel.classList.toggle('lg-above',up);
      panel.style.maxHeight=Math.max(48,up?above:below)+'px';
      width=panel.offsetWidth;
      height=panel.offsetHeight;
      center=Math.max(bounds.left+width/2+4,
        Math.min(anchor.left+anchor.width/2,bounds.right-width/2-4))-anchor.left;
      panel.style.left=center+'px';
    }
    listen(window,'resize',()=>{
      if(!panel.hidden){layoutMenu();morph(0)}
    });
    function open(last=false) {
      const enabled=choices();
      if(!enabled.length) return;
      panel.hidden=false;
      panel.inert=false;
      shell.hidden=false;
      surfaces.set(trigger,shell);
      group.classList.add('lg-expanded','lg-showing');
      trigger.setAttribute('aria-expanded','true');
      layoutMenu();
      transition(1);
      const current=enabled.find(i=>i.getAttribute('aria-checked')==='true');
      (last ? enabled.at(-1) : current || enabled[0]).focus({preventScroll:true});
    }
    listen(trigger,'click',()=>expansion.target?close():open());
    listen(group,'keydown',e=>{
      if(e.key==='Escape' && expansion.target){e.preventDefault();e.stopPropagation();close(true);return}
      const enabled=choices(), at=enabled.indexOf(e.target);
      if(!enabled.length) return;
      if(!expansion.target) {
        if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open(e.key==='ArrowUp')}
        return;
      }
      const keys={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:enabled.length-1};
      if(Object.hasOwn(keys,e.key)){
        e.preventDefault();
        enabled[(keys[e.key]+enabled.length)%enabled.length].focus();
      } else if(e.key.length===1 && !e.ctrlKey && !e.metaKey && e.key!==' ') {
        const ordered=enabled.slice(at+1).concat(enabled.slice(0,at+1));
        ordered.find(btn=>btn.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()))?.focus();
      }
    });
    listen(panel,'click',e=>{
      const item=e.target.closest('button');
      if(!item || item.disabled || !items.includes(item))return;
      if(dropdown) choose(item);
      close(true);
      group.dispatchEvent(new CustomEvent('lg-select',{bubbles:true, detail:{value:item.value,item}}));
    });
    listen(document,'pointerdown',e=>{if(!panel.hidden && !group.contains(e.target)) close()});
    listen(group,'focusout',e=>{if(!group.contains(e.relatedTarget) && !panel.hidden) close()});
  }

  const toasts = new Map();
  for(const toast of scene.querySelectorAll('.lg-toast')){
    let timer, origin;
    toast.setAttribute('role','status');
    function dismiss(){
      clearTimeout(timer);
      if(toast.contains(document.activeElement)) origin?.focus();
      toast.hidden=true;
    }
    function arm(){
      clearTimeout(timer);
      const delay=Number(toast.dataset.duration ?? 4000);
      if(delay>0 && !toast.matches(':hover,:focus-within')) timer=setTimeout(dismiss,delay);
    }
    function show(){
      if(!toast.contains(document.activeElement)) origin=document.activeElement;
      const time=toast.querySelector('time[data-toast-time]');
      if(time){
        const now=new Date();
        time.dateTime=now.toISOString();
        time.textContent=now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
      }
      toast.hidden=false;
      pop(toast,.95,600);
      arm();
    }
    listen(toast,'mouseenter',()=>clearTimeout(timer));
    listen(toast,'mouseleave',arm);
    listen(toast,'focusin',()=>clearTimeout(timer));
    listen(toast,'focusout',()=>queueMicrotask(()=>{if(!toast.hidden)arm()}));
    listen(toast,'keydown',e=>{if(e.key==='Escape')dismiss()});
    listen(toast,'click',e=>{if(e.target.closest('[data-dismiss]'))dismiss()});
    dismissers.push(dismiss);
    toasts.set(toast.id,show);
    if(!toast.hidden)show();
  }
  listen(scene,'click',event=>{
    const source=event.target.closest('[data-toast]');
    if(source)toasts.get(source.dataset.toast)?.();
  });

  let poseChanged = false;
  const active = new Set(), cleanups = [], lenses = [];
  let frame = 0, last = 0;
  function wake(tick) {
    if (motion.matches) return;
    active.add(tick);
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(step);
    }
  }
  function step(now) {
    const dt = clamp((now-last)/1000, .001, .05);
    last = now;
    poseChanged = false;
    for (const tick of active) if (!tick(dt)) active.delete(tick);
    if (poseChanged) renderer.flushPose();
    frame = active.size ? requestAnimationFrame(step) : 0;
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    active.clear();
    for (const reset of cleanups) reset();
    lifts.clear();
    menuResets.forEach(reset=>reset());
  }
  listen(window,'blur',stop);
  listen(motion,'change',stop);

  for (const button of scene.querySelectorAll('.lg-button,.lg-checkbox')) {
    const lift = spring(0), x = spring(0), y = spring(0);
    let press, hover = false, pressedAt = 0, settling;
    function tick(dt) {
      poseChanged = true;
      if (button.parentElement.classList.contains('lg-expanded')) { reset(); return false; }
      const settle = dt / durationScale;
      const follow = press ? dt : settle;
      const moving = [advance(lift,settle,28,.9),advance(x,follow,25,.55),advance(y,follow,25,.55)].some(Boolean);
      // Below zero is the hover rise, above zero the press.
      const height = lift.value;
      if (!moving && height === 0) { reset(); return false; }
      if (!button.offsetWidth || !button.offsetHeight) { reset(); return false; }
      // Pressing sinks the button in a touch; pulling still stretches it.
      const sx = 1 - .035*height + Math.abs(x.value)*.62/button.offsetWidth;
      const sy = 1 - .035*height + Math.abs(y.value)*.62/button.offsetHeight;
      button.style.setProperty('--lg-move',x.value+'px '+y.value+'px');
      button.style.setProperty('--lg-size',sx+' '+sy);
      button.style.setProperty('--lg-lift',height);
      return moving;
    }
    function reset() {
      press = null;
      hover = false;
      clearTimeout(settling);
      for (const s of [lift,x,y]) s.value = s.target = s.velocity = 0;
      lifts.delete(button);
      for (const key of ['--lg-move','--lg-size','--lg-lift']) button.style.removeProperty(key);
    }
    cleanups.push(reset);
    function target() {
      if (motion.matches) return;
      lift.target = press ? 1 : hover ? -.9 : 0;
      wake(tick);
    }
    listen(button,'pointerenter', e => {
      if (!button.disabled && e.pointerType === 'mouse') { hover = true; target(); }
    });
    listen(button,'pointerleave', () => { hover = false; target(); });
    listen(button,'pointerdown', e => {
      if (!e.isPrimary || e.button || button.disabled || motion.matches) return;
      press = e;
      pressedAt = performance.now();
      clearTimeout(settling);
      target();
    });
    listen(window,'pointermove', e => {
      if (!press || press.pointerId !== e.pointerId) return;
      const dx = e.clientX-press.clientX, dy = e.clientY-press.clientY;
      const resistance = 13/(60+Math.hypot(dx,dy));
      x.target = dx*resistance;
      y.target = dy*resistance;
      wake(tick);
    });
    function release(e) {
      if (!press || e.pointerId !== press.pointerId) return;
      press = null;
      x.target = y.target = 0;
      // A quick tap still finishes its swell before settling, as one motion.
      clearTimeout(settling);
      settling = setTimeout(target, Math.max(0, 90*durationScale-(performance.now()-pressedAt)));
    }
    listen(window,'pointerup',release);
    listen(window,'pointercancel',release);
    listen(button,'click',e => {
      if (e.detail !== 0 || motion.matches) return;
      lift.target = 1; wake(tick);
      clearTimeout(settling);
      settling = setTimeout(target, 90*durationScale);
    });
  }

  for (const el of [...lists,...sliders,...switches]) {
    const tabs = lists.includes(el), toggle = switches.includes(el);
    const lens = tabs ? createTabLens(el, scene, words) : createLens(el);
    lenses.push(lens);
    const selected = () => el.querySelector('[aria-selected=true]');
    const center = tab => tab.offsetLeft+tab.offsetWidth/2;
    const rtl = () => getComputedStyle(el).direction === 'rtl';
    function destination() {
      if (tabs) return selected() ? center(selected()) : 0;
      if (toggle) return el.checked !== rtl() ? el.clientWidth-17 : 17;
      const fraction = parseFloat(el.style.getPropertyValue('--lg-progress'))/100;
      return 25 + (el.clientWidth-50)*(rtl() ? 1-fraction : fraction);
    }
    const position = spring(destination()), open = spring(0), strain = spring(0);
    function nearestTab() {
      const distance = tab => Math.abs(center(tab)-position.target);
      return [...el.querySelectorAll(':scope > button:enabled')]
        .sort((a,b)=>distance(a)-distance(b))[0];
    }
    const tabWidth = tabs && spring(selected()?.offsetWidth || 60);
    let press, lastX, lastTime, speed, dragged, closeAt = 0;
    function tick(dt) {
      const waiting = !press && performance.now()<closeAt;
      if (!press || (!tabs && !toggle)) position.target = destination();
      open.target = press || waiting ? 1 : 0;
      // A press starts a glide. Only actual dragging needs finger-speed tracking.
      const glide = tabs && !dragged;
      const sliding = glide ? advance(position,dt/durationScale,9,.83)
        : advance(position,press ? dt : dt/durationScale,press ? 54 : 32,press ? .85 : .69);
      const changing = advance(open,dt/durationScale,glide ? 16 : 34,glide ? .81 : .68);
      // Shape has its own inertia. A reversal carries the existing stretch
      // through zero velocity instead of snapping back to a round lens.
      strain.target = (glide ? .12 : .26) * Math.tanh(Math.abs(position.velocity)/800);
      const deforming = advance(strain,press ? dt : dt/durationScale,45,.59);
      const stretch = clamp(strain.value,-.04,.28);
      const amount = clamp(open.value,0,1);
      // Follow the new label width without jumping on selection.
      if (tabs) tabWidth.target = (press ? nearestTab() : selected())?.offsetWidth || 60;
      const resizing = tabs && advance(tabWidth,dt/durationScale,glide ? 11 : 32,.82);
      const base = tabs ? tabWidth.value : toggle ? 26 : 50;
      const height = tabs ? el.clientHeight-8 : 26;
      const w = (base+(tabs ? 13 : toggle ? 17 : 40)*open.value)*(1+stretch);
      const h = (height+(tabs ? 14 : toggle ? 12 : 20)*open.value)/Math.pow(1+stretch,.8);
      if (tabs) poseChanged = true;
      // The lens never leaves its control: it stays inside the tab track and the
      // switch, and on a slider it keeps the handle's height.
      const fitH = Math.min(h, tabs ? el.clientHeight-4 : toggle ? el.clientHeight-2 : 26);
      const fitW = Math.min(w, el.clientWidth-4, tabs ? Infinity : toggle ? 38 : 68);
      if (tabs && !dragged) lens.draw(position.value,tabWidth.value+8*amount,el.clientHeight-8+4*amount,amount,true);
      else lens.draw(clamp(position.value, fitW/2+1, el.clientWidth-fitW/2-1),fitW,fitH,amount);
      return sliding || resizing || changing || deforming || waiting;
    }
    function reveal(ms) {
      if (motion.matches) return;
      closeAt = performance.now()+ms*durationScale;
      wake(tick);
    }
    function reset() {
      press = null;
      if (held.delete(el)) update(el);
      strain.value = strain.target = strain.velocity = 0;
      open.value = open.target = open.velocity = position.velocity = closeAt = 0;
      if (tabs) {
        tabWidth.value = tabWidth.target = selected()?.offsetWidth || 60;
        tabWidth.velocity = 0;
      }
      position.value = position.target = destination();
      lens.draw(0,0,0,0);
    }
    cleanups.push(reset);
    if (tabs) listen(el,'lg-change',() => {
      dragged = false;
      // Keep the previous position visible until the first spring frame.
      if (!motion.matches && !el.classList.contains('lg-open')) {
        open.value = .006;
        lens.draw(position.value,tabWidth.value,el.clientHeight-8,open.value,true);
      }
      reveal(450);
    });
    else listen(el,toggle ? 'change' : 'input',() => reveal(145));
    listen(el,'pointerdown',e => {
      if (e.button || !e.isPrimary || el.disabled || press || e.target.disabled) return;
      if (tabs && !e.target.closest('button')) return;
      if (!active.has(tick)) position.value = destination();
      press = e;
      speed = 0;
      dragged = false;
      lastTime = e.timeStamp;
      lastX = e.clientX;
      if (tabs) {
        const tab = e.target.closest('button');
        if (tab) position.target = center(tab);
      } else {
        if (!toggle) follow(el, e.clientX);
        position.target = destination();
      }
      reveal(160);
    });
    listen(window,'pointermove',e => {
      if (!press || press.pointerId !== e.pointerId) return;
      const dx = e.clientX-press.clientX;
      if (Math.abs(dx)>4) dragged = true;
      speed = (e.clientX-lastX)/Math.max(1,e.timeStamp-lastTime);
      lastX = e.clientX;
      lastTime = e.timeStamp;
      if (!tabs && !toggle) follow(el, e.clientX);
      if (dragged && (tabs || toggle)) {
        const edge = toggle ? 17 : 20;
        position.target = clamp(e.clientX-el.getBoundingClientRect().left,edge,el.clientWidth-edge);
      }
      wake(tick);
    });
    function release(e) {
      if (!press || e.pointerId !== press.pointerId) return;
      press = null;
      if (held.delete(el)) update(el);
      if (dragged && e.type === 'pointerup' && (tabs || toggle)) {
        // A drag commits once. Suppress the compatibility click from the same pointer.
        const block = event => {
          if (event.detail) { event.preventDefault(); event.stopImmediatePropagation(); }
        };
        el.addEventListener('click',block,true);
        setTimeout(()=>el.removeEventListener('click',block,true),0);
        if (tabs) {
          const nearest = nearestTab();
          nearest?.focus();
          nearest?.click();
        } else {
          const flick = e.timeStamp-lastTime<90 && Math.abs(speed)>.55;
          const checked = flick ? !el.checked : (position.target>el.clientWidth/2) !== rtl();
          if (checked !== el.checked) el.click();
        }
      }
      reveal(e.type === 'pointercancel' ? 0 : 95);
    }
    listen(window,'pointerup',release);
    listen(window,'pointercancel',release);
    const align = () => {
      if (press || active.has(tick)) wake(tick);
      else position.value = destination();
    };
    window.addEventListener('scroll',align,{capture:true,signal:events.signal});
    listen(window,'resize',align);
    if (toggle && el.form) listen(el.form,'reset',()=>queueMicrotask(align));

  }

  return {
    showToast(id) { toasts.get(id)?.(); },
    redraw: renderer.redraw,
    refresh() { sync(); lists.forEach(positionIndicator); renderer.refresh(); },
    destroy() {
      events.abort();
      animations.forEach(a=>a.cancel());
      dismissers.forEach(close=>close());
      stop();
      lenses.forEach(lens => lens.destroy());
      widths.disconnect();
      counters.forEach(output => {
        delete output.dataset.lgLast;
        output.textContent = output.value;
      });
      sizes.disconnect();
      renderer.destroy();
      indicators.forEach((indicator, list) => {
        indicator.remove();
        list.style.removeProperty('--lg-x');
        list.style.removeProperty('--lg-width');
      });
    }
  };
}
const api = Object.freeze({ mount, live });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.AtmospherUI = globalThis.LiquidGlassUI = api;
})(typeof module !== 'undefined' && module.exports ? require('./liquid-glass-dom.js') : globalThis.LiquidGlassDOM);
