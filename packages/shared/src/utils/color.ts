export type ColorFormat = 'hex' | 'rgb' | 'hsl';
export const COLOR_FORMATS: readonly ColorFormat[] = ['hex', 'rgb', 'hsl'];

export type Rgb = { r: number; g: number; b: number };
export type Hsl = { h: number; s: number; l: number };

export type ChosenColor = `#${string}` | `rgb(${string})` | `hsl(${string})`;

const round = (value: number, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const saturation = s / 100;
  const lightness = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) =>
    Math.round(255 * (lightness - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return { r: channel(0), g: channel(8), b: channel(4) };
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  const h =
    delta === 0
      ? 0
      : max === red
        ? ((green - blue) / delta) % 6
        : max === green
          ? (blue - red) / delta + 2
          : (red - green) / delta + 4;
  return { h: round((h * 60 + 360) % 360, 1), s: round(s * 100, 1), l: round(l * 100, 1) };
}

export function formatColor(rgb: Rgb, format: ColorFormat): ChosenColor {
  if (format === 'rgb') return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  if (format === 'hsl') {
    const { h, s, l } = rgbToHsl(rgb);
    return `hsl(${h}, ${s}%, ${l}%)`;
  }
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
}

const NUMBER = String.raw`(\d{1,3}(?:\.\d+)?)`;
const HEX = /^#([0-9a-f]{6})$/i;
const RGB = new RegExp(String.raw`^rgb\(\s*${NUMBER}\s*,\s*${NUMBER}\s*,\s*${NUMBER}\s*\)$`, 'i');
const HSL = new RegExp(
  String.raw`^hsl\(\s*${NUMBER}(?:deg)?\s*,\s*${NUMBER}%\s*,\s*${NUMBER}%\s*\)$`,
  'i',
);

export function parseColor(
  value: unknown,
): { rgb: Rgb; format: ColorFormat; value: ChosenColor } | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();

  const hex = HEX.exec(text);
  if (hex) {
    const n = parseInt(hex[1], 16);
    const rgb = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    return { rgb, format: 'hex', value: formatColor(rgb, 'hex') };
  }

  const rgbMatch = RGB.exec(text);
  if (rgbMatch) {
    const [r, g, b] = rgbMatch.slice(1, 4).map((n) => Math.round(Number(n)));
    if ([r, g, b].some((n) => n > 255)) return null;
    const rgb = { r, g, b };
    return { rgb, format: 'rgb', value: formatColor(rgb, 'rgb') };
  }

  const hslMatch = HSL.exec(text);
  if (hslMatch) {
    const [h, s, l] = hslMatch.slice(1, 4).map((n) => round(Number(n), 1));
    if (h > 360 || s > 100 || l > 100) return null;
    // Not round-tripped through RGB, which would lose precision.
    return { rgb: hslToRgb({ h, s, l }), format: 'hsl', value: `hsl(${h}, ${s}%, ${l}%)` };
  }
  return null;
}
