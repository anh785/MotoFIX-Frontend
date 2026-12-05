import { z } from 'zod';

export const resetPasswordWithTokenSchema = z
  .object({
    email: z.string().trim().min(1, 'Vui lòng nhập email').email('Định dạng email không hợp lệ'),
    token: z.string().trim().regex(/^[0-9]{6}$/, 'Vui lòng nhập mã OTP gồm 6 chữ số'),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có từ 8 đến 100 ký tự')
      .max(100, 'Mật khẩu mới phải có từ 8 đến 100 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export type ResetPasswordWithTokenFormValues = z.infer<typeof resetPasswordWithTokenSchema>;
