import {
  CallingState,
  StreamVideo,
  StreamVideoClient,
  type Call,
} from '@stream-io/video-react-sdk';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import {
  acceptVoiceCallApi,
  endVoiceCallApi,
  getVoiceConfigApi,
  issueVoiceTokenApi,
  rejectVoiceCallApi,
  startVoiceCallApi,
} from '../api/voiceApi';
import { VoiceCallOverlay } from '../components/VoiceCallOverlay';
import { useVoiceCallStore } from '../stores/voiceCallStore';
import type { VoiceCallResponse } from '@/types/voice';

interface VoiceCallContextValue {
  voiceEnabled: boolean;
  isStarting: boolean;
  activeCall: VoiceCallResponse | null;
  startCall: (bookingId: string) => Promise<void>;
  handleIncomingEvent: (call: VoiceCallResponse) => void;
  handleCallAcceptedEvent: (call: VoiceCallResponse) => void;
  handleCallEndedEvent: (call: VoiceCallResponse) => void;
}

const VoiceCallContext = createContext<VoiceCallContextValue>({
  voiceEnabled: false,
  isStarting: false,
  activeCall: null,
  startCall: async () => {},
  handleIncomingEvent: () => {},
  handleCallAcceptedEvent: () => {},
  handleCallEndedEvent: () => {},
});

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const activeCall = useVoiceCallStore((s) => s.activeCall);
  const isIncoming = useVoiceCallStore((s) => s.isIncoming);
  const isMuted = useVoiceCallStore((s) => s.isMuted);
  const isConnecting = useVoiceCallStore((s) => s.isConnecting);
  const isReconnecting = useVoiceCallStore((s) => s.isReconnecting);
  const elapsedSeconds = useVoiceCallStore((s) => s.elapsedSeconds);
  const errorMessage = useVoiceCallStore((s) => s.errorMessage);

  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [streamClient, setStreamClient] = useState<StreamVideoClient | null>(null);
  const streamClientRef = useRef<StreamVideoClient | null>(null);
  const currentStreamCallRef = useRef<Call | null>(null);
  const unsubCallRef = useRef<(() => void) | null>(null);
  const handledEndedCallIdsRef = useRef<Set<string>>(new Set());

  const teardownStreamCall = useCallback(async () => {
    if (unsubCallRef.current) {
      unsubCallRef.current();
      unsubCallRef.current = null;
    }
    const sc = currentStreamCallRef.current;
    currentStreamCallRef.current = null;
    if (sc) {
      try {
        await sc.leave();
      } catch {
        // Ignore leave errors during cleanup
      }
    }
  }, []);

  const ensureStreamClient = useCallback(async (): Promise<StreamVideoClient> => {
    if (streamClientRef.current) {
      return streamClientRef.current;
    }
    const tokenRes = await issueVoiceTokenApi();
    const client = new StreamVideoClient({
      apiKey: tokenRes.apiKey,
      user: {
        id: tokenRes.userId,
        name: tokenRes.userName,
        ...(tokenRes.userImage ? { image: tokenRes.userImage } : {}),
      },
      token: tokenRes.token,
      tokenProvider: async () => {
        const next = await issueVoiceTokenApi();
        return next.token;
      },
    });
    streamClientRef.current = client;
    setStreamClient(client);
    return client;
  }, []);

  const joinAudioOnlyCall = useCallback(
    async (callMeta: VoiceCallResponse) => {
      const store = useVoiceCallStore.getState();
      store.setConnecting(true);
      store.setErrorMessage(null);
      try {
        const client = await ensureStreamClient();
        const sc = client.call(callMeta.streamCallType || 'audio_call', callMeta.streamCallId);
        currentStreamCallRef.current = sc;

        // Enforce audio-only
        try {
          await sc.camera.disable();
        } catch {
          // Camera may already be disabled for audio_call
        }

        const unsubState = sc.state.callingState$.subscribe((state) => {
          if (state === CallingState.RECONNECTING) {
            useVoiceCallStore.getState().setReconnecting(true);
          } else if (state === CallingState.JOINED) {
            useVoiceCallStore.getState().setReconnecting(false);
            useVoiceCallStore.getState().setConnecting(false);
          }
        });
        unsubCallRef.current = () => unsubState.unsubscribe();

        await sc.join({ create: false });
        try {
          await sc.microphone.enable();
          useVoiceCallStore.getState().setMuted(false);
        } catch (micErr) {
          const msg =
            micErr instanceof Error && micErr.name === 'NotAllowedError'
              ? 'Trình duyệt đang chặn quyền microphone. Vui lòng cấp quyền để nói chuyện.'
              : 'Không thể bật microphone. Bạn vẫn có thể gọi qua SĐT thông thường.';
          useVoiceCallStore.getState().setErrorMessage(msg);
          useVoiceCallStore.getState().setMuted(true);
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Không có quyền truy cập microphone.'
            : 'Không thể kết nối âm thanh cuộc gọi. Vui lòng thử lại hoặc dùng nút Gọi SĐT.';
        useVoiceCallStore.getState().setErrorMessage(msg);
        throw err;
      } finally {
        useVoiceCallStore.getState().setConnecting(false);
      }
    },
    [ensureStreamClient],
  );

  // Check voice config on auth (only for CUSTOMER / PROVIDER participant roles)
  const activeRole = resolveActiveRole(user);
  const isParticipantRole = activeRole === 'CUSTOMER' || activeRole === 'PROVIDER';
  useEffect(() => {
    if (status !== 'authenticated' || !user || !isParticipantRole) {
      setVoiceEnabled(false);
      void teardownStreamCall();
      if (streamClientRef.current) {
        void streamClientRef.current.disconnectUser().catch(() => {});
        streamClientRef.current = null;
        setStreamClient(null);
      }
      handledEndedCallIdsRef.current.clear();
      useVoiceCallStore.getState().reset();
      return;
    }

    const controller = new AbortController();
    getVoiceConfigApi(controller.signal)
      .then((cfg) => {
        setVoiceEnabled(Boolean(cfg.enabled && cfg.apiKey));
      })
      .catch(() => {
        setVoiceEnabled(false);
      });

    return () => {
      controller.abort();
    };
  }, [status, user, isParticipantRole, teardownStreamCall]);

  // Live duration timer while ACTIVE
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'ACTIVE') {
      return;
    }
    const baseMs = activeCall.answeredAt ? Date.parse(activeCall.answeredAt) : Date.now();
    const tick = () => {
      const secs = Math.max(0, Math.floor((Date.now() - baseMs) / 1000));
      useVoiceCallStore.getState().setElapsedSeconds(secs);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeCall]);

  const startCall = useCallback(
    async (bookingId: string) => {
      if (!voiceEnabled) {
        toast.info('Gọi thoại trực tiếp chưa được cấu hình. Vui lòng dùng nút Gọi SĐT.');
        return;
      }
      if (isStarting || useVoiceCallStore.getState().activeCall) {
        toast.info('Bạn đang có một cuộc gọi khác.');
        return;
      }
      setIsStarting(true);
      try {
        const created = await startVoiceCallApi(bookingId);
        useVoiceCallStore.getState().setActiveCall(created, false);
        await joinAudioOnlyCall(created);
      } catch (err) {
        const message =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Không thể khởi tạo cuộc gọi thoại.';
        toast.error(message);
        await teardownStreamCall();
        useVoiceCallStore.getState().setActiveCall(null);
      } finally {
        setIsStarting(false);
      }
    },
    [voiceEnabled, isStarting, joinAudioOnlyCall, teardownStreamCall],
  );

  const handleIncomingEvent = useCallback(
    (call: VoiceCallResponse) => {
      if (!user || handledEndedCallIdsRef.current.has(call.id)) return;
      const incoming = call.calleeId === user.id;
      const existing = useVoiceCallStore.getState().activeCall;
      if (existing && existing.id === call.id) return;
      useVoiceCallStore.getState().setActiveCall(call, incoming);
    },
    [user],
  );

  const handleCallAcceptedEvent = useCallback((call: VoiceCallResponse) => {
    const existing = useVoiceCallStore.getState().activeCall;
    if (existing && existing.id === call.id) {
      useVoiceCallStore.getState().setActiveCall(call, useVoiceCallStore.getState().isIncoming);
    }
  }, []);

  const handleCallEndedEvent = useCallback(
    (call: VoiceCallResponse) => {
      handledEndedCallIdsRef.current.add(call.id);
      const existing = useVoiceCallStore.getState().activeCall;
      if (existing && existing.id === call.id) {
        void teardownStreamCall();
        useVoiceCallStore.getState().setActiveCall(null);
        if (call.status === 'REJECTED') {
          toast.info('Đối phương đã từ chối cuộc gọi.');
        } else if (call.status === 'MISSED') {
          toast.info('Cuộc gọi nhỡ.');
        } else if (call.status === 'CANCELLED') {
          toast.info('Cuộc gọi đã bị hủy.');
        }
      }
    },
    [teardownStreamCall],
  );

  const handleAccept = useCallback(async () => {
    const current = useVoiceCallStore.getState().activeCall;
    if (!current) return;
    try {
      const updated = await acceptVoiceCallApi(current.bookingId, current.id);
      useVoiceCallStore.getState().setActiveCall(updated, true);
      await joinAudioOnlyCall(updated);
    } catch {
      toast.error('Không thể chấp nhận cuộc gọi.');
      await teardownStreamCall();
      useVoiceCallStore.getState().setActiveCall(null);
    }
  }, [joinAudioOnlyCall, teardownStreamCall]);

  const handleReject = useCallback(async () => {
    const current = useVoiceCallStore.getState().activeCall;
    if (!current) return;
    try {
      await rejectVoiceCallApi(current.bookingId, current.id);
    } finally {
      handledEndedCallIdsRef.current.add(current.id);
      await teardownStreamCall();
      useVoiceCallStore.getState().setActiveCall(null);
    }
  }, [teardownStreamCall]);

  const handleHangup = useCallback(async () => {
    const current = useVoiceCallStore.getState().activeCall;
    if (!current) return;
    try {
      await endVoiceCallApi(current.bookingId, current.id, 'HANGUP');
    } finally {
      handledEndedCallIdsRef.current.add(current.id);
      await teardownStreamCall();
      useVoiceCallStore.getState().setActiveCall(null);
    }
  }, [teardownStreamCall]);

  const handleToggleMute = useCallback(async () => {
    const sc = currentStreamCallRef.current;
    if (!sc) return;
    try {
      await sc.microphone.toggle();
      useVoiceCallStore.getState().setMuted(!useVoiceCallStore.getState().isMuted);
    } catch {
      toast.error('Không thể thay đổi trạng thái microphone.');
    }
  }, []);

  const counterpartName = activeCall
    ? activeCall.callerId === user?.id
      ? activeCall.calleeName
      : activeCall.callerName
    : '';

  const contextValue = useMemo<VoiceCallContextValue>(
    () => ({
      voiceEnabled,
      isStarting,
      activeCall,
      startCall,
      handleIncomingEvent,
      handleCallAcceptedEvent,
      handleCallEndedEvent,
    }),
    [
      voiceEnabled,
      isStarting,
      activeCall,
      startCall,
      handleIncomingEvent,
      handleCallAcceptedEvent,
      handleCallEndedEvent,
    ],
  );

  const overlay = activeCall ? (
    <VoiceCallOverlay
      call={activeCall}
      isIncoming={isIncoming}
      isMuted={isMuted}
      isConnecting={isConnecting}
      isReconnecting={isReconnecting}
      elapsedSeconds={elapsedSeconds}
      errorMessage={errorMessage}
      counterpartName={counterpartName || 'Đối tác MotoFix'}
      onAccept={() => {
        void handleAccept();
      }}
      onReject={() => {
        void handleReject();
      }}
      onHangup={() => {
        void handleHangup();
      }}
      onToggleMute={() => {
        void handleToggleMute();
      }}
    />
  ) : null;

  return (
    <VoiceCallContext.Provider value={contextValue}>
      {streamClient ? (
        <StreamVideo client={streamClient}>
          {children}
          {overlay}
        </StreamVideo>
      ) : (
        <>
          {children}
          {overlay}
        </>
      )}
    </VoiceCallContext.Provider>
  );
}

export function useVoiceCall(): VoiceCallContextValue {
  return useContext(VoiceCallContext);
}
