import { z } from 'zod';

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập họ và tên')
      .max(100, 'Họ và tên không vượt quá 100 ký tự'),
    email: z.string().trim().min(1, 'Vui lòng nhập email').email('Định dạng email không hợp lệ'),
    phone: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập số điện thoại')
      .max(20, 'Số điện thoại không vượt quá 20 ký tự')
      .regex(/^[0-9+\-\s()]+$/, 'Số điện thoại không hợp lệ'),
    password: z
      .string()
      .min(8, 'Mật khẩu phải có từ 8 đến 100 ký tự')
      .max(100, 'Mật khẩu phải có từ 8 đến 100 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerSchema>;
