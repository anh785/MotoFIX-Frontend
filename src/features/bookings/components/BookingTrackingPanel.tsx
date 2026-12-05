import { lazy, Suspense, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Navigation,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, ErrorState, Skeleton } from '@/components/ui';

const MotoFixRouteMap = lazy(() =>
  import('@/components/map/MotoFixRouteMap').then((m) => ({ default: m.MotoFixRouteMap })),
);
import {
  formatDistanceMeters,
  formatTimeClock,
  parseBackendDateTime,
} from '@/features/provider/utils/offerFormat';
import type {
  ActiveBooking,
  BookingProviderLocationResponse,
  BookingRouteResponse,
} from '@/types/booking';
import type { WsConnectionStatus } from '@/services/wsClient';
import styles from './BookingTrackingPanel.module.css';

export interface BookingTrackingPanelProps {
  booking: ActiveBooking;
  role: 'CUSTOMER' | 'PROVIDER';
  providerLocation: BookingProviderLocationResponse | null;
  isLocationStale: boolean;
  locationLoading?: boolean;
  locationError?: unknown;
  wsStatus?: WsConnectionStatus;
  route: BookingRouteResponse | null;
  routeLoading: boolean;
  routeFetching: boolean;
  routeError: boolean;
  routeErrorMessage: string | null;
  cooldownSecondsLeft: number;
  rateLimitNotice: string | null;
  onRefreshRoute: () => void;
  onRetryLocation?: () => void;
}

export function BookingTrackingPanel({
  booking,
  role,
  providerLocation,
  isLocationStale,
  locationLoading = false,
  locationError = null,
  wsStatus,
  route,
  routeLoading,
  routeFetching,
  routeError,
  routeErrorMessage,
  cooldownSecondsLeft,
  rateLimitNotice,
  onRefreshRoute,
  onRetryLocation,
}: BookingTrackingPanelProps) {
  const [stepsExpanded, setStepsExpanded] = useState(false);

  const isEnRoute = booking.status === 'PROVIDER_EN_ROUTE';
  const showLiveTrackingMeta = isEnRoute;
  const lineColor = role === 'PROVIDER' ? '#1976D2' : '#E53935';
  const recordedClock = providerLocation
    ? formatTimeClock(parseBackendDateTime(providerLocation.recordedAt))
    : null;
  const routeCalcClock = route?.calculatedAt
    ? formatTimeClock(parseBackendDateTime(route.calculatedAt))
    : null;

  const locationErrMsg = locationError ? normalizeApiError(locationError).message : null;

  return (
    <section className={styles.wrap} aria-label="Bản đồ theo dõi vị trí và tuyến đường">
      {showLiveTrackingMeta && (
        <div className={styles.statusBar}>
          <div className={styles.statusMeta}>
            {wsStatus === 'reconnecting' || wsStatus === 'disconnected' ? (
              <Badge tone="warning">
                <WifiOff size={12} style={{ marginRight: 4 }} />
                Đang đồng bộ lại kết nối
              </Badge>
            ) : (
              <Badge tone={isLocationStale ? 'warning' : 'success'} dot>
                {isLocationStale
                  ? 'Tín hiệu GPS cũ'
                  : providerLocation
                    ? 'GPS đang cập nhật'
                    : locationLoading
                      ? 'Đang lấy GPS thợ...'
                      : 'Chờ tín hiệu GPS'}
              </Badge>
            )}

            {providerLocation && recordedClock && (
              <span>
                Cập nhật lúc {recordedClock} (±{Math.round(providerLocation.accuracyM)} m)
              </span>
            )}
          </div>

          {onRetryLocation && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onRetryLocation}
              leftIcon={<RefreshCw size={13} />}
            >
              Cập nhật vị trí
            </Button>
          )}
        </div>
      )}

      {showLiveTrackingMeta && (isLocationStale || locationErrMsg) && (
        <div className={styles.warnBanner} role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            {locationErrMsg ??
              providerLocation?.message ??
              'Tín hiệu GPS của thợ hiện quá hạn cập nhật mới. Hệ thống không tự mô phỏng vị trí.'}
          </span>
        </div>
      )}

      <Suspense fallback={<Skeleton height={280} width="100%" />}>
        <MotoFixRouteMap
          destination={{ latitude: booking.latitude, longitude: booking.longitude }}
          providerPosition={
            providerLocation
              ? { latitude: providerLocation.latitude, longitude: providerLocation.longitude }
              : null
          }
          routeGeometry={route?.geometry ?? null}
          lineColor={lineColor}
        />
      </Suspense>

      {routeError && routeErrorMessage && !route ? (
        <ErrorState
          title="Không thể tải tuyến đường"
          description={routeErrorMessage}
          onRetry={cooldownSecondsLeft > 0 ? undefined : onRefreshRoute}
        />
      ) : (
        <>
          <div className={styles.metricsGrid}>
            <div className={styles.metricBox}>
              <span>Quãng đường tuyến</span>
              <strong>
                {routeLoading
                  ? 'Đang tính...'
                  : (formatDistanceMeters(route?.distanceM) ?? 'Chưa có tuyến')}
              </strong>
            </div>
            <div className={styles.metricBox}>
              <span>Thời gian dự kiến (ETA)</span>
              <strong>
                {routeLoading
                  ? 'Đang tính...'
                  : route?.estimatedArrivalMinutes != null
                    ? `~${route.estimatedArrivalMinutes} phút`
                    : 'Chưa có'}
              </strong>
            </div>
            <div className={styles.metricBox}>
              <span>Tính tuyến lúc</span>
              <strong>{routeCalcClock ?? '—'}</strong>
            </div>
          </div>

          {(rateLimitNotice || (routeError && routeErrorMessage)) && (
            <div className={styles.warnBanner} role="status">
              <Clock size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{rateLimitNotice ?? routeErrorMessage}</span>
            </div>
          )}

          <div className={styles.routeActions}>
            <p className={styles.hintText}>
              Chỉ dẫn tuyến đường tham khảo theo Mapbox từ dữ liệu Backend; hệ thống giới hạn làm
              mới mỗi 30 giây.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={routeFetching}
              disabled={cooldownSecondsLeft > 0}
              onClick={onRefreshRoute}
              leftIcon={<Navigation size={14} />}
            >
              {cooldownSecondsLeft > 0
                ? `Làm mới tuyến (${cooldownSecondsLeft}s)`
                : 'Làm mới tuyến đường'}
            </Button>
          </div>

          {route?.steps && route.steps.length > 0 && (
            <div className={styles.stepsBox}>
              <button
                type="button"
                className={styles.stepsToggle}
                aria-expanded={stepsExpanded}
                onClick={() => setStepsExpanded((prev) => !prev)}
              >
                <span>Hướng dẫn di chuyển ({route.steps.length} chặng)</span>
                {stepsExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              {stepsExpanded && (
                <ol className={styles.stepsList}>
                  {route.steps.map((step, idx) => (
                    <li key={`${idx}-${step.instruction}`} className={styles.stepRow}>
                      <span className={styles.stepInstruction}>
                        {idx + 1}. {step.instruction}
                      </span>
                      <span className={styles.stepDist}>
                        {formatDistanceMeters(step.distanceM) ?? ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
