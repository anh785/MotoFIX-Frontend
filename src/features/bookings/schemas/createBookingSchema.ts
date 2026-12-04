import { z } from 'zod';
import { isValidCoordinate } from '@/services/mapboxGeocoding';

export const rescueDetailsSchema = z.object({
  vehicleBrand: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập hãng xe')
    .max(100, 'Hãng xe không được vượt quá 100 ký tự'),
  vehicleModel: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập dòng xe')
    .max(100, 'Dòng xe không được vượt quá 100 ký tự'),
  vehicleLicensePlate: z
    .string()
    .trim()
    .max(30, 'Biển số xe không được vượt quá 30 ký tự')
    .optional()
    .or(z.literal('')),
  problemDescription: z
    .string()
    .trim()
    .min(1, 'Vui lòng mô tả sự cố xe gặp phải')
    .max(2000, 'Mô tả sự cố không được vượt quá 2000 ký tự'),
});

export type RescueDetailsFormValues = z.infer<typeof rescueDetailsSchema>;

export const confirmedLocationSchema = z
  .object({
    address: z.string().trim().min(1, 'Địa chỉ cứu hộ không được để trống'),
    latitude: z.number(),
    longitude: z.number(),
  })
  .refine((val) => isValidCoordinate(val.latitude, val.longitude), {
    message: 'Tọa độ vị trí cứu hộ không hợp lệ',
  });
