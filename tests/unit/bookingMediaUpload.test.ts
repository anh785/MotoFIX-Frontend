import { describe, expect, it } from 'vitest';
import {
  MAX_BOOKING_IMAGE_BYTES,
  MAX_BOOKING_VIDEO_BYTES,
  splitMediaIntoBatches,
  validateBookingMediaFile,
} from '@/features/media/api/mediaApi';

function createSizedFile(name: string, type: string, sizeBytes: number): File {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: sizeBytes });
  return f;
}

describe('booking media validation and multipart batch splitting', () => {
  it('validates allowed image and video formats and size limits', () => {
    const okJpg = createSizedFile('photo.jpg', 'image/jpeg', 2 * 1024 * 1024);
    expect(validateBookingMediaFile(okJpg)).toEqual({ valid: true, mediaType: 'IMAGE' });

    const bigImg = createSizedFile('huge.png', 'image/png', MAX_BOOKING_IMAGE_BYTES + 1);
    expect(validateBookingMediaFile(bigImg).valid).toBe(false);

    const okMp4 = createSizedFile('clip.mp4', 'video/mp4', 20 * 1024 * 1024);
    expect(validateBookingMediaFile(okMp4)).toEqual({ valid: true, mediaType: 'VIDEO' });

    const bigVid = createSizedFile('huge.mp4', 'video/mp4', MAX_BOOKING_VIDEO_BYTES + 1);
    expect(validateBookingMediaFile(bigVid).valid).toBe(false);

    const invalidType = createSizedFile('doc.pdf', 'application/pdf', 1024);
    expect(validateBookingMediaFile(invalidType).valid).toBe(false);
  });

  it('splits files into batches without exceeding Backend 60MB multipart limit', () => {
    const items = [
      { id: '1', file: createSizedFile('v1.mp4', 'video/mp4', 35 * 1024 * 1024) },
      { id: '2', file: createSizedFile('v2.mp4', 'video/mp4', 35 * 1024 * 1024) },
      { id: '3', file: createSizedFile('p1.jpg', 'image/jpeg', 4 * 1024 * 1024) },
    ];

    const batches = splitMediaIntoBatches(items);
    expect(batches).toHaveLength(2);
    expect(batches[0].map((i) => i.id)).toEqual(['1']);
    expect(batches[1].map((i) => i.id)).toEqual(['2', '3']);
  });
});
