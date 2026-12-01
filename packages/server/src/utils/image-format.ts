const startsWith = (head: Uint8Array, bytes: number[]) =>
  bytes.every((byte, index) => head[index] === byte);

const ascii = (head: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...head.subarray(from, to));

const IMAGE_FORMATS = [
  {
    type: 'image/png',
    extension: 'png',
    matches: (h: Uint8Array) => startsWith(h, [0x89, 0x50, 0x4e, 0x47]),
  },
  {
    type: 'image/jpeg',
    extension: 'jpg',
    matches: (h: Uint8Array) => startsWith(h, [0xff, 0xd8, 0xff]),
  },
  { type: 'image/gif', extension: 'gif', matches: (h: Uint8Array) => ascii(h, 0, 4) === 'GIF8' },
  {
    type: 'image/webp',
    extension: 'webp',
    matches: (h: Uint8Array) => ascii(h, 0, 4) === 'RIFF' && ascii(h, 8, 12) === 'WEBP',
  },
  {
    type: 'image/avif',
    extension: 'avif',
    matches: (h: Uint8Array) =>
      ascii(h, 4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(h, 8, 12)),
  },
  {
    type: 'image/heic',
    extension: 'heic',
    matches: (h: Uint8Array) =>
      ascii(h, 4, 8) === 'ftyp' && ['heic', 'heix', 'hevc', 'mif1'].includes(ascii(h, 8, 12)),
  },
  { type: 'image/bmp', extension: 'bmp', matches: (h: Uint8Array) => startsWith(h, [0x42, 0x4d]) },
  {
    type: 'image/x-icon',
    extension: 'ico',
    matches: (h: Uint8Array) => startsWith(h, [0, 0, 1, 0]),
  },
  {
    type: 'image/tiff',
    extension: 'tiff',
    matches: (h: Uint8Array) =>
      startsWith(h, [0x49, 0x49, 0x2a, 0]) || startsWith(h, [0x4d, 0x4d, 0, 0x2a]),
  },
];

export const imageFormat = (head: Uint8Array) => IMAGE_FORMATS.find(({ matches }) => matches(head));

export const imageTypeOf = (file: string) =>
  IMAGE_FORMATS.find((format) => file.endsWith(`.${format.extension}`))?.type;

export const imageExtensions = IMAGE_FORMATS.map(({ extension }) => extension);
