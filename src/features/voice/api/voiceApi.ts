import { httpClient } from '@/api/httpClient';
import type {
  VoiceCallResponse,
  VoiceConfigResponse,
  VoiceTokenResponse,
} from '@/types/voice';

export async function getVoiceConfigApi(signal?: AbortSignal): Promise<VoiceConfigResponse> {
  const res = await httpClient.get<VoiceConfigResponse>('/voice/config', { signal });
  return res.data;
}

export async function issueVoiceTokenApi(): Promise<VoiceTokenResponse> {
  const res = await httpClient.post<VoiceTokenResponse>('/voice/token');
  return res.data;
}

export async function startVoiceCallApi(bookingId: string): Promise<VoiceCallResponse> {
  const res = await httpClient.post<VoiceCallResponse>(`/bookings/${bookingId}/voice-calls`);
  return res.data;
}

export async function getActiveVoiceCallApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<VoiceCallResponse | null> {
  const res = await httpClient.get<VoiceCallResponse | '' | null>(
    `/bookings/${bookingId}/voice-calls/active`,
    { signal },
  );
  if (res.status === 204 || !res.data) return null;
  return res.data;
}

export async function acceptVoiceCallApi(
  bookingId: string,
  callId: string,
): Promise<VoiceCallResponse> {
  const res = await httpClient.post<VoiceCallResponse>(
    `/bookings/${bookingId}/voice-calls/${callId}/accept`,
  );
  return res.data;
}

export async function rejectVoiceCallApi(
  bookingId: string,
  callId: string,
): Promise<VoiceCallResponse> {
  const res = await httpClient.post<VoiceCallResponse>(
    `/bookings/${bookingId}/voice-calls/${callId}/reject`,
  );
  return res.data;
}

export async function endVoiceCallApi(
  bookingId: string,
  callId: string,
  reason?: string,
): Promise<VoiceCallResponse> {
  const res = await httpClient.post<VoiceCallResponse>(
    `/bookings/${bookingId}/voice-calls/${callId}/end`,
    reason ? { reason } : {},
  );
  return res.data;
}
