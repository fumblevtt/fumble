import { userAvatarProps } from '@client/utils/userAppearance';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { bumpVersion } from '@excalidraw/excalidraw';
import { type ExcalidrawImperativeAPI, type UIAppState } from '@excalidraw/excalidraw/types';
import { fullName, isRoomAdmin, type LayeredElement, Layers } from '@fumblevtt/shared';
import { AvatarGroup, AvatarGroupItem, ToggleButton, Tooltip } from '@fluentui/react-components';
import {
  BoardGamesFilled,
  BoardGamesRegular,
  BotFilled,
  BotRegular,
  MapFilled,
  MapRegular,
} from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { useActiveLayer } from '../stores/activeLayer';

export interface RenderCustomStatsProps {
  api: ExcalidrawImperativeAPI | null;
  roomId: string;
  /** The element as stored, for its layer and owner. */
  stored: (id: string) => LayeredElement | undefined;
  appState: UIAppState;
}

export const LAYERS = [
  { id: Layers.Token, label: 'board.layers.token', Icon: BotRegular, ActiveIcon: BotFilled },
  {
    id: Layers.GM,
    label: 'board.layers.gm',
    Icon: BoardGamesRegular,
    ActiveIcon: BoardGamesFilled,
  },
  {
    id: Layers.Background,
    label: 'board.layers.background',
    Icon: MapRegular,
    ActiveIcon: MapFilled,
  },
] as const;

export function RenderCustomStats({ api, roomId, stored, appState }: RenderCustomStatsProps) {
  const { t } = useTranslation();
  const { data: users } = useRoomUsers(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const activeLayer = useActiveLayer((state) => state.layer);
  const setActiveLayer = useActiveLayer((state) => state.setLayer);

  const selectedElementIds = Object.entries(appState.selectedElementIds)
    .filter(([, selected]) => selected)
    .map(([id]) => id);
  const selectedElementIdSet = new Set(selectedElementIds);

  const selectedLayers = new Set(selectedElementIds.map((id) => stored(id)?.customData?.layerId));
  const selectedOwnerIds = Array.from(
    new Set(selectedElementIds.map((id) => stored(id)?.customData?.ownerId)),
  );
  const selectedOwnerId = selectedOwnerIds.length === 1 ? selectedOwnerIds[0] : '';

  const updateCustomData = (key: 'layerId' | 'ownerId', value: string) => {
    if (!api) return;
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((element) => {
        if (!selectedElementIdSet.has(element.id)) return element;
        const updated = { ...element, customData: { ...element.customData, [key]: value } };
        bumpVersion(updated);
        return updated;
      }),
      // Committed now, so it is sent now, and can be undone.
      captureUpdate: 'IMMEDIATELY',
    });
  };

  if (!isRoomAdmin(me?.permission)) return null;

  const layerButtons = (isActive: (layer: Layers) => boolean, onPick: (layer: Layers) => void) => (
    <div className="flex flex-row items-center">
      {LAYERS.map(({ id, label, Icon, ActiveIcon }) => (
        <Tooltip
          key={id}
          withArrow
          content={t(label)}
          relationship="label"
          positioning="below"
        >
          <ToggleButton
            icon={isActive(id) ? <ActiveIcon /> : <Icon />}
            appearance="subtle"
            shape="square"
            checked={isActive(id)}
            size="large"
            onClick={() => onPick(id)}
          />
        </Tooltip>
      ))}
    </div>
  );

  return (
    <div style={{ marginTop: 12 }}>
      <div
        className="exc-stats__row exc-stats__row--heading"
        style={{ gridTemplateColumns: 'repeat(1, 1fr)' }}
      >
        VTT
      </div>
      <div className="flex flex-col gap-1">
        <div>{t('board.stats.activeLayer')}</div>
        {layerButtons((id) => id === activeLayer, setActiveLayer)}
      </div>
      {selectedElementIds.length > 0 && (
        <div className="flex flex-col gap-1">
          <div>{t('board.stats.layer')}</div>
          {layerButtons(
            (id) => selectedLayers.has(id),
            (id) => updateCustomData('layerId', id),
          )}

          <div>{t('board.stats.owner')}</div>
          <AvatarGroup
            layout="spread"
            size={28}
            role="radiogroup"
            aria-label={t('board.stats.owner')}
          >
            {users?.map((user) => {
              const isOwner = user.id === selectedOwnerId;
              return (
                <Tooltip
                  key={user.id}
                  withArrow
                  content={fullName(user)}
                  relationship="label"
                  positioning="below"
                >
                  <AvatarGroupItem
                    {...userAvatarProps(user)}
                    active={isOwner ? 'active' : 'inactive'}
                    activeAppearance="ring"
                    role="radio"
                    aria-checked={isOwner}
                    tabIndex={0}
                    style={{ cursor: 'pointer' }}
                    onClick={() => updateCustomData('ownerId', user.id)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      updateCustomData('ownerId', user.id);
                    }}
                  />
                </Tooltip>
              );
            })}
          </AvatarGroup>
        </div>
      )}
    </div>
  );
}
