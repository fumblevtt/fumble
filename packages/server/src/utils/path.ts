import { BadRequestError } from '@server/exceptions';

export function validatePath(path: string): string[] {
  if (path === '/') return [];

  const segments = (path.startsWith('/') ? path.slice(1) : path).split('/');
  const isInvalid = (segment: string) =>
    segment === '' || segment === '.' || segment === '..' || segment.includes('\\');
  if (segments.some(isInvalid)) throw new BadRequestError('Invalid path segment');

  return segments;
}
