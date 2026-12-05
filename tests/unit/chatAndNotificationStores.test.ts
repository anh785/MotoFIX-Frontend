import { beforeEach, describe, expect, it } from 'vitest';
import { useChatStore } from '@/features/chat/services/chatStore';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import type { ChatMessageResponse } from '@/types/chat';

function makeIncoming(id: string, senderId: string, bookingId = 'b-1'): ChatMessageResponse {
  return {
    id,
    bookingId,
    senderId,
    senderName: senderId === 'u-cust' ? 'Khách A' : 'Thợ B',
    senderRole: senderId === 'u-cust' ? 'CUSTOMER' : 'PROVIDER',
    message: `Message ${id}`,
    createdAt: '2026-12-04T15:00:00',
  };
}

describe('Phase 07 chatStore and notificationStore', () => {
  beforeEach(() => {
    useChatStore.getState().resetChatState();
    useNotificationStore.getState().resetNotifications();
  });

  it('counts unread only for unseen counterpart messages when chat is closed', () => {
    const store = useChatStore.getState();

    // Own message never increments unread
    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-1', 'u-cust')),
    ).toBe(false);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBeUndefined();

    // Counterpart message while closed increments once
    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-2', 'u-prov')),
    ).toBe(true);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(1);

    // Duplicate message ID does not double count
    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-2', 'u-prov')),
    ).toBe(false);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(1);

    // Opening chat clears unread badge
    useChatStore.getState().setOpenChatBooking('b-1');
    useChatStore.getState().markBookingChatRead('u-cust', 'CUSTOMER', 'b-1', false);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(0);

    // Counterpart message while chat is open stays at 0
    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-3', 'u-prov')),
    ).toBe(false);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(0);
  });

  it('deduplicates notifications by eventId and isolates sessions cleanly', () => {
    const notif = useNotificationStore.getState();

    const first = notif.addNotification(
      'u-cust',
      'CUSTOMER',
      {
        id: 'evt-1',
        eventType: 'QUOTE_NEW',
        title: 'Có báo giá mới',
        body: 'Thợ đã gửi báo giá',
        bookingId: 'b-1',
        role: 'CUSTOMER',
      },
      false,
    );
    const duplicate = notif.addNotification(
      'u-cust',
      'CUSTOMER',
      {
        id: 'evt-1',
        eventType: 'QUOTE_NEW',
        title: 'Có báo giá mới',
        body: 'Thợ đã gửi báo giá',
        bookingId: 'b-1',
        role: 'CUSTOMER',
      },
      false,
    );

    expect(first).toBe(true);
    expect(duplicate).toBe(false);
    expect(useNotificationStore.getState().items).toHaveLength(1);
    expect(useNotificationStore.getState().items[0].read).toBe(false);

    // Mark read works
    useNotificationStore.getState().markAsRead('u-cust', 'CUSTOMER', 'evt-1', false);
    expect(useNotificationStore.getState().items[0].read).toBe(true);

    // Switching role/user isolates session completely
    useNotificationStore.getState().ensureSession('u-cust', 'PROVIDER');
    expect(useNotificationStore.getState().items).toHaveLength(0);

    useChatStore.getState().ensureSession('u-cust', 'PROVIDER');
    expect(useChatStore.getState().unreadByBooking).toEqual({});
  });

  it('requires focus and near-bottom viewport before silently marking incoming messages read', () => {
    const store = useChatStore.getState();
    store.ensureSession('u-cust', 'CUSTOMER');
    store.setOpenChatBooking('b-1');
    store.setWindowFocused(false);

    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-unfocused', 'u-prov')),
    ).toBe(true);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(1);

    store.setWindowFocused(true);
    store.setChatViewportNearBottom('b-1', false);

    expect(
      store.recordIncomingChatMessage(
        'u-cust',
        'CUSTOMER',
        makeIncoming('m-scrolled-up', 'u-prov'),
      ),
    ).toBe(true);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(2);

    store.setChatViewportNearBottom('b-1', true);
    expect(
      store.recordIncomingChatMessage('u-cust', 'CUSTOMER', makeIncoming('m-active', 'u-prov')),
    ).toBe(false);
    expect(useChatStore.getState().unreadByBooking['b-1']).toBe(0);
  });
});
