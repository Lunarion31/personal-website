// Work cards: each is a small live drawing in the same white dust as God's hand, on a near-black
// card, with a rigid glass disc that follows the pointer over it (in place of a cursor label).
// Every card is a different form, stippled like an engraving (grains show where the form catches
// the light). The forms move slowly on their own; the pointer doesn't disturb them. Cards only run
// while on screen; with reduced motion they hold still.
//   data-dust="sphere" | "galaxy" | "captcha" | "torus"
(() => {
  const cards = [...document.querySelectorAll('[data-dust]')];
  if (!cards.length) return;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const TAU = Math.PI * 2;
  const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
  const L = (() => { const v = [-.55, -.6, .58], m = Math.hypot(...v); return v.map(x => x / m); })();  // light: upper left, toward us

  // Every grain's motion runs on the GPU: each grain's fixed data goes up once (a_d, a_e, a_size),
  // and each form's vertex shader works out where it is and how bright from the time. The CPU
  // only sets a few uniforms per frame.
  const VERT_HEAD = `#version 300 es
precision highp float;
in vec4 a_d; in vec4 a_e; in float a_size;
uniform vec2 u_res; uniform float u_dpr; uniform float u_t; uniform vec4 u_f;
out float v_alpha;
const vec3 L = vec3(${L.map(v => v.toFixed(5)).join(', ')});
void put(vec2 p, float a) {
  vec2 c = p / u_res * 2. - 1.;
  gl_Position = vec4(c.x, -c.y, 0., 1.);
  gl_PointSize = a > 0. ? a_size * u_dpr : 0.;
  v_alpha = a;
}
float ease3(float k) { k = clamp(k, 0., 1.); return 1. - pow(1. - k, 3.); }
`;
  const DUST_COLOR = 'vec3(.95, .94, .91)';
  const FRAG = `#version 300 es
precision mediump float;
in float v_alpha; out vec4 o;
void main() {
  float d = length(gl_PointCoord - .5);
  o = vec4(${DUST_COLOR}, smoothstep(.5, .2, d) * v_alpha);
}`;

  // The glass: a second pass over the rendered card. A rigid disc of glass (the shape is a rounded
  // box with fully rounded corners) with a flat face that gently magnifies and bevelled edges that bend the light, a faint colour
  // split along the bevel, a lit edge on the upper left, and a soft shadow beneath.
  const LENS_VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;
  const LENS_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;      // canvas px
uniform vec3 u_bg;       // card background beneath the transparent dust
uniform vec2 u_c;        // tile centre, canvas px, origin bottom-left
uniform vec2 u_half;     // half size, canvas px
uniform float u_rc;      // corner radius, canvas px
uniform float u_bw;      // bevel width, canvas px
uniform float u_a;       // 0–1, how present the tile is (it fades in and out)
uniform float u_glow;    // 0–1, how much the grains brighten across the card
out vec4 o;
vec4 samp(vec2 p) {
  vec4 dust = texture(u_tex, clamp(p / u_res, 0., 1.));
  if (u_glow <= 0.) return dust;
  // RGB already includes grain coverage from the point pass. Ease out the extra dimming from alpha.
  const vec3 tint = ${DUST_COLOR};
  float coverage = min(dust.r / tint.r, 1.);
  float alpha = mix(dust.a, coverage, u_glow);
  vec3 rgb = dust.rgb * mix(dust.a, 1., u_glow);
  return vec4(rgb / max(alpha, 1e-5), alpha);
}
vec3 onCard(vec4 dust) { return mix(u_bg, dust.rgb, dust.a); }
vec4 blendGlass(vec4 dust, vec3 glass, float amount) {
  float alpha = mix(dust.a, 1., amount);
  vec3 rgb = mix(dust.rgb * dust.a, glass, amount);
  return vec4(rgb / max(alpha, 1e-5), alpha);
}
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  vec2 p = gl_FragCoord.xy;
  vec4 base = samp(p);
  if (u_a <= 0.) { o = base; return; }
  vec2 d = p - u_c;
  float sd = box(d, u_half, u_rc);
  float shadowW = u_bw * 2.2;
  if (sd > shadowW) { o = base; return; }
  if (sd > 0.) {                                                  // shadow beneath the tile
    float sh = smoothstep(shadowW, 0., sd) * .45 * u_a;
    o = blendGlass(base, vec3(0.), sh); return;
  }
  // Outward normal of the edge, from the shape's gradient.
  vec2 e = vec2(1., 0.);
  vec2 n = normalize(vec2(box(d + e.xy, u_half, u_rc) - box(d - e.xy, u_half, u_rc), box(d + e.yx, u_half, u_rc) - box(d - e.yx, u_half, u_rc)) + 1e-5);
  float t = 1. - clamp(-sd / u_bw, 0., 1.);                       // 0 on the flat face, 1 at the edge
  float bend = t * t * u_bw * 1.1;                                // the bevel pulls the image inward
  const float ZOOM = 1.22;
  vec2 q = u_c + d / ZOOM;
  vec3 col = vec3(onCard(samp(q - n * bend * 1.06)).r, onCard(samp(q - n * bend)).g, onCard(samp(q - n * bend * .94)).b);
  col = mix(col, vec3(1.), .05);                                  // a breath of glass
  col *= 1. - t * t * .25;                                        // the bevel catches less light...
  col += t * t * (.08 + .9 * pow(max(0., dot(n, normalize(vec2(-.65, .76)))), 2.));   // ...except facing the light
  col += t * t * .18 * pow(max(0., dot(n, normalize(vec2(.65, -.76)))), 3.);
  float edge = smoothstep(0., -1.2, sd);                          // a crisp outline
  o = blendGlass(base, col, edge * u_a);
}`;

  /* ---------- The forms. Each returns { n, data, main, f(t, W, H) } ---------- */
  // data: 8 floats per grain (a_d, a_e). main: the vertex shader body. f: the u_f uniform, if any.

  // A sphere turning on a tilted axis. Grains are spread evenly over the surface; each has its
  // own threshold, so it shows only where the light is strong enough: a stipple that moves.
  function sphere(n) {
    const stars = Math.round(n * .04), data = new Float32Array((n + stars) * 8);
    for (let i = 0; i < n; i++) {
      const z = rnd(-1, 1), a = rnd(0, TAU), r = Math.sqrt(1 - z * z);
      data.set([r * Math.cos(a), z, r * Math.sin(a), Math.pow(Math.random(), .75)], i * 8);
    }
    for (let k = 0; k < stars; k++) {   // a few faint motes around it
      data.set([(k * 9301 + 49297) % 233280 / 233280, (k * 7919 + 104729) % 233280 / 233280, k, -1], (n + k) * 8);
    }
    return {
      n: n + stars, data,
      main: `void main() {
  float W = u_res.x, H = u_res.y;
  if (a_d.w < 0.) { put(vec2(a_d.x * W, a_d.y * H), .12 + .12 * sin(u_t * 1.3 + a_d.z)); return; }
  float R = min(W, H) * .38;
  float a = u_t * .18, ca = cos(a), sa = sin(a), cb = cos(.38), sb = sin(.38);
  float x1 = a_d.x * ca + a_d.z * sa, z1 = -a_d.x * sa + a_d.z * ca;
  float y2 = a_d.y * cb - z1 * sb, z2 = a_d.y * sb + z1 * cb;
  vec2 p = vec2(W * .5 + x1 * R, H * .5 - y2 * R);
  if (z2 < 0.) { put(p, 0.); return; }
  float lum = max(0., x1 * L.x + y2 * -L.y + z2 * L.z);   // L is in screen space (y down)
  float rim = pow(1. - z2, 3.) * .35;
  put(p, lum + rim > a_d.w ? .55 + .45 * min(1., lum + rim) : 0.);
}`,
    };
  }

  // A spiral galaxy: three arms and a bright core; inner stars orbit faster than outer ones.
  function galaxy(n) {
    const data = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      let r, th;
      if (Math.random() < .28) {            // core bulge
        r = Math.abs(gauss()) * .16; th = rnd(0, TAU);
      } else {
        const rr = Math.pow(Math.random(), .75), arm = (Math.random() * 3) | 0;
        r = rr;
        th = arm * TAU / 3 + 3.4 * Math.log(1 + rr * 5) + gauss() * (.12 + .28 * (1 - rr));
      }
      const al = Math.min(1, (.45 + .55 * Math.pow(1 - Math.min(1, r), .6)) * rnd(.65, 1));
      data.set([r, th, .55 / (.25 + r), al, rnd(0, TAU)], i * 8);
    }
    return {
      n, data,
      main: `void main() {
  float R = min(u_res.x, u_res.y) * .46;
  float a = a_d.y + a_d.z * u_t * .12;
  put(vec2(u_res.x * .5 + cos(a) * a_d.x * R, u_res.y * .5 + sin(a) * a_d.x * R * .86), a_d.w * (.85 + .15 * sin(u_t * 2. + a_e.x)));
}`,
    };
  }

  // A "human check" panel drawn in dust. Every eight seconds a scan line passes over it, the
  // checkbox ticks itself (the tick's grains fly in from around the card), holds, then blows away.
  // The panel is sampled once from an offscreen canvas; the tick is sampled along its two strokes.
  function captcha(budget) {
    const width = 360, height = 150;
    const mask = document.createElement('canvas');
    mask.width = width; mask.height = height;
    const ctx = mask.getContext('2d');
    const mono = "'Geist Mono', ui-monospace, monospace";
    ctx.strokeStyle = ctx.fillStyle = '#fff';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    ctx.globalAlpha = .55; ctx.lineWidth = 1.2;              // frame and dividers
    ctx.strokeRect(8.5, 8.5, 343, 133);
    ctx.beginPath(); ctx.moveTo(8, 42.5); ctx.lineTo(352, 42.5); ctx.moveTo(286.5, 56); ctx.lineTo(286.5, 128); ctx.stroke();

    ctx.globalAlpha = .7; ctx.font = `500 11px ${mono}`; ctx.textBaseline = 'middle';
    ctx.fillText('HUMAN CHECK', 24, 26);
    ctx.textAlign = 'right'; ctx.fillText('01 / 01', 336, 26); ctx.textAlign = 'left';

    ctx.globalAlpha = 1; ctx.lineWidth = 2.4;                 // checkbox and label
    ctx.strokeRect(25, 77, 30, 30);
    ctx.font = `500 21px ${mono}`;
    ctx.fillText('I’m not a robot', 70, 93);

    ctx.globalAlpha = .85; ctx.lineWidth = 1.4;               // a fingerprint in place of a logo
    for (let r = 3, k = 0; r <= 17; r += 2.8, k++) { const g = .5 + (k % 3) * .35, s0 = 1.2 + k * .9; ctx.beginPath(); ctx.ellipse(319, 84, r * .8, r, .18, s0 + g, s0 + TAU - g); ctx.stroke(); }
    ctx.globalAlpha = .75; ctx.font = `500 9px ${mono}`; ctx.textAlign = 'center';
    ctx.fillText('Privacy', 319, 113); ctx.fillText('Terms', 319, 124); ctx.textAlign = 'left';

    const pixels = ctx.getImageData(0, 0, width, height).data;
    const ink = [];
    for (let i = 0; i < width * height; i++) if (pixels[i * 4 + 3] > 40) ink.push(i);

    const nPanel = Math.round(budget * .7), nTick = Math.round(budget * .06), n = nPanel + nTick;
    const data = new Float32Array(n * 8);
    for (let i = 0; i < nPanel; i++) {
      const p = ink[(Math.random() * ink.length) | 0];
      data.set([p % width + rnd(-.35, .35), Math.floor(p / width) + rnd(-.35, .35), Math.min(1, pixels[p * 4 + 3] / 255 * rnd(.7, 1.05)), 0], i * 8);
    }
    // The tick: two strokes inside the box, a few px thick.
    const tick = [[30, 92], [38, 101], [53, 80]];
    const len0 = Math.hypot(8, 9), len1 = Math.hypot(15, 21);
    for (let i = nPanel; i < n; i++) {
      let u = Math.random() * (len0 + len1), a, b;
      if (u < len0) { a = tick[0]; b = tick[1]; u /= len0; } else { a = tick[1]; b = tick[2]; u = (u - len0) / len1; }
      // Where it comes from: somewhere around the card, and a stagger along the stroke.
      const ang = rnd(0, TAU), far = rnd(.5, 1.1);
      data.set([a[0] + (b[0] - a[0]) * u + gauss() * .9, a[1] + (b[1] - a[1]) * u + gauss() * .9, rnd(.75, 1), 1,
        .5 + Math.cos(ang) * far, .5 + Math.sin(ang) * far * .8, (u < 1 && a === tick[0] ? u * .4 : .4 + u * .6) * .35 + rnd(0, .1), 0], i * 8);
    }
    const CYCLE = 8;

    return {
      n, data,
      // u_f: scale, left, top, and where we are in the cycle (s).
      f(t, W, H) {
        const scale = Math.min(W * .84 / width, H * .62 / height);
        return [scale, (W - width * scale) * .5, (H - height * scale) * .5, reduced ? 3 : t % CYCLE];
      },
      main: `void main() {
  float scale = u_f.x, c = u_f.w;
  vec2 target = vec2(u_f.y, u_f.z) + a_d.xy * scale;
  if (a_d.w < .5) {
    float scan = (c / 1.8) * (${width}. + 80.) - 40.;            // passes in the first 1.8s
    float lit = c < 1.8 ? max(0., 1. - abs(a_d.x - scan) / 24.) : 0.;
    float checked = ease3((c - 2.4) / .25);                      // the box answers when the tick lands
    bool inBox = a_d.x > 21. && a_d.x < 59. && a_d.y > 73. && a_d.y < 111.;
    put(target, a_d.z * (.78 + lit * .5 + (inBox ? checked * .25 : 0.)));
    return;
  }
  float dl = a_e.z;
  float k = ease3((c - 1.7 - dl) / .7);                          // fly in
  float o = ease3((c - 6.6 - dl * .5) / 1.);                     // blow away, up and to the right
  vec2 from = a_e.xy * u_res;
  vec2 p = from + (target - from) * k + vec2(o * (40. + dl * 160.), -o * (30. + dl * 90.)) * scale * .5;
  put(p, a_d.z * (k > 0. ? (.25 + .75 * k) * (1. - o) : 0.));
}`,
    };
  }

  // A torus tumbling slowly, stippled by the light like the sphere.
  function torus(n) {
    const Rr = 1, rr = .42, data = new Float32Array(n * 8);
    for (let made = 0; made < n;) {
      const uu = rnd(0, TAU), vv = rnd(0, TAU);
      if (Math.random() > (Rr + rr * Math.cos(vv)) / (Rr + rr)) continue;   // even density over the surface
      data.set([uu, vv, Math.pow(Math.random(), .75)], made * 8); made++;
    }
    return {
      n, data,
      main: `void main() {
  float S = min(u_res.x, u_res.y) * .33;
  float ax = 1.05 + .25 * sin(u_t * .21), az = u_t * .16;
  float cx1 = cos(ax), sx1 = sin(ax), cz = cos(az), sz = sin(az);
  float cu = cos(a_d.x), su = sin(a_d.x), cv = cos(a_d.y), sv = sin(a_d.y);
  float x = (1. + .42 * cv) * cu, y = (1. + .42 * cv) * su, z = .42 * sv;
  float nx = cv * cu, ny = cv * su, nz = sv;
  // spin about z, then tip about x
  float x1 = x * cz - y * sz, y1 = x * sz + y * cz;
  float n1 = nx * cz - ny * sz, m1 = nx * sz + ny * cz;
  float y2 = y1 * cx1 - z * sx1, z2 = y1 * sx1 + z * cx1;
  float ny2 = m1 * cx1 - nz * sx1, nz2 = m1 * sx1 + nz * cx1;
  float p = 3.2 / (3.2 - z2);                                    // a little perspective
  vec2 at = vec2(u_res.x * .5 + x1 * S * p, u_res.y * .52 - y2 * S * p);
  if (nz2 < -.05) { put(at, 0.); return; }
  float lum = max(0., n1 * L.x + ny2 * -L.y + nz2 * L.z);
  float rim = pow(1. - max(0., nz2), 3.) * .3;
  put(at, lum + rim > a_d.z ? .45 + .55 * min(1., lum + rim) : 0.);
}`,
    };
  }

  const FORMS = { sphere, galaxy, captcha, torus };

  /* ---------- One card ---------- */
  function mount(host) {
    const make = FORMS[host.dataset.dust];
    if (!make) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'dustcard';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, alpha: true });
    if (!gl) return;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const area = Math.max(1, host.clientWidth * host.clientHeight);
    const form = make(Math.round(Math.min(30000, Math.max(9000, area / 13))));
    const N = form.n;
    const prog = gl.createProgram();
    try {
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT_HEAD + form.main)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (err) { console.warn('Dust card off:', err); return; }
    gl.useProgram(prog);
    const uRes = gl.getUniformLocation(prog, 'u_res'), uDpr = gl.getUniformLocation(prog, 'u_dpr');
    const uT = gl.getUniformLocation(prog, 'u_t'), uF = gl.getUniformLocation(prog, 'u_f');
    const vaoPts = gl.createVertexArray(); gl.bindVertexArray(vaoPts);
    host.prepend(canvas);

    host.dataset.grains = String(N);   // the drafting notes quote it
    // Per grain: a_d and a_e (the form's data) and a size, interleaved, uploaded once.
    const attr = new Float32Array(N * 9);
    for (let i = 0; i < N; i++) {
      attr.set(form.data.subarray(i * 8, i * 8 + 8), i * 9);
      attr[i * 9 + 8] = rnd(1.4, 2.5);
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, attr, gl.STATIC_DRAW);
    const A = n => gl.getAttribLocation(prog, n);
    const bind = (name, n, at) => { const l = A(name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, at); };
    bind('a_d', 4, 0); bind('a_e', 4, 16); bind('a_size', 1, 32);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // Lens pass: its own program, a full-screen triangle, and a framebuffer the card renders into.
    const lp = gl.createProgram();
    gl.attachShader(lp, sh(gl.VERTEX_SHADER, LENS_VERT)); gl.attachShader(lp, sh(gl.FRAGMENT_SHADER, LENS_FRAG));
    gl.linkProgram(lp);
    const LU = Object.fromEntries(['tex', 'res', 'bg', 'c', 'half', 'rc', 'bw', 'a', 'glow'].map(k => [k, gl.getUniformLocation(lp, 'u_' + k)]));
    const vaoLens = gl.createVertexArray(); gl.bindVertexArray(vaoLens);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(gl.getAttribLocation(lp, 'a')); gl.vertexAttribPointer(gl.getAttribLocation(lp, 'a'), 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(vaoPts);
    const fbo = gl.createFramebuffer(), tex = gl.createTexture();
    let fw = 0, fh = 0;
    const sizeFbo = (w, h) => {
      if (w === fw && h === fh) return;
      fw = w; fh = h;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    // Sample the card background through the glass, leaving the dust outside it transparent.
    const cardBg = () => { const m = getComputedStyle(host).backgroundColor.match(/\d+/g) || [13, 12, 10]; return m.slice(0, 3).map(v => v / 255); };

    // The glass tile follows the pointer over the drawing.
    const label = document.createElement('span');
    label.className = 'lens-label'; label.textContent = 'Open'; label.setAttribute('aria-hidden', 'true');
    host.append(label);
    let over = false, lx = 0, ly = 0, lr = 0, tx = 0, ty = 0, glow = 0;
    host.addEventListener('pointerenter', e => { const r = canvas.getBoundingClientRect(); tx = lx = e.clientX - r.left; ty = ly = e.clientY - r.top; over = true; kick(); });
    host.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); tx = e.clientX - r.left; ty = e.clientY - r.top; over = true; kick(); }, { passive: true });
    host.addEventListener('pointerleave', () => { over = false; kick(); });

    let visible = false, raf = 0, last = 0;
    const t0 = performance.now() - rnd(0, 20000);
    const frameReady = window.makeFrameGate();
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }, { rootMargin: '80px' }).observe(host);
    addEventListener('resize', kick, { passive: true });
    function kick() { if (visible && !raf) raf = requestAnimationFrame(tick); }

    function tick(now) {
      raf = 0;
      if (!visible) { last = 0; return; }
      // The forms move slowly, so without the lens they run at half rate.
      const idle = !over && lr < .01 && glow < .001;
      if (!frameReady(now, idle ? 30 : 60)) { raf = requestAnimationFrame(tick); return; }
      const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const W = host.clientWidth, H = host.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      const t = reduced ? 6 : (now - t0) / 1000;

      // The tile: tracks the pointer closely (it's held, not floating) and pops in and out.
      lr += ((over ? 1 : 0) - lr) * (1 - Math.exp(-(over ? 18 : 22) * dt));
      glow += ((over ? 1 : 0) - glow) * (1 - Math.exp(-(over ? 8 : 6) * dt));
      const follow = reduced ? 1 : 1 - Math.exp(-40 * dt);
      lx += (tx - lx) * follow; ly += (ty - ly) * follow;
      const lens = lr > .01;
      const composite = lens || glow > .001;
      const pop = .88 + .12 * lr;                                   // a small, crisp scale-in
      const hw = 42 * pop, hh = 42 * pop;   // a disc: equal halves, fully rounded corners
      label.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      label.style.opacity = lens ? String(lr) : '0';

      if (composite) {
        sizeFbo(canvas.width, canvas.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      }
      gl.clearColor(0, 0, 0, 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog); gl.bindVertexArray(vaoPts);
      gl.enable(gl.BLEND);
      gl.uniform2f(uRes, W, H); gl.uniform1f(uDpr, dpr); gl.uniform1f(uT, t);
      if (form.f && uF) gl.uniform4fv(uF, form.f(t, W, H));
      gl.drawArrays(gl.POINTS, 0, N);

      if (composite) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.BLEND);
        gl.useProgram(lp); gl.bindVertexArray(vaoLens);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(LU.tex, 0);
        gl.uniform2f(LU.res, canvas.width, canvas.height);
        gl.uniform3fv(LU.bg, cardBg());
        gl.uniform2f(LU.c, lx * dpr, (H - ly) * dpr);
        gl.uniform2f(LU.half, hw * dpr, hh * dpr);
        gl.uniform1f(LU.rc, hw * dpr);
        gl.uniform1f(LU.bw, 9 * dpr);
        gl.uniform1f(LU.a, lens ? Math.min(1, lr * 1.15) : 0);
        gl.uniform1f(LU.glow, glow);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(vaoPts);
      }
      if (!reduced || over || composite) raf = requestAnimationFrame(tick);
    }
  }

  cards.forEach(mount);
})();
