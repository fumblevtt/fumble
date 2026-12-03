const regions = new WeakMap<Document, HTMLElement>();

function regionOf(document: Document) {
  const existing = regions.get(document);
  if (existing) return existing;
  const region = document.createElement('div');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  Object.assign(region.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap',
  });
  document.body.append(region);
  regions.set(document, region);
  return region;
}

export function announce(message: string) {
  const region = regionOf(document);
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}
