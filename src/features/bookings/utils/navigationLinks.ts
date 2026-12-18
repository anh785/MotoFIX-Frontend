import type { BookingStatus } from '@/types/booking';

export function canShowProviderDirections(status?: BookingStatus | null): boolean {
  return (
    status === 'SELECTED_PROVIDER' ||
    status === 'PROVIDER_SELECTED' ||
    status === 'PROVIDER_EN_ROUTE'
  );
}

export function isValidCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function buildGoogleMapsDirectionsUrl(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): string | null {
  if (!isValidCoordinatePair(latitude, longitude)) {
    return null;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
}

export interface RescueLocationSharePayload {
  title: string;
  text: string;
  url: string;
  fullText: string;
}

export function buildRescueLocationSharePayload(params: {
  address?: string | null;
  latitude: number;
  longitude: number;
}): RescueLocationSharePayload | null {
  if (!isValidCoordinatePair(params.latitude, params.longitude)) {
    return null;
  }
  const cleanAddress = (params.address ?? '').trim() || 'Vị trí cứu hộ MotoFix';
  const url = `https://www.google.com/maps/search/?api=1&query=${params.latitude},${params.longitude}`;
  const text = `Vị trí cứu hộ MotoFix: ${cleanAddress}`;
  return {
    title: 'Vị trí cứu hộ MotoFix',
    text,
    url,
    fullText: `${text}\n${url}`,
  };
}

export type ShareLocationResult = 'shared' | 'copied' | 'cancelled' | 'error';

export async function shareRescueLocation(params: {
  address?: string | null;
  latitude: number;
  longitude: number;
}): Promise<ShareLocationResult> {
  const payload = buildRescueLocationSharePayload(params);
  if (!payload) return 'error';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard copy
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(payload.fullText);
      return 'copied';
    } catch {
      // Fall through to textarea fallback
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = payload.fullText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied ? 'copied' : 'error';
    } catch {
      return 'error';
    }
  }

  return 'error';
}
