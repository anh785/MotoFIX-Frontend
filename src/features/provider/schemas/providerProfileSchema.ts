import { z } from 'zod';

export const providerProfileSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên cơ sở hoặc tên thợ.')
    .max(150, 'Tên cơ sở tối đa 150 ký tự.'),
  address: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập hoặc chọn địa chỉ cơ sở.')
    .max(300, 'Địa chỉ tối đa 300 ký tự.'),
  serviceRadiusKm: z.coerce
    .number({ invalid_type_error: 'Vui lòng nhập bán kính phục vụ hợp lệ.' })
    .min(1, 'Bán kính phục vụ tối thiểu 1 km.')
    .max(50, 'Bán kính phục vụ tối đa 50 km.'),
});

export type ProviderProfileFormValues = z.infer<typeof providerProfileSchema>;
