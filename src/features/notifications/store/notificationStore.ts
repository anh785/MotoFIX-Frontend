import { create } from 'zustand';
import { TAB_ID } from '@/features/auth/services/sessionSync';
import type { UserRole } from '@/types/auth';

export type NotificationRole = 'CUSTOMER' | 'PROVIDER';

export interface AppNotification {
  id: string;
  eventType: string;
  title: string;
  body: string;
  bookingId?: string | null;
  offerId?: string | null;
  role: NotificationRole;
  openChat?: boolean;
  createdAtMs: number;
  read: boolean;
}

export type AddNotificationInput = Omit<AppNotification, 'createdAtMs' | 'read'> & {
  createdAtMs?: number;
};

type NotifTabSyncMessage =
  | {
      type: 'NOTIF_ADD';
      senderTabId: string;
      userId: string;
      role: NotificationRole;
      notification: AppNotification;
    }
  | {
      type: 'NOTIF_MARK_READ';
      senderTabId: string;
      userId: string;
      role: NotificationRole;
      notificationId: string;
    }
  | {
      type: 'NOTIF_MARK_ALL_READ';
      senderTabId: string;
      userId: string;
      role: NotificationRole;
    }
  | {
      type: 'NOTIF_MARK_CHAT_READ';
      senderTabId: string;
      userId: string;
      role: NotificationRole;
      bookingId: string;
    };

const MAX_NOTIFICATIONS = 50;
const NOTIF_CHANNEL_NAME = 'motofix_notif_sync_v1';
let notifChannel: BroadcastChannel | null = null;

function getNotifChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!notifChannel) {
    notifChannel = new BroadcastChannel(NOTIF_CHANNEL_NAME);
  }
  return notifChannel;
}

function broadcastNotif(msg: NotifTabSyncMessage): void {
  const ch = getNotifChannel();
  if (!ch) return;
  ch.postMessage(msg);
}

function makeSessionKey(userId: string | undefined, role: UserRole | null): string | null {
  if (!userId || (role !== 'CUSTOMER' && role !== 'PROVIDER')) return null;
  return `${userId}:${role}`;
}

export interface NotificationStoreState {
  sessionKey: string | null;
  items: AppNotification[];
  seenEventIds: Record<string, true>;
  ensureSession: (userId: string | undefined, role: UserRole | null) => void;
  addNotification: (
    userId: string | undefined,
    role: UserRole | null,
    input: AddNotificationInput,
    broadcast?: boolean,
  ) => boolean;
  markAsRead: (
    userId: string | undefined,
    role: UserRole | null,
    notificationId: string,
    broadcast?: boolean,
  ) => void;
  markAllAsRead: (userId: string | undefined, role: UserRole | null, broadcast?: boolean) => void;
  markBookingChatNotificationsRead: (
    userId: string | undefined,
    role: UserRole | null,
    bookingId: string,
    broadcast?: boolean,
  ) => void;
  resetNotifications: () => void;
}

const initialState = {
  sessionKey: null as string | null,
  items: [] as AppNotification[],
  seenEventIds: {} as Record<string, true>,
};

export const useNotificationStore = create<NotificationStoreState>((set, get) => ({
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

  addNotification: (userId, role, input, broadcast = true) => {
    if (!userId || (role !== 'CUSTOMER' && role !== 'PROVIDER') || !input.id) {
      return false;
    }
    get().ensureSession(userId, role);
    const state = get();
    if (state.seenEventIds[input.id] || state.items.some((n) => n.id === input.id)) {
      return false;
    }

    const item: AppNotification = {
      ...input,
      role,
      createdAtMs: input.createdAtMs ?? Date.now(),
      read: false,
    };

    const nextItems = [item, ...state.items].slice(0, MAX_NOTIFICATIONS);
    set({
      items: nextItems,
      seenEventIds: {
        ...state.seenEventIds,
        [input.id]: true,
      },
    });

    if (broadcast) {
      broadcastNotif({
        type: 'NOTIF_ADD',
        senderTabId: TAB_ID,
        userId,
        role,
        notification: item,
      });
    }

    return true;
  },

  markAsRead: (userId, role, notificationId, broadcast = true) => {
    if (!userId || (role !== 'CUSTOMER' && role !== 'PROVIDER') || !notificationId) return;
    get().ensureSession(userId, role);
    let changed = false;
    const nextItems = get().items.map((item) => {
      if (item.id === notificationId && !item.read) {
        changed = true;
        return { ...item, read: true };
      }
      return item;
    });
    if (changed) {
      set({ items: nextItems });
    }
    if (broadcast && changed) {
      broadcastNotif({
        type: 'NOTIF_MARK_READ',
        senderTabId: TAB_ID,
        userId,
        role,
        notificationId,
      });
    }
  },

  markAllAsRead: (userId, role, broadcast = true) => {
    if (!userId || (role !== 'CUSTOMER' && role !== 'PROVIDER')) return;
    get().ensureSession(userId, role);
    const hasUnread = get().items.some((item) => !item.read);
    if (!hasUnread) return;
    set({
      items: get().items.map((item) => (item.read ? item : { ...item, read: true })),
    });
    if (broadcast) {
      broadcastNotif({
        type: 'NOTIF_MARK_ALL_READ',
        senderTabId: TAB_ID,
        userId,
        role,
      });
    }
  },

  markBookingChatNotificationsRead: (userId, role, bookingId, broadcast = true) => {
    if (!userId || (role !== 'CUSTOMER' && role !== 'PROVIDER') || !bookingId) return;
    get().ensureSession(userId, role);
    let changed = false;
    const nextItems = get().items.map((item) => {
      if (item.eventType === 'CHAT_MESSAGE' && item.bookingId === bookingId && !item.read) {
        changed = true;
        return { ...item, read: true };
      }
      return item;
    });
    if (changed) {
      set({ items: nextItems });
    }
    if (broadcast && changed) {
      broadcastNotif({
        type: 'NOTIF_MARK_CHAT_READ',
        senderTabId: TAB_ID,
        userId,
        role,
        bookingId,
      });
    }
  },

  resetNotifications: () => set({ ...initialState }),
}));

let notifSyncListening = false;

export function ensureNotificationStoreTabSync(): void {
  if (notifSyncListening) return;
  notifSyncListening = true;
  const ch = getNotifChannel();
  if (!ch) return;

  ch.addEventListener('message', (event: MessageEvent<NotifTabSyncMessage>) => {
    const msg = event.data;
    if (!msg || msg.senderTabId === TAB_ID) return;
    const targetKey = makeSessionKey(msg.userId, msg.role);
    const state = useNotificationStore.getState();
    if (!targetKey || state.sessionKey !== targetKey) return;

    switch (msg.type) {
      case 'NOTIF_ADD':
        state.addNotification(msg.userId, msg.role, msg.notification, false);
        break;
      case 'NOTIF_MARK_READ':
        state.markAsRead(msg.userId, msg.role, msg.notificationId, false);
        break;
      case 'NOTIF_MARK_ALL_READ':
        state.markAllAsRead(msg.userId, msg.role, false);
        break;
      case 'NOTIF_MARK_CHAT_READ':
        state.markBookingChatNotificationsRead(msg.userId, msg.role, msg.bookingId, false);
        break;
    }
  });
}
