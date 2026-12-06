import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as providerApi from '@/features/provider/api/providerApi';
import {
  DEFAULT_DEV_GPS_MAX_ACCURACY_M,
  DEFAULT_PROD_GPS_MAX_ACCURACY_M,
  GPS_CURRENT_POSITION_TIMEOUT_MS,
  GPS_FALLBACK_TIMEOUT_MS,
  GPS_HIGH_ACCURACY_TIMEOUT_MS,
  GPS_MAX_ACCURACY_M,
  GPS_MAX_AGE_MS,
  GPS_RETRY_DELAY_MS,
  GPS_WATCH_POSITION_TIMEOUT_MS,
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

  it('resolves max accuracy threshold per environment with 200m dev and prod defaults', () => {
    expect(DEFAULT_DEV_GPS_MAX_ACCURACY_M).toBe(200);
    expect(DEFAULT_PROD_GPS_MAX_ACCURACY_M).toBe(200);
    expect(GPS_MAX_AGE_MS).toBe(300_000);
    expect(GPS_CURRENT_POSITION_TIMEOUT_MS).toBe(25_000);
    expect(GPS_HIGH_ACCURACY_TIMEOUT_MS).toBe(10_000);
    expect(GPS_FALLBACK_TIMEOUT_MS).toBe(15_000);
    expect(GPS_WATCH_POSITION_TIMEOUT_MS).toBe(30_000);
    expect(resolveGpsMaxAccuracyM(undefined, true)).toBe(200);
    expect(resolveGpsMaxAccuracyM(undefined, false)).toBe(200);
    expect(resolveGpsMaxAccuracyM('1000', false)).toBe(1000);
    expect(resolveGpsMaxAccuracyM('100', true)).toBe(100);
    expect(resolveGpsMaxAccuracyM('-5', true)).toBe(200);
    expect(resolveGpsMaxAccuracyM('abc', false)).toBe(200);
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
            timestamp: Date.now() - 360_000,
          } as GeolocationPosition);
        },
      },
    });

    await expect(providerLocationService.acquireFreshPosition()).rejects.toThrow(
      /quá 300 giây|cũ hơn 300 giây/i,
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

  it('parses UTC ISO recordedAt with Z suffix accurately without 7-hour drift', async () => {
    const sampleTs = Date.now() - 5_000;
    const utcIso = new Date(sampleTs).toISOString();
    expect(utcIso.endsWith('Z')).toBe(true);

    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) => {
          ok({
            coords: {
              latitude: 10.768,
              longitude: 106.685,
              accuracy: 108,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: sampleTs,
          } as GeolocationPosition);
        },
      },
    });

    vi.spyOn(providerApi, 'updateProviderLocationApi').mockResolvedValue({
      providerId: 'prov-1',
      latitude: 10.768,
      longitude: 106.685,
      accuracyM: 108,
      heading: null,
      speedMps: null,
      recordedAt: utcIso,
      updatedAt: new Date().toISOString(),
      stale: false,
      updated: true,
    });

    await providerLocationService.syncNow({ forceFresh: true, userId: 'u-1' });
    const state = useProviderGpsStore.getState();
    expect(state.isStale).toBe(false);
    expect(state.health).toBe('fresh');
    expect(state.lastSampleAtMs).toBe(sampleTs);
  });

  it('uses 25s/30s timeouts, keeps fresh state during temporary failure when valid sample exists, and auto-recovers via 12s retry', async () => {
    vi.useFakeTimers();
    try {
      const now = new Date('2026-12-06T06:00:00Z').getTime();
      vi.setSystemTime(now);

      let callCount = 0;
      const getPosSpy = vi.fn((ok: PositionCallback, err: PositionErrorCallback, opts?: PositionOptions) => {
        callCount += 1;
        if (callCount === 2 || callCount === 3) {
          // Both Phase 1 (10s high accuracy) and Phase 2 (15s fallback) time out on this sync cycle
          expect(opts?.timeout).toBe(callCount === 2 ? 10_000 : 15_000);
          err({ code: 3, message: 'Timeout' } as GeolocationPositionError);
          return;
        }
        expect(opts?.timeout).toBe(10_000);
        ok({
          coords: {
            latitude: 10.768,
            longitude: 106.685,
            accuracy: 45,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          },
          timestamp: Date.now() - 2_000,
        } as GeolocationPosition);
      });
      const watchSpy = vi.fn((_ok: PositionCallback, _err: PositionErrorCallback, opts?: PositionOptions) => {
        expect(opts?.timeout).toBe(30_000);
        return 77;
      });

      vi.stubGlobal('navigator', {
        ...navigator,
        onLine: true,
        locks: undefined,
        geolocation: {
          getCurrentPosition: getPosSpy,
          watchPosition: watchSpy,
          clearWatch: vi.fn(),
        },
      });

      vi.spyOn(providerApi, 'updateProviderLocationApi').mockImplementation(async (payload) => ({
        providerId: 'prov-1',
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracyM: payload.accuracyM,
        heading: payload.heading ?? null,
        speedMps: payload.speedMps ?? null,
        recordedAt: payload.recordedAt,
        updatedAt: new Date().toISOString(),
        stale: false,
        updated: true,
      }));

      providerLocationService.startTracking('u-1');
      await vi.waitFor(() => expect(callCount).toBe(1));
      expect(watchSpy).toHaveBeenCalledTimes(1);
      expect(useProviderGpsStore.getState().isStale).toBe(false);
      expect(useProviderGpsStore.getState().errorMessage).toBeNull();

      // Advance 20s and force a sync that hits geolocation TIMEOUT (callCount === 2)
      await vi.advanceTimersByTimeAsync(20_000);
      await expect(providerLocationService.syncNow({ forceFresh: true, userId: 'u-1' })).rejects.toThrow();

      // Valid confirmed sample (<300s) is preserved: stays fresh (not stale), mild warning shown
      const afterFail = useProviderGpsStore.getState();
      expect(afterFail.isStale).toBe(false);
      expect(afterFail.health).toBe('fresh');
      expect(afterFail.errorMessage).toContain('Vị trí GPS gần nhất vẫn còn hiệu lực');

      // Advance 12s -> auto-retry succeeds (callCount === 4) and clears warning
      await vi.advanceTimersByTimeAsync(GPS_RETRY_DELAY_MS);
      await vi.waitFor(() => expect(callCount).toBe(4));
      const recovered = useProviderGpsStore.getState();
      expect(recovered.isStale).toBe(false);
      expect(recovered.health).toBe('fresh');
      expect(recovered.errorMessage).toBeNull();

      providerLocationService.stopTracking();
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to standard accuracy when high-accuracy times out, but never falls back on PERMISSION_DENIED', async () => {
    const sampleTs = Date.now() - 1_500;
    const getPosSpy = vi.fn((ok: PositionCallback, err: PositionErrorCallback, opts?: PositionOptions) => {
      if (opts?.enableHighAccuracy) {
        expect(opts.timeout).toBe(10_000);
        err({ code: 3, message: 'Timeout' } as GeolocationPositionError);
        return;
      }
      expect(opts?.enableHighAccuracy).toBe(false);
      expect(opts?.timeout).toBe(15_000);
      ok({
        coords: {
          latitude: 10.768,
          longitude: 106.685,
          accuracy: 108,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: sampleTs,
      } as GeolocationPosition);
    });

    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: { getCurrentPosition: getPosSpy },
    });

    const sample = await providerLocationService.acquireFreshPosition();
    expect(getPosSpy).toHaveBeenCalledTimes(2);
    expect(sample.accuracyM).toBe(108);
    expect(sample.recordedAtMs).toBe(sampleTs);

    // PERMISSION_DENIED (code 1) must reject immediately without fallback
    const permSpy = vi.fn((_ok: PositionCallback, err: PositionErrorCallback) => {
      err({ code: 1, message: 'Denied' } as GeolocationPositionError);
    });
    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      geolocation: { getCurrentPosition: permSpy },
    });

    await expect(providerLocationService.acquireFreshPosition()).rejects.toThrow(
      /từ chối quyền vị trí/i,
    );
    expect(permSpy).toHaveBeenCalledTimes(1);
  });

  it('maintains 30s automatic sync cadence even when each GPS sync takes ~8s', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-06T06:00:00Z').getTime());

      let apiCalls = 0;
      vi.stubGlobal('navigator', {
        ...navigator,
        onLine: true,
        locks: undefined,
        geolocation: {
          getCurrentPosition: (ok: PositionCallback) => {
            setTimeout(() => {
              ok({
                coords: {
                  latitude: 10.768,
                  longitude: 106.685,
                  accuracy: 35,
                  altitude: null,
                  altitudeAccuracy: null,
                  heading: null,
                  speed: null,
                },
                timestamp: Date.now() - 1_000,
              } as GeolocationPosition);
            }, 8_000);
          },
          watchPosition: () => 88,
          clearWatch: vi.fn(),
        },
      });

      vi.spyOn(providerApi, 'updateProviderLocationApi').mockImplementation(async (payload) => {
        apiCalls += 1;
        return {
          providerId: 'prov-1',
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracyM: payload.accuracyM,
          heading: null,
          speedMps: null,
          recordedAt: payload.recordedAt,
          updatedAt: new Date().toISOString(),
          stale: false,
          updated: true,
        };
      });

      providerLocationService.startTracking('u-1');

      // Initial sync completes at t = 8s
      await vi.advanceTimersByTimeAsync(8_000);
      expect(apiCalls).toBe(1);

      // Next sync fires 30s after completion (t = 38s) and completes at t = 46s
      await vi.advanceTimersByTimeAsync(38_000);
      expect(apiCalls).toBe(2);

      // Third sync fires 30s after second completion (t = 76s) and completes at t = 84s
      await vi.advanceTimersByTimeAsync(38_000);
      expect(apiCalls).toBe(3);

      providerLocationService.stopTracking();
    } finally {
      vi.useRealTimers();
    }
  });
});
