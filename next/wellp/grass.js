// Wellp's URP2_BFGrassLite02, using the active branches of BFGrassLiteURP.
// The solid base and all 17 cutout shells share one draw and the island's original UVs.
import * as THREE from 'three/webgpu';
import {
  cameraPosition, float, instanceIndex, mix, normalLocal, normalWorld,
  positionLocal, positionWorld, sin, smoothstep, step, texture, time, uv, vec2, vec3
} from 'three/tsl';

function linear(r, g, b) {
  const color = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  return vec3(color.r, color.g, color.b);
}

// All four maps contain linear data, with glTF texture coordinates.
export async function loadGrassMaps() {
  const loader = new THREE.TextureLoader();
  async function load(name) {
    const at = (window.WELLP_ASSETS || '/assets/wellp/') + 'game/grass-' + name;
    // The two big ones have WebP copies, an eighth of the size. Without them the PNGs still do.
    const map = name === 'wind' || name === 'pattern'
      ? await loader.loadAsync(at + '.webp?v=1').catch(() => loader.loadAsync(at + '.png?v=2'))
      : await loader.loadAsync(at + '.png?v=2');
    map.flipY = false;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.NoColorSpace;
    map.minFilter = THREE.LinearMipmapNearestFilter;
    map.anisotropy = 2;
    return map;
  }
  const [colorTex, patternTex, noiseTex, windTex] = await Promise.all(
    ['color', 'pattern', 'noise', 'wind'].map(load)
  );
  return { colorTex, patternTex, noiseTex, windTex };
}

export function createGrass(surface, maps) {
  const rootShade = .05;
  const stacks = 17;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = surface.index;
  for (const [name, attribute] of Object.entries(surface.attributes)) {
    geometry.setAttribute(name, attribute);
  }
  geometry.instanceCount = stacks + 1;
  surface.computeBoundingSphere();
  geometry.boundingSphere = surface.boundingSphere.clone();
  geometry.boundingSphere.radius += stacks * .003;

  const material = new THREE.MeshBasicNodeMaterial();
  const layer = float(instanceIndex);
  const height = layer.div(stacks);
  material.positionNode = positionLocal.add(normalLocal.mul(layer.mul(.003)));

  // Unity's _Time.x is seconds / 20. HLSL assigns the vector expression to
  // a scalar, so only red drives the strength applied to both wind channels.
  const windUV = uv().mul(.16).add(vec2(time.mul(.015)));
  const wind = texture(maps.windTex, windUV).xy;
  const wave = sin(time.add(wind.x.mul(5))).add(sin(time.mul(.5).add(1.051)));
  const strength = wave.div(5).add(wind.x.mul(.15)).mul(.6);
  const bend = wind.mul(strength).mul(height).mul(1.3 * .2);
  const pattern = texture(maps.patternTex, uv().mul(1.33).add(bend)).r;
  const color = texture(maps.colorTex, uv().add(bend.mul(.09))).rgb;
  const noise = texture(maps.noiseTex, uv().mul(.05).add(bend)).r.mul(1.5);

  // NoGrass is white and the interaction texture is disabled. Both saturate(1.25)
  // factors in the cutoff become 1. Only the other side of the test uses 1.25.
  const thinness = .631;
  const sum = color.r.add(color.g).add(color.b).add(pattern);
  const cutoff = float(1).sub(sum.mul(thinness).mul(height.oneMinus().add(1)).mul(pattern));
  const coverage = height.oneMinus().mul(1.25 * thinness).mul(pattern).sub(bend.x.mul(5));
  material.opacityNode = height.equal(0).select(float(1), step(cutoff, coverage));
  material.alphaTestNode = float(.5);

  const tint = linear(.5320831, .754717, .4805981).mul(2);
  const sun = linear(1, .95686275, .8392157);
  const rimColor = linear(.27727836, .6320754, .5892814);
  const view = cameraPosition.sub(positionWorld).normalize();
  const rim = view.dot(normalWorld).saturate().oneMinus();
  const rimLight = smoothstep(.032, .44, rim.pow(1.48)).pow(1.48);
  // Apply root shade after Unity's clamp so its positive bias doesn't erase small amounts.
  const lighting = float(1 + .228 * 1.25).sub(noise.mul(bend.x).mul(4)).saturate();
  const shadow = lighting.mul(mix(float(1 - rootShade), float(1), height.pow(1.1)));
  const albedo = color.abs().pow(vec3(.6)).mul(.6).mul(tint).mul(shadow).mul(tint).mul(.975);
  material.colorNode = albedo.add(rimColor.mul(rimLight)).mul(sun);
  return new THREE.Mesh(geometry, material);
}
