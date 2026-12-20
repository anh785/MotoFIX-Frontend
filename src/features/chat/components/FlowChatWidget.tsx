import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowDown,
  Film,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquare,
  Phone,
  Send,
  WifiOff,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Button, Skeleton } from '@/components/ui';
import {
  canReadBookingChat,
  canSendBookingChat,
  isBookingChatReadOnly,
} from '@/features/bookings/utils/bookingRules';
import { MediaLightbox } from '@/features/media/components/MediaLightbox';
import { useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';
import type { ChatMediaType, ChatMessageResponse } from '@/types/chat';
import { cn } from '@/utils/cn';
import { resolveActiveRole } from '@/utils/roles';
import {
  CHAT_MAX_LENGTH,
  getChatMessageMediaUrlApi,
  uploadChatMediaApi,
} from '../api/chatApi';
import {
  useBookingChat,
  useBookingChatContact,
  useSendChatMessage,
} from '../hooks/useBookingChat';
import { ensureChatStoreTabSync, useChatStore } from '../services/chatStore';
import {
  formatChatDateDivider,
  formatChatTime,
  getChatDateKey,
  sanitizePhoneForDial,
  validateChatMediaFile,
  validateChatSubmission,
} from '../utils/chatMessages';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import styles from './FlowChatWidget.module.css';

export interface FlowChatWidgetProps {
  booking: Pick<ActiveBooking, 'id' | 'status'>;
  role: 'CUSTOMER' | 'PROVIDER';
  counterpartLabel?: string;
}

const NEAR_BOTTOM_PX = 72;

interface PendingChatMedia {
  file: File;
  mediaType: ChatMediaType;
  previewUrl: string;
  progress: number;
  status: 'ready' | 'uploading' | 'uploaded' | 'error';
  uploadedPath?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  error?: string;
}

function formatMediaSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ChatMessageMedia({
  bookingId,
  msg,
  onOpenImage,
}: {
  bookingId: string;
  msg: ChatMessageResponse;
  onOpenImage: (url: string, label: string) => void;
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(msg.mediaUrl ?? null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState(false);
  const refreshedOnceRef = useRef(false);

  useEffect(() => {
    if (msg.mediaUrl) {
      setResolvedUrl(msg.mediaUrl);
      setUrlError(false);
    }
  }, [msg.mediaUrl]);

  const fetchSignedUrl = useCallback(async () => {
    if (!msg.mediaType) return;
    setLoadingUrl(true);
    setUrlError(false);
    try {
      const res = await getChatMessageMediaUrlApi(bookingId, msg.id);
      setResolvedUrl(res.url);
    } catch {
      setUrlError(true);
    } finally {
      setLoadingUrl(false);
    }
  }, [bookingId, msg.id, msg.mediaType]);

  useEffect(() => {
    if (msg.mediaType && !resolvedUrl && !loadingUrl && !urlError) {
      void fetchSignedUrl();
    }
  }, [msg.mediaType, resolvedUrl, loadingUrl, urlError, fetchSignedUrl]);

  const handleMediaLoadError = () => {
    if (!refreshedOnceRef.current) {
      refreshedOnceRef.current = true;
      void fetchSignedUrl();
      return;
    }
    setUrlError(true);
  };

  if (!msg.mediaType) return null;
  const hasCaption = Boolean(msg.message && msg.message.trim());

  return (
    <div className={cn(styles.bubbleMediaWrap, !hasCaption && styles.bubbleMediaWrapOnly)}>
      {loadingUrl && !resolvedUrl ? (
        <div className={styles.mediaLoadingBox}>
          <Loader2 size={14} className="animate-spin" />
          <span>Đang tải {msg.mediaType === 'VIDEO' ? 'video' : 'ảnh'}...</span>
        </div>
      ) : urlError || !resolvedUrl ? (
        <button
          type="button"
          className={styles.pendingRetryBtn}
          onClick={() => {
            refreshedOnceRef.current = false;
            void fetchSignedUrl();
          }}
        >
          Không tải được {msg.mediaType === 'VIDEO' ? 'video' : 'ảnh'} · Nhấn để thử lại
        </button>
      ) : msg.mediaType === 'VIDEO' ? (
        <video
          src={resolvedUrl}
          className={styles.bubbleVideo}
          controls
          playsInline
          preload="metadata"
          onError={handleMediaLoadError}
        />
      ) : (
        <button
          type="button"
          className={styles.bubbleImageBtn}
          onClick={() => onOpenImage(resolvedUrl, `Ảnh từ ${msg.senderName}`)}
          aria-label="Xem ảnh toàn màn hình"
        >
          <img
            src={resolvedUrl}
            alt="Ảnh đính kèm trong tin nhắn"
            className={styles.bubbleImage}
            loading="lazy"
            onError={handleMediaLoadError}
          />
        </button>
      )}
    </div>
  );
}

export function FlowChatWidget({ booking, role, counterpartLabel }: FlowChatWidgetProps) {
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user) ?? role;
  const userId = user?.id;
  const [searchParams, setSearchParams] = useSearchParams();

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [olderPrependedSeq, setOlderPrependedSeq] = useState(0);
  const [pendingMedia, setPendingMedia] = useState<PendingChatMedia | null>(null);
  const [mediaPickError, setMediaPickError] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<{ url: string; label: string } | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const olderSeqCounterRef = useRef(0);
  const pendingScrollRestoreRef = useRef<{
    prevHeight: number;
    prevTop: number;
    targetSeq: number;
  } | null>(null);

  const canRead = canReadBookingChat(booking);
  const canSend = canSendBookingChat(booking);
  const isReadOnly = isBookingChatReadOnly(booking);

  const unreadCount = useChatStore((state) => state.unreadByBooking[booking.id] ?? 0);
  const { voiceEnabled, isStarting: isStartingVoice, startCall } = useVoiceCall();

  useEffect(() => {
    ensureChatStoreTabSync();
  }, []);

  // Open automatically when navigated via ?chat=1 from notification center
  useEffect(() => {
    if (searchParams.get('chat') === '1' && canRead) {
      setIsOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('chat');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canRead]);

  const markChatActivelyReadIfVisible = useCallback(() => {
    if (!isOpen || !canRead || !isNearBottom) return;
    if (typeof document !== 'undefined') {
      if (document.visibilityState !== 'visible') return;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return;
    }
    const store = useChatStore.getState();
    store.markBookingChatRead(userId, activeRole, booking.id, true);
    useNotificationStore
      .getState()
      .markBookingChatNotificationsRead(userId, activeRole, booking.id, true);
  }, [isOpen, canRead, isNearBottom, userId, activeRole, booking.id]);

  // Keep store awareness of open chat dialog and active viewport/focus before marking unread read
  useEffect(() => {
    const store = useChatStore.getState();
    store.ensureSession(userId, activeRole);
    store.setChatViewportNearBottom(booking.id, isNearBottom);
    const hasFocusNow =
      typeof document === 'undefined' ||
      (document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus()));
    store.setWindowFocused(hasFocusNow);

    if (isOpen && canRead) {
      store.setOpenChatBooking(booking.id);
      markChatActivelyReadIfVisible();
    } else if (store.openChatBookingId === booking.id) {
      store.setOpenChatBooking(null);
    }

    return () => {
      if (useChatStore.getState().openChatBookingId === booking.id) {
        useChatStore.getState().setOpenChatBooking(null);
      }
    };
  }, [
    isOpen,
    canRead,
    isNearBottom,
    userId,
    activeRole,
    booking.id,
    markChatActivelyReadIfVisible,
  ]);

  // Sync window focus & visibility so background/unfocused tabs only clear unread once actively viewed
  useEffect(() => {
    if (!isOpen || !canRead || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const syncFocusAndRead = () => {
      const focusedAndVisible =
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus());
      useChatStore.getState().setWindowFocused(focusedAndVisible);
      if (focusedAndVisible) {
        markChatActivelyReadIfVisible();
      }
    };
    document.addEventListener('visibilitychange', syncFocusAndRead);
    window.addEventListener('focus', syncFocusAndRead);
    window.addEventListener('blur', syncFocusAndRead);
    return () => {
      document.removeEventListener('visibilitychange', syncFocusAndRead);
      window.removeEventListener('focus', syncFocusAndRead);
      window.removeEventListener('blur', syncFocusAndRead);
    };
  }, [isOpen, canRead, markChatActivelyReadIfVisible]);

  const {
    messages,
    hasMoreOlder,
    isLoading,
    isError,
    errorMessage,
    isLoadingOlder,
    olderError,
    wsStatus,
    loadOlderMessages,
    refetch,
  } = useBookingChat(booking, canRead, isOpen);

  const { sendMessage, isSending, sendError, clearSendError } = useSendChatMessage(booking.id);
  const contactQuery = useBookingChatContact(booking.id, isOpen && canSend);

  useEffect(() => {
    return () => {
      if (pendingMedia?.previewUrl) {
        URL.revokeObjectURL(pendingMedia.previewUrl);
      }
    };
  }, [pendingMedia?.previewUrl]);

  const resolvedCounterpart = useMemo(() => {
    if (counterpartLabel) return counterpartLabel;
    if (contactQuery.data?.counterpartName) return contactQuery.data.counterpartName;
    const other = messages.find((m) => m.senderId !== userId);
    if (other?.senderName) return other.senderName;
    return role === 'CUSTOMER' ? 'Thợ sửa xe phụ trách' : 'Khách hàng';
  }, [counterpartLabel, contactQuery.data?.counterpartName, messages, userId, role]);

  const dialPhone = sanitizePhoneForDial(contactQuery.data?.counterpartPhone);
  const canDial = Boolean(canSend && contactQuery.data?.canCall && dialPhone);

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setIsNearBottom(true);
    useChatStore.getState().setChatViewportNearBottom(booking.id, true);
  }, [booking.id]);

  // Preserve scroll position after prepending older messages
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;

    const snap = pendingScrollRestoreRef.current;
    if (snap && olderPrependedSeq === snap.targetSeq) {
      const delta = el.scrollHeight - snap.prevHeight;
      el.scrollTop = Math.max(0, snap.prevTop + delta);
      pendingScrollRestoreRef.current = null;
      return;
    }

    const lastMsg = messages[messages.length - 1];
    const lastId = lastMsg?.id ?? null;
    if (isOpen && lastId && lastId !== prevLastMsgIdRef.current) {
      if (lastMsg.senderId === userId || isNearBottom || prevLastMsgIdRef.current === null) {
        el.scrollTop = el.scrollHeight;
      }
    }
    prevLastMsgIdRef.current = lastId;
  }, [messages, isOpen, isNearBottom, userId, olderPrependedSeq]);

  useEffect(() => {
    if (isOpen && !isLoading && messages.length > 0 && prevLastMsgIdRef.current === null) {
      scrollToBottom();
    }
  }, [isOpen, isLoading, messages.length, scrollToBottom]);

  const handleLoadOlder = useCallback(async () => {
    const el = listRef.current;
    if (!el || isLoadingOlder || !hasMoreOlder) return;
    const prevHeight = el.scrollHeight;
    const prevTop = el.scrollTop;
    const added = await loadOlderMessages();
    if (added > 0) {
      const nextSeq = ++olderSeqCounterRef.current;
      pendingScrollRestoreRef.current = {
        prevHeight,
        prevTop,
        targetSeq: nextSeq,
      };
      setOlderPrependedSeq(nextSeq);
    }
  }, [hasMoreOlder, isLoadingOlder, loadOlderMessages]);

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nextNearBottom = distFromBottom <= NEAR_BOTTOM_PX;
    setIsNearBottom(nextNearBottom);
    useChatStore.getState().setChatViewportNearBottom(booking.id, nextNearBottom);
    if (nextNearBottom) {
      markChatActivelyReadIfVisible();
    }
    if (el.scrollTop <= 24 && hasMoreOlder && !isLoadingOlder && !isLoading) {
      void handleLoadOlder();
    }
  }, [
    booking.id,
    hasMoreOlder,
    isLoadingOlder,
    isLoading,
    handleLoadOlder,
    markChatActivelyReadIfVisible,
  ]);

  if (!canRead) {
    return null;
  }

  const clearPendingMedia = () => {
    setPendingMedia(null);
    setMediaPickError(null);
  };

  const handleSelectMediaFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!file) return;
    setMediaPickError(null);
    clearSendError();

    const check = validateChatMediaFile(file);
    if (!check.valid) {
      setMediaPickError(check.message);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setPendingMedia({
      file,
      mediaType: check.mediaType,
      previewUrl,
      progress: 0,
      status: 'ready',
    });
  };

  const handleSubmit = async () => {
    if (!canSend || isSending || pendingMedia?.status === 'uploading') return;
    const hasMedia = Boolean(pendingMedia);
    const check = validateChatSubmission(draft, hasMedia);
    if (!check.valid) {
      await sendMessage(draft);
      return;
    }

    let uploadedPath = pendingMedia?.uploadedPath;
    let uploadedMime = pendingMedia?.mimeType;
    let uploadedSize = pendingMedia?.fileSizeBytes;
    let uploadedType = pendingMedia?.mediaType;

    if (pendingMedia && !uploadedPath) {
      setPendingMedia((prev) =>
        prev ? { ...prev, status: 'uploading', progress: 0, error: undefined } : prev,
      );
      try {
        const uploaded = await uploadChatMediaApi(booking.id, pendingMedia.file, (pct) => {
          setPendingMedia((prev) => (prev ? { ...prev, progress: pct } : prev));
        });
        uploadedPath = uploaded.mediaPath;
        uploadedMime = uploaded.mimeType;
        uploadedSize = uploaded.fileSizeBytes;
        uploadedType = uploaded.mediaType;
        setPendingMedia((prev) =>
          prev
            ? {
                ...prev,
                status: 'uploaded',
                progress: 100,
                uploadedPath,
                mimeType: uploadedMime,
                fileSizeBytes: uploadedSize,
                error: undefined,
              }
            : prev,
        );
      } catch (err) {
        const apiErr = normalizeApiError(err);
        setPendingMedia((prev) =>
          prev ? { ...prev, status: 'error', error: apiErr.message } : prev,
        );
        return;
      }
    }

    const ok = await sendMessage(
      uploadedPath
        ? {
            message: check.trimmed,
            mediaPath: uploadedPath,
            mediaType: uploadedType,
            mediaMimeType: uploadedMime,
            mediaSizeBytes: uploadedSize,
          }
        : check.trimmed,
    );

    if (ok) {
      setDraft('');
      setPendingMedia(null);
      setMediaPickError(null);
      requestAnimationFrame(() => {
        scrollToBottom();
        inputRef.current?.focus();
      });
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const toggleTitle = role === 'CUSTOMER' ? 'Trò chuyện với thợ' : 'Trò chuyện với khách';
  const charCount = draft.length;
  const trimmedCount = draft.trim().length;
  const isOverLimit = trimmedCount > CHAT_MAX_LENGTH || charCount > CHAT_MAX_LENGTH;

  return (
    <>
      <button
        type="button"
        className={cn(styles.chatFab, role === 'PROVIDER' && styles.chatFabProvider)}
        title={toggleTitle}
        aria-label={isOpen ? 'Đóng khung trò chuyện' : toggleTitle}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        {isOpen ? <X size={22} /> : <MessageSquare size={22} />}
        {unreadCount > 0 && !isOpen && (
          <span className={styles.fabBadge} data-testid="chat-unread-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          className={cn(styles.dialog, role === 'PROVIDER' && styles.dialogProvider)}
          role="dialog"
          aria-label="Khung trò chuyện cứu hộ"
        >
          <header className={styles.header}>
            <div className={styles.headerMain}>
              <span className={styles.headerIcon}>
                <MessageSquare size={16} />
              </span>
              <div className={styles.headerText}>
                <strong className={styles.headerTitle}>Trò chuyện</strong>
                <span className={styles.headerSub}>{resolvedCounterpart}</span>
              </div>
            </div>
            <div className={styles.headerActions}>
              {canSend && voiceEnabled && (
                <button
                  type="button"
                  className={styles.callBtn}
                  title={`Gọi thoại ${resolvedCounterpart}`}
                  aria-label={`Gọi thoại ${resolvedCounterpart}`}
                  data-testid="chat-voice-call-btn"
                  disabled={isStartingVoice}
                  onClick={() => void startCall(booking.id)}
                >
                  <Phone size={14} />
                  <span>Gọi thoại</span>
                </button>
              )}
              {canSend &&
                (canDial && dialPhone ? (
                  <a
                    href={`tel:${dialPhone}`}
                    className={styles.callBtn}
                    title={`Gọi SĐT ${resolvedCounterpart}`}
                    aria-label={`Gọi SĐT ${resolvedCounterpart}`}
                  >
                    <Phone size={14} />
                    <span>{voiceEnabled ? 'SĐT' : 'Gọi'}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    className={styles.callBtn}
                    title="Gọi điện"
                    aria-label="Gọi điện"
                    onClick={() =>
                      toast.info('Đối phương chưa có số điện thoại liên hệ hợp lệ.')
                    }
                  >
                    <Phone size={14} />
                    <span>{voiceEnabled ? 'SĐT' : 'Gọi'}</span>
                  </button>
                ))}
              <button
                type="button"
                className={styles.closeBtn}
                aria-label="Đóng trò chuyện"
                onClick={() => setIsOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {wsStatus !== 'connected' && (
            <div className={styles.wsNotice} role="status">
              <WifiOff size={14} />
              <span>
                {wsStatus === 'connecting' || wsStatus === 'reconnecting'
                  ? 'Kết nối realtime gián đoạn, đang đồng bộ lại...'
                  : 'Đang ngoại tuyến, tự động kiểm tra tin nhắn mới.'}
              </span>
            </div>
          )}

          <div className={styles.messagesWrap}>
            <div
              ref={listRef}
              className={styles.messagesList}
              onScroll={handleScroll}
              data-testid="chat-messages-list"
            >
              {isLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Skeleton height={44} width="72%" />
                  <div style={{ alignSelf: 'flex-end', width: '64%' }}>
                    <Skeleton height={44} width="100%" />
                  </div>
                  <Skeleton height={44} width="68%" />
                </div>
              ) : isError ? (
                <div className={styles.centerState}>
                  <strong>Không thể tải lịch sử trò chuyện</strong>
                  <span>{errorMessage || 'Vui lòng thử lại sau.'}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void refetch()}
                  >
                    Thử lại
                  </Button>
                </div>
              ) : (
                <>
                  {hasMoreOlder && (
                    <div className={styles.loadOlderRow}>
                      <button
                        type="button"
                        className={styles.loadOlderBtn}
                        disabled={isLoadingOlder}
                        onClick={() => void handleLoadOlder()}
                      >
                        {isLoadingOlder ? 'Đang tải tin cũ hơn...' : 'Tải thêm tin nhắn cũ'}
                      </button>
                    </div>
                  )}

                  {olderError && (
                    <div className={styles.composerError} role="alert">
                      {olderError}
                    </div>
                  )}

                  {messages.length === 0 ? (
                    <div className={styles.centerState}>
                      <MessageSquare size={22} />
                      <strong>Chưa có tin nhắn nào</strong>
                      <span>
                        Hãy nhắn tin trao đổi trực tiếp về tình trạng xe hoặc vị trí gặp mặt.
                      </span>
                    </div>
                  ) : (
                    messages.map((msg, index) => {
                      const prev = index > 0 ? messages[index - 1] : null;
                      const currentDateKey = getChatDateKey(msg.createdAt);
                      const prevDateKey = prev ? getChatDateKey(prev.createdAt) : '';
                      const showDate = Boolean(currentDateKey && currentDateKey !== prevDateKey);
                      const isMe = msg.senderId === userId;

                      return (
                        <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
                          {showDate && (
                            <span className={styles.dateDivider}>
                              {formatChatDateDivider(msg.createdAt)}
                            </span>
                          )}
                          <div className={cn(styles.bubbleRow, isMe && styles.bubbleRowMe)}>
                            <div className={cn(styles.bubble, isMe && styles.bubbleMe)}>
                              {msg.messageType === 'CALL' ? (
                                <span
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                                  data-testid="chat-call-log-bubble"
                                >
                                  <Phone size={14} />
                                  {msg.message || 'Cuộc gọi thoại'}
                                </span>
                              ) : (
                                <>
                                  <ChatMessageMedia
                                    bookingId={booking.id}
                                    msg={msg}
                                    onOpenImage={(url, label) => setLightboxItem({ url, label })}
                                  />
                                  {msg.message ? <span>{msg.message}</span> : null}
                                </>
                              )}
                            </div>
                            <span className={styles.bubbleMeta}>
                              {isMe ? 'Bạn' : msg.senderName} · {formatChatTime(msg.createdAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>

            {!isNearBottom && messages.length > 0 && (
              <button type="button" className={styles.jumpLatestBtn} onClick={scrollToBottom}>
                <ArrowDown size={13} />
                Xuống tin nhắn mới
              </button>
            )}
          </div>

          {isReadOnly ? (
            <div className={styles.readOnlyBanner} data-testid="chat-readonly-banner">
              <Lock
                size={13}
                style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }}
              />
              Đơn đã kết thúc ({booking.status}). Lịch sử trò chuyện chỉ đọc.
            </div>
          ) : canSend ? (
            <form
              className={styles.composer}
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmit();
              }}
            >
              {(sendError || mediaPickError) && (
                <div className={styles.composerError} role="alert">
                  {mediaPickError || sendError}
                </div>
              )}

              {pendingMedia && (
                <div className={styles.pendingMediaBar}>
                  {pendingMedia.mediaType === 'IMAGE' ? (
                    <img
                      src={pendingMedia.previewUrl}
                      alt={pendingMedia.file.name}
                      className={styles.pendingMediaThumb}
                    />
                  ) : (
                    <div className={styles.pendingMediaVideoBadge}>
                      <Film size={18} />
                    </div>
                  )}
                  <div className={styles.pendingMediaMeta}>
                    <span className={styles.pendingMediaName}>{pendingMedia.file.name}</span>
                    <span className={styles.pendingMediaSub}>
                      {pendingMedia.status === 'uploading'
                        ? `Đang tải lên ${pendingMedia.progress}%...`
                        : pendingMedia.status === 'error'
                          ? pendingMedia.error || 'Tải lên thất bại'
                          : formatMediaSize(pendingMedia.file.size)}
                    </span>
                    {pendingMedia.status === 'uploading' && (
                      <div className={styles.pendingMediaProgressTrack}>
                        <div
                          className={styles.pendingMediaProgressFill}
                          style={{ width: `${pendingMedia.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <div className={styles.pendingMediaActions}>
                    {pendingMedia.status === 'error' && (
                      <button
                        type="button"
                        className={styles.pendingRetryBtn}
                        onClick={() => void handleSubmit()}
                      >
                        Thử lại
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.pendingRemoveBtn}
                      aria-label="Xóa tệp đính kèm"
                      disabled={pendingMedia.status === 'uploading' || isSending}
                      onClick={clearPendingMedia}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                hidden
                onChange={handleSelectMediaFile}
              />

              <div className={styles.composerRow}>
                <button
                  type="button"
                  className={styles.attachBtn}
                  title="Đính kèm ảnh hoặc video"
                  aria-label="Đính kèm ảnh hoặc video"
                  disabled={isSending || pendingMedia?.status === 'uploading'}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={17} />
                </button>
                <textarea
                  ref={inputRef}
                  className={styles.input}
                  rows={1}
                  placeholder="Nhập tin nhắn..."
                  aria-label="Nội dung tin nhắn"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (sendError) clearSendError();
                  }}
                  onKeyDown={handleKeyDown}
                  disabled={isSending || pendingMedia?.status === 'uploading'}
                />
                <button
                  type="submit"
                  className={styles.sendBtn}
                  title="Gửi tin nhắn"
                  aria-label="Gửi tin nhắn"
                  disabled={isSending || pendingMedia?.status === 'uploading'}
                >
                  <Send size={16} />
                </button>
              </div>

              <div className={styles.composerFooter}>
                <span>Enter gửi · Shift + Enter xuống dòng</span>
                <span className={cn(isOverLimit && styles.counterWarn)}>
                  {charCount}/{CHAT_MAX_LENGTH}
                </span>
              </div>
            </form>
          ) : null}
        </section>
      )}

      {lightboxItem && (
        <MediaLightbox
          items={[{ url: lightboxItem.url, type: 'IMAGE', label: lightboxItem.label }]}
          index={0}
          onSelect={() => {}}
          onClose={() => setLightboxItem(null)}
        />
      )}
    </>
  );
}
