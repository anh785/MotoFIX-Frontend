import { z } from 'zod';

export const googleRegisterSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập họ và tên')
    .max(100, 'Họ và tên không vượt quá 100 ký tự'),
  phone: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập số điện thoại')
    .max(20, 'Số điện thoại không vượt quá 20 ký tự')
    .regex(/^[0-9+\-\s()]+$/, 'Số điện thoại không hợp lệ'),
});

export type GoogleRegisterFormValues = z.infer<typeof googleRegisterSchema>;

export const googleLinkSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại'),
});

export type GoogleLinkFormValues = z.infer<typeof googleLinkSchema>;
