import { z } from 'zod';

export const REJECT_REASON_MAX_LENGTH = 500;

export const rejectProviderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do từ chối hồ sơ.')
    .max(REJECT_REASON_MAX_LENGTH, 'Lý do từ chối không được vượt quá 500 ký tự.'),
});

export type RejectProviderFormValues = z.infer<typeof rejectProviderSchema>;
