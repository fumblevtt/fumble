import { isToken, type TokenProps, type TokenRecord } from '@fumblevtt/shared';
import { asAssetId, type ChangeSet } from '@drawback/core';
import { TokenLibrary } from '@server/storage/token-library';
import { BoardAssets } from './assets';
import type { SceneHost } from './scene-host';

type Projected = { props: TokenProps; asset?: { id: string; src: string; mime: string } };

function project(host: SceneHost, token: TokenRecord): Projected {
  const { templateId } = token.props;
  const template = templateId ? TokenLibrary.find(host.roomId, templateId) : null;
  if (!template) {
    if (templateId && TokenLibrary.isTrashed(host.roomId, templateId))
      return { props: token.props };
    return { props: templateId ? { ...token.props, templateId: null } : token.props };
  }
  const stored = template.image ? BoardAssets.storeDataUrl(host.roomId, template.image) : null;
  const assetId = stored ? `portrait-${stored.hash.slice(0, 32)}` : undefined;
  const appearance = {
    name: template.name,
    crop: template.crop,
    ringColor: template.ringColor,
    ringWidth: template.ringWidth,
    ...(assetId ? { assetId } : {}),
  };
  return {
    props: { templateId, appearance },
    ...(stored && assetId ? { asset: { id: assetId, src: stored.src, mime: stored.mime } } : {}),
  };
}

/** Brings placed tokens in line with their library templates. */
export function reprojectTokens(host: SceneHost, ids?: ReadonlySet<string>): boolean {
  const { editor } = host;
  const updates = editor.elements
    .query({ includeHidden: true })
    .filter(isToken)
    .filter((token) => !ids || ids.has(token.id))
    .flatMap((token) => {
      const projected = project(host, token);
      return JSON.stringify(projected.props) === JSON.stringify(token.props)
        ? []
        : [{ token, projected }];
    });
  if (updates.length === 0) return false;

  editor.transact(
    (transaction) => {
      for (const { token, projected } of updates) {
        const { asset } = projected;
        if (asset && !transaction.assets.get(asAssetId(asset.id))) {
          transaction.assets.create({
            id: asAssetId(asset.id),
            status: 'ready',
            src: asset.src,
            mime: asset.mime,
          });
        }
        transaction.elements.update(token.id, { props: projected.props });
      }
    },
    { history: 'skip' },
  );
  return true;
}

export function tokenIdsIn(changeSet: ChangeSet): Set<string> {
  const ids = new Set<string>();
  for (const operation of changeSet.ops) {
    if (
      operation.op === 'put' &&
      operation.record.kind === 'element' &&
      isToken(operation.record)
    ) {
      ids.add(operation.record.id);
    }
    if (operation.op === 'patch' && operation.kind === 'element') {
      if (Object.keys(operation.set).some((path) => path.startsWith('props')))
        ids.add(operation.id);
    }
  }
  return ids;
}
