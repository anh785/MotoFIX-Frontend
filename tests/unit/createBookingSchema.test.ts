import { describe, expect, it } from 'vitest';
import {
  confirmedLocationSchema,
  rescueDetailsSchema,
} from '@/features/bookings/schemas/createBookingSchema';

describe('createBooking schemas', () => {
  it('accepts coordinate 0 as valid finite latitude/longitude', () => {
    const parsed = confirmedLocationSchema.safeParse({
      address: 'Equator Test Point',
      latitude: 0,
      longitude: 0,
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects out-of-range coordinates or blank address', () => {
    expect(
      confirmedLocationSchema.safeParse({
        address: '   ',
        latitude: 10.7,
        longitude: 106.7,
      }).success,
    ).toBe(false);

    expect(
      confirmedLocationSchema.safeParse({
        address: 'HCM',
        latitude: 95,
        longitude: 106.7,
      }).success,
    ).toBe(false);
  });

  it('validates vehicle fields, optional plate <= 30 and problem description <= 2000', () => {
    expect(
      rescueDetailsSchema.safeParse({
        vehicleBrand: 'Honda',
        vehicleModel: 'Air Blade',
        vehicleLicensePlate: '',
        problemDescription: 'Xe thủng lốp sau',
      }).success,
    ).toBe(true);

    expect(
      rescueDetailsSchema.safeParse({
        vehicleBrand: '',
        vehicleModel: 'Vision',
        vehicleLicensePlate: '59X2-123.45'.repeat(4),
        problemDescription: 'a'.repeat(2001),
      }).success,
    ).toBe(false);
  });
});
