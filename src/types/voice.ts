export type VoiceCallStatus =
  | 'RINGING'
  | 'ACTIVE'
  | 'ENDED'
  | 'REJECTED'
  | 'MISSED'
  | 'CANCELLED'
  | 'FAILED';

export interface VoiceConfigResponse {
  enabled: boolean;
  apiKey: string | null;
  callType: string;
  ringTimeoutSeconds: number;
}

export interface VoiceTokenResponse {
  apiKey: string;
  token: string;
  userId: string;
  userName: string;
  userImage?: string | null;
  callType: string;
  expiresAt: string;
}

export interface VoiceCallResponse {
  id: string;
  bookingId: string;
  streamCallType: string;
  streamCallId: string;
  callerId: string;
  callerName: string;
  callerRole: 'CUSTOMER' | 'PROVIDER';
  calleeId: string;
  calleeName: string;
  calleeRole: 'CUSTOMER' | 'PROVIDER';
  status: VoiceCallStatus;
  startedAt: string;
  answeredAt?: string | null;
  endedAt?: string | null;
  durationSeconds?: number | null;
  endReason?: string | null;
}
