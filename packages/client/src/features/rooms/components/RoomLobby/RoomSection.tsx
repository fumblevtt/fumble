import type { RoomListItemDTO } from '@server/modules/room/model';
import { CounterBadge, Subtitle2 } from '@fluentui/react-components';
import { ChevronDown20Regular, ChevronRight20Regular } from '@fluentui/react-icons';
import { useId } from 'react';
import { roomsCollection } from '@client/features/rooms/api/rooms';
import { type LobbySection, useLobbyStore } from '@client/stores/lobby';
import { RoomCard } from '../RoomCard/RoomCard';
import { useRoomLobbyStyles } from './RoomLobby.styles';

export interface RoomSectionProps {
  section: LobbySection;
  title: string;
  rooms: RoomListItemDTO[];
}

export function RoomSection({ section, title, rooms }: RoomSectionProps) {
  const classes = useRoomLobbyStyles();
  const gridId = useId();
  const expanded = useLobbyStore((state) => !state.collapsed.includes(section));
  const toggle = useLobbyStore((state) => state.toggle);

  if (rooms.length === 0) return null;

  return (
    <section className={classes.roomSection}>
      <h2 className={classes.roomSectionHeading}>
        <button
          type="button"
          className={classes.roomSectionToggle}
          aria-expanded={expanded}
          aria-controls={gridId}
          onClick={() => toggle(section)}
        >
          {expanded ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
          <Subtitle2>{title}</Subtitle2>
          <CounterBadge
            count={rooms.length}
            appearance="ghost"
            color="informative"
            overflowCount={999}
          />
        </button>
      </h2>
      {expanded && (
        <div
          id={gridId}
          className={classes.grid}
        >
          {rooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              creatorName={room.isCreator ? undefined : room.creatorName}
              onDelete={(id) => roomsCollection.delete(id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
