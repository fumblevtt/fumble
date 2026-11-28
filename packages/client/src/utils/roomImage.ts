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

  return `/api/assets${image}`;
}
