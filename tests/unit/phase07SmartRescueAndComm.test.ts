import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  buildRescueLocationSharePayload,
  canShowProviderDirections,
} from '@/features/bookings/utils/navigationLinks';
import {
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_VIDEO_BYTES,
  getChatMessagePreviewText,
  sanitizePhoneForDial,
  validateChatMediaFile,
  validateChatSubmission,
} from '@/features/chat/utils/chatMessages';

describe('Phase 07 Smart Rescue, Directions, Share & Chat Media', () => {
  it('validates chat media file types and size limits (5MB image, 50MB video)', () => {
    expect(
      validateChatMediaFile({ name: 'photo.jpg', type: 'image/jpeg', size: 1024 }),
    ).toEqual({ valid: true, mediaType: 'IMAGE' });

    expect(
      validateChatMediaFile({
        name: 'big.png',
        type: 'image/png',
        size: CHAT_MAX_IMAGE_BYTES + 1,
      }),
    ).toEqual({ valid: false, message: 'Ảnh vượt quá giới hạn tối đa 5 MB.' });

    expect(
      validateChatMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 * 1024 }),
    ).toEqual({ valid: true, mediaType: 'VIDEO' });

    expect(
      validateChatMediaFile({
        name: 'huge.mp4',
        type: 'video/mp4',
        size: CHAT_MAX_VIDEO_BYTES + 1,
      }),
    ).toEqual({ valid: false, message: 'Video vượt quá giới hạn tối đa 50 MB.' });

    expect(
      validateChatMediaFile({ name: 'doc.pdf', type: 'application/pdf', size: 100 }),
    ).toMatchObject({ valid: false });
  });

  it('allows media-only messages and enforces 1000-char caption limit', () => {
    expect(validateChatSubmission('', true)).toEqual({ valid: true, trimmed: '' });
    expect(validateChatSubmission('  ', false)).toMatchObject({ valid: false });
    expect(validateChatSubmission('a'.repeat(1001), true)).toMatchObject({ valid: false });
    expect(validateChatSubmission('  Ảnh xe  ', true)).toEqual({
      valid: true,
      trimmed: 'Ảnh xe',
    });
  });

  it('sanitizes phone numbers for tel: links and formats media previews', () => {
    expect(sanitizePhoneForDial('0901 234 567')).toBe('0901234567');
    expect(sanitizePhoneForDial('+84 912-345-678')).toBe('+84912345678');
    expect(sanitizePhoneForDial('123')).toBeNull();
    expect(sanitizePhoneForDial(null)).toBeNull();

    expect(getChatMessagePreviewText({ message: '', mediaType: 'IMAGE' })).toBe('[Hình ảnh]');
    expect(getChatMessagePreviewText({ message: '', mediaType: 'VIDEO' })).toBe('[Video]');
    expect(getChatMessagePreviewText({ message: 'Alo', mediaType: 'IMAGE' })).toBe('Alo');
  });

  it('builds Google Maps directions URL and enforces active provider statuses', () => {
    expect(canShowProviderDirections('SELECTED_PROVIDER')).toBe(true);
    expect(canShowProviderDirections('PROVIDER_SELECTED')).toBe(true);
    expect(canShowProviderDirections('PROVIDER_EN_ROUTE')).toBe(true);
    expect(canShowProviderDirections('INSPECTING')).toBe(false);
    expect(canShowProviderDirections('COMPLETED')).toBe(false);

    expect(buildGoogleMapsDirectionsUrl(10.7769, 106.7009)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=10.7769,106.7009&travelmode=driving',
    );
    expect(buildGoogleMapsDirectionsUrl(Number.NaN, 106.7)).toBeNull();
  });

  it('builds rescue location share payload with address and map URL only', () => {
    const payload = buildRescueLocationSharePayload({
      address: '123 Lê Lợi, Q1',
      latitude: 10.7769,
      longitude: 106.7009,
    });
    expect(payload).not.toBeNull();
    expect(payload?.fullText).toContain('123 Lê Lợi, Q1');
    expect(payload?.url).toBe('https://www.google.com/maps/search/?api=1&query=10.7769,106.7009');
  });
});
