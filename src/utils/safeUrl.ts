/**
 * Validate external HTTP(S) URLs before binding to `<a href>` to prevent
 * `javascript:`, `data:`, or `vbscript:` injection from untrusted payloads.
 */
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validate avatar image sources (supports HTTPS/HTTP URLs and local object blob previews).
 */
export function toSafeAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('blob:')) {
    return trimmed;
  }
  return toSafeHttpUrl(trimmed);
}
