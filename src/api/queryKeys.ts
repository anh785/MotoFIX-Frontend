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
} as const;
