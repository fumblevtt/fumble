export function getRoomImageSrc(image?: string | null) {
  if (!image) return '';

  if (
    image.startsWith('blob:') ||
    image.startsWith('data:') ||
    image.startsWith('http://') ||
    image.startsWith('https://')
  ) {
    return image;
  }

  const roomFile = /^\/([^/]+)\/([^/]+)$/.exec(image);
  if (roomFile) return `/api/rooms/${roomFile[1]}/assets/${roomFile[2]}`;

  return `/api/assets${image}`;
}
