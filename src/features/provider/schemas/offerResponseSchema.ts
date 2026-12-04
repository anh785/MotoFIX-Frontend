import { z } from 'zod';

const MAX_12_DIGITS = 999_999_999_999;

export const acceptOfferSchema = z
  .object({
    estimatedMin: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập giá tối thiểu.' })
      .int('Giá ước tính phải là số nguyên VNĐ.')
      .positive('Giá tối thiểu phải lớn hơn 0.')
      .max(MAX_12_DIGITS, 'Giá tối thiểu vượt quá 12 chữ số.'),
    estimatedMax: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập giá tối đa.' })
      .int('Giá ước tính phải là số nguyên VNĐ.')
      .positive('Giá tối đa phải lớn hơn 0.')
      .max(MAX_12_DIGITS, 'Giá tối đa vượt quá 12 chữ số.'),
    estimatedArrivalMinutes: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập thời gian dự kiến đến.' })
      .int('Thời gian dự kiến đến phải là số nguyên phút.')
      .positive('Thời gian dự kiến đến phải lớn hơn 0.'),
    note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự.').optional().or(z.literal('')),
  })
  .refine((data) => data.estimatedMax >= data.estimatedMin, {
    message: 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.',
    path: ['estimatedMax'],
  });

export type AcceptOfferFormValues = z.infer<typeof acceptOfferSchema>;

export const declineOfferSchema = z.object({
  note: z.string().trim().max(500, 'Lý do từ chối tối đa 500 ký tự.').optional().or(z.literal('')),
});

export type DeclineOfferFormValues = z.infer<typeof declineOfferSchema>;
