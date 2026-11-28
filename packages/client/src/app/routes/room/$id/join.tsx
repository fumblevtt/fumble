import { roomUsersQueryOptions } from '@client/api/room/useRoomUsers';
import { RoomJoin } from '@client/features/rooms/components/RoomJoin/RoomJoin';
import { queryClient } from '@client/lib/queryClient';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/room/$id/join')({
  component: RouteComponent,
  // Fresh: who is online may have changed, e.g. by leaving the room.
  loader: ({ params }) => queryClient.query({ ...roomUsersQueryOptions(params.id), staleTime: 0 }),
});

function RouteComponent() {
  const roomId = Route.useParams({ select: (p) => p.id });
  return <RoomJoin roomId={roomId} />;
}
