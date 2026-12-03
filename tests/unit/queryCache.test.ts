import { describe, expect, it } from 'vitest';
import { clearPrivateQueryCache, queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';

describe('queryKeys & queryClient cache isolation', () => {
  it('scopes auth query keys by userId and role', () => {
    const keyCust = queryKeys.auth.me('user-1', 'CUSTOMER');
    const keyProv = queryKeys.auth.me('user-1', 'PROVIDER');
    const keyOther = queryKeys.auth.me('user-2', 'CUSTOMER');

    expect(keyCust).not.toEqual(keyProv);
    expect(keyCust).not.toEqual(keyOther);
  });

  it('clears all private cached queries on logout', () => {
    const key = queryKeys.auth.me('user-1', 'CUSTOMER');
    queryClient.setQueryData(key, { id: 'user-1', email: 'a@motofix.vn' });
    expect(queryClient.getQueryData(key)).toBeDefined();

    clearPrivateQueryCache();
    expect(queryClient.getQueryData(key)).toBeUndefined();
  });
});
