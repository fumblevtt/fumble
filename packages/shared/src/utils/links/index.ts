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
