import { describe, expect, it } from 'vitest';
import { validateProviderDocumentFile } from '@/features/media/api/mediaApi';
import {
  acceptOfferSchema,
  declineOfferSchema,
} from '@/features/provider/schemas/offerResponseSchema';
import { providerProfileSchema } from '@/features/provider/schemas/providerProfileSchema';
import {
  formatCountdownSeconds,
  formatDistanceMeters,
  formatRouteDuration,
  formatVnd,
  parseBackendDateTime,
} from '@/features/provider/utils/offerFormat';

describe('Phase 05 schemas, document validation & formatting utilities', () => {
  it('validates acceptOfferSchema rules matching Backend AcceptOfferRequest', () => {
    expect(
      acceptOfferSchema.safeParse({
        estimatedMin: 150000,
        estimatedMax: 300000,
        estimatedArrivalMinutes: 15,
        note: 'Có mặt sau 15 phút',
      }).success,
    ).toBe(true);

    // Equal min and max is allowed (>=)
    expect(
      acceptOfferSchema.safeParse({
        estimatedMin: 200000,
        estimatedMax: 200000,
        estimatedArrivalMinutes: 10,
      }).success,
    ).toBe(true);

    // max < min rejected
    const maxLess = acceptOfferSchema.safeParse({
      estimatedMin: 300000,
      estimatedMax: 150000,
      estimatedArrivalMinutes: 15,
    });
    expect(maxLess.success).toBe(false);

    // > 12 digits rejected
    expect(
      acceptOfferSchema.safeParse({
        estimatedMin: 100000,
        estimatedMax: 1_000_000_000_000,
        estimatedArrivalMinutes: 15,
      }).success,
    ).toBe(false);

    // Non-positive ETA or > 500 note rejected
    expect(
      acceptOfferSchema.safeParse({
        estimatedMin: 100000,
        estimatedMax: 200000,
        estimatedArrivalMinutes: 0,
      }).success,
    ).toBe(false);

    expect(declineOfferSchema.safeParse({ note: 'a'.repeat(501) }).success).toBe(false);
  });

  it('validates providerProfileSchema and document image uploads (no PDF)', () => {
    expect(
      providerProfileSchema.safeParse({
        businessName: 'Tiệm sửa xe An Phát',
        address: '227 Nguyễn Văn Cừ, Quận 5',
        serviceRadiusKm: 10,
      }).success,
    ).toBe(true);

    expect(
      providerProfileSchema.safeParse({
        businessName: ' ',
        address: 'Quận 5',
        serviceRadiusKm: 55,
      }).success,
    ).toBe(false);

    const validPng = new File([new Uint8Array([137, 80, 78, 71])], 'cccd.png', {
      type: 'image/png',
    });
    expect(validateProviderDocumentFile(validPng)).toBeNull();

    const invalidPdf = new File([new Uint8Array([37, 80, 68, 70])], 'gpkd.pdf', {
      type: 'application/pdf',
    });
    expect(validateProviderDocumentFile(invalidPdf)).toMatch(/JPG, JPEG, PNG hoặc WebP/i);
  });

  it('parses both Z-offset Instant and Java LocalDateTime strings and formats metrics', () => {
    const utcMs = parseBackendDateTime('2026-12-04T08:00:00Z');
    expect(utcMs).not.toBeNull();

    const localMs = parseBackendDateTime('2026-12-04T15:30:15.123');
    expect(localMs).not.toBeNull();
    expect(new Date(localMs!).getHours()).toBe(15);
    expect(new Date(localMs!).getMinutes()).toBe(30);

    expect(formatDistanceMeters(650)).toBe('650 m');
    expect(formatDistanceMeters(2450)).toBe('2.5 km');
    expect(formatDistanceMeters(null)).toBeNull();
    expect(formatRouteDuration(720)).toBe('~12 phút');
    expect(formatRouteDuration(null)).toBeNull();
    expect(formatCountdownSeconds(125)).toBe('2:05');
    expect(formatVnd(150000)).toContain('150');
  });
});
