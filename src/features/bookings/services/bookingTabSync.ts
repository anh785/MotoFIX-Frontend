import { TAB_ID } from '@/features/auth/services/sessionSync';

export type BookingTabSyncReason =
  | 'BOOKING_CREATED'
  | 'BOOKING_SEARCH_UPDATED'
  | 'BOOKING_OFFER_SELECTED'
  | 'BOOKING_STATUS_UPDATED'
  | 'BOOKING_QUOTE_UPDATED'
  | 'BOOKING_PAYMENT_CONFIRMED'
  | 'BOOKING_REVIEWED'
  | 'BOOKING_CANCELLED';

export interface BookingTabSyncMessage {
  type: BookingTabSyncReason;
  senderId: string;
  bookingId: string;
  timestamp: number;
}

const BOOKING_CHANNEL_NAME = 'motofix-booking-sync';
let bookingChannel: BroadcastChannel | null = null;

function getBookingChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!bookingChannel) {
    bookingChannel = new BroadcastChannel(BOOKING_CHANNEL_NAME);
  }
  return bookingChannel;
}

export function broadcastBookingSync(type: BookingTabSyncReason, bookingId: string): void {
  const ch = getBookingChannel();
  if (!ch || !bookingId) return;
  const payload: BookingTabSyncMessage = {
    type,
    senderId: TAB_ID,
    bookingId,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function subscribeBookingSync(
  handler: (message: BookingTabSyncMessage) => void,
): () => void {
  const ch = getBookingChannel();
  if (!ch) {
    return () => {};
  }

  const listener = (event: MessageEvent<BookingTabSyncMessage>) => {
    const data = event.data;
    if (!data || data.senderId === TAB_ID) {
      return;
    }
    handler(data);
  };

  ch.addEventListener('message', listener);
  return () => {
    ch.removeEventListener('message', listener);
  };
}
