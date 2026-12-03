import type { UserRole } from '@/types/auth';

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: (userId: string | undefined, role: UserRole | null) =>
      ['auth', 'me', userId ?? 'anonymous', role ?? 'none'] as const,
  },
} as const;
