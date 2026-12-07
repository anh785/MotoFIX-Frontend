import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAnalyticsService,
  GA_SCRIPT_SELECTOR,
  isAnalyticsEligible,
  isBlockedHostname,
  isValidMeasurementId,
  sanitizeAnalyticsPath,
  sanitizeEndpointPath,
  sanitizeEventParams,
  type AnalyticsEnvConfig,
} from '@/services/analytics';

function createProdConfig(overrides: Partial<AnalyticsEnvConfig> = {}): AnalyticsEnvConfig {
  return {
    measurementId: 'G-TEST123456',
    mode: 'production',
    isProd: true,
    enableInDev: false,
    debugMode: false,
    allowedHosts: [],
    hostname: 'motofix.vn',
    ...overrides,
  };
}

describe('analytics helpers', () => {
  it('validates GA4 Measurement IDs', () => {
    expect(isValidMeasurementId('G-1234567890')).toBe(true);
    expect(isValidMeasurementId('G-ABC123DEF')).toBe(true);
    expect(isValidMeasurementId('')).toBe(false);
    expect(isValidMeasurementId('UA-123456-1')).toBe(false);
    expect(isValidMeasurementId('G-12')).toBe(false);
  });

  it('blocks localhost, private IPs, staging, and git preview hosts by default', () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('127.0.0.1')).toBe(true);
    expect(isBlockedHostname('::1')).toBe(true);
    expect(isBlockedHostname('192.168.1.50')).toBe(true);
    expect(isBlockedHostname('motofix.local')).toBe(true);
    expect(isBlockedHostname('staging.motofix.vn')).toBe(true);
    expect(isBlockedHostname('app-staging.vercel.app')).toBe(true);
    expect(isBlockedHostname('motofix-git-feat-abc.vercel.app')).toBe(true);
    expect(isBlockedHostname('preview.motofix.vn')).toBe(true);

    expect(isBlockedHostname('motofix.vn')).toBe(false);
    expect(isBlockedHostname('motofix-one.vercel.app')).toBe(false);
    expect(isBlockedHostname('app.motofix.vn', ['app.motofix.vn'])).toBe(false);
    expect(isBlockedHostname('other.motofix.vn', ['app.motofix.vn'])).toBe(true);
  });

  it('blocks test mode and non-production modes unless explicitly enabled', () => {
    expect(isAnalyticsEligible(createProdConfig({ mode: 'test' }))).toBe(false);
    expect(
      isAnalyticsEligible(createProdConfig({ mode: 'development', isProd: false })),
    ).toBe(false);
    expect(
      isAnalyticsEligible(
        createProdConfig({ mode: 'development', isProd: false, enableInDev: true, hostname: 'localhost' }),
      ),
    ).toBe(true);
    expect(isAnalyticsEligible(createProdConfig({ measurementId: '' }))).toBe(false);
    expect(isAnalyticsEligible(createProdConfig())).toBe(true);
  });

  it('sanitizes SPA paths and strips sensitive query params', () => {
    expect(
      sanitizeAnalyticsPath(
        '/customer/bookings/550e8400-e29b-41d4-a716-446655440000',
        '?tab=history&token=secret&email=a@b.com&lat=10.7&page=2',
      ),
    ).toBe('/customer/bookings/:id?tab=history&page=2');

    expect(sanitizeAnalyticsPath('/provider/bookings/12345678', '?status=COMPLETED')).toBe(
      '/provider/bookings/:id?status=COMPLETED',
    );

    expect(sanitizeEndpointPath('https://api.motofix.vn/api/bookings/550e8400-e29b-41d4-a716-446655440000/quotes?token=abc')).toBe(
      '/api/bookings/:id/quotes',
    );
  });

  it('strips PII keys and sensitive values from event params', () => {
    const clean = sanitizeEventParams({
      user_role: 'CUSTOMER',
      rating: 5,
      has_comment: true,
      email: 'user@example.com',
      phone: '0901234567',
      latitude: 10.762622,
      longitude: 106.660172,
      address: '123 Le Loi',
      password: 'secret',
      token: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      comment: 'Tho sua nhanh',
      vehicleLicensePlate: '59A1-12345',
      sneaky_email_value: 'test@motofix.vn',
      sneaky_jwt: 'eyJhbGciOiJIUzI1NiJ9.abc.def',
      sneaky_gps: '10.762622, 106.660172',
      sneaky_phone: '0901234567',
    });

    expect(clean).toEqual({
      user_role: 'CUSTOMER',
      rating: 5,
      has_comment: true,
    });
  });
});

describe('createAnalyticsService', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    window.sessionStorage.clear();
    delete window.gtag;
    delete window.dataLayer;
    delete window['ga-disable-G-TEST123456'];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not inject gtag script or emit events until consent is granted', () => {
    const service = createAnalyticsService(() => createProdConfig());
    service.applyConsent('unset');
    service.trackPageView('/customer', '');
    service.trackLogin({ method: 'email', userRole: 'CUSTOMER' });

    expect(document.querySelector(GA_SCRIPT_SELECTOR)).toBeNull();
    expect(window.dataLayer).toBeUndefined();

    service.applyConsent('denied');
    service.trackSignUp({ method: 'email' });
    expect(document.querySelector(GA_SCRIPT_SELECTOR)).toBeNull();
    expect(window['ga-disable-G-TEST123456']).toBe(true);
  });

  it('injects gtag script once on consent grant and tracks deduplicated page_view', () => {
    const service = createAnalyticsService(() => createProdConfig());
    service.applyConsent('granted');

    const scripts = document.querySelectorAll(GA_SCRIPT_SELECTOR);
    expect(scripts).toHaveLength(1);
    expect((scripts[0] as HTMLScriptElement).src).toContain('id=G-TEST123456');

    const gtagSpy = vi.fn();
    window.gtag = gtagSpy;

    service.trackPageView('/customer/bookings', '?tab=history', { role: 'CUSTOMER' });
    service.trackPageView('/customer/bookings', '?tab=history', { role: 'CUSTOMER' });
    service.trackPageView('/customer/account', '', { role: 'CUSTOMER' });

    const pageViewCalls = gtagSpy.mock.calls.filter(
      (call) => call[0] === 'event' && call[1] === 'page_view',
    );
    expect(pageViewCalls).toHaveLength(2);
    expect(pageViewCalls[0][2]).toMatchObject({
      page_path: '/customer/bookings?tab=history',
      user_role: 'CUSTOMER',
    });
    expect(pageViewCalls[1][2]).toMatchObject({
      page_path: '/customer/account',
      user_role: 'CUSTOMER',
    });
  });

  it('deduplicates business events by entity id within the session', () => {
    const service = createAnalyticsService(() => createProdConfig());
    service.applyConsent('granted');
    const gtagSpy = vi.fn();
    window.gtag = gtagSpy;

    service.trackBookingCreated('booking-1', {
      hasMedia: true,
      mediaCount: 2,
      usedSavedVehicle: false,
    });
    service.trackBookingCreated('booking-1', {
      hasMedia: true,
      mediaCount: 2,
      usedSavedVehicle: false,
    });

    service.trackQuoteAccepted('booking-1', 'quote-1', {
      quoteVersion: 1,
      itemCount: 3,
      value: 250000,
    });
    service.trackQuoteAccepted('booking-1', 'quote-1', {
      quoteVersion: 1,
      itemCount: 3,
      value: 250000,
    });

    service.trackPaymentCompleted('booking-1', { paymentMethod: 'CASH', value: 250000 });
    service.trackPaymentCompleted('booking-1', { paymentMethod: 'CASH', value: 250000 });

    const eventNames = gtagSpy.mock.calls
      .filter((call) => call[0] === 'event')
      .map((call) => call[1]);

    expect(eventNames).toEqual(['booking_created', 'quote_accepted', 'payment_completed']);
  });

  it('throttles repeated app_error events to prevent spam', () => {
    const service = createAnalyticsService(() => createProdConfig());
    service.applyConsent('granted');
    const gtagSpy = vi.fn();
    window.gtag = gtagSpy;

    service.trackAppError({
      errorSource: 'api',
      errorCode: 'HTTP_500',
      httpStatus: 500,
      httpMethod: 'GET',
      endpointPath: '/api/bookings/550e8400-e29b-41d4-a716-446655440000',
    });
    service.trackAppError({
      errorSource: 'api',
      errorCode: 'HTTP_500',
      httpStatus: 500,
      httpMethod: 'GET',
      endpointPath: '/api/bookings/550e8400-e29b-41d4-a716-446655440000',
    });
    service.trackAppError({
      errorSource: 'websocket',
      errorCode: 'STOMP_ERROR',
    });

    const errorCalls = gtagSpy.mock.calls.filter(
      (call) => call[0] === 'event' && call[1] === 'app_error',
    );
    expect(errorCalls).toHaveLength(2);
    expect(errorCalls[0][2]).toMatchObject({
      error_source: 'api',
      error_code: 'HTTP_500',
      endpoint_path: '/api/bookings/:id',
    });
    expect(errorCalls[1][2]).toMatchObject({
      error_source: 'websocket',
      error_code: 'STOMP_ERROR',
    });
  });

  it('stops sending events immediately after consent is revoked', () => {
    const service = createAnalyticsService(() => createProdConfig());
    service.applyConsent('granted');
    const gtagSpy = vi.fn();
    window.gtag = gtagSpy;

    service.applyConsent('denied');
    service.trackReviewSubmitted('booking-2', { rating: 5, hasComment: true });

    const reviewCalls = gtagSpy.mock.calls.filter(
      (call) => call[0] === 'event' && call[1] === 'review_submitted',
    );
    expect(reviewCalls).toHaveLength(0);
    expect(window['ga-disable-G-TEST123456']).toBe(true);
  });
});
