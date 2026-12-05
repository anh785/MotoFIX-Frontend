import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as providerApi from '@/features/provider/api/providerApi';
import {
  DEFAULT_DEV_GPS_MAX_ACCURACY_M,
  DEFAULT_PROD_GPS_MAX_ACCURACY_M,
  GPS_MAX_ACCURACY_M,
  ProviderGpsError,
  providerLocationService,
  resolveGpsMaxAccuracyM,
  useProviderGpsStore,
} from '@/features/provider/services/providerLocationService';

describe('providerLocationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    providerLocationService.resetState();
  });

  afterEach(() => {
    providerLocationService.resetState();
    vi.unstubAllGlobals();
  });

  it('resolves max accuracy threshold per environment with 1000m dev default and 100m prod default', () => {
    expect(DEFAULT_DEV_GPS_MAX_ACCURACY_M).toBe(1000);
    expect(DEFAULT_PROD_GPS_MAX_ACCURACY_M).toBe(100);
    expect(resolveGpsMaxAccuracyM(undefined, true)).toBe(1000);
    expect(resolveGpsMaxAccuracyM(undefined, false)).toBe(100);
    expect(resolveGpsMaxAccuracyM('1000', false)).toBe(1000);
    expect(resolveGpsMaxAccuracyM('100', true)).toBe(100);
    expect(resolveGpsMaxAccuracyM('-5', true)).toBe(1000);
    expect(resolveGpsMaxAccuracyM('abc', false)).toBe(100);
  });

  it('rejects GPS readings above GPS_MAX_ACCURACY_M or stale browser timestamps without fabricating recordedAt', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) => {
          ok({
            coords: {
              latitude: 10.768,
              longitude: 106.685,
              accuracy: GPS_MAX_ACCURACY_M + 80,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
      },
    });

    await expect(providerLocationService.acquireFreshPosition()).rejects.toBeInstanceOf(
      ProviderGpsError,
    );

    if (GPS_MAX_ACCURACY_M >= 500) {
      const desktopTs = Date.now() - 2_000;
      vi.stubGlobal('navigator', {
        ...navigator,
        onLine: true,
        geolocation: {
          getCurrentPosition: (ok: PositionCallback) => {
            ok({
              coords: {
                latitude: 10.768,
                longitude: 106.685,
                accuracy: 500,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
              },
              timestamp: desktopTs,
            } as GeolocationPosition);
          },
        },
      });

      const sample = await providerLocationService.acquireFreshPosition();
      expect(sample.accuracyM).toBe(500);
      expect(sample.recordedAtMs).toBe(desktopTs);
    }

    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) => {
          ok({
            coords: {
              latitude: 10.768,
              longitude: 106.685,
              accuracy: 15,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now() - 180_000,
          } as GeolocationPosition);
        },
      },
    });

    await expect(providerLocationService.acquireFreshPosition()).rejects.toThrow(
      /quá 120 giây|cũ hơn 120 giây/i,
    );
  });

  it('uses actual GPS timestamp, deduplicates concurrent syncNow calls, and cleans up on stop', async () => {
    const fixedTs = Date.now() - 3_000;
    const clearWatchSpy = vi.fn();

    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) => {
          ok({
            coords: {
              latitude: 10.768123,
              longitude: 106.685456,
              accuracy: 18,
              altitude: null,
              altitudeAccuracy: null,
              heading: 90,
              speed: 4.5,
            },
            timestamp: fixedTs,
          } as GeolocationPosition);
        },
        watchPosition: () => 42,
        clearWatch: clearWatchSpy,
      },
    });

    const apiSpy = vi.spyOn(providerApi, 'updateProviderLocationApi').mockResolvedValue({
      providerId: 'prov-1',
      latitude: 10.768123,
      longitude: 106.685456,
      accuracyM: 18,
      heading: 90,
      speedMps: 4.5,
      recordedAt: new Date(fixedTs).toISOString(),
      updatedAt: new Date().toISOString(),
      stale: false,
      updated: true,
    });

    await Promise.all([
      providerLocationService.syncNow({ forceFresh: true, userId: 'u-1' }),
      providerLocationService.syncNow({ forceFresh: true, userId: 'u-1' }),
    ]);

    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(apiSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recordedAt: new Date(fixedTs).toISOString(),
        accuracyM: 18,
      }),
    );
    expect(useProviderGpsStore.getState().health).toBe('fresh');
    expect(useProviderGpsStore.getState().isStale).toBe(false);

    providerLocationService.startTracking('u-1');
    expect(useProviderGpsStore.getState().tracking).toBe(true);
    providerLocationService.stopTracking();
    expect(clearWatchSpy).toHaveBeenCalledWith(42);
    expect(useProviderGpsStore.getState().tracking).toBe(false);
  });

  it('reuses fresh watchPosition sample on scheduled !forceFresh sync without extra getCurrentPosition call', async () => {
    const getPosSpy = vi.fn((ok: PositionCallback) => {
      ok({
        coords: {
          latitude: 10.77,
          longitude: 106.7,
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now() - 2_000,
      } as GeolocationPosition);
    });
    let watchSuccess: PositionCallback | null = null;

    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: getPosSpy,
        watchPosition: (ok: PositionCallback) => {
          watchSuccess = ok;
          return 99;
        },
        clearWatch: vi.fn(),
      },
    });

    const apiSpy = vi.spyOn(providerApi, 'updateProviderLocationApi').mockResolvedValue({
      providerId: 'prov-1',
      latitude: 10.77,
      longitude: 106.7,
      accuracyM: 12,
      heading: null,
      speedMps: null,
      recordedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      stale: false,
      updated: true,
    });

    providerLocationService.startTracking('u-1');
    // Wait for initial startup sync to settle before testing watchPosition reuse
    await vi.waitFor(() => {
      expect(apiSpy).toHaveBeenCalledTimes(1);
    });
    expect(watchSuccess).not.toBeNull();
    watchSuccess!({
      coords: {
        latitude: 10.77,
        longitude: 106.7,
        accuracy: 12,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: Date.now() - 1_000,
    } as GeolocationPosition);

    getPosSpy.mockClear();
    apiSpy.mockClear();

    await providerLocationService.syncNow({ forceFresh: false, userId: 'u-1' });
    expect(getPosSpy).not.toHaveBeenCalled();
    expect(apiSpy).toHaveBeenCalledTimes(1);
    providerLocationService.stopTracking();
  });
});
