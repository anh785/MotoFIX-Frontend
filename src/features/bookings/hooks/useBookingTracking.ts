import { useCallback, useEffect, useRef, useState } from 'react';
import { type IMessage } from '@stomp/stompjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { normalizeApiError } from '@/api/errorHandler';
import { queryKeys } from '@/api/queryKeys';
import { GPS_MAX_AGE_MS } from '@/features/provider/services/providerLocationService';
import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type {
  BookingProviderLocationResponse,
  BookingRouteResponse,
  BookingSyncEvent,
} from '@/types/booking';
import { resolveActiveRole } from '@/utils/roles';
import { getBookingProviderLocationApi, getBookingRouteApi } from '../api/bookingApi';
import { isNewerLocationSample } from '../utils/bookingRules';

const ROUTE_REFRESH_COOLDOWN_MS = 30_000;

export function useBookingProviderLocation(bookingId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();
  const isFallbackPolling = wsStatus === 'reconnecting' || wsStatus === 'disconnected';
  const [nowMs, setNowMs] = useState(() => Date.now());

  const queryKey = queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId);
  const active = status === 'authenticated' && Boolean(user?.id) && Boolean(bookingId) && enabled;

  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const next = await getBookingProviderLocationApi(bookingId as string, signal);
      const existing = queryClient.getQueryData<BookingProviderLocationResponse>(queryKey);
      if (existing && !isNewerLocationSample(next, existing)) {
        return existing;
      }
      return next;
    },
    enabled: active,
    staleTime: 10_000,
    retry: (failureCount, err) => {
      const apiErr = normalizeApiError(err);
      if (apiErr.status === 403 || apiErr.status === 404 || apiErr.status === 409) {
        return false;
      }
      return failureCount < 1;
    },
    refetchInterval: active && isFallbackPolling ? 15_000 : false,
  });

  const handleLocationEvent = useCallback(
    (message: IMessage) => {
      if (!active || !bookingId) return;
      let parsed: BookingSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as BookingSyncEvent;
      } catch {
        return;
      }
      if (parsed?.eventType !== 'PROVIDER_LOCATION_UPDATED' || !parsed.data) return;

      const candidate = parsed.data as BookingProviderLocationResponse;
      if (candidate.bookingId && candidate.bookingId !== bookingId) return;

      queryClient.setQueryData<BookingProviderLocationResponse | undefined>(queryKey, (current) =>
        isNewerLocationSample(candidate, current) ? candidate : current,
      );
    },
    [active, bookingId, queryClient, queryKey],
  );

  useWebSocketSubscription(
    active && bookingId ? `/topic/bookings/${bookingId}/location` : null,
    handleLocationEvent,
    active && Boolean(bookingId),
  );

  useEffect(() => {
    if (!active) return;
    return wsClient.onReconnect(() => {
      void queryClient.invalidateQueries({ queryKey });
    });
  }, [active, queryClient, queryKey]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 5_000);
    return () => clearInterval(timer);
  }, [active]);

  const loc = query.data ?? null;
  const recordedAtMs = loc ? parseBackendDateTime(loc.recordedAt) : null;
  const isStale = Boolean(
    loc && (loc.stale || (recordedAtMs != null && nowMs - recordedAtMs > GPS_MAX_AGE_MS)),
  );

  return {
    location: loc,
    isStale,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    wsStatus,
    refetch: query.refetch,
  };
}

export function useBookingRoute(bookingId: string | undefined, enabled: boolean) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inFlightManualRef = useRef(false);

  const active = status === 'authenticated' && Boolean(user?.id) && Boolean(bookingId) && enabled;

  const query = useQuery<BookingRouteResponse>({
    queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
    queryFn: async ({ signal }) => {
      try {
        const res = await getBookingRouteApi(bookingId as string, signal);
        const calcMs = parseBackendDateTime(res.calculatedAt);
        const nextAllowed =
          calcMs != null
            ? Math.max(Date.now() + 5_000, calcMs + ROUTE_REFRESH_COOLDOWN_MS)
            : Date.now() + ROUTE_REFRESH_COOLDOWN_MS;
        setCooldownUntilMs(nextAllowed);
        setRateLimitNotice(null);
        return res;
      } catch (err) {
        const apiErr = normalizeApiError(err);
        if (apiErr.status === 429) {
          const waitSec = Math.max(1, apiErr.retryAfter ?? 30);
          setCooldownUntilMs(Date.now() + waitSec * 1000);
          setRateLimitNotice(apiErr.message);
        }
        throw err;
      }
    },
    enabled: active,
    staleTime: ROUTE_REFRESH_COOLDOWN_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (failureCount, err) => {
      const apiErr = normalizeApiError(err);
      if (
        apiErr.status === 400 ||
        apiErr.status === 403 ||
        apiErr.status === 404 ||
        apiErr.status === 409 ||
        apiErr.status === 429
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  useEffect(() => {
    if (!active || cooldownUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= cooldownUntilMs) {
        setRateLimitNotice(null);
        clearInterval(id);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [active, cooldownUntilMs]);

  const cooldownSecondsLeft =
    cooldownUntilMs > nowMs ? Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000)) : 0;

  const refreshRoute = useCallback(async () => {
    if (!active || inFlightManualRef.current) return;
    if (cooldownUntilMs > Date.now() && query.data) {
      return;
    }
    inFlightManualRef.current = true;
    try {
      await query.refetch();
    } finally {
      inFlightManualRef.current = false;
    }
  }, [active, cooldownUntilMs, query]);

  return {
    route: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    errorMessage: query.error ? normalizeApiError(query.error).message : null,
    cooldownSecondsLeft,
    rateLimitNotice,
    refreshRoute,
  };
}
