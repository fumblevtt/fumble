export const APP_LINK_KINDS = ['scene', 'note', 'audio', 'character'] as const;
export type AppLinkKind = (typeof APP_LINK_KINDS)[number];
export type AppLink = { kind: AppLinkKind; id: string };

const APP_LINK = /^fumble:\/\/(scene|note|audio|character)\/([\w-]+)$/;

export const appLink = (kind: AppLinkKind, id: string) => `fumble://${kind}/${id}`;

export function parseAppLink(link: string | null | undefined): AppLink | null {
  const match = APP_LINK.exec(link?.trim() ?? '');
  if (!match?.[1] || !match[2]) return null;
  return { kind: match[1] as AppLinkKind, id: match[2] };
}

const ELEMENT_LINK_PATH = /^\/room\/([^/]+)\/scene\/([^/]+)\/?$/;

/** A board link to an element: /room/:roomId/scene/:sceneId?element=:elementId on any host. */
export function parseElementLink(
  link: string | null | undefined,
): { roomId: string; sceneId: string; elementId: string } | null {
  if (!link || !URL.canParse(link)) return null;
  const url = new URL(link);
  const match = ELEMENT_LINK_PATH.exec(url.pathname);
  const elementId = url.searchParams.get('element');
  if (!match?.[1] || !match[2] || !elementId) return null;
  return { roomId: match[1], sceneId: match[2], elementId };
}
