import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import type { ChatMediaType, ChatMessageResponse } from '@/types/chat';
import { CHAT_MAX_LENGTH } from '../api/chatApi';

export const CHAT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const CHAT_MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const ALLOWED_VIDEO_EXT = /\.(mp4|mov|webm)$/i;

export type ChatValidationResult =
  | { valid: true; trimmed: string }
  | { valid: false; error: string };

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

export function validateChatSubmission(raw: string, hasMedia: boolean): ChatValidationResult {
  const trimmed = raw.trim();
  if (!hasMedia && !trimmed) {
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

export type ChatMediaValidationResult =
  | { valid: true; mediaType: ChatMediaType }
  | { valid: false; message: string };

export function validateChatMediaFile(file: {
  name: string;
  type: string;
  size: number;
}): ChatMediaValidationResult {
  const mime = (file.type || '').toLowerCase();
  const isImage = ALLOWED_IMAGE_MIME.has(mime) || (!mime && ALLOWED_IMAGE_EXT.test(file.name));
  const isVideo = ALLOWED_VIDEO_MIME.has(mime) || (!mime && ALLOWED_VIDEO_EXT.test(file.name));

  if (isImage) {
    if (file.size <= 0) {
      return { valid: false, message: 'Tệp ảnh bị trống.' };
    }
    if (file.size > CHAT_MAX_IMAGE_BYTES) {
      return { valid: false, message: 'Ảnh vượt quá giới hạn tối đa 5 MB.' };
    }
    return { valid: true, mediaType: 'IMAGE' };
  }

  if (isVideo) {
    if (file.size <= 0) {
      return { valid: false, message: 'Tệp video bị trống.' };
    }
    if (file.size > CHAT_MAX_VIDEO_BYTES) {
      return { valid: false, message: 'Video vượt quá giới hạn tối đa 50 MB.' };
    }
    return { valid: true, mediaType: 'VIDEO' };
  }

  return {
    valid: false,
    message: 'Chỉ hỗ trợ ảnh (JPG, PNG, WebP tối đa 5 MB) hoặc video (MP4, MOV, WebM tối đa 50 MB).',
  };
}

export function sanitizePhoneForDial(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.trim().replace(/[^+\d]/g, '');
  return cleaned.length >= 6 ? cleaned : null;
}

export function getChatMessagePreviewText(msg: Pick<ChatMessageResponse, 'message' | 'mediaType'>): string {
  const trimmed = (msg.message ?? '').trim();
  if (trimmed) return trimmed;
  if (msg.mediaType === 'VIDEO') return '[Video]';
  if (msg.mediaType === 'IMAGE') return '[Hình ảnh]';
  return '';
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
