import { z } from 'zod';
import type { CreateQuotePayload, QuoteItemType } from '@/types/booking';

const MAX_UNIT_PRICE = 999_999_999;

export const quoteItemSchema = z.object({
  itemType: z.enum(['LABOR', 'PART'] satisfies [QuoteItemType, QuoteItemType]),
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên hạng mục.')
    .max(200, 'Tên hạng mục không vượt quá 200 ký tự.'),
  quantity: z
    .number({
      required_error: 'Vui lòng nhập số lượng.',
      invalid_type_error: 'Số lượng phải là số nguyên.',
    })
    .int('Số lượng phải là số nguyên dương.')
    .min(1, 'Số lượng tối thiểu là 1.')
    .max(999, 'Số lượng tối đa là 999.'),
  unitPrice: z
    .number({
      required_error: 'Vui lòng nhập đơn giá.',
      invalid_type_error: 'Đơn giá phải là số.',
    })
    .finite('Đơn giá không hợp lệ.')
    .min(0, 'Đơn giá không được âm.')
    .max(MAX_UNIT_PRICE, 'Đơn giá vượt quá giới hạn cho phép.'),
  description: z.string().trim().max(500, 'Mô tả hạng mục không vượt quá 500 ký tự.').optional(),
});

export const createQuoteSchema = z.object({
  diagnosisNote: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập nội dung chẩn đoán.')
    .max(2000, 'Nội dung chẩn đoán không vượt quá 2000 ký tự.'),
  items: z.array(quoteItemSchema).min(1, 'Báo giá cần ít nhất một hạng mục.'),
});

export type CreateQuoteFormValues = z.infer<typeof createQuoteSchema>;

export function toCreateQuotePayload(values: CreateQuoteFormValues): CreateQuotePayload {
  return {
    diagnosis_note: values.diagnosisNote.trim(),
    items: values.items.map((item) => ({
      item_type: item.itemType,
      name: item.name.trim(),
      quantity: item.quantity,
      unit_price: item.unitPrice,
      description: item.description?.trim() ? item.description.trim() : undefined,
    })),
  };
}
