import { Mic, MicOff, Phone, PhoneIncoming, PhoneOff } from 'lucide-react';
import { formatCallDuration } from '../stores/voiceCallStore';
import type { VoiceCallResponse } from '@/types/voice';
import styles from './VoiceCallOverlay.module.css';

export interface VoiceCallOverlayProps {
  call: VoiceCallResponse;
  isIncoming: boolean;
  isMuted: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  counterpartName: string;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
}

export function VoiceCallOverlay({
  call,
  isIncoming,
  isMuted,
  isConnecting,
  isReconnecting,
  elapsedSeconds,
  errorMessage,
  counterpartName,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
}: VoiceCallOverlayProps) {
  const statusLabel = (() => {
    if (isReconnecting) return 'Đang kết nối lại...';
    if (isConnecting) return 'Đang kết nối...';
    if (call.status === 'ACTIVE') return formatCallDuration(elapsedSeconds);
    if (call.status === 'RINGING') {
      return isIncoming ? 'Cuộc gọi thoại đến...' : 'Đang đổ chuông...';
    }
    return 'Cuộc gọi thoại';
  })();

  return (
    <div className={styles.overlay} role="dialog" aria-label="Cuộc gọi thoại" data-testid="voice-call-overlay">
      <div className={styles.header}>
        <div className={styles.avatarCircle}>
          {isIncoming && call.status === 'RINGING' ? (
            <PhoneIncoming size={20} />
          ) : (
            <Phone size={20} />
          )}
        </div>
        <div className={styles.meta}>
          <p className={styles.name}>{counterpartName}</p>
          <p className={styles.status} data-testid="voice-call-status">
            {statusLabel}
          </p>
        </div>
      </div>

      {errorMessage ? (
        <div className={styles.errorBox} role="alert">
          {errorMessage}
        </div>
      ) : null}

      <div className={styles.actions}>
        {isIncoming && call.status === 'RINGING' ? (
          <>
            <button
              type="button"
              className={`${styles.btn} ${styles.acceptBtn}`}
              onClick={onAccept}
              disabled={isConnecting}
              data-testid="voice-call-accept-btn"
            >
              <Phone size={15} />
              Trả lời
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.hangupBtn}`}
              onClick={onReject}
              disabled={isConnecting}
              data-testid="voice-call-reject-btn"
            >
              <PhoneOff size={15} />
              Từ chối
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`${styles.btn} ${styles.muteBtn} ${isMuted ? styles.muteBtnActive : ''}`}
              onClick={onToggleMute}
              disabled={call.status !== 'ACTIVE'}
              data-testid="voice-call-mute-btn"
            >
              {isMuted ? <MicOff size={15} /> : <Mic size={15} />}
              {isMuted ? 'Bật mic' : 'Tắt mic'}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.hangupBtn}`}
              onClick={onHangup}
              data-testid="voice-call-hangup-btn"
            >
              <PhoneOff size={15} />
              {call.status === 'RINGING' ? 'Hủy' : 'Kết thúc'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
