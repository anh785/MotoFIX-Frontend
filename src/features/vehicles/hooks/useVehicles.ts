import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { CreateVehicleRequest, UpdateVehicleRequest, Vehicle } from '@/types/vehicle';
import { resolveActiveRole } from '@/utils/roles';
import {
  createVehicleApi,
  deleteVehicleApi,
  getMyVehiclesApi,
  updateVehicleApi,
} from '../api/vehicleApi';

export const VEHICLES_STALE_TIME_MS = 5 * 60_000;

export function useVehicles(enabled = true) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.vehicles.list(user?.id, activeRole),
    queryFn: ({ signal }) => getMyVehiclesApi(signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && activeRole === 'CUSTOMER' && enabled,
    staleTime: VEHICLES_STALE_TIME_MS,
  });
}

export function useCreateVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const queryKey = queryKeys.vehicles.list(user?.id, activeRole);

  return useMutation({
    mutationFn: (payload: CreateVehicleRequest) => createVehicleApi(payload),
    onSuccess: (created) => {
      queryClient.setQueryData<Vehicle[]>(queryKey, (prev) =>
        prev ? [created, ...prev] : [created],
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useUpdateVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const queryKey = queryKeys.vehicles.list(user?.id, activeRole);

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateVehicleRequest }) =>
      updateVehicleApi(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData<Vehicle[]>(queryKey, (prev) =>
        prev ? prev.map((item) => (item.id === updated.id ? updated : item)) : [updated],
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useDeleteVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const queryKey = queryKeys.vehicles.list(user?.id, activeRole);

  return useMutation({
    mutationFn: (id: string) => deleteVehicleApi(id),
    onSuccess: (_res, deletedId) => {
      queryClient.setQueryData<Vehicle[]>(queryKey, (prev) =>
        prev ? prev.filter((item) => item.id !== deletedId) : [],
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}
