import { describe, expect, it } from 'vitest';
import { googleLinkSchema, googleRegisterSchema } from '../schemas/googleRegisterSchema';

describe('Phase 08 Google Auth Schemas', () => {
  it('requires phone and fullName without requiring password', () => {
    const missingPhone = googleRegisterSchema.safeParse({
      fullName: 'Nguyen Van A',
      phone: '',
    });
    expect(missingPhone.success).toBe(false);

    const invalidPhone = googleRegisterSchema.safeParse({
      fullName: 'Nguyen Van A',
      phone: 'abc-invalid',
    });
    expect(invalidPhone.success).toBe(false);

    const valid = googleRegisterSchema.safeParse({
      fullName: 'Nguyen Van A',
      phone: '0901234567',
    });
    expect(valid.success).toBe(true);
  });

  it('requires current password for linking existing account', () => {
    expect(googleLinkSchema.safeParse({ password: '' }).success).toBe(false);
    expect(googleLinkSchema.safeParse({ password: 'Secret123' }).success).toBe(true);
  });
});
