import type { AnalyticsConsentStatus } from '@/stores/analyticsConsentStore';

export const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{6,20}$/i;
export const GA_SCRIPT_SELECTOR = 'script[data-motofix-ga="gtag"]';
const DEDUPE_STORAGE_KEY = 'motofix_ga_dedupe_v1';
const MAX_DEDUPE_ENTRIES = 200;
const ERROR_COOLDOWN_MS = 30_000;
const MAX_ERRORS_PER_SESSION = 20;

const SAFE_QUERY_PARAMS = new Set(['tab', 'status', 'filter', 'page', 'period', 'range']);
const SAFE_FLAG_KEYS = new Set(['has_comment']);
const PII_KEY_PATTERN =
  /(email|phone|tel|mobile|pass|secret|token|jwt|auth|cookie|lat|lng|lon|coord|gps|address|street|plate|license|fullname|full_name|username|user_name|comment|message|note|description|reason|payload|body|avatar)/i;
const STAGING_HOST_PATTERN = /(^|[.-])(staging|stage|uat|qa|dev|test|preview)([.-]|$)/i;
const PRIVATE_IPV4_PATTERN = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const LONG_HEX_PATTERN = /[a-f0-9]{16,}/gi;
const LONG_NUM_ID_PATTERN = /\b\d{4,}\b/g;

type GtagCommand = 'js' | 'config' | 'event' | 'consent' | 'set';
type GtagFunction = (command: GtagCommand, ...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: GtagFunction;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

export interface AnalyticsEnvConfig {
  measurementId: string;
  mode: string;
  isProd: boolean;
  enableInDev: boolean;
  debugMode: boolean;
  allowedHosts: string[];
  hostname: string;
}

export interface AnalyticsService {
  isEligibleEnvironment: () => boolean;
  isEnabled: () => boolean;
  applyConsent: (consent: AnalyticsConsentStatus) => void;
  trackPageView: (
    pathname: string,
    search?: string,
    options?: { role?: string; title?: string; force?: boolean },
  ) => void;
  trackSignUp: (params?: { method?: string }) => void;
  trackLogin: (params: { method?: string; userRole?: string }) => void;
  trackSearch: (
    params: {
      searchType: 'location' | 'provider_expand';
      resultsCount?: number;
      hasResults?: boolean;
      searchRound?: number;
      radiusKm?: number;
    },
    dedupeKey?: string,
  ) => void;
  trackBookingCreated: (
    bookingId: string,
    params: { hasMedia: boolean; mediaCount: number; usedSavedVehicle: boolean },
  ) => void;
  trackProviderSelected: (
    bookingId: string,
    offerId: string,
    params: { searchRound: number; acceptedOffersCount: number },
  ) => void;
  trackQuoteAccepted: (
    bookingId: string,
    quoteId: string,
    params: { quoteVersion: number; itemCount: number; value?: number },
  ) => void;
  trackBookingCompleted: (
    bookingId: string,
    params: { itemCount?: number; value?: number },
  ) => void;
  trackPaymentCompleted: (
    bookingId: string,
    params: { paymentMethod: string; value?: number },
  ) => void;
  trackReviewSubmitted: (
    bookingId: string,
    params: { rating: number; hasComment: boolean },
  ) => void;
  trackAppError: (params: {
    errorSource: 'react' | 'api' | 'websocket';
    errorCode: string;
    httpStatus?: number;
    httpMethod?: string;
    endpointPath?: string;
    fatal?: boolean;
  }) => void;
  resetForTests: () => void;
}

export function isValidMeasurementId(id?: string): boolean {
  if (!id) return false;
  return GA_MEASUREMENT_ID_PATTERN.test(id.trim());
}

export function parseAllowedHosts(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

export function isBlockedHostname(hostname: string, allowedHosts: string[] = []): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;

  if (allowedHosts.length > 0) {
    return !allowedHosts.includes(normalized);
  }

  if (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '0.0.0.0' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.localhost') ||
    PRIVATE_IPV4_PATTERN.test(normalized)
  ) {
    return true;
  }

  if (STAGING_HOST_PATTERN.test(normalized) || /-git-/i.test(normalized)) {
    return true;
  }

  return false;
}

export function isAnalyticsEligible(config: AnalyticsEnvConfig): boolean {
  if (!isValidMeasurementId(config.measurementId)) {
    return false;
  }

  if (config.mode === 'test') {
    return false;
  }

  if (!config.isProd && !config.enableInDev) {
    return false;
  }

  if (!config.enableInDev && isBlockedHostname(config.hostname, config.allowedHosts)) {
    return false;
  }

  return true;
}

export function containsSensitiveText(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes('@')) return true;
  if (/eyJ[A-Za-z0-9_-]+\./.test(trimmed)) return true;
  if (/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/.test(trimmed)) return true;
  if (/\b\d{9,12}\b/.test(trimmed)) return true;
  return false;
}

function isSafeParamValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 40) return false;
  return !containsSensitiveText(trimmed);
}

export function sanitizeAnalyticsPath(pathname: string, search = ''): string {
  const rawPath = (pathname || '/').split('?')[0].split('#')[0];
  const redactedPath = rawPath
    .replace(UUID_PATTERN, ':id')
    .replace(LONG_HEX_PATTERN, ':id')
    .replace(LONG_NUM_ID_PATTERN, ':id')
    .replace(/\/{2,}/g, '/');

  const normalizedPath = redactedPath.startsWith('/') ? redactedPath : `/${redactedPath}`;

  if (!search) {
    return normalizedPath;
  }

  const rawQuery = search.startsWith('?') ? search.slice(1) : search;
  if (!rawQuery) {
    return normalizedPath;
  }

  const inputParams = new URLSearchParams(rawQuery);
  const safeParams = new URLSearchParams();

  for (const [key, val] of inputParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (!SAFE_QUERY_PARAMS.has(lowerKey)) continue;
    if (!isSafeParamValue(val)) continue;
    safeParams.set(lowerKey, val.trim());
  }

  const queryString = safeParams.toString();
  return queryString ? `${normalizedPath}?${queryString}` : normalizedPath;
}

export function sanitizeEndpointPath(rawUrl?: string): string {
  if (!rawUrl) return '/unknown';
  let pathOnly = rawUrl.trim();

  if (/^https?:\/\//i.test(pathOnly)) {
    try {
      pathOnly = new URL(pathOnly).pathname;
    } catch {
      return '/unknown';
    }
  }

  pathOnly = pathOnly.split('?')[0].split('#')[0];
  return sanitizeAnalyticsPath(pathOnly);
}

export function sanitizeEventParams(
  params?: Record<string, unknown>,
): Record<string, string | number | boolean> {
  if (!params) return {};
  const result: Record<string, string | number | boolean> = {};

  for (const [key, value] of Object.entries(params)) {
    if (!SAFE_FLAG_KEYS.has(key) && PII_KEY_PATTERN.test(key)) continue;
    if (value === undefined || value === null) continue;

    if (typeof value === 'boolean') {
      result[key] = value;
      continue;
    }

    if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        result[key] = value;
      }
      continue;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed || containsSensitiveText(trimmed)) continue;
      result[key] = trimmed.slice(0, 100);
    }
  }

  return result;
}

function readRuntimeEnvConfig(): AnalyticsEnvConfig {
  const measurementId = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
  const mode = import.meta.env.MODE || 'production';
  const isProd = Boolean(import.meta.env.PROD);
  const enableInDev = import.meta.env.VITE_GA_ENABLE_IN_DEV === 'true';
  const debugMode = import.meta.env.VITE_GA_DEBUG === 'true';
  const allowedHosts = parseAllowedHosts(import.meta.env.VITE_GA_ALLOWED_HOSTS);
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  return {
    measurementId,
    mode,
    isProd,
    enableInDev,
    debugMode,
    allowedHosts,
    hostname,
  };
}

function readDedupeKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.sessionStorage.getItem(DEDUPE_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function persistDedupeKeys(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(keys).slice(-MAX_DEDUPE_ENTRIES);
    window.sessionStorage.setItem(DEDUPE_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota / security errors
  }
}

export function createAnalyticsService(
  getConfig: () => AnalyticsEnvConfig = readRuntimeEnvConfig,
): AnalyticsService {
  let consentStatus: AnalyticsConsentStatus = 'unset';
  let lastAppliedConsent: AnalyticsConsentStatus | null = null;
  let scriptInitialized = false;
  let consentDefaultsSet = false;
  let lastTrackedPagePath: string | null = null;
  let sentEventKeys = readDedupeKeys();
  const errorCooldownMap = new Map<string, number>();
  let sessionErrorCount = 0;

  const isEligibleEnvironment = (): boolean => {
    try {
      return isAnalyticsEligible(getConfig());
    } catch {
      return false;
    }
  };

  const isEnabled = (): boolean => {
    return isEligibleEnvironment() && consentStatus === 'granted';
  };

  const ensureGtagStub = (): void => {
    if (typeof window === 'undefined') return;
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
        window.gtag = function gtag() {
          // Google gtag.js strictly requires the native Arguments object, not an Array.
          // eslint-disable-next-line prefer-rest-params
          window.dataLayer?.push(arguments);
        } as GtagFunction;
      }
    };

    const injectGtagScript = (measurementId: string): void => {
      if (typeof document === 'undefined') return;
      if (document.querySelector(GA_SCRIPT_SELECTOR)) return;

      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      script.setAttribute('data-motofix-ga', 'gtag');
      document.head.appendChild(script);
    };

    const initializeGtagIfNeeded = (): void => {
      if (typeof window === 'undefined') return;
      const config = getConfig();
      if (!isAnalyticsEligible(config)) return;

      const { measurementId, debugMode } = config;
      window[`ga-disable-${measurementId}`] = false;
      ensureGtagStub();

      if (!consentDefaultsSet) {
        window.gtag?.('consent', 'default', {
          analytics_storage: 'denied',
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
        });
        consentDefaultsSet = true;
      }

      if (lastAppliedConsent !== 'granted') {
        window.gtag?.('consent', 'update', {
          analytics_storage: 'granted',
        });
        lastAppliedConsent = 'granted';
      }

      if (!scriptInitialized) {
        window.gtag?.('js', new Date());
        window.gtag?.('config', measurementId, {
          send_page_view: false,
          anonymize_ip: true,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          ...(debugMode ? { debug_mode: true } : {}),
        });
        injectGtagScript(measurementId);
        scriptInitialized = true;
      }
    };

    const disableGtag = (): void => {
      if (typeof window === 'undefined') return;
      const config = getConfig();
      if (isValidMeasurementId(config.measurementId)) {
        window[`ga-disable-${config.measurementId}`] = true;
      }
        if (typeof window.gtag === 'function' && lastAppliedConsent !== 'denied') {
          window.gtag('consent', 'update', {
            analytics_storage: 'denied',
          });
        }
        lastAppliedConsent = 'denied';
        lastTrackedPagePath = null;
      };

      const applyConsent = (consent: AnalyticsConsentStatus): void => {
        try {
          consentStatus = consent;
          if (!isEligibleEnvironment()) return;

          if (consent === 'granted') {
            initializeGtagIfNeeded();
          } else if (consent === 'denied') {
            disableGtag();
          }
        } catch {
          // Never break app flow
        }
      };

      const recordDedupeKey = (dedupeKey?: string): boolean => {
        if (!dedupeKey) return true;
        if (sentEventKeys.has(dedupeKey)) return false;

        sentEventKeys.add(dedupeKey);
        if (sentEventKeys.size > MAX_DEDUPE_ENTRIES) {
          const oldest = sentEventKeys.values().next().value;
          if (oldest) {
            sentEventKeys.delete(oldest);
          }
        }
        persistDedupeKeys(sentEventKeys);
        return true;
      };

      const emitEvent = (
        eventName: string,
        params?: Record<string, unknown>,
        dedupeKey?: string,
      ): void => {
        try {
          if (!isEnabled()) return;
          if (!recordDedupeKey(dedupeKey)) return;

          initializeGtagIfNeeded();
          const safeParams = sanitizeEventParams(params);
          window.gtag?.('event', eventName, safeParams);
        } catch {
          // Never throw from analytics
        }
      };

      const trackPageView: AnalyticsService['trackPageView'] = (pathname, search = '', options) => {
        try {
          if (!isEnabled()) return;
          const sanitizedPath = sanitizeAnalyticsPath(pathname, search);
          if (!options?.force && lastTrackedPagePath === sanitizedPath) {
            return;
          }
          lastTrackedPagePath = sanitizedPath;

          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          emitEvent('page_view', {
            page_path: sanitizedPath,
            page_location: origin ? `${origin}${sanitizedPath}` : sanitizedPath,
            page_title: options?.title || (typeof document !== 'undefined' ? document.title : 'MotoFix'),
            user_role: options?.role || 'GUEST',
          });
        } catch {
          // Ignore
        }
      };

      const trackSignUp: AnalyticsService['trackSignUp'] = (params) => {
        emitEvent('sign_up', {
          method: params?.method || 'email',
        });
      };

      const trackLogin: AnalyticsService['trackLogin'] = (params) => {
        emitEvent('login', {
          method: params.method || 'email',
          user_role: params.userRole || 'CUSTOMER',
        });
      };

      const trackSearch: AnalyticsService['trackSearch'] = (params, dedupeKey) => {
        emitEvent(
          'search',
          {
            search_type: params.searchType,
            results_count: params.resultsCount,
            has_results: params.hasResults,
            search_round: params.searchRound,
            radius_km: params.radiusKm,
          },
          dedupeKey,
        );
      };

      const trackBookingCreated: AnalyticsService['trackBookingCreated'] = (bookingId, params) => {
        emitEvent(
          'booking_created',
          {
            has_media: params.hasMedia,
            media_count: params.mediaCount,
            used_saved_vehicle: params.usedSavedVehicle,
          },
          `booking_created:${bookingId}`,
        );
      };

      const trackProviderSelected: AnalyticsService['trackProviderSelected'] = (
        bookingId,
        offerId,
        params,
      ) => {
        emitEvent(
          'provider_selected',
          {
            search_round: params.searchRound,
            accepted_offers_count: params.acceptedOffersCount,
          },
          `provider_selected:${bookingId}:${offerId}`,
        );
      };

      const trackQuoteAccepted: AnalyticsService['trackQuoteAccepted'] = (
        bookingId,
        quoteId,
        params,
      ) => {
        emitEvent(
          'quote_accepted',
          {
            quote_version: params.quoteVersion,
            item_count: params.itemCount,
            currency: 'VND',
            ...(typeof params.value === 'number' && Number.isFinite(params.value)
              ? { value: params.value }
              : {}),
          },
          `quote_accepted:${bookingId}:${quoteId}`,
        );
      };

      const trackBookingCompleted: AnalyticsService['trackBookingCompleted'] = (bookingId, params) => {
        emitEvent(
          'booking_completed',
          {
            item_count: params.itemCount,
            currency: 'VND',
            ...(typeof params.value === 'number' && Number.isFinite(params.value)
              ? { value: params.value }
              : {}),
          },
          `booking_completed:${bookingId}`,
        );
      };

      const trackPaymentCompleted: AnalyticsService['trackPaymentCompleted'] = (bookingId, params) => {
        emitEvent(
          'payment_completed',
          {
            payment_method: params.paymentMethod,
            currency: 'VND',
            ...(typeof params.value === 'number' && Number.isFinite(params.value)
              ? { value: params.value }
              : {}),
          },
          `payment_completed:${bookingId}`,
        );
      };

      const trackReviewSubmitted: AnalyticsService['trackReviewSubmitted'] = (bookingId, params) => {
        emitEvent(
          'review_submitted',
          {
            rating: params.rating,
            has_comment: params.hasComment,
          },
          `review_submitted:${bookingId}`,
        );
      };

      const trackAppError: AnalyticsService['trackAppError'] = (params) => {
        try {
          if (!isEnabled()) return;
          if (sessionErrorCount >= MAX_ERRORS_PER_SESSION) return;

          const sanitizedEndpoint = params.endpointPath
            ? sanitizeEndpointPath(params.endpointPath)
            : undefined;
          const currentPath =
            typeof window !== 'undefined'
              ? sanitizeAnalyticsPath(window.location.pathname, '')
              : '/';
          const signature = `${params.errorSource}:${params.errorCode}:${sanitizedEndpoint || currentPath}`;

          const now = Date.now();
          const lastSentAt = errorCooldownMap.get(signature);
          if (lastSentAt !== undefined && now - lastSentAt < ERROR_COOLDOWN_MS) {
            return;
          }

          errorCooldownMap.set(signature, now);
          sessionErrorCount += 1;

          emitEvent('app_error', {
            error_source: params.errorSource,
            error_code: params.errorCode,
            http_status: params.httpStatus,
            http_method: params.httpMethod,
            endpoint_path: sanitizedEndpoint,
            page_path: currentPath,
            fatal: Boolean(params.fatal),
          });
        } catch {
          // Ignore
        }
      };

      const resetForTests = (): void => {
        consentStatus = 'unset';
        lastAppliedConsent = null;
        scriptInitialized = false;
        consentDefaultsSet = false;
        lastTrackedPagePath = null;
        sentEventKeys = new Set();
        errorCooldownMap.clear();
        sessionErrorCount = 0;
      };

      return {
        isEligibleEnvironment,
        isEnabled,
        applyConsent,
        trackPageView,
        trackSignUp,
        trackLogin,
        trackSearch,
        trackBookingCreated,
        trackProviderSelected,
        trackQuoteAccepted,
        trackBookingCompleted,
        trackPaymentCompleted,
        trackReviewSubmitted,
        trackAppError,
        resetForTests,
      };
    }

    export const analytics = createAnalyticsService();
