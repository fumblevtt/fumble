import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { queryOptions } from '@tanstack/react-query';

export const setupStatusQueryOptions = queryOptions({
  queryKey: queryKeys.account.setup,
  queryFn: async () => {
    const { data } = await accountClient.setup.get();
    return data ?? { required: false };
  },
  staleTime: Infinity,
  retry: false,
});

export async function isSetupRequired() {
  const { required } = await queryClient.query(setupStatusQueryOptions);
  return required;
}
