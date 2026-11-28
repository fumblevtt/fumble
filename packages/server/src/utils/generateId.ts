export function generateId(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);

  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
