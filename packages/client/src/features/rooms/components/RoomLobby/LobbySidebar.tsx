import { Button, Caption1, Caption1Strong, mergeClasses } from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { Link } from '@tanstack/react-router';
import type { RoomListItemDTO } from '@server/modules/room/model';
import { useId } from 'react';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { useTranslation } from 'react-i18next';
import type { LobbyFilter } from '@client/stores/lobby';
import type { NextGameInfo } from '../RoomCard/RoomCard.utils';
import { MOBILE_QUERY, useRoomLobbyStyles } from './RoomLobby.styles';

export const FILTERS: readonly LobbyFilter[] = ['all', 'own', 'joined'];

export const FILTER_LABELS: Record<LobbyFilter, string> = {
  all: 'lobby.filter.all',
  own: 'lobby.ownRooms',
  joined: 'lobby.joinedRooms',
};

export interface AgendaEntry {
  room: RoomListItemDTO;
  nextGame: NextGameInfo;
}

export interface LobbySidebarProps {
  filter: LobbyFilter;
  counts: Record<LobbyFilter, number>;
  showFilters: boolean;
  agenda: AgendaEntry[];
  onFilterChange: (filter: LobbyFilter) => void;
  onCreate: () => void;
}

export function LobbySidebar({
  filter,
  counts,
  showFilters,
  agenda,
  onFilterChange,
  onCreate,
}: LobbySidebarProps) {
  const { t } = useTranslation();
  const classes = useRoomLobbyStyles();
  const agendaId = useId();
  const compact = useMediaQuery(MOBILE_QUERY);

  return (
    <nav
      className={classes.sidebar}
      aria-label={t('lobby.title')}
    >
      {!compact && (
        <Button
          appearance="primary"
          size="large"
          icon={<Add20Regular />}
          onClick={onCreate}
        >
          {t('lobby.newRoom')}
        </Button>
      )}

      {showFilters && (
        <div className={classes.filters}>
          {FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              className={mergeClasses(classes.filter, option === filter && classes.filterActive)}
              aria-pressed={option === filter}
              disabled={counts[option] === 0}
              onClick={() => onFilterChange(option)}
            >
              <span className={classes.filterLabel}>{t(FILTER_LABELS[option])}</span>
              <span className={classes.filterCount}>{counts[option]}</span>
            </button>
          ))}
        </div>
      )}

      {agenda.length > 0 && (
        <section
          className={classes.agenda}
          aria-labelledby={agendaId}
        >
          <Caption1Strong
            as="h2"
            id={agendaId}
            className={classes.agendaTitle}
          >
            {t('lobby.agenda')}
          </Caption1Strong>
          {agenda.map(({ room, nextGame }) => (
            <Link
              key={room.id}
              to="/room/$id/join"
              params={{ id: room.id }}
              className={classes.agendaItem}
            >
              <Caption1 className={classes.agendaWhen}>{nextGame.shortLabel}</Caption1>
              <span className={classes.agendaName}>{room.name}</span>
            </Link>
          ))}
        </section>
      )}
    </nav>
  );
}
