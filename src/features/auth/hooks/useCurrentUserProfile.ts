import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { getCurrentUserProfileApi } from '../api/authApi';

export function useCurrentUserProfile() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.auth.me(user?.id, activeRole),
    queryFn: ({ signal }) => getCurrentUserProfileApi(signal),
    enabled: status === 'authenticated' && Boolean(user?.id),
  });
}
