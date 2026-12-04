import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import type { ChatMessageResponse } from '@/types/chat';
import { CHAT_MAX_LENGTH } from '../api/chatApi';

export type ChatValidationResult =
  { valid: true; trimmed: string } | { valid: false; error: string };

export function validateChatDraft(raw: string): ChatValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Nội dung tin nhắn không được để trống.' };
  }
  if (trimmed.length > CHAT_MAX_LENGTH) {
    return {
      valid: false,
      error: `Nội dung tin nhắn không được vượt quá ${CHAT_MAX_LENGTH.toLocaleString('vi-VN')} ký tự.`,
    };
  }
  return { valid: true, trimmed };
}

/**
 * Merges and deduplicates chat messages by ID while preserving stable ascending chronological order.
 */
export function mergeChatMessages(
  existing: readonly ChatMessageResponse[],
  incoming: readonly ChatMessageResponse[],
): ChatMessageResponse[] {
  const byId = new Map<string, ChatMessageResponse>();
  for (const item of existing) {
    if (item?.id) {
      byId.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item?.id) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ta = parseBackendDateTime(a.createdAt) ?? 0;
    const tb = parseBackendDateTime(b.createdAt) ?? 0;
    if (ta !== tb) return ta - tb;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function formatChatTime(createdAt?: string | null): string {
  const ts = parseBackendDateTime(createdAt);
  if (ts == null) return '';
  return new Date(ts).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getChatDateKey(createdAt?: string | null): string {
  const ts = parseBackendDateTime(createdAt);
  if (ts == null) return '';
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatChatDateDivider(createdAt?: string | null): string {
  const ts = parseBackendDateTime(createdAt);
  if (ts == null) return '';
  const target = new Date(ts);
  const now = new Date();

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(target, now)) {
    return 'Hôm nay';
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(target, yesterday)) {
    return 'Hôm qua';
  }

  return target.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
