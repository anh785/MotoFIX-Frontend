/**
 * Parses Backend timestamps cleanly whether timezone offset is present (Instant)
 * or omitted (Java LocalDateTime formatted in server local time).
 */
export function parseBackendDateTime(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (hasExplicitZone) {
    const ts = Date.parse(trimmed);
    return Number.isFinite(ts) ? ts : null;
  }

  const normalized = trimmed.replace(' ', 'T');
  const match = normalized.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/,
  );
  if (match) {
    const [, y, m, d, hh, mm, ss = '0', frac = '0'] = match;
    const ms = Number(frac.slice(0, 3).padEnd(3, '0'));
    const localDate = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
      ms,
    );
    const ts = localDate.getTime();
    return Number.isFinite(ts) ? ts : null;
  }

  const fallback = Date.parse(trimmed);
  return Number.isFinite(fallback) ? fallback : null;
}

export function formatDistanceMeters(distanceM?: number | null): string | null {
  if (distanceM == null || !Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }
  const km = distanceM / 1000;
  return `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} km`;
}

export function formatRouteDuration(seconds?: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const mins = Math.max(1, Math.round(seconds / 60));
  return `~${mins} phút`;
}

export function formatIntegerWithDots(value?: number | string | null): string {
  if (value == null || value === '') return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '-' : '';
    const digits = String(Math.abs(rounded));
    return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
  }
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const normalized = digits.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseFormattedDigits(raw: string): number | undefined {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return undefined;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function formatVnd(amount?: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return '—';
  return `${formatIntegerWithDots(Math.round(amount))} đ`;
}

export function formatCountdownSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimeClock(timestampMs: number | null): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Chưa có';
  return new Date(timestampMs).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTimeShort(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
