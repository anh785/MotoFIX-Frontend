import { describe, expect, it } from 'vitest';
import { createQuoteSchema, toCreateQuotePayload } from '@/features/bookings/schemas/quoteSchema';

describe('quoteSchema', () => {
  it('validates required diagnosis, non-empty items, positive integer qty, and non-negative unitPrice', () => {
    const invalidEmpty = createQuoteSchema.safeParse({
      diagnosisNote: '   ',
      items: [],
    });
    expect(invalidEmpty.success).toBe(false);

    const invalidFractionQty = createQuoteSchema.safeParse({
      diagnosisNote: 'Hỏng bugi và dây curoa',
      items: [
        { itemType: 'PART', name: 'Bugi NGK', quantity: 1.5, unitPrice: 80_000, description: '' },
      ],
    });
    expect(invalidFractionQty.success).toBe(false);

    const invalidNegativePrice = createQuoteSchema.safeParse({
      diagnosisNote: 'Kiểm tra lọc gió',
      items: [{ itemType: 'LABOR', name: 'Vệ sinh', quantity: 1, unitPrice: -5000 }],
    });
    expect(invalidNegativePrice.success).toBe(false);

    const validZeroPrice = createQuoteSchema.safeParse({
      diagnosisNote: 'Kiểm tra miễn phí và thay nhớt',
      items: [
        {
          itemType: 'LABOR',
          name: 'Công kiểm tra tổng quát',
          quantity: 1,
          unitPrice: 0,
          description: '',
        },
        {
          itemType: 'PART',
          name: 'Nhớt xe tay ga',
          quantity: 1,
          unitPrice: 120_000,
          description: 'Motul Scooter 0.8L',
        },
      ],
    });
    expect(validZeroPrice.success).toBe(true);
    if (validZeroPrice.success) {
      expect(toCreateQuotePayload(validZeroPrice.data)).toEqual({
        diagnosis_note: 'Kiểm tra miễn phí và thay nhớt',
        items: [
          {
            item_type: 'LABOR',
            name: 'Công kiểm tra tổng quát',
            quantity: 1,
            unit_price: 0,
            description: undefined,
          },
          {
            item_type: 'PART',
            name: 'Nhớt xe tay ga',
            quantity: 1,
            unit_price: 120_000,
            description: 'Motul Scooter 0.8L',
          },
        ],
      });
    }
  });
});
