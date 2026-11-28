import { queryOptions, useQuery } from '@tanstack/react-query';
import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';

const CLOSED = { signUpEnabled: false, providers: [] };

export const authOptionsQueryOptions = queryOptions({
  queryKey: queryKeys.account.authOptions,
  queryFn: async () => {
    const { data } = await accountClient.auth.options.get();
    return data ?? CLOSED;
  },
  staleTime: Infinity,
  retry: false,
});

export const useAuthOptions = () => useQuery(authOptionsQueryOptions);
