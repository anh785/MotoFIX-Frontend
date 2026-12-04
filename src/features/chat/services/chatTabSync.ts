import { TAB_ID } from '@/features/auth/services/sessionSync';
import type { UserRole } from '@/types/auth';
import type { ChatMessageResponse } from '@/types/chat';

export type ChatTabSyncMessage =
  | {
      type: 'CHAT_MARK_READ';
      senderTabId: string;
      userId: string;
      role: UserRole;
      bookingId: string;
      timestamp: number;
    }
  | {
      type: 'CHAT_MESSAGE_SYNC';
      senderTabId: string;
      userId: string;
      role: UserRole;
      bookingId: string;
      message: ChatMessageResponse;
      timestamp: number;
    };

const CHAT_CHANNEL_NAME = 'motofix_chat_sync_v1';
let chatChannel: BroadcastChannel | null = null;

function getChatChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!chatChannel) {
    chatChannel = new BroadcastChannel(CHAT_CHANNEL_NAME);
  }
  return chatChannel;
}

export function broadcastChatMarkRead(userId: string, role: UserRole, bookingId: string): void {
  const ch = getChatChannel();
  if (!ch || !userId || !bookingId) return;
  const payload: ChatTabSyncMessage = {
    type: 'CHAT_MARK_READ',
    senderTabId: TAB_ID,
    userId,
    role,
    bookingId,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function broadcastChatMessageSync(
  userId: string,
  role: UserRole,
  bookingId: string,
  message: ChatMessageResponse,
): void {
  const ch = getChatChannel();
  if (!ch || !userId || !bookingId || !message?.id) return;
  const payload: ChatTabSyncMessage = {
    type: 'CHAT_MESSAGE_SYNC',
    senderTabId: TAB_ID,
    userId,
    role,
    bookingId,
    message,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function subscribeChatTabSync(handler: (message: ChatTabSyncMessage) => void): () => void {
  const ch = getChatChannel();
  if (!ch) {
    return () => {};
  }

  const listener = (event: MessageEvent<ChatTabSyncMessage>) => {
    const data = event.data;
    if (!data || data.senderTabId === TAB_ID) {
      return;
    }
    handler(data);
  };

  ch.addEventListener('message', listener);
  return () => {
    ch.removeEventListener('message', listener);
  };
}
