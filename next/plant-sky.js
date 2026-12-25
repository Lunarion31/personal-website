import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// sky.hdr is Poly Haven's sky at 256 x 128, averaged down in linear light from sky_1k.hdr. Every
// renderer blurs it into a lighting map, so the extra pixels never showed.
let sky;
export function loadPlantSky() {
  sky ??= new HDRLoader().loadAsync('/assets/plants/sky.hdr?v=1').catch(error => {
    sky = undefined;
    throw error;
  });
  // The renderers each build their own environment map from the decoded HDR.
  return sky.then(texture => texture.clone());
}
