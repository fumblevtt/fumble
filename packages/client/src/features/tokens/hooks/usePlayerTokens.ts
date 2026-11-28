import { useTokenMutations, useTokens } from '@client/api/tokens';
import { queryKeys } from '@client/api/queryKeys';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { showToast } from '@client/components/Toast/toast.service';
import { importTokenImage } from '@client/utils/userAppearance';
import {
  createPlayerTokenTemplate,
  Permission,
  type TokenLibraryEntry,
  type TokenPlayer,
} from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { useTranslation } from 'react-i18next';
import { fileSafeName, uniqueName } from '@client/components/Explorer/tree';

export type { TokenPlayer };

const creating = new Map<string, Promise<TokenLibraryEntry>>();

export function usePlayerTokens(roomId: string, enabled = true) {
  const { t } = useTranslation();
  const { data: users } = useRoomUsers(roomId);
  const { data: entries = [] } = useTokens(roomId, enabled);
  const { create } = useTokenMutations(roomId);
  const players: TokenPlayer[] =
    users?.filter(
      (user) => user.permission === Permission.Player || user.permission === Permission.Assistant,
    ) ?? [];
  const tokenOf = (playerId: string) => entries.find((entry) => entry.token?.playerId === playerId);

  const importAvatar = async (player: TokenPlayer) => {
    if (!player.avatarUrl) return null;
    try {
      return await importTokenImage(player.avatarUrl);
    } catch (error) {
      console.error('Failed to import player avatar', error);
      showToast({ intent: 'warning', title: t('tokens.errors.playerAvatar') });
      return null;
    }
  };

  const createToken = async (player: TokenPlayer) => {
    const template = createPlayerTokenTemplate(player, await importAvatar(player));
    const name = uniqueName(
      fileSafeName(template.name, t('tokens.new')),
      entries.filter((entry) => entry.parentPath === null).map((entry) => entry.name),
    );
    const entry = await create.mutateAsync({
      name,
      parentPath: null,
      isFolder: false,
      token: { ...template, name },
    });
    queryClient.setQueryData<TokenLibraryEntry[]>(queryKeys.room(roomId).tokens, (old = []) => [
      ...old,
      entry,
    ]);
    return entry;
  };

  const ensure = (player: TokenPlayer): Promise<TokenLibraryEntry> => {
    const existing = tokenOf(player.id);
    if (existing) return Promise.resolve(existing);
    const key = `${roomId}:${player.id}`;
    const pending = creating.get(key) ?? createToken(player).finally(() => creating.delete(key));
    creating.set(key, pending);
    return pending;
  };

  return { players, tokenOf, ensure };
}
