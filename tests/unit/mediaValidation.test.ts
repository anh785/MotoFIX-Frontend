import { describe, expect, it } from 'vitest';
import { MAX_AVATAR_BYTES, validateAvatarFile } from '@/features/media/api/mediaApi';

function makeFile(name: string, type: string, sizeBytes = 1024): File {
  const content = new Uint8Array(sizeBytes);
  return new File([content], name, { type });
}

describe('validateAvatarFile', () => {
  it('accepts valid JPG, JPEG, PNG, and WebP images within 5 MB', () => {
    expect(validateAvatarFile(makeFile('a.jpg', 'image/jpeg'))).toBeNull();
    expect(validateAvatarFile(makeFile('b.jpeg', 'image/jpeg'))).toBeNull();
    expect(validateAvatarFile(makeFile('c.png', 'image/png'))).toBeNull();
    expect(validateAvatarFile(makeFile('d.webp', 'image/webp'))).toBeNull();
  });

  it('rejects video files, unsupported extensions, empty files, and > 5 MB images', () => {
    expect(validateAvatarFile(makeFile('clip.mp4', 'video/mp4'))).toMatch(/JPG|PNG|WebP|ảnh/i);
    expect(validateAvatarFile(makeFile('doc.pdf', 'application/pdf'))).toBeTruthy();
    expect(validateAvatarFile(makeFile('anim.gif', 'image/gif'))).toBeTruthy();
    expect(validateAvatarFile(makeFile('empty.png', 'image/png', 0))).toMatch(/trống/i);
    expect(validateAvatarFile(makeFile('huge.png', 'image/png', MAX_AVATAR_BYTES + 1))).toMatch(
      /5 MB/,
    );
  });
});
