import { cropRegion } from '@client/utils/crop';
import { initialsOf, readableTextColor } from '@client/utils/userAppearance';
import { TOKEN_TYPE, type Rgb, type TokenRecord } from '@fumblevtt/shared';
import { defineRenderer } from '@drawback/canvas';

const TOKEN_PIXELS = 256;

const css = ({ r, g, b }: Rgb) => `rgb(${r}, ${g}, ${b})`;

export function createTokenRenderer(ringRgb: (ringColor: string) => Rgb) {
  return defineRenderer<TokenRecord>(TOKEN_TYPE, {
    draw(context, token, renderContext) {
      const { appearance } = token.props;
      const size = Math.min(token.w, token.h);
      const radius = size / 2;
      const ring = Math.min(radius, (appearance.ringWidth / TOKEN_PIXELS) * size);
      const inner = radius - ring;
      const color = ringRgb(appearance.ringColor);
      const cx = token.w / 2;
      const cy = token.h / 2;

      // Tokens keep their (already theme-aware) colors and portraits under the dark-mode filter.
      context.save();
      context.filter = renderContext.imageFilter;
      const pixels = inner * 2 * renderContext.zoom * renderContext.pixelRatio;
      const image = appearance.assetId
        ? renderContext.assets.image(appearance.assetId, { width: pixels, height: pixels })
        : undefined;
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      if (image?.source) context.arc(cx, cy, inner, 0, Math.PI * 2, true);
      context.fillStyle = css(color);
      context.fill();

      context.save();
      context.beginPath();
      context.arc(cx, cy, inner, 0, Math.PI * 2);
      context.clip();
      if (image?.source) {
        // The crop is in natural pixels; `source` may be a downscaled copy.
        const region = cropRegion(image.width, image.height, appearance.crop);
        const s = image.scale;
        context.drawImage(
          image.source,
          region.x * s,
          region.y * s,
          region.width * s,
          region.height * s,
          cx - inner,
          cy - inner,
          inner * 2,
          inner * 2,
        );
      } else {
        context.fillStyle = readableTextColor(color);
        context.font = `600 ${inner * 0.8}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(initialsOf(appearance.name), cx, cy);
      }
      context.restore();
      context.restore();
    },
  });
}
