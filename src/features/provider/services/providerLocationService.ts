import { create } from 'zustand';
import { normalizeApiError } from '@/api/errorHandler';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import { updateProviderLocationApi } from '../api/providerApi';
import { parseBackendDateTime } from '../utils/offerFormat';
import { broadcastProviderSync } from './providerTabSync';

/**
 * Matches Backend config:
 * provider.location.max-age=120s
 * provider.location.max-accuracy-m (100 m in production, 1000 m in development)
 */
export const DEFAULT_PROD_GPS_MAX_ACCURACY_M = 100;
export const DEFAULT_DEV_GPS_MAX_ACCURACY_M = 1000;

export function resolveGpsMaxAccuracyM(rawValue: string | undefined, isDev: boolean): number {
  const fallback = isDev ? DEFAULT_DEV_GPS_MAX_ACCURACY_M : DEFAULT_PROD_GPS_MAX_ACCURACY_M;
  if (!rawValue) {
    return fallback;
  }
  const parsed = Number(rawValue.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.round(parsed);
}

export const GPS_MAX_AGE_MS = 120_000;
export const GPS_MAX_ACCURACY_M = resolveGpsMaxAccuracyM(
  import.meta.env.VITE_PROVIDER_LOCATION_MAX_ACCURACY_M,
  import.meta.env.DEV,
);
export const GPS_SYNC_INTERVAL_MS = 30_000;

export type GpsHealthStatus = 'idle' | 'acquiring' | 'fresh' | 'stale' | 'error';

export interface AcquiredGpsSample {
  latitude: number;
  longitude: number;
  accuracyM: number;
  heading: number | null;
  speedMps: number | null;
  recordedAtMs: number;
  recordedAtIso: string;
}

export interface ProviderGpsState {
  tracking: boolean;
  syncing: boolean;
  health: GpsHealthStatus;
  lastSampleAtMs: number | null;
  lastSyncedAtMs: number | null;
  accuracyM: number | null;
  serverStale: boolean;
  lastUpdatedFlag: boolean | null;
  errorMessage: string | null;
  isStale: boolean;
}

const INITIAL_GPS_STATE: ProviderGpsState = {
  tracking: false,
  syncing: false,
  health: 'idle',
  lastSampleAtMs: null,
  lastSyncedAtMs: null,
  accuracyM: null,
  serverStale: false,
  lastUpdatedFlag: null,
  errorMessage: null,
  isStale: false,
};

export const useProviderGpsStore = create<ProviderGpsState>(() => ({
  ...INITIAL_GPS_STATE,
}));

export class ProviderGpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderGpsError';
  }
}

function normalizePosition(pos: GeolocationPosition): AcquiredGpsSample {
  const { latitude, longitude, accuracy, heading, speed } = pos.coords;
  if (!isValidCoordinate(latitude, longitude)) {
    throw new ProviderGpsError('Tọa độ GPS nhận được không hợp lệ.');
  }
  if (!Number.isFinite(accuracy) || accuracy <= 0) {
    throw new ProviderGpsError('Thiết bị không cung cấp độ chính xác GPS hợp lệ.');
  }
  if (accuracy > GPS_MAX_ACCURACY_M) {
    throw new ProviderGpsError(
      `Độ chính xác GPS hiện tại (~${Math.round(accuracy)} m) vượt quá giới hạn ${GPS_MAX_ACCURACY_M} m của hệ thống. Vui lòng di chuyển ra khu vực thoáng hơn và thử lại.`,
    );
  }

  const rawTs = Number.isFinite(pos.timestamp) && pos.timestamp > 0 ? pos.timestamp : Date.now();
  const ageMs = Date.now() - rawTs;
  if (ageMs > GPS_MAX_AGE_MS - 5_000) {
    throw new ProviderGpsError(
      'Mẫu GPS nhận được từ trình duyệt đã cũ hơn 120 giây. Vui lòng thử lấy lại vị trí mới.',
    );
  }

  const normalizedHeading =
    typeof heading === 'number' && Number.isFinite(heading) && heading >= 0 && heading <= 360
      ? heading
      : null;
  const normalizedSpeed =
    typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed : null;

  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    accuracyM: Number(accuracy.toFixed(1)),
    heading: normalizedHeading,
    speedMps: normalizedSpeed,
    recordedAtMs: rawTs,
    recordedAtIso: new Date(rawTs).toISOString(),
  };
}

function mapGeolocationError(err: GeolocationPositionError): ProviderGpsError {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return new ProviderGpsError(
        'Bạn đã từ chối quyền vị trí (GPS). Hãy cấp quyền vị trí trong trình duyệt để bật nhận đơn.',
      );
    case err.TIMEOUT:
      return new ProviderGpsError(
        'Hết thời gian chờ tín hiệu GPS. Vui lòng kiểm tra kết nối và thử lại.',
      );
    default:
      return new ProviderGpsError('Không thể xác định vị trí GPS hiện tại trên thiết bị này.');
  }
}

class ProviderLocationCoordinator {
  private trackingUserId: string | null = null;
  private watchId: number | null = null;
  private syncTimerId: ReturnType<typeof setInterval> | null = null;
  private staleCheckTimerId: ReturnType<typeof setInterval> | null = null;
  private latestSample: AcquiredGpsSample | null = null;
  private inFlightSync: Promise<AcquiredGpsSample> | null = null;
  private networkListenersBound = false;
  private isLeader = false;
  private leaderAbortController: AbortController | null = null;
  private leaderReleaseFn: (() => void) | null = null;

  acquireFreshPosition(): Promise<AcquiredGpsSample> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new ProviderGpsError('Trình duyệt của bạn không hỗ trợ định vị GPS.'));
    }

    return new Promise<AcquiredGpsSample>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          try {
            const normalized = normalizePosition(pos);
            this.latestSample = normalized;
            resolve(normalized);
          } catch (validationErr) {
            reject(validationErr);
          }
        },
        (geoErr) => {
          reject(mapGeolocationError(geoErr));
        },
        {
          enableHighAccuracy: true,
          timeout: 12_000,
          maximumAge: 0,
        },
      );
    });
  }

  private evaluateStale(sampleAtMs: number | null, serverStale: boolean): boolean {
    if (serverStale) return true;
    if (!sampleAtMs) return true;
    return Date.now() - sampleAtMs >= GPS_MAX_AGE_MS;
  }

  private refreshStaleBanner = () => {
    const cur = useProviderGpsStore.getState();
    if (!cur.tracking || !cur.lastSampleAtMs) return;
    const staleNow = Date.now() - cur.lastSampleAtMs >= GPS_MAX_AGE_MS;
    if (staleNow !== cur.isStale) {
      useProviderGpsStore.setState({
        isStale: staleNow,
        health: staleNow ? 'stale' : 'fresh',
        errorMessage: staleNow
          ? 'Dữ liệu GPS đã quá 120 giây chưa được làm mới. Bạn có thể bị tạm ngừng nhận đơn mới cho tới khi cập nhật lại GPS.'
          : cur.errorMessage,
      });
    }
  };

  private handleOnlineOrVisible = () => {
    if (!this.trackingUserId || !this.isLeader) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const state = useProviderGpsStore.getState();
    const ageSinceSync = state.lastSyncedAtMs
      ? Date.now() - state.lastSyncedAtMs
      : Number.POSITIVE_INFINITY;
    if (ageSinceSync >= 15_000 || state.isStale || state.health === 'error') {
      void this.syncNow({ forceFresh: false }).catch(() => {
        // Error state already stored for UI banner
      });
    }
  };

  private handleOffline = () => {
    if (!this.trackingUserId) return;
    useProviderGpsStore.setState({
      health: 'error',
      errorMessage: 'Mất kết nối mạng. Hệ thống sẽ tự động cập nhật lại GPS khi có mạng.',
    });
  };

  private bindGlobalListeners(): void {
    if (this.networkListenersBound || typeof window === 'undefined') return;
    this.networkListenersBound = true;
    window.addEventListener('online', this.handleOnlineOrVisible);
    window.addEventListener('offline', this.handleOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleOnlineOrVisible);
    }
  }

  private unbindGlobalListeners(): void {
    if (!this.networkListenersBound || typeof window === 'undefined') return;
    this.networkListenersBound = false;
    window.removeEventListener('online', this.handleOnlineOrVisible);
    window.removeEventListener('offline', this.handleOffline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleOnlineOrVisible);
    }
  }

  async syncNow(
    options: { forceFresh?: boolean; userId?: string } = {},
  ): Promise<AcquiredGpsSample> {
    if (this.inFlightSync) {
      return this.inFlightSync;
    }

    const activeUserId = options.userId ?? this.trackingUserId;

    this.inFlightSync = (async () => {
      useProviderGpsStore.setState({
        syncing: true,
        health:
          useProviderGpsStore.getState().lastSampleAtMs == null
            ? 'acquiring'
            : useProviderGpsStore.getState().health,
      });

      try {
        let sample = this.latestSample;
        const sampleAge = sample ? Date.now() - sample.recordedAtMs : Number.POSITIVE_INFINITY;
        if (
          options.forceFresh ||
          !sample ||
          sampleAge >= 15_000 ||
          sample.accuracyM > GPS_MAX_ACCURACY_M
        ) {
          sample = await this.acquireFreshPosition();
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new ProviderGpsError(
            'Thiết bị đang ngoại tuyến. Không thể gửi tọa độ GPS lên máy chủ.',
          );
        }

        const res = await updateProviderLocationApi({
          latitude: sample.latitude,
          longitude: sample.longitude,
          accuracyM: sample.accuracyM,
          heading: sample.heading,
          speedMps: sample.speedMps,
          recordedAt: sample.recordedAtIso,
        });

        const serverRecordedMs = parseBackendDateTime(res.recordedAt) ?? sample.recordedAtMs;
        const syncedAtMs = Date.now();
        const isStale = this.evaluateStale(serverRecordedMs, res.stale);

        useProviderGpsStore.setState({
          syncing: false,
          health: isStale ? 'stale' : 'fresh',
          lastSampleAtMs: serverRecordedMs,
          lastSyncedAtMs: syncedAtMs,
          accuracyM: res.accuracyM ?? sample.accuracyM,
          serverStale: res.stale,
          lastUpdatedFlag: res.updated,
          isStale,
          errorMessage: res.stale
            ? 'Máy chủ ghi nhận GPS hiện tại đã quá hạn (stale). Vui lòng lấy lại GPS mới.'
            : null,
        });

        if (activeUserId) {
          broadcastProviderSync({
            type: 'GPS_SYNCED',
            userId: activeUserId,
            recordedAtMs: serverRecordedMs,
            syncedAtMs,
            accuracyM: res.accuracyM ?? sample.accuracyM,
            stale: isStale,
          });
        }

        return sample;
      } catch (err) {
        const message =
          err instanceof ProviderGpsError ? err.message : normalizeApiError(err).message;
        const curSampleMs = useProviderGpsStore.getState().lastSampleAtMs;
        const staleNow = curSampleMs ? Date.now() - curSampleMs >= GPS_MAX_AGE_MS : false;
        useProviderGpsStore.setState({
          syncing: false,
          health: staleNow ? 'stale' : 'error',
          isStale: staleNow,
          errorMessage: message,
        });
        throw err instanceof ProviderGpsError ? err : new ProviderGpsError(message);
      } finally {
        this.inFlightSync = null;
      }
    })();

    return this.inFlightSync;
  }

  private beginActiveHardwareTracking(userId: string): void {
    if (this.trackingUserId !== userId) return;
    this.isLeader = true;

    if (
      this.watchId === null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation?.watchPosition
    ) {
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          try {
            const sample = normalizePosition(pos);
            this.latestSample = sample;
            useProviderGpsStore.setState((prev) => ({
              lastSampleAtMs: sample.recordedAtMs,
              accuracyM: sample.accuracyM,
              errorMessage: prev.health === 'error' ? null : prev.errorMessage,
            }));
          } catch (err) {
            if (err instanceof ProviderGpsError) {
              useProviderGpsStore.setState({
                errorMessage: err.message,
              });
            }
          }
        },
        (geoErr) => {
          const mapped = mapGeolocationError(geoErr);
          useProviderGpsStore.setState({
            health: 'error',
            errorMessage: mapped.message,
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 15_000,
          maximumAge: 10_000,
        },
      );
    }

    // Immediate sync if last sync happened > 25s ago (handles F5 restore while already active)
    const state = useProviderGpsStore.getState();
    const ageSinceSync = state.lastSyncedAtMs
      ? Date.now() - state.lastSyncedAtMs
      : Number.POSITIVE_INFINITY;
    if (ageSinceSync >= 25_000) {
      void this.syncNow({ forceFresh: false, userId }).catch(() => {
        // Surfaced via store errorMessage
      });
    }

    if (this.syncTimerId === null) {
      this.syncTimerId = setInterval(() => {
        if (!this.trackingUserId || !this.isLeader) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        const cur = useProviderGpsStore.getState();
        const sincePeerOrOwnSync = cur.lastSyncedAtMs
          ? Date.now() - cur.lastSyncedAtMs
          : Number.POSITIVE_INFINITY;
        if (sincePeerOrOwnSync < 25_000) {
          return;
        }
        void this.syncNow({ forceFresh: false, userId: this.trackingUserId }).catch(() => {
          // Error surfaced in store
        });
      }, GPS_SYNC_INTERVAL_MS);
    }

    if (this.staleCheckTimerId === null) {
      this.staleCheckTimerId = setInterval(this.refreshStaleBanner, 5_000);
    }
  }

  private acquireLeaderTracking(userId: string): void {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks?.request) {
      this.beginActiveHardwareTracking(userId);
      return;
    }

    const abortController = new AbortController();
    this.leaderAbortController = abortController;

    void locks
      .request('motofix-provider-gps-leader', { signal: abortController.signal }, async () => {
        if (abortController.signal.aborted || this.trackingUserId !== userId) {
          return;
        }
        await new Promise<void>((resolve) => {
          this.leaderReleaseFn = resolve;
          this.beginActiveHardwareTracking(userId);
        });
      })
      .catch(() => {
        // Expected AbortError when stopping tracking before acquiring the leader lock
      });
  }

  startTracking(userId: string): void {
    if (!userId) return;
    if (this.trackingUserId === userId && useProviderGpsStore.getState().tracking) {
      return;
    }

    this.stopTracking();
    this.trackingUserId = userId;
    useProviderGpsStore.setState({ tracking: true });
    this.bindGlobalListeners();
    this.acquireLeaderTracking(userId);
  }

  applyPeerGpsSync(data: {
    recordedAtMs: number;
    syncedAtMs: number;
    accuracyM: number;
    stale: boolean;
  }): void {
    useProviderGpsStore.setState((prev) => {
      if (prev.lastSyncedAtMs && prev.lastSyncedAtMs > data.syncedAtMs) {
        return prev;
      }
      return {
        lastSampleAtMs: data.recordedAtMs,
        lastSyncedAtMs: data.syncedAtMs,
        accuracyM: data.accuracyM,
        serverStale: data.stale,
        isStale: data.stale,
        health: data.stale ? 'stale' : 'fresh',
        errorMessage: data.stale ? prev.errorMessage : null,
      };
    });
  }

  stopTracking(): void {
    this.isLeader = false;
    this.leaderAbortController?.abort();
    this.leaderAbortController = null;
    if (this.leaderReleaseFn) {
      const release = this.leaderReleaseFn;
      this.leaderReleaseFn = null;
      release();
    }
    if (
      this.watchId !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation?.clearWatch
    ) {
      navigator.geolocation.clearWatch(this.watchId);
    }
    this.watchId = null;
    if (this.syncTimerId !== null) {
      clearInterval(this.syncTimerId);
      this.syncTimerId = null;
    }
    if (this.staleCheckTimerId !== null) {
      clearInterval(this.staleCheckTimerId);
      this.staleCheckTimerId = null;
    }
    this.unbindGlobalListeners();
    this.trackingUserId = null;
    useProviderGpsStore.setState({ tracking: false });
  }

  resetState(): void {
    this.stopTracking();
    this.latestSample = null;
    this.inFlightSync = null;
    useProviderGpsStore.setState({ ...INITIAL_GPS_STATE });
  }
}

export const providerLocationService = new ProviderLocationCoordinator();
