import { QueryClient } from '@tanstack/query-core';

export const queryClient = new QueryClient();

// Socket events invalidate room data when it changes, and all of it after a reconnect.
queryClient.setQueryDefaults(['room'], { staleTime: Infinity });
