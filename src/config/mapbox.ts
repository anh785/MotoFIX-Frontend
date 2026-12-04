function readRuntimeEnv(key: string): string | undefined {
  if (typeof window !== 'undefined') {
    const runtimeWin = window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> };
    const runtimeVal = runtimeWin.__MOTOFIX_ENV__?.[key];
    if (typeof runtimeVal === 'string') {
      return runtimeVal;
    }
  }
  const viteVal = (import.meta.env as Record<string, unknown>)[key];
  return typeof viteVal === 'string' ? viteVal : undefined;
}

/**
 * Returns the Mapbox public access token strictly if it uses the `pk.` public prefix.
 * Secret (`sk.`) or malformed tokens are always rejected on the Frontend.
 */
export function getMapboxPublicToken(): string | null {
  const raw = readRuntimeEnv('VITE_MAPBOX_ACCESS_TOKEN');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('pk.') || trimmed.length < 10) {
    return null;
  }
  return trimmed;
}

/**
 * Controls whether confirmed location reverse-geocoding uses Mapbox Permanent Geocoding (`permanent=true`).
 * Defaults to `false` (Temporary Geocoding) because Mapbox Free Tier has 0 Permanent Geocoding quota
 * and requires paid Mapbox account entitlement before enabling persistent storage mode.
 */
export function isMapboxPermanentGeocodingEnabled(): boolean {
  const raw = readRuntimeEnv('VITE_MAPBOX_GEOCODING_PERMANENT');
  return raw?.trim().toLowerCase() === 'true';
}
