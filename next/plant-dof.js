import DepthOfFieldNode from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { HalfFloatType, NodeMaterial, NodeUpdateType, QuadMesh, RedFormat, RendererUtils, RenderTarget, TempNode } from 'three/webgpu';
import { Fn, If, Loop, convertToTexture, float, max, nodeObject, passTexture, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';

// Three r181's near-field blur uses a 13-tap Gaussian with sigma 7/3.
const nearWeights = Array.from({ length: 7 }, (_, i) => Math.exp(-.5 * (i / (7 / 3)) ** 2) * (.39894 / (7 / 3)));

class NearFieldHorizontal extends TempNode {
  constructor(source, texelSize) {
    super('vec4');
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.source = source;
    this.texelSize = texelSize;
    this.target = new RenderTarget(1, 1, { format: RedFormat, type: HalfFloatType, depthBuffer: false });
    this.target.texture.name = 'Plants.NearFieldHorizontal';
    this.output = passTexture(this, this.target.texture);
    this.material = new NodeMaterial();
    this.quad = new QuadMesh(this.material);
  }

  setup(builder) {
    this.material.fragmentNode = Fn(() => {
      const coord = uv();
      const sum = this.source.sample(coord).r.mul(nearWeights[0]).toVar();
      // At a texel center, a bilinear read combines two adjacent taps.
      for (let i = 1; i < nearWeights.length; i += 2) {
        const weight = nearWeights[i] + nearWeights[i + 1];
        const offset = vec2(this.texelSize.x.mul(i + nearWeights[i + 1] / weight), 0);
        sum.addAssign(this.source.sample(coord.add(offset)).r.add(this.source.sample(coord.sub(offset)).r).mul(weight));
      }
      return vec4(sum, 0, 0, 1);
    })().context(builder.getSharedContext());
    this.material.needsUpdate = true;
    return this.output;
  }

  updateBefore({ renderer }) {
    const { width, height } = this.source.value.image;
    this.target.setSize(width, height);
    this.rendererState = RendererUtils.resetRendererState(renderer, this.rendererState);
    try {
      renderer.setRenderTarget(this.target);
      this.quad.render(renderer);
    } finally {
      RendererUtils.restoreRendererState(renderer, this.rendererState);
    }
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
  }
}

class PlantDepthOfField extends DepthOfFieldNode {
  setup(builder) {
    const output = super.setup(builder);
    this.nearHorizontal ??= new NearFieldHorizontal(this._CoCTextureNode, this._invSize);
    const horizontal = this.nearHorizontal.output;
    // Run the vertical kernel directly into the half-size CoC target. Linear
    // downsampling commutes with the vertical filter, saving a fullscreen pass.
    this._CoCBlurredMaterial.fragmentNode = Fn(() => {
      const coord = uv();
      const sum = horizontal.sample(coord).r.mul(nearWeights[0]).toVar();
      for (let i = 1; i < nearWeights.length; i++) {
        const offset = vec2(0, this._invSize.y.mul(i));
        sum.addAssign(horizontal.sample(coord.add(offset)).r.add(horizontal.sample(coord.sub(offset)).r).mul(nearWeights[i]));
      }
      return vec4(sum, 0, 0, 1);
    })().context(builder.getSharedContext());
    this._CoCBlurredMaterial.colorNode = null;
    const { points64, points16 } = this._generateKernels();
    const offsets64 = uniformArray(points64);
    const offsets16 = uniformArray(points16);

    // Three r181 runs the entire blur kernel even when the radius is zero.
    // In that case every tap reads the same pixel, so one read yields the same result.
    const blur64 = Fn(() => {
      const coord = uv();
      const radius = this._CoCTextureNode.sample(coord).r.toVar();
      const color = this.textureNode.sample(coord).rgb.toVar();
      If(radius.notEqual(0), () => {
        color.assign(0);
        const step = this._invSize.mul(this.bokehScaleNode).mul(radius);
        // The plant bokeh radius is at most 1.3 input pixels. These bilinear
        // probes cover every texel the kernel could reach. A transparent patch
        // can skip the entire kernel while keeping the radius for compositing.
        const coverage = float(0).toVar();
        for (const y of [-1.5, 0, 1.5]) {
          for (const x of [-1.5, 0, 1.5]) {
            coverage.addAssign(this.textureNode.sample(coord.add(this._invSize.mul(vec2(x, y)))).a);
          }
        }
        If(coverage.greaterThan(0), () => {
          Loop(64, ({ i }) => {
            color.addAssign(this.textureNode.sample(coord.add(step.mul(offsets64.element(i)))).rgb);
          });
          color.divAssign(64);
        });
      });
      return vec4(color, radius);
    });

    const blur16 = Fn(() => {
      const coord = uv();
      const center = this._blur64TextureNode.sample(coord).toVar();
      const color = center.rgb.toVar();
      If(center.a.notEqual(0), () => {
        const step = this._invSize.mul(this.bokehScaleNode).mul(center.a);
        // The first blur texture is half resolution, so four probes cover this
        // kernel. Its alpha carries the blur radius, so test the RGB channels.
        const coverage = vec3(0).toVar();
        for (const y of [-1.5, 1.5]) {
          for (const x of [-1.5, 1.5]) {
            coverage.addAssign(this._blur64TextureNode.sample(coord.add(this._invSize.mul(vec2(x, y)))).rgb);
          }
        }
        If(coverage.x.add(coverage.y).add(coverage.z).greaterThan(0), () => {
          Loop(16, ({ i }) => {
            const tap = this._blur64TextureNode.sample(coord.add(step.mul(offsets16.element(i))));
            color.assign(max(color, tap.rgb));
          });
        });
      });
      return vec4(color, center.a);
    });

    const context = builder.getSharedContext();
    this._blur64Material.fragmentNode = blur64().context(context);
    this._blur16Material.fragmentNode = blur16().context(context);
    return output;
  }

  dispose() {
    this.nearHorizontal?.dispose();
    super.dispose();
  }
}

export function plantDepthOfField(color, depth, focus, focalLength, scale) {
  return nodeObject(new PlantDepthOfField(convertToTexture(color), depth, focus, focalLength, scale));
}
