import { describe, expect, it } from 'vitest';
import { toSafeAvatarUrl, toSafeHttpUrl } from '@/utils/safeUrl';

describe('safeUrl utilities', () => {
  it('allows only http and https schemes for external media links', () => {
    expect(toSafeHttpUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png');
    expect(toSafeHttpUrl('  http://localhost:8080/img.jpg  ')).toBe(
      'http://localhost:8080/img.jpg',
    );
    expect(toSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeHttpUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(toSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(toSafeHttpUrl('vbscript:msgbox(1)')).toBeNull();
    expect(toSafeHttpUrl('not-a-valid-url')).toBeNull();
    expect(toSafeHttpUrl('')).toBeNull();
    expect(toSafeHttpUrl(null)).toBeNull();
  });

  it('allows blob previews alongside http/https in toSafeAvatarUrl and rejects javascript/data', () => {
    expect(toSafeAvatarUrl('blob:https://motofix.vn/1234-5678')).toBe(
      'blob:https://motofix.vn/1234-5678',
    );
    expect(toSafeAvatarUrl('https://cdn.example.com/avatar.webp')).toBe(
      'https://cdn.example.com/avatar.webp',
    );
    expect(toSafeAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeAvatarUrl('data:image/svg+xml,<svg onload=alert(1)/>')).toBeNull();
  });
});
