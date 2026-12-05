import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { ArrowDown, Lock, MessageSquare, Send, WifiOff, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button, Skeleton } from '@/components/ui';
import {
  canReadBookingChat,
  canSendBookingChat,
  isBookingChatReadOnly,
} from '@/features/bookings/utils/bookingRules';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';
import { cn } from '@/utils/cn';
import { resolveActiveRole } from '@/utils/roles';
import { CHAT_MAX_LENGTH } from '../api/chatApi';
import { useBookingChat, useSendChatMessage } from '../hooks/useBookingChat';
import { ensureChatStoreTabSync, useChatStore } from '../services/chatStore';
import {
  formatChatDateDivider,
  formatChatTime,
  getChatDateKey,
  validateChatDraft,
} from '../utils/chatMessages';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import styles from './FlowChatWidget.module.css';

export interface FlowChatWidgetProps {
  booking: Pick<ActiveBooking, 'id' | 'status'>;
  role: 'CUSTOMER' | 'PROVIDER';
  counterpartLabel?: string;
}

const NEAR_BOTTOM_PX = 72;

export function FlowChatWidget({ booking, role, counterpartLabel }: FlowChatWidgetProps) {
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user) ?? role;
  const userId = user?.id;
  const [searchParams, setSearchParams] = useSearchParams();

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [olderPrependedSeq, setOlderPrependedSeq] = useState(0);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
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

  const resolvedCounterpart = useMemo(() => {
    if (counterpartLabel) return counterpartLabel;
    const other = messages.find((m) => m.senderId !== userId);
    if (other?.senderName) return other.senderName;
    return role === 'CUSTOMER' ? 'Thợ sửa xe phụ trách' : 'Khách hàng';
  }, [counterpartLabel, messages, userId, role]);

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

  const handleSubmit = async () => {
    if (!canSend || isSending) return;
    const check = validateChatDraft(draft);
    if (!check.valid) {
      await sendMessage(draft);
      return;
    }
    const ok = await sendMessage(draft);
    if (ok) {
      setDraft('');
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
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Đóng trò chuyện"
              onClick={() => setIsOpen(false)}
            >
              <X size={18} />
            </button>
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
                              {msg.message}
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
              {sendError && (
                <div className={styles.composerError} role="alert">
                  {sendError}
                </div>
              )}

              <div className={styles.composerRow}>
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
                  disabled={isSending}
                />
                <button
                  type="submit"
                  className={styles.sendBtn}
                  title="Gửi tin nhắn"
                  aria-label="Gửi tin nhắn"
                  disabled={isSending}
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
    </>
  );
}
