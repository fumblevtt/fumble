import { requestHost, requestProtocol } from '@server/utils/request';

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null) return true;

  try {
    const protocol = requestProtocol(request);
    if (protocol !== 'http' && protocol !== 'https') return false;
    return new URL(origin).origin === new URL(`${protocol}://${requestHost(request)}`).origin;
  } catch {
    return false;
  }
}
