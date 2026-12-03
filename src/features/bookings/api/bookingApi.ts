import { httpClient } from '@/api/httpClient';
import type { ActiveBooking } from '@/types/booking';

export async function getActiveBookingApi(signal?: AbortSignal): Promise<ActiveBooking | null> {
  const response = await httpClient.get<ActiveBooking | ''>('/bookings/active', {
    signal,
    validateStatus: (status) => status === 200 || status === 204,
  });

  if (response.status === 204 || !response.data) {
    return null;
  }

  return response.data;
}
