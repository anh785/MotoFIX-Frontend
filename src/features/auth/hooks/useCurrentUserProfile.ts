import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { UpdateUserProfileRequest, UserProfileResponse } from '@/types/auth';
import { resolveActiveRole } from '@/utils/roles';
import { getCurrentUserProfileApi, updateUserProfileApi } from '../api/authApi';

export const PROFILE_STALE_TIME_MS = 5 * 60_000;

export function useCurrentUserProfile() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.auth.me(user?.id, activeRole),
    queryFn: ({ signal }) => getCurrentUserProfileApi(signal),
    enabled: status === 'authenticated' && Boolean(user?.id),
    staleTime: PROFILE_STALE_TIME_MS,
  });
}

export function useUpdateUserProfile() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: UpdateUserProfileRequest) => updateUserProfileApi(payload),
    onSuccess: (updated: UserProfileResponse) => {
      queryClient.setQueryData(queryKeys.auth.me(updated.id, activeRole), updated);
      if (user) {
        updateUser({
          ...user,
          fullName: updated.fullName,
          roles: updated.roles,
          currentRole: updated.currentRole,
          gender: updated.gender,
        });
      }
    },
  });
}
