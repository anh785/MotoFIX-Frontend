import { describe, expect, it, vi } from 'vitest';
import * as chatApi from '@/features/chat/api/chatApi';
import { fetchLatestChatSnapshot } from '@/features/chat/hooks/useBookingChat';
import {
  formatChatDateDivider,
  formatChatTime,
  mergeChatMessages,
  validateChatDraft,
} from '@/features/chat/utils/chatMessages';
import {
  canReadBookingChat,
  canSendBookingChat,
  isBookingChatReadOnly,
} from '@/features/bookings/utils/bookingRules';
import type { ChatMessageResponse } from '@/types/chat';

function makeMsg(
  id: string,
  createdAt: string,
  message = `msg-${id}`,
  senderId = 'u-1',
): ChatMessageResponse {
  return {
    id,
    bookingId: 'b-1',
    senderId,
    senderName: 'Test User',
    senderRole: 'CUSTOMER',
    message,
    createdAt,
  };
}

describe('Phase 07 chat utils and rules', () => {
  it('validates empty, whitespace, 1000-char boundary, and 1001-char overflow', () => {
    expect(validateChatDraft('')).toEqual({
      valid: false,
      error: 'Nội dung tin nhắn không được để trống.',
    });
    expect(validateChatDraft('   \n\t  ')).toEqual({
      valid: false,
      error: 'Nội dung tin nhắn không được để trống.',
    });

    const exactly1000 = 'a'.repeat(1000);
    expect(validateChatDraft(`  ${exactly1000}  `)).toEqual({
      valid: true,
      trimmed: exactly1000,
    });

    const over1000 = 'a'.repeat(1001);
    expect(validateChatDraft(over1000)).toEqual({
      valid: false,
      error: 'Nội dung tin nhắn không được vượt quá 1.000 ký tự.',
    });
  });

  it('merges, deduplicates by ID, and sorts stably ascending across page fetches & WS', () => {
    const m1 = makeMsg('m-1', '2026-12-04T10:00:00');
    const m2 = makeMsg('m-2', '2026-12-04T10:01:00');
    const m3 = makeMsg('m-3', '2026-12-04T10:02:00');

    const merged = mergeChatMessages([m3, m1], [m2, m1, m3]);
    expect(merged.map((m) => m.id)).toEqual(['m-1', 'm-2', 'm-3']);
  });

  it('parses Backend LocalDateTime without forcing UTC shift', () => {
    const time = formatChatTime('2026-12-04T14:25:00');
    expect(time).toMatch(/14:25/);
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    expect(formatChatDateDivider(`${yyyy}-${mm}-${dd}T08:30:00`)).toBe('Hôm nay');
  });

  it('normalizes both flat and nested Spring Data Page responses', () => {
    const nested = chatApi.normalizeChatPage(
      {
        content: [makeMsg('m-1', '2026-12-04T10:00:00')],
        page: { number: 2, size: 50, totalElements: 120, totalPages: 3 },
      },
      2,
      50,
    );
    expect(nested.number).toBe(2);
    expect(nested.totalPages).toBe(3);
    expect(nested.totalElements).toBe(120);
    expect(nested.last).toBe(true);
    expect(nested.first).toBe(false);
  });

  it('enforces Backend booking status permissions for chat read/send/read-only', () => {
    expect(canReadBookingChat(null)).toBe(false);
    expect(canReadBookingChat({ status: 'SEARCHING' })).toBe(false);
    expect(canSendBookingChat({ status: 'SEARCHING' })).toBe(false);

    for (const activeStatus of [
      'SELECTED_PROVIDER',
      'PROVIDER_SELECTED',
      'PROVIDER_EN_ROUTE',
      'INSPECTING',
      'AWAITING_QUOTE_APPROVAL',
      'IN_PROGRESS',
      'WAITING_PAYMENT',
    ] as const) {
      expect(canReadBookingChat({ status: activeStatus })).toBe(true);
      expect(canSendBookingChat({ status: activeStatus })).toBe(true);
      expect(isBookingChatReadOnly({ status: activeStatus })).toBe(false);
    }

    for (const endedStatus of ['COMPLETED', 'CANCELLED'] as const) {
      expect(canReadBookingChat({ status: endedStatus })).toBe(true);
      expect(canSendBookingChat({ status: endedStatus })).toBe(false);
      expect(isBookingChatReadOnly({ status: endedStatus })).toBe(true);
    }
  });

  it('recovers all missed messages across >50-message page boundaries on reconnect snapshot', async () => {
    const page0 = Array.from({ length: 50 }, (_, i) =>
      makeMsg(`m-${i}`, `2026-12-04T10:${String(i).padStart(2, '0')}:00`),
    );
    const page1 = Array.from({ length: 50 }, (_, i) =>
      makeMsg(`m-${50 + i}`, `2026-12-04T11:${String(i).padStart(2, '0')}:00`),
    );
    const page2 = [
      makeMsg('m-100', '2026-12-04T12:00:00'),
      makeMsg('m-101', '2026-12-04T12:01:00'),
    ];

    const getSpy = vi.spyOn(chatApi, 'getBookingMessagesApi').mockImplementation(async (_id, p) => {
      const content = p === 0 ? page0 : p === 1 ? page1 : page2;
      return {
        content,
        number: p ?? 0,
        size: 50,
        totalElements: 102,
        totalPages: 3,
        first: (p ?? 0) === 0,
        last: (p ?? 0) === 2,
        empty: false,
      };
    });

    const existing = {
      messages: page0.slice(0, 48),
      earliestLoadedPage: 0,
      latestLoadedPage: 0,
      totalPages: 1,
      totalElements: 48,
      pageSize: 50,
      hasMoreOlder: false,
      hydratedFromServer: true,
    };

    const result = await fetchLatestChatSnapshot('b-1', existing);
    expect(getSpy).toHaveBeenCalledTimes(3);
    expect(result.cache.messages).toHaveLength(102);
    expect(result.cache.latestLoadedPage).toBe(2);
    expect(result.freshlyFetched.some((m) => m.id === 'm-49')).toBe(true);
    expect(result.freshlyFetched.some((m) => m.id === 'm-75')).toBe(true);
    expect(result.freshlyFetched.some((m) => m.id === 'm-101')).toBe(true);
    getSpy.mockRestore();
  });
});
