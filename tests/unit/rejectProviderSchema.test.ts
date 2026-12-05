import { describe, expect, it } from 'vitest';
import {
  REJECT_REASON_MAX_LENGTH,
  rejectProviderSchema,
} from '@/features/admin/schemas/rejectProviderSchema';

describe('rejectProviderSchema', () => {
  it('rejects empty and whitespace-only reasons', () => {
    expect(rejectProviderSchema.safeParse({ reason: '' }).success).toBe(false);
    expect(rejectProviderSchema.safeParse({ reason: '    \n\t   ' }).success).toBe(false);
  });

  it('trims valid reasons and accepts exactly 500 characters', () => {
    const exact500 = 'a'.repeat(REJECT_REASON_MAX_LENGTH);
    const exactRes = rejectProviderSchema.safeParse({ reason: exact500 });
    expect(exactRes.success).toBe(true);
    if (exactRes.success) {
      expect(exactRes.data.reason).toHaveLength(500);
    }

    const padded = rejectProviderSchema.safeParse({ reason: '  Ảnh CCCD bị mờ  ' });
    expect(padded.success).toBe(true);
    if (padded.success) {
      expect(padded.data.reason).toBe('Ảnh CCCD bị mờ');
    }
  });

  it('rejects reasons exceeding 500 characters after trimming', () => {
    const tooLong = 'b'.repeat(REJECT_REASON_MAX_LENGTH + 1);
    const res = rejectProviderSchema.safeParse({ reason: tooLong });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0]?.message).toContain('500');
    }
  });
});
