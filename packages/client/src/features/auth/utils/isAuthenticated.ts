import { accountProfileQueryOptions } from '@client/api/account/useProfile';
import { queryClient } from '@client/lib/queryClient';

export async function isAuthenticated() {
  try {
    const result = await queryClient.query(accountProfileQueryOptions);
    return result != null;
  } catch {
    return false;
  }
}
