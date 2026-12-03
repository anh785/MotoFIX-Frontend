import { httpClient } from '@/api/httpClient';
import type { MessageResponse } from '@/types/auth';
import type { CreateVehicleRequest, UpdateVehicleRequest, Vehicle } from '@/types/vehicle';

export async function getMyVehiclesApi(signal?: AbortSignal): Promise<Vehicle[]> {
  const response = await httpClient.get<Vehicle[]>('/users/me/vehicles', { signal });
  return response.data;
}

export async function createVehicleApi(payload: CreateVehicleRequest): Promise<Vehicle> {
  const response = await httpClient.post<Vehicle>('/users/me/vehicles', payload);
  return response.data;
}

export async function updateVehicleApi(
  vehicleId: string,
  payload: UpdateVehicleRequest,
): Promise<Vehicle> {
  const response = await httpClient.put<Vehicle>(`/users/me/vehicles/${vehicleId}`, payload);
  return response.data;
}

export async function deleteVehicleApi(vehicleId: string): Promise<MessageResponse> {
  const response = await httpClient.delete<MessageResponse>(`/users/me/vehicles/${vehicleId}`);
  return response.data;
}
