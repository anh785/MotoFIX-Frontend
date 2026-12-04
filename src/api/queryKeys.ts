import type { UserRole } from '@/types/auth';

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: (userId: string | undefined, role: UserRole | null) =>
      ['auth', 'me', userId ?? 'anonymous', role ?? 'none'] as const,
  },
  vehicles: {
    all: ['vehicles'] as const,
    list: (userId: string | undefined, role: UserRole | null) =>
      ['vehicles', 'list', userId ?? 'anonymous', role ?? 'none'] as const,
  },
  bookings: {
    all: ['bookings'] as const,
    active: (userId: string | undefined, role: UserRole | null) =>
      ['bookings', 'active', userId ?? 'anonymous', role ?? 'none'] as const,
    detail: (userId: string | undefined, role: UserRole | null, bookingId: string | undefined) =>
      ['bookings', 'detail', userId ?? 'anonymous', role ?? 'none', bookingId ?? 'none'] as const,
    offers: (userId: string | undefined, role: UserRole | null, bookingId: string | undefined) =>
      ['bookings', 'offers', userId ?? 'anonymous', role ?? 'none', bookingId ?? 'none'] as const,
  },
  provider: {
    all: ['provider'] as const,
    me: (userId: string | undefined, role: UserRole | null) =>
      ['provider', 'me', userId ?? 'anonymous', role ?? 'none'] as const,
    incomingOffers: (userId: string | undefined, role: UserRole | null) =>
      ['provider', 'incoming-offers', userId ?? 'anonymous', role ?? 'none'] as const,
    incomingOfferDetail: (
      userId: string | undefined,
      role: UserRole | null,
      offerId: string | undefined,
    ) =>
      [
        'provider',
        'incoming-offer-detail',
        userId ?? 'anonymous',
        role ?? 'none',
        offerId ?? 'none',
      ] as const,
    acceptedOffers: (userId: string | undefined, role: UserRole | null) =>
      ['provider', 'accepted-offers', userId ?? 'anonymous', role ?? 'none'] as const,
    acceptedOfferDetail: (
      userId: string | undefined,
      role: UserRole | null,
      offerId: string | undefined,
    ) =>
      [
        'provider',
        'accepted-offer-detail',
        userId ?? 'anonymous',
        role ?? 'none',
        offerId ?? 'none',
      ] as const,
  },
} as const;
