import type { Roll, SheetRollRequest } from '@fumblevtt/sdk';
import { isJsonObject, WebsocketEvents } from '@fumblevtt/shared';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { queryClient } from '@client/lib/queryClient';
import type { LoadedSheetModule } from '@client/lib/sheetModule';
import { useRollModeStore } from '@client/stores/rollMode';
import { tabKey, useTabsStore } from '@client/stores/tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { characterQueryOptions } from '../api/characters';
import { createPatchSaver } from '../utils/patchSaver';

const SAVE_DELAY_MS = 500;

export function useCharacterActions(characterId: string, sheetModule: LoadedSheetModule) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { socket } = useRoomSocket();
  const { queryKey } = characterQueryOptions(roomId, characterId);
  const showSaveError = (message: string) =>
    showToast({ intent: 'error', title: t('characters.error.save'), text: message });

  const [saver] = useState(() => {
    const refetch = () => void queryClient.invalidateQueries({ queryKey });
    let refetchAfterSave = false;
    const patches = createPatchSaver(
      (patch, data) =>
        socket.emit(
          WebsocketEvents.CHARACTER_UPDATE,
          { id: characterId, patch, name: sheetModule.getName(data) },
          (result) => {
            if ('error' in result) showSaveError(result.error);
            if (refetchAfterSave) {
              refetchAfterSave = false;
              refetch();
            }
          },
        ),
      SAVE_DELAY_MS,
    );
    return {
      ...patches,
      reconcile: () => {
        if (patches.flush()) refetchAfterSave = true;
        /** After a reconnect: send what was typed offline, then catch up with everyone else's edits. */
        else refetch();
      },
    };
  });
  // Closing the tab (or leaving the room) sends a change still waiting for its delay.
  useEffect(() => () => void saver.flush(), [saver]);
  useEffect(() => {
    socket.on('connect', saver.reconcile);
    return () => {
      socket.off('connect', saver.reconcile);
    };
  }, [socket, saver]);

  const onChange = (update: (current: unknown) => unknown) => {
    const current = queryClient.getQueryData(queryKey);
    if (!current) return;
    const data = update(current.data);
    if (!isJsonObject(data)) return showSaveError(t('characters.error.invalidSheetData'));
    queryClient.setQueryData(queryKey, { ...current, data });
    saver.schedule(current.data, data);
    // An edited sheet keeps its tab.
    tabs.getState().keep(tabKey({ kind: 'character', id: characterId }));
  };

  const roll = (request: SheetRollRequest) =>
    new Promise<Roll>((resolve, reject) =>
      socket.emit(
        WebsocketEvents.ROLL,
        { ...request, characterId, whisper: useRollModeStore.getState().whisper },
        (result) => {
          if (!('error' in result)) return resolve(result);
          // The host reports the failure; rejecting only stops the sheet's follow-up.
          showToast({
            intent: 'error',
            title: t('characters.error.roll', { label: request.label }),
            text: result.error,
          });
          reject(new Error(result.error));
        },
      ),
    );

  return { onChange, roll };
}
