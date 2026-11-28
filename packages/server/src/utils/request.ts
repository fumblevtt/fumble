/** The protocol the client used: a reverse proxy, such as one ending TLS, reports it in x-forwarded-proto. */
export function requestProtocol(request: Request): string {
  return (
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    new URL(request.url).protocol.slice(0, -1)
  );
}

export function requestHost(request: Request): string {
  return (
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || new URL(request.url).host
  );
}

/** Secure cookies only reach the server over https; plain http (e.g. a local network) would drop them. */
export const isSecureRequest = (request: Request) => requestProtocol(request) === 'https';
