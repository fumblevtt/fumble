import { mutationKeys } from '@client/api/mutationKeys';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { playerClient } from '@client/api/clients/player';

export function usePlayerLogout(roomId: string) {
  const navigate = useNavigate();

  return useMutation({
    mutationKey: mutationKeys.room(roomId).logout,
    mutationFn: async () => (await playerClient.rooms({ id: roomId }).logout.post()).data,
    onSuccess: () => navigate({ to: '/room/$id/join', params: { id: roomId } }),
  });
}
