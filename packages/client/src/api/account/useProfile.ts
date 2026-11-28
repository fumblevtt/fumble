import { queryOptions, useQuery } from '@tanstack/react-query';
import { accountClient, hasAccountSession } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';

export const accountProfileQueryOptions = queryOptions({
  queryKey: queryKeys.account.me,
  queryFn: async () => {
    if (!hasAccountSession()) return null;
    const { data } = await accountClient.auth.me.get();
    return data ?? null;
  },
  staleTime: () => 10 * 60 * 1000,
  retry: false,
});

export const useAccountProfile = () => useQuery(accountProfileQueryOptions);
