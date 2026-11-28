import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { hashKey } from '@tanstack/react-query';

/** Call only while nothing of the room's view is shown: removing watched queries cancels them. */
export function clearPlayerSession(roomId: string) {
  // Shown by the join page, so refetched rather than removed.
  const shown = [queryKeys.room(roomId).detail, queryKeys.room(roomId).users];
  const shownHashes = new Set(shown.map((queryKey) => hashKey(queryKey)));
  queryClient.removeQueries({
    queryKey: queryKeys.room(roomId).all,
    predicate: (query) => !shownHashes.has(query.queryHash),
  });
  for (const queryKey of shown) void queryClient.invalidateQueries({ queryKey });
}
