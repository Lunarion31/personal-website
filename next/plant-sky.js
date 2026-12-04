import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

let sky;
export function loadPlantSky() {
  sky ??= new HDRLoader().loadAsync('/assets/plants/sky_1k.hdr').catch(error => {
    sky = undefined;
    throw error;
  });
  // The renderers each build their own environment map from the decoded HDR.
  return sky.then(texture => texture.clone());
}
