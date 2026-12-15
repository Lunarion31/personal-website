// Atmospher • WebGL 2 renderer
(function () {
'use strict';
// ---------- parameters ----------
// Physical settings. Lengths are CSS px.
const SPEC = [
  ['ior', 'Index of refraction', 1, 2.4, 0.01, 1.5],
  ['thick', 'Thickness', 2, 80, 1, 34],
  ['round', 'Edge rounding', 2, 80, 1, 48],
  ['profile', 'Edge curve (2 round · 4 squircle)', 2, 6, 0.1, 3.2],
  ['gap', 'Height above page', 0, 80, 1, 14],
  ['disp', 'Dispersion', 0, 0.06, 0.001, 0.012],
  ['frost', 'Frost', 0, 5, 0.05, 0],
  ['refl', 'Reflection (×)', 0, 2, 0.01, 1],
  ['key', 'Sun (highlight)', 0, 4, 0.01, 0],
  ['keySize', 'Sun size (°)', 3, 60, 1, 12],
  ['absorb', 'Absorption', 0, 0.03, 0.0005, 0.002],
  ['sun', 'Sunlight on the page (0 = page is a glowing screen)', 0, 1, 0.01, 0],
  ['shadows', 'Shadows', 0, 1, 0.01, 1],
  ['sunSize', 'Sun softness (haze)', 0, 1, 0.01, 1],
  ['sunH', 'Sun height above page', 100, 3000, 10, 1600],
  ['merge', 'Liquid merge', 0, 80, 1, 0],
  ['spectrum', 'Spectral samples (0 = red, green, blue)', 0, 12, 1, 0],
  ['edge', 'Past the picture edge (0 = stretch · 1 = mirror)', 0, 1, 1, 0],
  ['bounces', 'Bounces inside the glass (above 5: trapped light leaks out instead of going black)', 5, 16, 1, 5],
  ['sharp', 'Edge sharpness (0 = soft · 1 = crisp)', 0, 1, 1, 0],
  ['rim', 'Rim line (studio lights low around the glass)', 0, 3, 0.05, 0],
];

const parameters = Object.freeze(SPEC.map(Object.freeze));
const defaults = Object.freeze(Object.fromEntries(SPEC.map(([key,,,,,value]) => [key, value])));
function material(tint, glow = 0, thickness = 1, rounding = 1, gap = 1) {
  return Object.freeze({ tint: Object.freeze(tint), glow, thickness, rounding, gap });
}
// Atmosphere's profile. Color variants share its geometry and light path.
const atmosphere = tint => material(tint, 0, 2, 0.8, 3);
const materials = Object.freeze({
  clear: material([1, 1, 1, 0]),
  red: material([1, 0.065, 0.085, 0.96], 0.17),
  smoke: atmosphere([0.32, 0.32, 0.35, 0.55]),
  ice: atmosphere([0.56, 0.83, 1, 0.52]),
  amber: atmosphere([1, 0.61, 0.23, 0.62]),
});

function normalize(s) {
  const { x, y, w, h = w, r = Math.min(w,h)/2, n = 2, sx = 1, sy = 1, material = materials.clear } = s;
  const softness = s.softness ?? 0;
  const { tint, thickness, rounding, gap, glow } = { ...materials.clear, ...material };
  if (softness < 0 || ![x,y,w,h,r,n,sx,sy,softness,thickness,rounding,gap,glow].every(Number.isFinite) ||
      Math.min(w,h,n,sx,sy,thickness,rounding) <= 0 || r < 0 || gap < 0 ||
      tint.length !== 4 || !tint.every(Number.isFinite)) throw new RangeError('Invalid glass shape or material');
  return { x,y,w,h,r,n,sx,sy,tint,softness,opt: [thickness, rounding, gap, glow] };
}

// Two-term Cauchy fit anchored at the helium d line, using the C-F spread
// from Vd. These three samples approximate RGB, not a measured spectrum.
// Wavelengths spread evenly from red (-1) to blue (+1), each with smooth red, green and blue
// response curves. Each channel's weights add up to one, so white light stays white.
const spectrumCache = new Map();
function spectrumWeights(n) {
  if (spectrumCache.has(n)) return spectrumCache.get(n);
  const out = new Float32Array(48), sum = [0, 0, 0];
  const curve = (w, centre) => Math.exp(-(((w - centre) / 0.62) ** 2));
  for (let k = 0; k < n; k++) {
    const w = n === 1 ? 0 : -1 + 2 * k / (n - 1);
    const rgb = [curve(w, -0.85), curve(w, 0), curve(w, 0.85)];
    out.set([w, ...rgb], k * 4);
    rgb.forEach((v, c) => sum[c] += v);
  }
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) out[k * 4 + 1 + c] /= sum[c];
  spectrumCache.set(n, out);
  return out;
}

function dispersionIndices(nd, abbe) {
  if (!Number.isFinite(nd) || nd < 1 || !Number.isFinite(abbe) || abbe < 1)
    throw new RangeError('Expected a refractive index and Abbe number of at least 1');
  const C = 656.27, d = 587.56, F = 486.13;
  const B = (nd-1) / (abbe*(1/F**2 - 1/C**2));
  const n = wavelength => nd + B*(1/wavelength**2 - 1/d**2);
  return [n(C), nd, n(F)];
}

const COMMON = `
// Shared by both passes: the glass's shape and the sun. Lengths are device px; z points up,
// toward the viewer; the page is at z = 0 and each piece's bottom floats at z = gap.
precision highp float;
uniform vec2 uRes;
uniform int uCount;
uniform vec4 uBox[8];    // center xy, half size xy
uniform vec3 uShp[8];    // corner radius, superellipse exponent, softness in CSS px
uniform vec4 uTintC[8];  // coloured glass: rgb, strength
uniform vec4 uOpt[8];    // per piece: × thickness, × edge rounding, × height above page, inner light
uniform float uDpr, uMerge, uIor, uThick, uRound, uGap, uAbsorb, uSunH;
uniform vec2 uLight;     // fixed sun: its direction across the page
uniform vec2 uSunPos;    // otherwise: the point on the page the sun sits over
uniform int uSunMode;

// Unit vector from q toward the sun. A sun over a point in the picture, uSunH above the page:
// right under it the light comes straight down, farther away it slants.
vec3 sun3(vec2 q) {
  if (uSunMode == 0) return normalize(vec3(uLight * 0.7, 1.0));
  return normalize(vec3(uSunPos - q, uSunH * uDpr));
}
float sdBox(vec2 p, vec2 b, float r, float n) {
  r = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  vec2 m = max(q, 0.0);
  float len = pow(pow(m.x, n) + pow(m.y, n), 1.0 / n);
  return len + min(max(q.x, q.y), 0.0) - r;
}
float sdI(vec2 p, int i) { return sdBox(p - uBox[i].xy, uBox[i].zw, uShp[i].x, uShp[i].y); }
float smin(float a, float b, float k) {
  if (k <= 0.0) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float scene(vec2 p) {
  float d = 1e5;
  for (int i = 0; i < 8; i++) { if (i >= uCount) break; d = smin(d, sdI(p, i), uMerge); }
  return d;
}
struct Glass { float T, b, gap, glow, softness; vec4 tint; };
Glass glassAt(vec2 p) {
  float dmin = 1e5;
  for (int i = 0; i < 8; i++) { if (i >= uCount) break; dmin = min(dmin, sdI(p, i)); }
  float ws = 0.0, softness = 0.0; vec2 hf = vec2(0.0); vec4 tint = vec4(0.0), opt = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uCount) break;
    float w = exp(-(sdI(p, i) - dmin) / (uMerge * 0.3 + 1.0));
    ws += w; hf += w * uBox[i].zw; tint += w * uTintC[i]; opt += w * uOpt[i]; softness += w * uShp[i].z;
  }
  hf /= ws; opt /= ws;
  Glass G;
  G.T = uThick * opt.x * uDpr;
  G.b = min(uRound * opt.y * uDpr, min(hf.x, hf.y));
  G.gap = uGap * opt.z * uDpr;
  G.tint = tint / ws;
  G.glow = opt.w;
  G.softness = log2(max(1.0, softness*uDpr/ws));
  return G;
}
vec2 sgrad(vec2 p) {
  vec2 g = vec2(scene(p + vec2(1.0, 0.0)) - scene(p - vec2(1.0, 0.0)), scene(p + vec2(0.0, 1.0)) - scene(p - vec2(0.0, 1.0)));
  return length(g) > 1e-5 ? normalize(g) : vec2(0.0);
}
// The top surface: one piece. Its cross-section is a squircle, (1 - u^k)^(1/k): vertical at the
// outer edge, and easing into the middle with no change in curvature where it meets it (k > 2).
// A plain quarter circle (k = 2) bends right up to the flat middle and stops dead, and that
// sudden change reads as a seam, as if a flat plate were glued inside a curved ring.
// d is the distance to the outline (negative inside). Height above the glass's bottom, and the
// outward surface normal.
uniform float uProfile;
float topH(float d, Glass G) {
  float u = 1.0 - clamp(max(-d, 0.0) / G.b, 0.0, 1.0);
  return G.T * pow(max(1.0 - pow(u, uProfile), 0.0), 1.0 / uProfile);
}
vec3 topN(vec2 p, float d, Glass G) {
  float sN = clamp(max(-d, 0.0) / G.b, 0.0, 1.0), u = 1.0 - sN;
  float k = uProfile, w = max(1.0 - pow(u, k), 1e-4);
  float slope = sN >= 1.0 ? 0.0 : min(G.T / G.b * pow(u, k - 1.0) * pow(w, (1.0 - k) / k), 30.0);
  return normalize(vec3(sgrad(p) * slope, 1.0));
}
uniform bool uPhysical;
vec3 linearLight(vec3 rgb) {
  return mix(rgb/12.92, pow((rgb+0.055)/1.055, vec3(2.4)), step(vec3(0.04045),rgb));
}
vec3 displayLight(vec3 rgb) {
  return mix(rgb*12.92, 1.055*pow(max(rgb,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),rgb));
}
// Interpret tints as transmittance through a 34 CSS px reference slab.
vec3 transmission(Glass G, float distancePx) {
  vec3 reference = linearLight(mix(vec3(1.0),G.tint.rgb,G.tint.a));
  vec3 sigma = vec3(uAbsorb) - log(max(reference,vec3(1e-6)))/34.0;
  return exp(-sigma * distancePx / uDpr);
}
// Both directions use the air-side cosine by reciprocity.
float fresnel(float c, float ior) {
  if (uPhysical) {
    if (ior == 1.0) return 0.0;
    c = clamp(c,0.0,1.0);
    float ct = sqrt(max(0.0,1.0-(1.0-c*c)/(ior*ior)));
    float rs = (c-ior*ct)/(c+ior*ct);
    float rp = (ior*c-ct)/(ior*c+ct);
    return 0.5*(rs*rs+rp*rp);
  }
  float F0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  return F0 + (1.0 - F0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0);
}
`;

const CVS = `
// Light pass. A grid of sunbeams covers the page; each vertex is one beam. Without glass it
// lands at P0. With glass in the way it is traced: in through the curved top (bent by Snell's
// law, some reflected away by Fresnel), across the glass (absorbed, coloured), out the flat bottom
// (or trapped by total internal reflection), and on down to the page. The grid is drawn where the
// beams land, so where they crowd together the page gets more light and where they spread out
// or are lost it gets less. That is the shadow and the caustics: nothing else makes them.
// Each piece gets its own grid of beams, laid out relative to the piece so it moves with it (a
// grid fixed to the screen would make the pattern crawl as the glass slides over it). The grid
// covers only where the piece can change the light. It is drawn twice: once straight down,
// subtracted (taking away the plain sunlight there), and once traced, added.
uniform vec2 uOrigin;
uniform float uSpacing, uIorC;
uniform int uCols, uPiece, uTrace;
out vec2 vOld;
out vec3 vLight;
void main() {
  int cell = gl_VertexID / 6, k = gl_VertexID - cell * 6;
  vec2 off = (k == 1 || k == 4) ? vec2(1.0, 0.0) : (k == 2 || k == 3) ? vec2(0.0, 1.0) : k == 5 ? vec2(1.0) : vec2(0.0);
  vec2 lat = vec2(float(cell % uCols), float(cell / uCols)) + off;
  vec2 P0 = uOrigin + lat * uSpacing;
  // Where grids of neighbouring pieces overlap, each beam belongs to the nearest piece only.
  int near = 0; float dn = 1e5;
  for (int i = 0; i < 8; i++) { if (i >= uCount) break; float di = sdI(P0, i); if (di < dn) { dn = di; near = i; } }
  float own = near == uPiece ? 1.0 : 0.0;
  vec3 S = sun3(P0);
  vec2 run = S.xy / S.z;              // sideways travel per unit of height, toward the sun
  vec2 land = P0;
  vec3 light = vec3(1.0);

  // Where does the beam meet the glass's top? Walk up its path to the surface's height there.
  vec2 xy = P0 + run * (uGap + uThick) * uDpr;
  float d = scene(xy);
  if (uTrace == 1 && d < 4.0 * uThick * uDpr) {
    Glass G = glassAt(xy);
    // Come down the beam from above the glass in steps until it is inside, then narrow down the
    // exact point it meets the surface.
    float zTop = G.gap + G.T, hi = zTop, lo = -1.0;
    for (int s = 1; s <= 24; s++) {
      float z = zTop - G.T * float(s) / 24.0;
      float dq = scene(P0 + run * z);
      if (dq < 0.0 && z <= G.gap + topH(dq, G)) { lo = z; break; }
      hi = z;
    }
    d = 1.0;
    if (lo >= 0.0) {
      for (int s = 0; s < 8; s++) {
        float z = 0.5 * (lo + hi);
        float dq = scene(P0 + run * z);
        if (dq < 0.0 && z <= G.gap + topH(dq, G)) lo = z; else hi = z;
      }
      xy = P0 + run * hi;
      d = min(scene(P0 + run * lo), -1e-3);
      xy = P0 + run * lo;
    }
    if (d < 0.0) {
      vec3 I = -S;
      vec3 N = topN(xy, d, G);
      float tr = 1.0 - fresnel(dot(S, N), uIorC);
      vec3 R1 = refract(I, N, 1.0 / uIorC);
      float t = topH(d, G) / max(-R1.z, 1e-3);
      vec2 p1 = xy + R1.xy * t;
      vec3 R2 = refract(R1, vec3(0.0, 0.0, 1.0), uIorC);
      // Near the critical angle the beam skims out almost sideways and Fresnel lets almost none of
      // it through; past it, none. Both cases land along the same skimming line, so the pattern
      // stays continuous instead of tearing along the grid.
      float spill = 3.0 * G.gap;
      if (dot(R2, R2) < 1e-6) { tr = 0.0; land = p1 + normalize(R1.xy + 1e-6) * spill; }
      else {
        tr *= 1.0 - fresnel(-R2.z, uIorC);
        vec2 side = R2.xy / max(-R2.z, 1e-3) * G.gap;
        float m = length(side);
        // Beams this flat carry almost nothing anyway; fade them out fully before the limit, so
        // the limit can't pile them up into a ring that isn't real.
        tr *= 1.0 - smoothstep(0.4 * spill, spill, m);
        land = p1 + (m > spill ? side / m * spill : side);
      }
      light = uPhysical ? tr * transmission(G,t) : tr * exp(-uAbsorb * t / uDpr) * mix(vec3(1.0), G.tint.rgb, G.tint.a);
    }
  }
  vOld = P0;
  vLight = light * own;
  gl_Position = vec4(land / uRes * 2.0 - 1.0, 0.0, 1.0);   // the light map's rows run with the page
}
`;

const CFS = `
// Brightness = how much page area this patch of beams came from, per unit of page area it lands on.
uniform float uLmScale, uOut, uSign;
in vec2 vOld;
in vec3 vLight;
out vec4 o;
void main() {
  vec2 a = dFdx(vOld), b = dFdy(vOld);
  // A real sun has size, so light can't focus tighter than its image: cap the concentration.
  float gain = min(abs(a.x * b.y - a.y * b.x) / (uLmScale * uLmScale), 12.0);
  o = vec4(vLight * gain * uOut * uSign, 1.0);
}
`;

const BFS = `
// Sun-size blur of the light map, one direction at a time (Gaussian, so it stays round).
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uStep;      // one tap, in uv
uniform float uSigma;    // in taps
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uSrc, 0));
  vec4 c = vec4(0.0); float ws = 0.0;
  for (int i = -16; i <= 16; i++) {
    float w = exp(-float(i * i) / (2.0 * uSigma * uSigma));
    c += texture(uSrc, uv + uStep * float(i)) * w; ws += w;
  }
  o = c / ws;
}
`;

const FS = `
// What you see. For every pixel a ray from the eye enters the top, bends, crosses the glass and
// leaves the bottom onto the page. If it's too steep to leave, it reflects inside and keeps
// going, bouncing until it gets out: out the bottom onto the page (a flipped view near steep
// edges) or out the top (a reflection). Fresnel's law sets how much the top surface reflects.
// The page is lit by the traced sunlight from the light pass.
uniform sampler2D uBg, uLm;
uniform float uShadows, uLmIn, uLmPx, uDisp, uFrost, uRefl, uKey, uKeySize, uSun, uSunSize;
uniform int uDebug;
uniform float uRim;
uniform bool uOverlay;
uniform vec3 uIndices;
// Spectral mode: per wavelength, its place across the spread (-1 red … +1 blue) and its RGB weight.
uniform int uSpecN;
uniform vec4 uSpec[12];
out vec4 o;

uniform int uEdge, uBounces, uSharp;
// Rays that land past the edge of the picture: stretch its last row of pixels (0), or continue the
// picture as its mirror image (1), so a rim near the edge keeps bending real detail instead of streaks.
vec2 edgeUv(vec2 uv) { return uEdge == 1 ? 1.0 - abs(1.0 - mod(uv, 2.0)) : uv; }
vec3 tap(vec2 px, float lod) { vec3 rgb = textureLod(uBg, edgeUv(px / uRes), lod).rgb; return uPhysical ? linearLight(rgb) : rgb; }
vec3 soft(vec2 px, float lod) {
  if (lod < 0.05) return tap(px, 0.0);
  vec3 c = tap(px, lod) * 2.0;
  float r = exp2(lod) * 0.9;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982 + 0.39; c += tap(px + vec2(cos(a), sin(a)) * r, lod); }
  return c / 10.0;
}
// Light falling on the page at q: the sky's share stays even, the sun's share is what the light
// pass traced (1 where nothing is in the way). The sun isn't a point, so its pattern is slightly soft.
vec3 pageLight(vec2 q, float spread) {
  if (uSun == 0.0) return vec3(1.0);
  // uLm is already blurred by the sun's size (a Gaussian pass). Where the glass stretches the
  // view, one pixel covers more of the page, so read a slightly wider average there.
  // (Not mip levels: those are blocks fixed to the screen, and they flicker as the glass slides.)
  vec2 uv = q / uRes, e = (spread - 1.0) * 0.7 * uDpr / uRes;
  vec3 L = vec3(0.0);
  for (int i = 0; i < 16; i++) {   // a golden-angle spiral covering the footprint evenly
    float r = sqrt((float(i) + 0.5) / 16.0), a = float(i) * 2.39996;
    L += textureLod(uLm, uv + vec2(cos(a), sin(a)) * r * e, 0.0).rgb;   // explicit level: no neighbour guesswork
  }
  L /= 16.0;
  // Shadows: where the glass sends light elsewhere the page gets less than full sun (L < 1).
  // uShadows scales that loss; the focused light (L > 1) is kept either way.
  L = max(L, mix(vec3(1.0), L, uShadows));
  return (1.0 - uSun) + uSun * L * uLmIn;
}
// What a reflection sees: the surroundings (the page, blurred, in the reflected direction) and
// the sun itself as a small bright disc.
vec3 env(vec3 R, vec2 p) {
  vec3 amb = soft(p + R.xy * 220.0 * uDpr, 5.0);
  float k = smoothstep(cos(radians(uKeySize)), cos(radians(uKeySize * 0.3)), dot(R, sun3(p)));
  return amb + vec3(1.0, 0.96, 0.88) * k * uKey;
}
// Highlight roll-off (like a camera): the photo up to 92% passes unchanged; above that, and any
// extra light (sun, focused light), eases toward white instead of clipping. It used to start at 75%,
// which greyed the photo's whites (the washed-out look).
vec3 rolloff(vec3 c) {
  vec3 k = 0.92 + 0.08 * (1.0 - exp(-max(c - 0.92, 0.0) / 0.08));
  return mix(c, k, step(0.92, c));
}

// Follow one colour's ray through the glass, from where it entered at pos going dir.
// spread: how much one screen pixel's view widens on its way through the glass (steep rims spread a lot).
vec3 inside(vec3 pos, vec3 dir, Glass G, float ior, float spread, inout float tir, out vec2 landOut) {
  landOut = pos.xy;
  // In signature mode, light inside a clear glass body isn't lost when part of it reflects back at a surface: that
  // share bounces around and leaves close by, looking much the same. So no Fresnel loss on the
  // way out (only absorption); dropping it darkened the grazing rim into a pencil outline.
  float len = 0.0, thr = 1.0;
  for (int k = 0; k < 16; k++) {
    if (k >= uBounces) break;
    if (dir.z < 0.0) {
      // Down to the flat bottom.
      float t = (pos.z - G.gap) / -dir.z;
      pos += dir * t; len += t;
      vec3 R2 = refract(dir, vec3(0.0, 0.0, 1.0), ior);
      if (dot(R2, R2) > 1e-6) {
        vec2 land = pos.xy + R2.xy / max(-R2.z, 0.05) * G.gap;
        landOut = land;
        // Read the page averaged over the patch this pixel sees (plus a hair: no glass is perfect),
        // so it doesn't grain, or crackle as the glass moves. Capped low: the rim's bent image is
        // what makes it read as glass.
        vec3 bg = soft(land, max(max(G.softness,uFrost), uSharp == 1 ? clamp(log2(spread) - 1.0, 0.0, 1.0) : min(log2(spread), 1.5) + 0.25)) * pageLight(land, spread);
        if (uPhysical) return bg * transmission(G,len) * (1.0-fresnel(-R2.z,ior));
        return bg * thr * exp(-uAbsorb * len / uDpr);
      }
      tir = 1.0;
      dir = reflect(dir, vec3(0.0, 0.0, 1.0));
    } else {
      // Up to the curved top: step along until the ray is above the surface, then narrow it down.
      float reach = min((G.gap + G.T - pos.z) / max(dir.z, 1e-3), 4.0 * (G.b + G.T));
      float a = 0.0, hit = -1.0;
      for (int s = 1; s <= 24; s++) {
        float t = reach * float(s) / 24.0;
        vec3 q = pos + dir * t;
        if (q.z > G.gap + topH(scene(q.xy), G)) { hit = t; break; }
        a = t;
      }
      if (hit < 0.0) { hit = reach; }
      for (int s = 0; s < 6; s++) {
        float m = 0.5 * (a + hit);
        vec3 q = pos + dir * m;
        if (q.z > G.gap + topH(scene(q.xy), G)) hit = m; else a = m;
      }
      pos += dir * hit; len += hit;
      vec3 Nt = topN(pos.xy, scene(pos.xy), G);
      vec3 Ro = refract(dir, -Nt, ior);
      if (dot(Ro, Ro) > 1e-6) {
        if (uPhysical) return env(Ro,pos.xy) * transmission(G,len) * (1.0-fresnel(dot(Ro,Nt),ior));
        return env(Ro, pos.xy) * thr * exp(-uAbsorb * len / uDpr);
      }
      tir = 1.0;
      dir = reflect(dir, Nt);
    }
  }
  // Trapped after the bounce limit. At the classic limit Physical mode drops it (black). With more
  // bounces allowed, what's still inside leaves through the nearest face towards the surroundings,
  // dimmed by the glass it has crossed, as most real trapped light eventually does.
  if (uPhysical) return uBounces > 5 ? env(normalize(vec3(dir.xy, abs(dir.z))), pos.xy) * transmission(G,len) : vec3(0.0);
  return env(normalize(vec3(dir.xy, abs(dir.z))), pos.xy) * thr;
}

// Two long studio lights standing low around the glass, up-left and down-right. Only the steep
// rim tilts far enough to mirror them toward the eye, so they show as a thin line that fades
// round the corners. Nothing is drawn: it's Fresnel's law times what the surface reflects.
float rimLight(vec2 q, Glass G) {
  float d = scene(q);
  if (d >= 0.0 || -d > G.b) return 0.0;
  vec3 N = topN(q, d, G), R = reflect(vec3(0.0, 0.0, -1.0), N);
  float side = dot(R.xy / max(length(R.xy), 1e-4), normalize(vec2(-0.6, -0.8)));
  float facing = pow(abs(side), 4.0) * (side > 0.0 ? 1.0 : 0.7);
  float height = exp(-pow((R.z + 0.93) / 0.055, 2.0));
  return 2.4 * facing * height * fresnel(N.z, uIor);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float dpx = scene(p);
  if (uDebug == 3) { o = vec4(pageLight(p, 1.0) * 0.5, 1.0); return; }   // the traced sunlight alone
  vec3 outside = rolloff(tap(p, 0.0) * pageLight(p, 1.0));
  if (uPhysical) outside = displayLight(outside);
  float aa = uSharp == 1 ? 0.7 : 0.75 * uDpr;   // device px: a crisp outline is about one pixel wide
  float mask = 1.0 - smoothstep(-aa, aa, dpx);
  if (mask <= 0.0) { o = uOverlay ? vec4(0.0) : vec4(outside, 1.0); return; }

  Glass G = glassAt(p);
  vec3 N = topN(p, dpx, G);
  if (uDebug == 1) { o = vec4(N * 0.5 + 0.5, 1.0); return; }
  vec3 I = vec3(0.0, 0.0, -1.0);
  vec3 entry = vec3(p, G.gap + topH(dpx, G));
  // Where one pixel's ray lands moves fast across the page under the rim, so one pixel there sees
  // a wider patch of it: average over that patch (ray footprint) instead of one point, which sparkles.
  // How far apart do this pixel's ray and rays one pixel over land? Traced directly, not with
  // screen derivatives: at the edge the pixels outside skip this work, and derivatives taken
  // there are garbage (a dotted flicker along the rim as the glass moves).
  float spread = 1.0;
  {
    float t0 = 0.0; vec2 l0, l1, l2;
    inside(entry, refract(I, N, 1.0 / uIor), G, uIor, 1.0, t0, l0);
    vec2 px1 = p + vec2(1.0, 0.0), px2 = p + vec2(0.0, 1.0);
    float d1 = min(scene(px1), -1e-3), d2 = min(scene(px2), -1e-3);
    inside(vec3(px1, G.gap + topH(d1, G)), refract(I, topN(px1, d1, G), 1.0 / uIor), G, uIor, 1.0, t0, l1);
    inside(vec3(px2, G.gap + topH(d2, G)), refract(I, topN(px2, d2, G), 1.0 / uIor), G, uIor, 1.0, t0, l2);
    spread = clamp(max(length(l1 - l0), length(l2 - l0)), 1.0, 16.0);
  }

  // Trace a rotated subpixel pattern only where the surface compresses
  // detail. At the silhouette even adjacent rays can exit on opposite sides.
  const vec2 offsets[8] = vec2[8](
    vec2(-3.,-1.), vec2(1.,-3.), vec2(3.,1.), vec2(-1.,3.),
    vec2(-1.,-2.), vec2(2.,-1.), vec2(1.,2.), vec2(-2.,1.)
  );
  int samples = (dpx > -1.5*uDpr || spread > 6.0) ? 8 : (spread > 2.0 ? 4 : 1);
  // Crisp mode blurs less, so it needs more rays wherever the view is squeezed.
  if (uSharp == 1) samples = (dpx > -1.5*uDpr || spread > 2.0) ? 8 : (spread > 1.1 ? 4 : 1);
  float footprint = max(1.0, spread * inversesqrt(float(samples)));
  vec3 col = vec3(0.0);
  float tir = 0.0;
  for (int s = 0; s < 8; s++) {
    if (s >= samples) break;
    vec3 origin = entry, normal = N;
    if (samples > 1) {
      vec2 q = p + offsets[s]/8.0;
      float d = scene(q);
      origin = vec3(q, G.gap + topH(d, G));
      normal = topN(q, d, G);
    }
    if (uSpecN > 0) {
      // Trace several wavelengths across the spread and blend them into RGB, so a strongly bent
      // rim fans out into a smooth fringe instead of three separate red, green and blue copies.
      for (int k = 0; k < 12; k++) {
        if (k >= uSpecN) break;
        float w = uSpec[k].x;
        float ior = uPhysical ? (w < 0.0 ? mix(uIndices[1], uIndices[0], -w) : mix(uIndices[1], uIndices[2], w))
                              : uIor + w * uDisp;
        float t = 0.0; vec2 lc;
        vec3 transmitted = inside(origin, refract(I, normal, 1.0 / ior), G, ior, footprint, t, lc);
        if (uPhysical) transmitted = mix(transmitted, env(reflect(I,normal),origin.xy), fresnel(normal.z,ior));
        col += transmitted * uSpec[k].yzw;
        tir += t / float(uSpecN);
      }
      continue;
    }
    for (int c = 0; c < 3; c++) {
      float ior = uPhysical ? uIndices[c] : uIor + (float(c) - 1.0) * uDisp;
      float t = 0.0; vec2 lc;
      float transmitted = inside(origin, refract(I, normal, 1.0 / ior), G, ior, footprint, t, lc)[c];
      if (uPhysical) {
        float reflected = env(reflect(I,normal),origin.xy)[c];
        transmitted = mix(transmitted,reflected,fresnel(normal.z,ior));
      }
      col[c] += transmitted;
      tir += t / 3.0;
    }
  }
  col /= float(samples);
  tir /= float(samples);
  // The line is only a few pixels wide, so average it over the pixel or it stair-steps.
  float line = 0.0;
  if (uRim > 0.0) {
    for (int s = 0; s < 8; s++) line += rimLight(p + offsets[s] / 8.0, G);
    line *= uRim / 8.0;
  }
  if (uDebug == 2) { o = vec4(vec3(tir), 1.0); return; }

  if (uPhysical) {
    vec3 rgb = displayLight(rolloff(col + line));
    o = uOverlay ? vec4(rgb * mask, mask) : vec4(mix(outside,rgb,mask),1.0);
    return;
  }
  // Coloured glass absorbs the other colours.
  col = mix(col, col * G.tint.rgb, G.tint.a);
  // A lit-from-inside piece (like lit acrylic): every bit of the glass gives off a little light in
  // its own colour, so what you see adds up along your line of sight through it: brightest where the
  // glass is thickest, fading toward the thin rim (the gem-like rounding).
  col += G.tint.rgb * G.glow * 1.5 * pow(clamp(topH(dpx, G) / max(G.T, 1e-3), 0.0, 1.0), 0.8);
  // Reflection off the top: ~4% straight on, nearly all at grazing angles.
  col = mix(col, env(reflect(I, N), p), clamp(fresnel(N.z, uIor) * uRefl, 0.0, 1.0));
  col += line;
  o = uOverlay ? vec4(rolloff(col) * mask, mask) : vec4(mix(outside, rolloff(col), mask), 1.0);
}
`;

// Follow browser zoom above 2x when there is room in a 4K drawing buffer.
// Keep the original 2x allowance on larger displays.
function pixelRatio(width, height, device = globalThis.devicePixelRatio || 1) {
  const budget = Math.sqrt(3840 * 2160 / Math.max(1, width * height));
  return Math.min(device, 4, Math.max(2, budget));
}

function create(cv, { overlay = false } = {}) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: overlay });
  if (!gl) throw new Error('Atmospher requires WebGL 2');
  let disposed = false, hasBackground = false;
  // ---------- GL ----------
  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\n' + vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\n' + fs));
    gl.linkProgram(p);
    for (const shader of gl.getAttachedShaders(p)) gl.deleteShader(shader);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), u = {};
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  const view = program('void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }',
    COMMON + FS);
  const FULL = 'void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
  const blur = program(FULL, BFS);
  const beams = program(COMMON + CVS, 'precision highp float;\n' + CFS);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  // The light map: sunlight reaching the page. Float if the GPU can render to it, else scaled into 8 bits.
  const floatLm = !!gl.getExtension('EXT_color_buffer_float');
  const lmTex = gl.createTexture(), lmFb = gl.createFramebuffer();
  const msFb = gl.createFramebuffer(), msRb = gl.createRenderbuffer();
  const MS = floatLm ? Math.max(0, ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES).filter(n => n <= 8)) : 0;
  const lmTmp = gl.createTexture(), tmpFb = gl.createFramebuffer(), lmBlur = gl.createTexture(), blurFb = gl.createFramebuffer();
  let lmW = 1, lmH = 1, lmScale = 1, beamSpacing = 1;
  function sizeLightMap() {
    lmScale = 1; lmW = Math.ceil(cv.width / lmScale); lmH = Math.ceil(cv.height / lmScale);
    gl.activeTexture(gl.TEXTURE1);
    for (const [t, fb, mip] of [[lmTex, lmFb, false], [lmTmp, tmpFb, false], [lmBlur, blurFb, true]]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (floatLm) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, lmW, lmH, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lmW, lmH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    }
    // The beams are drawn into a multisampled buffer: each pixel is tested at several points, so a
    // patch of focused light smaller than a pixel counts in proportion instead of all-or-nothing.
    if (floatLm && MS > 1) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, msRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MS, gl.RGBA16F, lmW, lmH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msRb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const boxArr = new Float32Array(32), shpArr = new Float32Array(24), tintArr = new Float32Array(32), optArr = new Float32Array(32);

  function render({ background, shapes: pieces = [], settings, sunPos, debug = 0,
                    dpr = pixelRatio(cv.clientWidth, cv.clientHeight) } = {}) {
    if (disposed) throw new Error('Renderer has been destroyed');
    if (pieces.length > 8) throw new RangeError('Maximum 8 glass shapes per canvas');
    const shapes = pieces.map(normalize);
    const P = { ...defaults, ...settings };
    for (const [key,,min,max] of SPEC) {
      if (!Number.isFinite(P[key]) || P[key] < min || P[key] > max) throw new RangeError('Invalid setting: ' + key);
    }
    const physical = P.abbe !== undefined;
    const indices = physical ? dispersionIndices(P.ior, P.abbe) : [P.ior,P.ior,P.ior];
    const light = [-0.6, -0.8], sunMode = sunPos ? 'point' : 'fixed';
    sunPos ??= [0, 0];
    const width = Math.round(cv.clientWidth * dpr), height = Math.round(cv.clientHeight * dpr);
    if (!width || !height) return;
    if (cv.width !== width || cv.height !== height) {
      cv.width = width;
      cv.height = height;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (background) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, background);
      gl.generateMipmap(gl.TEXTURE_2D);
      hasBackground = true;
    }
    if (!hasBackground) throw new Error('Supply a background on first render');
    shapes.forEach((s, i) => {
      boxArr.set([s.x * dpr, s.y * dpr, s.w / 2 * s.sx * dpr, s.h / 2 * s.sy * dpr], i * 4);
      shpArr.set([s.r * Math.min(s.sx, s.sy) * dpr, s.n, s.softness], i * 3);
      tintArr.set(s.tint, i * 4);
      optArr.set(s.opt || [1, 1, 1, 0], i * 4);
    });
    const common = u => {
      gl.uniform2f(u.uRes, cv.width, cv.height);
      gl.uniform1i(u.uCount, shapes.length);
      gl.uniform4fv(u.uBox, boxArr); gl.uniform3fv(u.uShp, shpArr); gl.uniform4fv(u.uTintC, tintArr); gl.uniform4fv(u.uOpt, optArr);
      gl.uniform1i(u.uPhysical, physical);
      gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uMerge, P.merge * dpr);
      for (const [n, k] of [['uIor', 'ior'], ['uThick', 'thick'], ['uRound', 'round'], ['uGap', 'gap'], ['uAbsorb', 'absorb'], ['uSunH', 'sunH'], ['uProfile', 'profile']]) gl.uniform1f(u[n], P[k]);
      gl.uniform2f(u.uLight, light[0], light[1]);
      gl.uniform2f(u.uSunPos, sunPos[0] * dpr, sunPos[1] * dpr); gl.uniform1i(u.uSunMode, sunMode === 'fixed' ? 0 : 1);
    };

    // 1. Light pass: trace a grid of sunbeams through the glass into the light map.
    const out = floatLm ? 1 : 0.25;
    if (P.sun > 0) {
      if (lmW !== width || lmH !== height || !lightReady) {
        sizeLightMap();
        lightReady = true;
      }
      const useMs = floatLm && MS > 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, useMs ? msFb : lmFb);
      gl.viewport(0, 0, lmW, lmH);
      gl.colorMask(true, true, true, true); gl.clearColor(out, out, out, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (floatLm && P.sun > 0) {   // (none of it shows if no sunlight reaches the page) subtracting needs a float light map; without one the page just gets plain sunlight
        gl.useProgram(beams.p); common(beams.u);
        gl.uniform1f(beams.u.uLmScale, lmScale); gl.uniform1f(beams.u.uOut, out); gl.uniform1f(beams.u.uIorC, P.ior);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.colorMask(true, true, true, false);
        // How far each piece can move light: along the slanted sunbeams, plus what skims out sideways.
        const grids = shapes.map(sh => {
          const o = sh.opt || [1, 1, 1, 0], hw = sh.w / 2 * sh.sx, hh = sh.h / 2 * sh.sy;
          const run = sunMode === 'fixed' ? 0.7 : (Math.hypot(sunPos[0] - sh.x, sunPos[1] - sh.y) + Math.max(hw, hh)) / P.sunH;
          const reach = run * (P.gap * o[2] + P.thick * o[0]) + 3 * P.gap * o[2] + 12;
          return { cx: sh.x, cy: sh.y, hx: hw + reach, hy: hh + reach };
        });
        // Beam spacing: one per screen pixel, coarser only if that would be too many beams. It only
        // changes in coarse steps, and each grid is pinned to its piece's centre: if the beams slid
        // across the glass as it moved, the pattern would re-shuffle every frame (a crackle).
        const area = grids.reduce((a, g) => a + 4 * g.hx * g.hy * dpr * dpr, 0);
        // The sun's size blurs the light anyway, so beams closer than about a third of that blur
        // add nothing visible: space them out to match (a hazy sun needs far fewer beams).
        const blurPx = Math.max(2 * dpr, (1 + P.gap * P.sunSize) * dpr * 0.5);
        const want = Math.max(1, Math.sqrt(area / 1.2e6), blurPx * 0.35);
        if (!(want <= beamSpacing && want > beamSpacing / 1.6)) beamSpacing = Math.pow(1.5, Math.ceil(Math.log(want) / Math.log(1.5)));
        const spacing = beamSpacing;
        grids.forEach((g, i) => {
          const nx = Math.ceil(g.hx * dpr / spacing / 8) * 8, ny = Math.ceil(g.hy * dpr / spacing / 8) * 8;
          const cols = 2 * nx, rows = 2 * ny;
          gl.uniform2f(beams.u.uOrigin, g.cx * dpr - nx * spacing, g.cy * dpr - ny * spacing);
          gl.uniform1f(beams.u.uSpacing, spacing); gl.uniform1i(beams.u.uCols, cols); gl.uniform1i(beams.u.uPiece, i);
          for (const trace of [0, 1]) {
            gl.uniform1i(beams.u.uTrace, trace); gl.uniform1f(beams.u.uSign, trace ? 1 : -1);
            gl.drawArrays(gl.TRIANGLES, 0, cols * rows * 6);
          }
        });
      }
      gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
      if (useMs) {   // average each pixel's samples into the light map
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, lmFb);
        gl.blitFramebuffer(0, 0, lmW, lmH, 0, 0, lmW, lmH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
      // Blur by the sun's size: its disc (plus haze) seen from the page, over the drop from the glass.
      {
        // (never under ~2 css px: below that the beam sampling itself shows as flicker)
        const sigmaPx = Math.max(2 * dpr / lmScale, (1 + P.gap * P.sunSize) * dpr / lmScale * 0.5);
        const stride = Math.max(1, sigmaPx * 3 / 16), sigma = sigmaPx / stride;
        gl.useProgram(blur.p); gl.uniform1i(blur.u.uSrc, 1); gl.uniform1f(blur.u.uSigma, sigma);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFb); gl.bindTexture(gl.TEXTURE_2D, lmTex);
        gl.uniform2f(blur.u.uStep, stride / lmW, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, blurFb); gl.bindTexture(gl.TEXTURE_2D, lmTmp);
        gl.uniform2f(blur.u.uStep, 0, stride / lmH); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // 2. What you see.
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(view.p); common(view.u);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, P.sun > 0 ? lmBlur : tex);
    if (P.sun > 0) gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(view.u.uBg, 0); gl.uniform1i(view.u.uLm, 1); gl.uniform1f(view.u.uLmIn, 1 / out); gl.uniform1f(view.u.uLmPx, lmScale / dpr);
    for (const [n, k] of [['uDisp', 'disp'], ['uFrost', 'frost'], ['uRefl', 'refl'], ['uKey', 'key'], ['uKeySize', 'keySize'], ['uSun', 'sun'], ['uSunSize', 'sunSize'], ['uShadows', 'shadows']]) gl.uniform1f(view.u[n], P[k]);
    gl.uniform3fv(view.u.uIndices, indices);
    gl.uniform1i(view.u.uSpecN, P.spectrum);
    gl.uniform1i(view.u.uEdge, P.edge);
    gl.uniform1i(view.u.uBounces, P.bounces);
    gl.uniform1i(view.u.uSharp, P.sharp);
    gl.uniform1f(view.u.uRim, P.rim);
    if (P.spectrum) gl.uniform4fv(view.u.uSpec, spectrumWeights(P.spectrum));
    gl.uniform1i(view.u.uDebug, debug);
    gl.uniform1i(view.u.uOverlay, overlay ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  let lightReady = false;

  function destroy() {
    if (disposed) return;
    disposed = true;
    gl.useProgram(null);
    for (const {p} of [view, blur, beams]) gl.deleteProgram(p);
    for (const t of [tex, lmTex, lmTmp, lmBlur]) gl.deleteTexture(t);
    for (const fb of [lmFb, tmpFb, blurFb, msFb]) gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(msRb);
    gl.deleteVertexArray(vao);
  }
  return { render, destroy };
}

const api = Object.freeze({ create, materials, defaults, parameters, pixelRatio, dispersionIndices });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.Atmospher = globalThis.LiquidGlass = api;
})();
