// The hero's two hands, after Michelangelo's The Creation of Adam.
// Adam's hand is an engraving. God's hand is the same kind of engraving turned into a cloud of
// particles that keeps crumbling: grains break off (mostly from the arm), drift away like dust
// and quietly re-form. A fan from the bottom-left lifts flakes up and right. Hover near the gap and the crumbling stops, the dust gathers back into
// a whole hand. It reaches during the entrance, then stays anchored on the open page.
(() => {
  const stage = document.getElementById('hands');
  const hero = stage?.closest('.hero');
  const img = document.getElementById('god-src');
  if (!stage || !hero || !img) return;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const root = document.documentElement;

  // God's engraving in stage fractions (fresco units: the stage is x 700–1900, y 560–860).
  const BOX = { left: .54473, top: .20805, width: .37784, height: .65387 };
  const INTRO_REACH = 22 / 1200;
  const GAP = { x: (1342 - 700) / 1200, y: (728 - 560) / 300 };       // between the fingertips

  const canvas = document.createElement('canvas');
  canvas.className = 'dust';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, alpha: true });
  if (!gl) { stage.classList.add('no-dust'); return; }

  const VERT = `#version 300 es
in vec2 a_pos; in float a_alpha; in float a_size;
uniform vec2 u_res; uniform float u_dpr;
out float v_alpha;
void main() {
  vec2 c = a_pos / u_res * 2. - 1.;
  gl_Position = vec4(c.x, -c.y, 0., 1.);
  gl_PointSize = a_size * u_dpr;
  v_alpha = a_alpha;
}`;
  const FRAG = `#version 300 es
precision mediump float;
in float v_alpha; uniform vec3 u_color; out vec4 o;
void main() {
  float d = length(gl_PointCoord - .5);
  float opacity = 1.0 - smoothstep(0.15, 0.5, d);
  o = vec4(u_color, opacity * v_alpha);
}`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = gl.createProgram();
  try {
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) { console.warn('Dust off:', err); stage.classList.add('no-dust'); return; }
  gl.useProgram(prog);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { res: U('u_res'), dpr: U('u_dpr'), color: U('u_color') };

  // Per grain: home (0–1 inside the engraving), offset from home (px), velocity, brightness,
  // size, lifetime and age. state: 0 = part of the hand, 1 = crumbling away, 2 = re-forming.
  // state 3 = obliterated by the blast, waiting until its scheduled return time (ret).
  const CURSOR_GRAIN = 4;
  let N = 0, home, pos, vel, bright, size, life, age, state, attr, buf, ret, slow, phases;

  function sample() {
    const w = img.naturalWidth, h = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    const a = x.getImageData(0, 0, w, h).data;
    const small = matchMedia('(max-width: 820px)').matches;
    const want = small ? 16000 : 38000;
    home = new Float32Array(want * 2); bright = new Float32Array(want); size = new Float32Array(want);
    let n = 0, tries = 0;
    while (n < want && tries < want * 60) {
      tries++;
      const px = Math.random() * w, py = Math.random() * h;
      const al = a[((py | 0) * w + (px | 0)) * 4 + 3] / 255;   // the engraving's detail lives in its alpha
      if (Math.random() > al) continue;
      home[n * 2] = px / w; home[n * 2 + 1] = py / h;
      bright[n] = .5 + .5 * al;
      size[n] = (1.1 + Math.random() * 1.2) * (small ? 1.1 : 1);
      n++;
    }
    N = n;
    pos = new Float32Array(N * 2); vel = new Float32Array(N * 2);
    life = new Float32Array(N); age = new Float32Array(N); state = new Uint8Array(N);
    ret = new Float32Array(N); slow = new Uint8Array(N);
    attr = new Float32Array(N * 4);
    // Unchanging phases of the fan's traveling patches and the two shimmer axes.
    phases = new Float32Array(N * 6);
    // Start scattered, so the hand gathers itself on load.
    for (let i = 0; i < N; i++) {
      const patch = home[i * 2] * 16 + home[i * 2 + 1] * 9;
      const phase = i * 6;
      phases[phase] = Math.sin(patch);
      phases[phase + 1] = Math.cos(patch);
      phases[phase + 2] = Math.sin(i);
      phases[phase + 3] = Math.cos(i);
      phases[phase + 4] = Math.sin(i * 1.7);
      phases[phase + 5] = Math.cos(i * 1.7);
      state[i] = reduced ? 0 : 2; age[i] = 0; life[i] = .6 + Math.random() * 1.4;
      if (!reduced) {
        // The opening shot: the hand assembles out of loose dust, the arm first and the fingertip last.
        const a = Math.random() * Math.PI * 2, r = 260 + Math.random() * 700;
        pos[i * 2] = Math.cos(a) * r + 240; pos[i * 2 + 1] = Math.sin(a) * r * .7;
        age[i] = -(.25 + (1 - home[i * 2]) * 1.1 + Math.random() * .5);
        life[i] = 1 + Math.random() * .6;
      }
    }
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, attr.byteLength, gl.DYNAMIC_DRAW);
    const L = n => gl.getAttribLocation(prog, n);
    gl.enableVertexAttribArray(L('a_pos')); gl.vertexAttribPointer(L('a_pos'), 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(L('a_alpha')); gl.vertexAttribPointer(L('a_alpha'), 1, gl.FLOAT, false, 16, 8);
    gl.enableVertexAttribArray(L('a_size')); gl.vertexAttribPointer(L('a_size'), 1, gl.FLOAT, false, 16, 12);
    hero.append(canvas);
    stage.classList.add('has-dust');
    raf = requestAnimationFrame(tick);
  }

  /* ---------- Pointer: reach when near the gap; blow grains away as it passes ---------- */
  let pointerX = -1e4, pointerY = -1e4, pvx = 0, pvy = 0, lastMove = 0;
  let reachTarget = 0, reach = 0, touched = false, holdReach = false;
  const gapPx = () => {
    const s = stage.getBoundingClientRect();
    return [s.left + GAP.x * s.width, s.top + GAP.y * s.height, s.width];
  };
  // On the landing nothing responds until the star is lit. Then an invisible zone around it marks
  // the visitor as hooked: the hand leans in, and a click triggers the touch sequence.
  const landing = () => root.classList.contains('pre');
  const lit = () => root.classList.contains('spark-on');
  const hooked = () => root.classList.contains('hooked');
  hero.addEventListener('pointermove', e => {
    if (landing() && !lit()) { pointerX = pointerY = -1e4; pvx = pvy = 0; return; }
    const now = performance.now();
    // Measure pointer speed in viewport coordinates, where scrolling can't
    // masquerade as motion. Project into the hero only when drawing the dust.
    if (pointerX > -1e3 && now - lastMove < 80) {
      const dx = e.clientX - pointerX, dy = e.clientY - pointerY;
      const k = 500 / Math.max(8, now - lastMove);
      const carry = dx * pvx + dy * pvy > 0 ? .5 : 0;
      pvx = pvx * carry + dx * k;
      pvy = pvy * carry + dy * k;
    } else {
      pvx = pvy = 0;
    }
    pointerX = e.clientX; pointerY = e.clientY; lastMove = now;
    if (landing()) {
      const [gx, gy, sw] = gapPx();
      const d = Math.hypot(pointerX - gx, pointerY - gy);
      const inZone = d < Math.max(100, sw * .07);   // the hook radius
      if (inZone && !hooked()) { root.classList.add('hooked'); dispatchEvent(new CustomEvent('hooked')); }
      if (!holdReach) reachTarget = inZone ? .55 : 0;  // gather the dust without triggering the touch
    } else if (!holdReach) {
      reachTarget = 0;
    }
  }, { passive: true });
  hero.addEventListener('pointerleave', () => {
    pointerX = pointerY = -1e4;
    pvx = pvy = 0;
    if (!holdReach) reachTarget = 0;
  });
  // The creation sequence can ask for the reach (keyboard), and for the blast.
  addEventListener('hands-reach', () => { holdReach = true; reachTarget = 1; });
  addEventListener('hands-release', () => { holdReach = false; reachTarget = 0; });
  // The charge: the dust hand strains toward the star and starts to tremble.
  let chargeAt = -1;
  addEventListener('creation-charge', () => { chargeAt = performance.now() / 1000; });
  // Where each visible grain is right now (viewport px), so the blast can carry it into the site.
  let drawnLast = 0, heroX = 0, heroY = 0;
  window.handDust = () => ({ pts: attr ? attr.slice(0, drawnLast * 4) : new Float32Array(0), dx: heroX, dy: heroY });
  let blast = false, blastAt = 0, lastBlastFrame = 0;
  addEventListener('creation-boom', () => {
    blastAt = lastBlastFrame = performance.now() / 1000;
    blast = true;
  });


  /* ---------- Simulation ---------- */
  const frameReady = window.makeFrameGate();
  let raf = 0, last = 0, visible = true, hadGrains = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf && N) raf = requestAnimationFrame(tick); }).observe(hero);

  function tick(now) {
    raf = 0;
    if (!visible) { last = 0; return; }
    // Idle (no pointer for a moment, nothing reaching, not the landing): half rate. The dust
    // only drifts then, and this halves its cost.
    const idle = !landing() && !root.classList.contains('forming') && !root.classList.contains('boom') && reach < .01 && now - lastMove > 1500;
    if (!frameReady(now, idle ? 30 : 60)) { raf = requestAnimationFrame(tick); return; }
    const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
    const t = now / 1000;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = hero.clientWidth, H = hero.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }

    const s = stage.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    const mx = pointerX - hr.left, my = pointerY - hr.top;
    reach += (reachTarget - reach) * (reachTarget ? .05 : .03);
    const entering = landing() || root.classList.contains('forming') || root.classList.contains('boom');
    const shift = entering ? -reach * INTRO_REACH * s.width : 0;
    const bx = s.left - hr.left + BOX.left * s.width + shift, by = s.top - hr.top + BOX.top * s.height;
    const bw = BOX.width * s.width, bh = BOX.height * s.height;
    const decay = reduced ? 0 : entering ? 1 - reach : 1;
    const unit = s.width / 1200;                                 // CSS px per fresco unit
    // A stationary fan below the left edge aims through the underside of the hand.
    const fanX=-W*.04, fanY=H*1.05;
    const aimX=bx+bw*.42-fanX, aimY=by+bh*.58-fanY;
    const aimLength=Math.hypot(aimX,aimY);
    const windX=aimX/aimLength, windY=aimY/aimLength;
    const fanPulse=.85+.22*Math.sin(t*1.3)+.14*Math.sin(t*2.7);
    const airDrag = Math.exp(-2.4 * dt);
    const airflow = 1 - airDrag;
    const blastStep = Math.max(0, t - lastBlastFrame);
    const blastAge = Math.max(0, t - blastAt);
    const blastDrag = Math.exp(-.9 * blastStep);
    const blastTravel = (1 - blastDrag) / .9;
    const rebuildStep = .972 ** (60 * blastStep);
    const airSpeed = (80 + 45 * fanPulse) * unit;
    const gatherIn = landing() && !lit();
    const pullIn = 1 - Math.exp(-2.8 * dt), swirl = 1.1 * dt;
    const charge = chargeAt >= 0 && landing() ? Math.min(1, (t - chargeAt) / 1.15) : 0;
    const gpx = s.left - hr.left + GAP.x * s.width, gpy = s.top - hr.top + GAP.y * s.height;


    // The touch: a few sparks fly from the fingertip.
    // On the landing, a touch only counts once the spark is lit.
    const armed = landing() && lit();
    if (reach > .93 && !touched && armed) {
      touched = true;
      dispatchEvent(new CustomEvent('hands-touch'));
      for (let k = 0; k < 160; k++) {
        const i = (Math.random() * N) | 0;
        if (home[i * 2] > .08) continue;
        state[i] = 1; age[i] = 0; life[i] = .5 + Math.random() * .7;
        const a = Math.random() * Math.PI * 2;
        vel[i * 2] = Math.cos(a) * 40 * unit - 30 * unit; vel[i * 2 + 1] = Math.sin(a) * 40 * unit;
      }
    }
    if (reach < .5) touched = false;

    // The blast obliterates the hand: every grain is thrown outward and burns out. Once the site
    // has formed it rebuilds slowly, grain by grain, from the fingertip that touched Adam down the arm.
    if (blast) {
      blast = false;
      const ox = bx, oy = by + .45 * bh;
      for (let i = 0; i < N; i++) {
        const hx = home[i * 2];
        const gx = bx + hx * bw - ox, gy = by + home[i * 2 + 1] * bh - oy;
        const d = Math.hypot(gx, gy) || 1, sp = (900 + Math.random() * 1800) * unit;
        state[i] = 1; slow[i] = 0; age[i] = 0; life[i] = .45 + Math.random() * .8;
        vel[i * 2] = gx / d * sp + (Math.random() - .5) * 300 * unit; vel[i * 2 + 1] = gy / d * sp + (Math.random() - .5) * 300 * unit;
        ret[i] = blastAt + 2.8 + hx * 6 + Math.random() * 2.4;
      }
    }
    // Is the pointer moving fast enough to blow grains loose?
    pvx *= .9; pvy *= .9;
    const gust = Math.hypot(pvx, pvy), blowing = !reduced && gust > 120 && reach < .8 && (!landing() || hooked());
    const patchSin = Math.sin(t * 2.2), patchCos = Math.cos(t * 2.2);
    const shimmerXSin = Math.sin(t * 1.7), shimmerXCos = Math.cos(t * 1.7);
    const shimmerYSin = Math.sin(t * 1.3), shimmerYCos = Math.cos(t * 1.3);

    let drawn = 0;
    for (let i = 0; i < N; i++) {
      if (state[i] === 1 && ret[i] && blastAge >= life[i]) state[i] = 3;
      if (state[i] === 3 && t < ret[i]) continue;
      const hx = home[i * 2], hy = home[i * 2 + 1];
      const ix = i * 2, iy = ix + 1;
      if (state[i] === 3) {
        state[i] = 2; slow[i] = 1; age[i] = 0; life[i] = 2.2 + Math.random() * 1.6;
        const a = Math.random() * Math.PI * 2, r = (60 + Math.random() * 220) * unit * 3;
        pos[ix] = Math.cos(a) * r + 60 * unit; pos[iy] = Math.sin(a) * r * .6;
      }
      if (state[i] === 0) {
        // Lower-facing grains peel into a broad cone of air, in traveling patches.
        const rx=bx+hx*bw-fanX, ry=by+hy*bh-fanY;
        const along=rx*windX+ry*windY;
        const across=Math.abs(rx*windY-ry*windX);
        const exposure=Math.max(0,1-across/Math.max(1,along*.48));
        const phase = i * 6;
        const patch=.7+.3*(phases[phase]*patchCos-phases[phase+1]*patchSin);
        const rate=decay*exposure*fanPulse*patch*(.12+.45*hy*hy+.12*hx);
        if (Math.random() < rate * dt) {
          state[i] = 1; age[i] = 0; life[i] = 1.6 + Math.random() * 2.6;
          const lift=(35+Math.random()*45)*unit;
          vel[ix]=windX*lift+(Math.random()-.5)*14*unit;
          vel[iy]=windY*lift+(Math.random()-.5)*14*unit;
        } else if (!reduced) {
          // A slight shimmer, and a spring back home.
          const sx = shimmerXSin * phases[phase + 3] + shimmerXCos * phases[phase + 2];
          const sy = shimmerYCos * phases[phase + 5] - shimmerYSin * phases[phase + 4];
          let gx = sx * .12, gy = sy * .12;
          if (charge) {
            // Strain toward the touch, strongest at the fingertip, and tremble harder as it builds.
            const pull = charge * charge * .12 * (1 - hx) ** 2, shake = charge * charge * 2.6;
            gx += (gpx - bx - hx * bw) * pull + (Math.random() - .5) * shake;
            gy += (gpy - by - hy * bh) * pull + (Math.random() - .5) * shake;
          }
          pos[ix] += (gx - pos[ix]) * .12;
          pos[iy] += (gy - pos[iy]) * .12;
        }
      } else if (state[i] === 1 || state[i] === CURSOR_GRAIN) {
        if (ret[i] === 0) {
          age[i] += dt;
          if (state[i] === CURSOR_GRAIN) {
            // Keep the swipe's direction as the gust loses momentum.
            vel[ix] *= airDrag;
            vel[iy] *= airDrag;
          } else {
            const curl = 18 * Math.sin(pos[ix] * .012 + pos[iy] * .018 + t * 2 + hx * 8);
            vel[ix] += (windX * airSpeed - windY * curl * unit - vel[ix]) * airflow;
            vel[iy] += (windY * airSpeed + windX * curl * unit - vel[iy]) * airflow;
          }
          pos[ix] += vel[ix] * dt; pos[iy] += vel[iy] * dt;
          const gathering = reach > .3;
          if (age[i] >= life[i] || gathering) {
            state[i] = 2; age[i] = 0;
            life[i] = gathering ? .35 + Math.random() * .4 : .9 + Math.random() * 1.2;
            // A spent flake fades in at home after it has disappeared downwind.
            if (!gathering) {
              pos[ix] = pos[iy] = 0;
              continue;
            }
          }
        } else {
          age[i] = blastAge;
          pos[ix] += vel[ix] * blastTravel; pos[iy] += vel[iy] * blastTravel;
          vel[ix] *= blastDrag; vel[iy] *= blastDrag;
        }
      } else if (slow[i]) {
        // The rebuild keeps its place in the intro timeline even offscreen.
        const elapsed = t - ret[i];
        const remaining = ret[i] > lastBlastFrame ? .972 ** (60 * elapsed) : rebuildStep;
        pos[ix] *= remaining; pos[iy] *= remaining;
        age[i] = elapsed;
        if (elapsed >= life[i]) { state[i] = 0; slow[i] = 0; ret[i] = 0; }
      } else {
        // Re-forming: ease back home.
        age[i] += dt;
        if (age[i] < 0) continue;   // still waiting to drift in (the opening shot)
        const k = reach > .3 ? .16 : gatherIn ? pullIn : .06;
        if (gatherIn) {   // spiral in rather than slide
          const ox = pos[ix], c = Math.cos(swirl), sn = Math.sin(swirl);
          pos[ix] = ox * c - pos[iy] * sn; pos[iy] = ox * sn + pos[iy] * c;
        }
        pos[ix] -= pos[ix] * k; pos[iy] -= pos[iy] * k;
        if (age[i] > life[i]) { state[i] = 0; slow[i] = 0; }
      }

      // A moving pointer blows grains loose, carrying them along its path like a gust.
      const px = bx + hx * bw + pos[ix], py = by + hy * bh + pos[iy];
      if (blowing && (state[i] === 0 || (state[i] === 2 && !slow[i]))) {
        const dx = px - mx, dy = py - my, d2 = dx * dx + dy * dy, R = 64;
        if (d2 < R * R && Math.random() < (1 - Math.sqrt(d2) / R) * Math.min(1, gust / 900) * .5) {
          state[i] = CURSOR_GRAIN; age[i] = 0; life[i] = 1.2 + Math.random() * 2;
          const sp = .35 + Math.random() * .5;
          const spread = (Math.random() - .5) * 60 * unit / gust;
          vel[ix] = pvx * sp - pvy * spread;
          vel[iy] = pvy * sp + pvx * spread;
        }
      }

      // Pack only points the GPU can draw. Offscreen grains keep their simulation state.
      if (state[i] === 3 || px < -2 || py < -2 || px > W + 2 || py > H + 2) continue;
      // Brightness: crumbling grains fade out, re-forming ones fade in; the cut end of the arm stays soft.
      let al = bright[i] * Math.min(1, (1 - hx) * 6);
      if (state[i] === 1 || state[i] === CURSOR_GRAIN) al *= Math.max(0, 1 - age[i] / life[i]) * .9;
      else if (state[i] === 2) al *= slow[i] ? Math.min(1, age[i] / life[i]) ** 1.5 : Math.min(1, .25 + age[i] / Math.max(.2, life[i]));
      const o = drawn++ * 4;
      attr[o] = px; attr[o + 1] = py; attr[o + 2] = al; attr[o + 3] = size[i];
    }
    lastBlastFrame = Math.max(lastBlastFrame, t);

    if (drawn || hadGrains) gl.clear(gl.COLOR_BUFFER_BIT);
    if (drawn) {
      const dark = root.dataset.theme === 'dark' || root.classList.contains('pre');
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u.res, W, H);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform3f(u.color, ...(dark ? [.95, .94, .91] : [.1, .1, .085]));
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, attr, 0, drawn * 4);
      gl.drawArrays(gl.POINTS, 0, drawn);
    }
    hadGrains = drawn > 0;
    drawnLast = drawn; heroX = hr.left; heroY = hr.top;
    raf = requestAnimationFrame(tick);
  }

  if (img.complete && img.naturalWidth) sample(); else img.addEventListener('load', sample, { once: true });
})();
