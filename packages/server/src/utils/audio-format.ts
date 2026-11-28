const ascii = (head: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...head.subarray(from, to));

const MP4_BRANDS = ['M4A ', 'M4B ', 'mp41', 'mp42', 'isom', 'iso2', 'dash'];

const AUDIO_FORMATS = [
  { type: 'audio/ogg', extension: 'ogg', matches: (h: Uint8Array) => ascii(h, 0, 4) === 'OggS' },
  { type: 'audio/flac', extension: 'flac', matches: (h: Uint8Array) => ascii(h, 0, 4) === 'fLaC' },
  {
    type: 'audio/wav',
    extension: 'wav',
    matches: (h: Uint8Array) => ascii(h, 0, 4) === 'RIFF' && ascii(h, 8, 12) === 'WAVE',
  },
  {
    type: 'audio/webm',
    extension: 'webm',
    matches: (h: Uint8Array) => h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3,
  },
  {
    type: 'audio/mp4',
    extension: 'm4a',
    matches: (h: Uint8Array) => ascii(h, 4, 8) === 'ftyp' && MP4_BRANDS.includes(ascii(h, 8, 12)),
  },
  {
    type: 'audio/aac',
    extension: 'aac',
    matches: (h: Uint8Array) => h[0] === 0xff && ((h[1] ?? 0) & 0xf6) === 0xf0,
  },
  {
    type: 'audio/mpeg',
    extension: 'mp3',
    matches: (h: Uint8Array) =>
      ascii(h, 0, 3) === 'ID3' ||
      (h[0] === 0xff && ((h[1] ?? 0) & 0xe0) === 0xe0 && ((h[1] ?? 0) & 0x06) !== 0),
  },
];

export const audioFormat = (head: Uint8Array) => AUDIO_FORMATS.find(({ matches }) => matches(head));

export const AUDIO_EXTENSIONS = AUDIO_FORMATS.map(({ extension }) => `.${extension}`);

export const audioTypeOf = (file: string) =>
  AUDIO_FORMATS.find((format) => file.endsWith(`.${format.extension}`))?.type;
