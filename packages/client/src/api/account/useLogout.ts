import { mutationKeys } from '@client/api/mutationKeys';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';

export function useAccountLogout() {
  const navigate = useNavigate();

  return useMutation({
    mutationKey: mutationKeys.account.logout,
    mutationFn: async () => (await accountClient.auth.logout.post()).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.me });
      return navigate({ to: '/' });
    },
  });
}
