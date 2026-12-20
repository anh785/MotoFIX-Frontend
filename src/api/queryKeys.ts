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
    quotes: (userId: string | undefined, role: UserRole | null, bookingId: string | undefined) =>
      ['bookings', 'quotes', userId ?? 'anonymous', role ?? 'none', bookingId ?? 'none'] as const,
    quoteDetail: (
      userId: string | undefined,
      role: UserRole | null,
      bookingId: string | undefined,
      quoteId: string | undefined,
    ) =>
      [
        'bookings',
        'quote-detail',
        userId ?? 'anonymous',
        role ?? 'none',
        bookingId ?? 'none',
        quoteId ?? 'none',
      ] as const,
    providerLocation: (
      userId: string | undefined,
      role: UserRole | null,
      bookingId: string | undefined,
    ) =>
      [
        'bookings',
        'provider-location',
        userId ?? 'anonymous',
        role ?? 'none',
        bookingId ?? 'none',
      ] as const,
    route: (userId: string | undefined, role: UserRole | null, bookingId: string | undefined) =>
      ['bookings', 'route', userId ?? 'anonymous', role ?? 'none', bookingId ?? 'none'] as const,
    messages: (userId: string | undefined, role: UserRole | null, bookingId: string | undefined) =>
      ['bookings', 'messages', userId ?? 'anonymous', role ?? 'none', bookingId ?? 'none'] as const,
    customerHistoryRoot: (userId: string | undefined, role: UserRole | null) =>
      ['bookings', 'customer-history', userId ?? 'anonymous', role ?? 'none'] as const,
    customerHistory: (
      userId: string | undefined,
      role: UserRole | null,
      status: string,
      page: number,
      size: number,
    ) =>
      [
        'bookings',
        'customer-history',
        userId ?? 'anonymous',
        role ?? 'none',
        status,
        page,
        size,
      ] as const,
    providerHistoryRoot: (userId: string | undefined, role: UserRole | null) =>
      ['bookings', 'provider-history', userId ?? 'anonymous', role ?? 'none'] as const,
    providerHistory: (
      userId: string | undefined,
      role: UserRole | null,
      status: string,
      page: number,
      size: number,
    ) =>
      [
        'bookings',
        'provider-history',
        userId ?? 'anonymous',
        role ?? 'none',
        status,
        page,
        size,
      ] as const,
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
    publicProfile: (providerId: string | undefined) =>
      ['provider', 'public-profile', providerId ?? 'none'] as const,
    reviews: (providerId: string | undefined) =>
      ['provider', 'reviews', providerId ?? 'none'] as const,
    revenueRoot: (userId: string | undefined, role: UserRole | null) =>
      ['provider', 'revenue', userId ?? 'anonymous', role ?? 'none'] as const,
    revenue: (userId: string | undefined, role: UserRole | null, date: string) =>
      ['provider', 'revenue', userId ?? 'anonymous', role ?? 'none', date] as const,
  },
  admin: {
    all: ['admin'] as const,
    pendingProvidersRoot: (userId: string | undefined) =>
      ['admin', 'pending-providers', userId ?? 'anonymous'] as const,
    pendingProviders: (userId: string | undefined, page: number, size: number) =>
      ['admin', 'pending-providers', userId ?? 'anonymous', page, size] as const,
    dashboard: (userId: string | undefined, days: number) =>
      ['admin', 'dashboard', userId ?? 'anonymous', days] as const,
    bookingsRoot: (userId: string | undefined) =>
      ['admin', 'bookings', userId ?? 'anonymous'] as const,
    bookings: (
      userId: string | undefined,
      params: { q: string; status: string; from: string; to: string; page: number; size: number },
    ) =>
      [
        'admin',
        'bookings',
        userId ?? 'anonymous',
        params.q,
        params.status,
        params.from,
        params.to,
        params.page,
        params.size,
      ] as const,
    bookingDetail: (userId: string | undefined, bookingId: string | undefined) =>
      ['admin', 'booking-detail', userId ?? 'anonymous', bookingId ?? 'none'] as const,
    usersRoot: (userId: string | undefined) =>
      ['admin', 'users', userId ?? 'anonymous'] as const,
    users: (
      userId: string | undefined,
      params: { q: string; role: string; status: string; page: number; size: number },
    ) =>
      [
        'admin',
        'users',
        userId ?? 'anonymous',
        params.q,
        params.role,
        params.status,
        params.page,
        params.size,
      ] as const,
    userDetail: (userId: string | undefined, targetUserId: string | undefined) =>
      ['admin', 'user-detail', userId ?? 'anonymous', targetUserId ?? 'none'] as const,
  },
} as const;
