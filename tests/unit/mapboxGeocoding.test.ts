import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMapboxPublicToken, isMapboxPermanentGeocodingEnabled } from '@/config/mapbox';
import {
  forwardGeocode,
  isValidCoordinate,
  MapboxGeocodingError,
  reverseGeocode,
} from '@/services/mapboxGeocoding';

describe('mapbox config & geocoding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    delete (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> })
      .__MOTOFIX_ENV__;
  });

  it('accepts only public pk. tokens and rejects secret sk. tokens', () => {
    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: 'sk.secret_token_should_never_pass',
      };
    expect(getMapboxPublicToken()).toBeNull();

    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: 'pk.valid_public_token_12345',
      };
    expect(getMapboxPublicToken()).toBe('pk.valid_public_token_12345');
  });

  it('validates finite coordinates including 0', () => {
    expect(isValidCoordinate(0, 0)).toBe(true);
    expect(isValidCoordinate(10.7769, 106.7009)).toBe(true);
    expect(isValidCoordinate(-90, 180)).toBe(true);
    expect(isValidCoordinate(91, 106)).toBe(false);
    expect(isValidCoordinate(10, 181)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 106)).toBe(false);
  });

  it('calls Mapbox forward geocoding v6 with VN bias, temporary mode and returns parsed results', async () => {
    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: 'pk.test_public_token',
      };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              id: 'f-1',
              geometry: { coordinates: [106.6881, 10.7626] },
              properties: {
                mapbox_id: 'mbx-1',
                name: '227 Nguyễn Văn Cừ',
                place_formatted: 'Quận 5, TP. Hồ Chí Minh',
                full_address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const results = await forwardGeocode('227 Nguyễn Văn Cừ', {
      proximity: { latitude: 10.77, longitude: 106.7 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('/search/geocode/v6/forward');
    expect(calledUrl).toContain('country=vn');
    expect(calledUrl).toContain('permanent=false');
    expect(calledUrl).toContain('proximity=106.7%2C10.77');

    expect(results).toEqual([
      {
        id: 'mbx-1',
        placeName: '227 Nguyễn Văn Cừ',
        context: 'Quận 5, TP. Hồ Chí Minh',
        address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
        latitude: 10.7626,
        longitude: 106.6881,
      },
    ]);
  });

  it('handles reverse geocoding and throws typed errors on missing token or API failure', async () => {
    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: '',
      };
    await expect(forwardGeocode('Quận 1')).rejects.toBeInstanceOf(MapboxGeocodingError);

    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: 'pk.test_public_token',
      };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [106.7009, 10.7769] },
              properties: {
                mapbox_id: 'rev-1',
                name: 'Bến Nghé',
                full_address: 'Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const rev = await reverseGeocode(10.7769, 106.7009);
    expect(rev?.address).toBe('Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Unauthorized', { status: 401 }),
    );
    await expect(reverseGeocode(10.7769, 106.7009)).rejects.toMatchObject({
      code: 'MISSING_TOKEN',
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error_code: 'RATE_LIMIT_EXCEEDED' }), { status: 429 }),
    );
    await expect(reverseGeocode(10.7769, 106.7009, { permanent: true })).rejects.toMatchObject({
      code: 'API_ERROR',
    });
  });

  it('reads VITE_MAPBOX_GEOCODING_PERMANENT flag and forwards permanent=true when requested', async () => {
    expect(isMapboxPermanentGeocodingEnabled()).toBe(false);

    (window as Window & { __MOTOFIX_ENV__?: Record<string, string | undefined> }).__MOTOFIX_ENV__ =
      {
        VITE_MAPBOX_ACCESS_TOKEN: 'pk.test_public_token',
        VITE_MAPBOX_GEOCODING_PERMANENT: 'true',
      };

    expect(isMapboxPermanentGeocodingEnabled()).toBe(true);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [106.7009, 10.7769] },
              properties: {
                mapbox_id: 'rev-perm',
                full_address: 'Bến Nghé, Quận 1, TP. Hồ Chí Minh',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    await reverseGeocode(10.7769, 106.7009, { permanent: isMapboxPermanentGeocodingEnabled() });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('permanent=true');
  });
});
