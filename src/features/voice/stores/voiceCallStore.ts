import { create } from 'zustand';
import type { VoiceCallResponse } from '@/types/voice';

interface VoiceCallState {
  activeCall: VoiceCallResponse | null;
  isIncoming: boolean;
  isMuted: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  errorMessage: string | null;
  elapsedSeconds: number;
  setActiveCall: (call: VoiceCallResponse | null, isIncoming?: boolean) => void;
  setMuted: (muted: boolean) => void;
  setConnecting: (connecting: boolean) => void;
  setReconnecting: (reconnecting: boolean) => void;
  setErrorMessage: (message: string | null) => void;
  setElapsedSeconds: (seconds: number) => void;
  reset: () => void;
}

export const useVoiceCallStore = create<VoiceCallState>((set) => ({
  activeCall: null,
  isIncoming: false,
  isMuted: false,
  isConnecting: false,
  isReconnecting: false,
  errorMessage: null,
  elapsedSeconds: 0,
  setActiveCall: (activeCall, isIncoming = false) =>
    set({
      activeCall,
      isIncoming: activeCall ? isIncoming : false,
      ...(activeCall ? {} : { isMuted: false, isConnecting: false, isReconnecting: false, elapsedSeconds: 0 }),
    }),
  setMuted: (isMuted) => set({ isMuted }),
  setConnecting: (isConnecting) => set({ isConnecting }),
  setReconnecting: (isReconnecting) => set({ isReconnecting }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setElapsedSeconds: (elapsedSeconds) => set({ elapsedSeconds }),
  reset: () =>
    set({
      activeCall: null,
      isIncoming: false,
      isMuted: false,
      isConnecting: false,
      isReconnecting: false,
      errorMessage: null,
      elapsedSeconds: 0,
    }),
}));

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
