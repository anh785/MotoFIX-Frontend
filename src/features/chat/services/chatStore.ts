import { create } from 'zustand';
import type { UserRole } from '@/types/auth';
import type { ChatMessageResponse } from '@/types/chat';
import { broadcastChatMarkRead, subscribeChatTabSync } from './chatTabSync';

function makeSessionKey(userId: string | undefined, role: UserRole | null): string | null {
  if (!userId || !role) return null;
  return `${userId}:${role}`;
}

export interface ChatStoreState {
  sessionKey: string | null;
  unreadByBooking: Record<string, number>;
  openChatBookingId: string | null;
  nearBottomByBooking: Record<string, boolean>;
  windowFocused: boolean;
  seenMessageIds: Record<string, true>;
  ensureSession: (userId: string | undefined, role: UserRole | null) => void;
  setOpenChatBooking: (bookingId: string | null) => void;
  setChatViewportNearBottom: (bookingId: string, nearBottom: boolean) => void;
  setWindowFocused: (focused: boolean) => void;
  markSeenMessageIds: (
    userId: string | undefined,
    role: UserRole | null,
    ids: readonly string[],
  ) => void;
  markBookingChatRead: (
    userId: string | undefined,
    role: UserRole | null,
    bookingId: string,
    broadcast?: boolean,
  ) => void;
  recordIncomingChatMessage: (
    userId: string | undefined,
    role: UserRole | null,
    message: ChatMessageResponse,
  ) => boolean;
  resetChatState: () => void;
}

const initialState = {
  sessionKey: null as string | null,
  unreadByBooking: {} as Record<string, number>,
  openChatBookingId: null as string | null,
  nearBottomByBooking: {} as Record<string, boolean>,
  windowFocused: true,
  seenMessageIds: {} as Record<string, true>,
};

export const useChatStore = create<ChatStoreState>((set, get) => ({
  ...initialState,

  ensureSession: (userId, role) => {
    const nextKey = makeSessionKey(userId, role);
    if (get().sessionKey !== nextKey) {
      set({
        ...initialState,
        sessionKey: nextKey,
      });
    }
  },

  setOpenChatBooking: (bookingId) => {
    set({ openChatBookingId: bookingId });
  },

  setChatViewportNearBottom: (bookingId, nearBottom) => {
    if (!bookingId) return;
    set((state) => {
      if (state.nearBottomByBooking[bookingId] === nearBottom) return state;
      return {
        nearBottomByBooking: {
          ...state.nearBottomByBooking,
          [bookingId]: nearBottom,
        },
      };
    });
  },

  setWindowFocused: (focused) => {
    set((state) => (state.windowFocused === focused ? state : { windowFocused: focused }));
  },

  markSeenMessageIds: (userId, role, ids) => {
    if (!ids.length) return;
    get().ensureSession(userId, role);
    const current = get().seenMessageIds;
    let changed = false;
    const nextSeen = { ...current };
    for (const id of ids) {
      if (id && !nextSeen[id]) {
        nextSeen[id] = true;
        changed = true;
      }
    }
    if (changed) {
      set({ seenMessageIds: nextSeen });
    }
  },

  markBookingChatRead: (userId, role, bookingId, broadcast = true) => {
    if (!bookingId) return;
    get().ensureSession(userId, role);
    const prevCount = get().unreadByBooking[bookingId] ?? 0;
    if (prevCount > 0) {
      set((state) => ({
        unreadByBooking: {
          ...state.unreadByBooking,
          [bookingId]: 0,
        },
      }));
    }
    if (broadcast && userId && role) {
      broadcastChatMarkRead(userId, role, bookingId);
    }
  },

  recordIncomingChatMessage: (userId, role, message) => {
    if (!userId || !role || !message?.id || !message?.bookingId) {
      return false;
    }
    get().ensureSession(userId, role);

    const state = get();
    if (state.seenMessageIds[message.id]) {
      return false;
    }

    const nextSeen: Record<string, true> = {
      ...state.seenMessageIds,
      [message.id]: true,
    };

    const isOwnMessage = message.senderId === userId;
    const isTabVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    const isNearBottom = state.nearBottomByBooking[message.bookingId] ?? true;
    const isActivelyViewing =
      state.openChatBookingId === message.bookingId &&
      isTabVisible &&
      state.windowFocused &&
      isNearBottom;

    if (isOwnMessage || isActivelyViewing) {
      set({
        seenMessageIds: nextSeen,
        unreadByBooking: isActivelyViewing
          ? { ...state.unreadByBooking, [message.bookingId]: 0 }
          : state.unreadByBooking,
      });
      if (isActivelyViewing) {
        broadcastChatMarkRead(userId, role, message.bookingId);
      }
      return false;
    }

    const prevCount = state.unreadByBooking[message.bookingId] ?? 0;
    set({
      seenMessageIds: nextSeen,
      unreadByBooking: {
        ...state.unreadByBooking,
        [message.bookingId]: prevCount + 1,
      },
    });
    return true;
  },

  resetChatState: () => set({ ...initialState }),
}));

let chatSyncListening = false;

export function ensureChatStoreTabSync(): void {
  if (chatSyncListening) return;
  chatSyncListening = true;
  subscribeChatTabSync((msg) => {
    if (msg.type === 'CHAT_MARK_READ') {
      const targetKey = makeSessionKey(msg.userId, msg.role);
      const state = useChatStore.getState();
      if (targetKey && state.sessionKey === targetKey) {
        state.markBookingChatRead(msg.userId, msg.role, msg.bookingId, false);
      }
    }
  });
}
