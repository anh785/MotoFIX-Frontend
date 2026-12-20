import { useCallback, useEffect } from 'react';
import { type IMessage } from '@stomp/stompjs';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryKeys } from '@/api/queryKeys';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { canReadBookingChat } from '@/features/bookings/utils/bookingRules';
import { CHAT_PAGE_SIZE } from '@/features/chat/api/chatApi';
import { ensureChatStoreTabSync, useChatStore } from '@/features/chat/services/chatStore';
import {
  broadcastChatMessageSync,
  subscribeChatTabSync,
} from '@/features/chat/services/chatTabSync';
import { mergeChatMessages } from '@/features/chat/utils/chatMessages';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { getActiveVoiceCallApi } from '@/features/voice/api/voiceApi';
import { useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { useVoiceCallStore } from '@/features/voice/stores/voiceCallStore';
import type { VoiceCallResponse } from '@/types/voice';
import { useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking, BookingStatus, BookingSyncEvent } from '@/types/booking';
import type { ChatHistoryCache, ChatMessageResponse } from '@/types/chat';
import { resolveActiveRole } from '@/utils/roles';
import {
  ensureNotificationStoreTabSync,
  type NotificationRole,
  useNotificationStore,
} from '../store/notificationStore';

export interface UseRealtimeNotificationsOptions {
  booking?: Pick<ActiveBooking, 'id' | 'status'> | null;
}

function buildBookingStatusMessage(status?: BookingStatus | null): {
  title: string;
  body: string;
} | null {
  switch (status) {
    case 'PROVIDER_EN_ROUTE':
      return {
        title: 'Thợ đang trên đường đến',
        body: 'Thợ sửa xe đã xuất phát đến vị trí của bạn.',
      };
    case 'INSPECTING':
      return {
        title: 'Thợ đã đến nơi',
        body: 'Thợ đã có mặt tại điểm cứu hộ và đang kiểm tra xe.',
      };
    case 'IN_PROGRESS':
      return {
        title: 'Đang tiến hành sửa chữa',
        body: 'Đơn cứu hộ đã chuyển sang giai đoạn sửa chữa.',
      };
    case 'WAITING_PAYMENT':
      return {
        title: 'Sửa chữa hoàn tất',
        body: 'Vui lòng kiểm tra hóa đơn và hoàn tất thanh toán.',
      };
    default:
      return null;
  }
}

export function useRealtimeNotifications(options?: UseRealtimeNotificationsOptions): void {
  const queryClient = useQueryClient();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const isParticipantRole = activeRole === 'CUSTOMER' || activeRole === 'PROVIDER';
  const notifRole: NotificationRole | null = isParticipantRole ? activeRole : null;
  const userId = user?.id;

  const { data: activeBooking } = useActiveBooking();
  const { data: providerProfile } = useProviderProfile(activeRole === 'PROVIDER');
  const { handleIncomingEvent, handleCallAcceptedEvent, handleCallEndedEvent } = useVoiceCall();

  const targetBooking = options?.booking ?? activeBooking ?? null;
  const targetBookingId = targetBooking?.id ?? null;
  const chatSubscriptionAllowed =
    Boolean(targetBookingId) && canReadBookingChat(targetBooking) && isParticipantRole;

  useEffect(() => {
    ensureChatStoreTabSync();
    ensureNotificationStoreTabSync();
    useChatStore.getState().ensureSession(userId, activeRole);
    useNotificationStore.getState().ensureSession(userId, activeRole);
  }, [userId, activeRole]);

  // Listen for messages sent in another tab of the same user so chat history cache stays synced
  useEffect(() => {
    if (!userId || !activeRole) return;
    return subscribeChatTabSync((msg) => {
      if (msg.type !== 'CHAT_MESSAGE_SYNC') return;
      if (msg.userId !== userId || msg.role !== activeRole) return;
      const key = queryKeys.bookings.messages(userId, activeRole, msg.bookingId);
      if (msg.message.senderId !== userId) {
        useChatStore.getState().recordIncomingChatMessage(userId, activeRole, msg.message);
      } else {
        useChatStore.getState().markSeenMessageIds(userId, activeRole, [msg.message.id]);
      }
      queryClient.setQueryData<ChatHistoryCache>(key, (current) => {
        const merged = mergeChatMessages(current?.messages ?? [], [msg.message]);
        return {
          messages: merged,
          earliestLoadedPage: current?.earliestLoadedPage ?? 0,
          totalPages: Math.max(current?.totalPages ?? 1, 1),
          totalElements: Math.max(current?.totalElements ?? merged.length, merged.length),
          pageSize: current?.pageSize ?? CHAT_PAGE_SIZE,
          hasMoreOlder: current?.hasMoreOlder ?? false,
          hydratedFromServer: current?.hydratedFromServer ?? false,
        };
      });
    });
  }, [userId, activeRole, queryClient]);

  const handleChatEvent = useCallback(
    (message: IMessage) => {
      if (status !== 'authenticated' || !userId || !notifRole || !targetBookingId) return;

      let parsed: BookingSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as BookingSyncEvent;
      } catch {
        return;
      }

      if (parsed?.eventType !== 'CHAT_MESSAGE' || !parsed.data) return;
      const chatMsg = parsed.data as ChatMessageResponse;
      if (!chatMsg?.id || !chatMsg?.bookingId || chatMsg.bookingId !== targetBookingId) return;

      const cacheKey = queryKeys.bookings.messages(userId, activeRole, chatMsg.bookingId);
      queryClient.setQueryData<ChatHistoryCache>(cacheKey, (current) => {
        const merged = mergeChatMessages(current?.messages ?? [], [chatMsg]);
        return {
          messages: merged,
          earliestLoadedPage: current?.earliestLoadedPage ?? 0,
          totalPages: Math.max(current?.totalPages ?? 1, 1),
          totalElements: Math.max(current?.totalElements ?? merged.length, merged.length),
          pageSize: current?.pageSize ?? CHAT_PAGE_SIZE,
          hasMoreOlder: current?.hasMoreOlder ?? false,
          hydratedFromServer: current?.hydratedFromServer ?? false,
        };
      });

      const isNewlyUnread = useChatStore
        .getState()
        .recordIncomingChatMessage(userId, activeRole, chatMsg);

      if (!isNewlyUnread) {
        return;
      }

      if (activeRole) {
        broadcastChatMessageSync(userId, activeRole, chatMsg.bookingId, chatMsg);
      }

      const senderLabel =
        chatMsg.senderName?.trim() || (notifRole === 'CUSTOMER' ? 'Thợ sửa xe' : 'Khách hàng');
      const snippet =
        chatMsg.message.length > 72 ? `${chatMsg.message.slice(0, 72)}...` : chatMsg.message;
      const notifId = parsed.eventId || `chat-${chatMsg.id}`;

      const added = useNotificationStore.getState().addNotification(userId, notifRole, {
        id: notifId,
        eventType: 'CHAT_MESSAGE',
        title: `Tin nhắn mới từ ${senderLabel}`,
        body: snippet,
        bookingId: chatMsg.bookingId,
        role: notifRole,
        openChat: true,
      });

      if (added) {
        toast.info(`Tin nhắn mới từ ${senderLabel}`, {
          id: `chat-msg-${chatMsg.id}`,
          description: snippet,
        });
      }
    },
    [status, userId, activeRole, notifRole, targetBookingId, queryClient],
  );

  const handleBookingNotification = useCallback(
    (message: IMessage) => {
      if (status !== 'authenticated' || !userId || !notifRole || !targetBookingId) return;

      let parsed: BookingSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as BookingSyncEvent;
      } catch {
        return;
      }

      if (parsed?.bookingId && parsed.bookingId !== targetBookingId) return;

      if (parsed?.eventType === 'VOICE_CALL_RINGING' && parsed.data) {
        handleIncomingEvent(parsed.data as unknown as VoiceCallResponse);
        return;
      }
      if (parsed?.eventType === 'VOICE_CALL_ACCEPTED' && parsed.data) {
        handleCallAcceptedEvent(parsed.data as unknown as VoiceCallResponse);
        return;
      }
      if (parsed?.eventType === 'VOICE_CALL_ENDED' && parsed.data) {
        handleCallEndedEvent(parsed.data as unknown as VoiceCallResponse);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.messages(userId, activeRole, targetBookingId),
        });
        return;
      }

      if (parsed?.actorId && parsed.actorId === userId) return;

      const eventId =
        parsed?.eventId || `${parsed?.eventType}-${targetBookingId}-${parsed?.timestamp ?? ''}`;
      const store = useNotificationStore.getState();

      if (notifRole === 'CUSTOMER') {
        switch (parsed?.eventType) {
          case 'OFFER_ACCEPTED': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'OFFER_ACCEPTED',
              title: 'Có thợ đồng ý nhận yêu cầu',
              body: parsed.message || 'Một thợ sửa xe đã phản hồi đồng ý cứu hộ.',
              bookingId: targetBookingId,
              offerId: parsed.offerId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.info('Có thợ đồng ý nhận yêu cầu cứu hộ!', {
                id: `offer-accepted-${parsed.offerId ?? targetBookingId}`,
              });
            }
            break;
          }
          case 'BOOKING_STATUS_CHANGED': {
            const mapped = buildBookingStatusMessage(parsed.status);
            if (!mapped) return;
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'BOOKING_STATUS_CHANGED',
              title: mapped.title,
              body: parsed.message || mapped.body,
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.info(mapped.title, {
                id: `booking-status-${targetBookingId}-${parsed.status}`,
              });
            }
            break;
          }
          case 'QUOTE_NEW': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'QUOTE_NEW',
              title: 'Có báo giá mới',
              body: parsed.message || 'Thợ đã gửi chẩn đoán và báo giá cho xe của bạn.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.info('Bạn có báo giá mới từ thợ.', {
                id: `quote-new-${targetBookingId}-v${parsed.quoteVersion ?? 1}`,
              });
            }
            break;
          }
          case 'QUOTE_REVISED': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'QUOTE_REVISED',
              title: 'Báo giá đã thay đổi',
              body: parsed.message || 'Thợ vừa cập nhật phiên bản báo giá mới.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.info('Báo giá đã được cập nhật.', {
                id: `quote-rev-${targetBookingId}-v${parsed.quoteVersion ?? 'next'}`,
              });
            }
            break;
          }
          case 'QUOTE_ROLLBACK': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'QUOTE_ROLLBACK',
              title: 'Báo giá điều chỉnh đã được hủy',
              body: parsed.message || 'Thợ đã quay lại phiên bản báo giá đã duyệt trước đó.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.info('Báo giá điều chỉnh đã được hủy.', {
                id: `quote-rb-${eventId}`,
              });
            }
            break;
          }
          case 'BOOKING_COMPLETED_REPAIR': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'BOOKING_COMPLETED_REPAIR',
              title: 'Sửa chữa hoàn tất, chờ thanh toán',
              body: parsed.message || 'Thợ đã hoàn thành sửa chữa. Vui lòng thanh toán cho thợ.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.success('Thợ đã hoàn tất sửa chữa, chờ thanh toán.', {
                id: `booking-complete-${targetBookingId}`,
              });
            }
            break;
          }
          case 'PAYMENT_CONFIRMED': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'PAYMENT_CONFIRMED',
              title: 'Thanh toán đã được xác nhận',
              body:
                parsed.message || 'Đơn cứu hộ đã hoàn tất. Bạn có thể gửi đánh giá cho thợ sửa xe.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.success('Thanh toán đã được xác nhận. Bạn có thể đánh giá thợ!', {
                id: `payment-confirmed-${targetBookingId}`,
              });
            }
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.detail(userId, activeRole, targetBookingId),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.active(userId, activeRole),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.customerHistoryRoot(userId, activeRole),
            });
            break;
          }
          case 'BOOKING_CANCELLED': {
            const added = store.addNotification(userId, 'CUSTOMER', {
              id: eventId,
              eventType: 'BOOKING_CANCELLED',
              title: 'Đơn cứu hộ đã bị hủy',
              body: parsed.message || 'Yêu cầu cứu hộ đã chuyển sang trạng thái đã hủy.',
              bookingId: targetBookingId,
              role: 'CUSTOMER',
            });
            if (added) {
              toast.warning('Đơn cứu hộ đã bị hủy.', {
                id: `booking-cancel-${targetBookingId}`,
              });
            }
            break;
          }
          default:
            break;
        }
        return;
      }

      if (notifRole === 'PROVIDER') {
        switch (parsed?.eventType) {
          case 'QUOTE_ACCEPTED': {
            const added = store.addNotification(userId, 'PROVIDER', {
              id: eventId,
              eventType: 'QUOTE_ACCEPTED',
              title: 'Khách hàng đã chấp nhận báo giá',
              body: parsed.message || 'Bạn có thể bắt đầu sửa chữa cho khách hàng.',
              bookingId: targetBookingId,
              role: 'PROVIDER',
            });
            if (added) {
              toast.success('Khách hàng đã chấp nhận báo giá.', {
                id: `quote-accepted-${targetBookingId}-v${parsed.quoteVersion ?? 'cur'}`,
              });
            }
            break;
          }
          case 'BOOKING_CANCELLED': {
            const added = store.addNotification(userId, 'PROVIDER', {
              id: eventId,
              eventType: 'BOOKING_CANCELLED',
              title: 'Khách hàng đã hủy đơn',
              body: parsed.message || 'Khách hàng đã hủy đơn cứu hộ này.',
              bookingId: targetBookingId,
              role: 'PROVIDER',
            });
            if (added) {
              toast.warning('Khách hàng đã hủy đơn cứu hộ.', {
                id: `booking-cancel-${targetBookingId}`,
              });
            }
            break;
          }
          default:
            break;
        }
      }
    },
    [
      status,
      userId,
      activeRole,
      notifRole,
      targetBookingId,
      queryClient,
      handleIncomingEvent,
      handleCallAcceptedEvent,
      handleCallEndedEvent,
    ],
  );

  const handleProviderOfferNotification = useCallback(
    (message: IMessage) => {
      if (status !== 'authenticated' || !userId || notifRole !== 'PROVIDER') return;

      let parsed: BookingSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as BookingSyncEvent;
      } catch {
        return;
      }

      if (parsed?.actorId && parsed.actorId === userId) return;

      const eventId =
        parsed?.eventId ||
        `${parsed?.eventType}-${parsed?.bookingId ?? ''}-${parsed?.offerId ?? ''}`;
      const store = useNotificationStore.getState();

      if (parsed?.eventType === 'OFFER_NEW') {
        store.addNotification(userId, 'PROVIDER', {
          id: eventId,
          eventType: 'OFFER_NEW',
          title: 'Có yêu cầu cứu hộ mới',
          body: parsed.message || 'Có yêu cầu cứu hộ mới gần khu vực hoạt động của bạn.',
          bookingId: parsed.bookingId,
          offerId: parsed.offerId,
          role: 'PROVIDER',
        });
      } else if (parsed?.eventType === 'PROVIDER_SELECTED') {
        store.addNotification(userId, 'PROVIDER', {
          id: eventId,
          eventType: 'PROVIDER_SELECTED',
          title: 'Khách hàng đã chọn bạn',
          body: parsed.message || 'Bạn đã được chọn thực hiện đơn cứu hộ.',
          bookingId: parsed.bookingId,
          offerId: parsed.offerId,
          role: 'PROVIDER',
        });
      }
    },
    [status, userId, notifRole],
  );

  const isBookingNonTerminal = Boolean(
    targetBooking && targetBooking.status !== 'COMPLETED' && targetBooking.status !== 'CANCELLED',
  );

  useWebSocketSubscription(
    targetBookingId && isParticipantRole && isBookingNonTerminal
      ? `/topic/bookings/${targetBookingId}`
      : null,
    handleBookingNotification,
    status === 'authenticated' &&
      Boolean(targetBookingId) &&
      isParticipantRole &&
      isBookingNonTerminal,
  );

  useWebSocketSubscription(
    chatSubscriptionAllowed && targetBookingId ? `/topic/bookings/${targetBookingId}/chat` : null,
    handleChatEvent,
    status === 'authenticated' && chatSubscriptionAllowed,
  );

  useWebSocketSubscription(
    providerProfile?.id && notifRole === 'PROVIDER'
      ? `/topic/providers/${providerProfile.id}/offers`
      : null,
    handleProviderOfferNotification,
    status === 'authenticated' && Boolean(providerProfile?.id) && notifRole === 'PROVIDER',
  );

  useEffect(() => {
    if (status !== 'authenticated' || !userId || !targetBookingId || !chatSubscriptionAllowed) {
      return;
    }
    return wsClient.onReconnect(() => {
      if (useChatStore.getState().openChatBookingId === targetBookingId) {
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.messages(userId, activeRole, targetBookingId),
      });
    });
  }, [status, userId, activeRole, targetBookingId, chatSubscriptionAllowed, queryClient]);

  // Hydrate any currently ringing/active voice call on mount or WS reconnect (even if chat is closed)
  useEffect(() => {
    if (
      status !== 'authenticated' ||
      !isParticipantRole ||
      !targetBookingId ||
      !isBookingNonTerminal ||
      !chatSubscriptionAllowed
    ) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const syncActiveCall = () => {
      if (useVoiceCallStore.getState().activeCall) return;
      getActiveVoiceCallApi(targetBookingId, controller.signal)
        .then((active) => {
          if (!cancelled && active && !useVoiceCallStore.getState().activeCall) {
            handleIncomingEvent(active);
          }
        })
        .catch(() => {
          // Non-fatal: WS events still deliver incoming calls
        });
    };

    syncActiveCall();
    const unsubReconnect = wsClient.onReconnect(syncActiveCall);
    return () => {
      cancelled = true;
      controller.abort();
      unsubReconnect();
    };
  }, [
    status,
    isParticipantRole,
    targetBookingId,
    isBookingNonTerminal,
    chatSubscriptionAllowed,
    handleIncomingEvent,
  ]);
}
