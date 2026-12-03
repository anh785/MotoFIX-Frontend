import { z } from 'zod';

export const vehicleSchema = z.object({
  brand: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập hãng xe')
    .max(100, 'Hãng xe không vượt quá 100 ký tự'),
  model: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập dòng xe')
    .max(100, 'Dòng xe không vượt quá 100 ký tự'),
  licensePlate: z.string().trim().max(30, 'Biển số xe không vượt quá 30 ký tự'),
});

export type VehicleFormValues = z.infer<typeof vehicleSchema>;
