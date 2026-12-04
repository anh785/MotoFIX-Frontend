import { describe, expect, it } from 'vitest';
import {
  canCustomerCancelBooking,
  canProviderCancelBooking,
  canProviderCompleteBooking,
  canProviderRollbackQuote,
  canTrackProviderLocation,
  canViewBookingRoute,
  isNewerLocationSample,
} from '@/features/bookings/utils/bookingRules';
import {
  getBookingFlowStepIndex,
  isProviderSelectedStatus,
  type QuoteResponse,
} from '@/types/booking';

function makeQuote(overrides: Partial<QuoteResponse>): QuoteResponse {
  return {
    id: 'q-1',
    quoteId: 'q-1',
    bookingId: 'b-1',
    version: 1,
    basedOnQuoteId: null,
    diagnosisNote: 'Test diagnosis',
    totalAmount: 150_000,
    status: 'PENDING',
    createdAt: '2026-12-04T10:00:00',
    respondedAt: null,
    items: [],
    ...overrides,
  };
}

describe('bookingRules (Phase 06)', () => {
  it('normalizes both SELECTED_PROVIDER and PROVIDER_SELECTED across flow helpers', () => {
    expect(isProviderSelectedStatus('SELECTED_PROVIDER')).toBe(true);
    expect(isProviderSelectedStatus('PROVIDER_SELECTED')).toBe(true);
    expect(isProviderSelectedStatus('PROVIDER_EN_ROUTE')).toBe(false);

    expect(getBookingFlowStepIndex('SELECTED_PROVIDER')).toBe(1);
    expect(getBookingFlowStepIndex('PROVIDER_SELECTED')).toBe(1);
    expect(getBookingFlowStepIndex('PROVIDER_EN_ROUTE')).toBe(1);
    expect(getBookingFlowStepIndex('INSPECTING')).toBe(2);
    expect(getBookingFlowStepIndex('IN_PROGRESS')).toBe(3);
    expect(getBookingFlowStepIndex('WAITING_PAYMENT')).toBe(4);
    expect(getBookingFlowStepIndex('COMPLETED')).toBe(5);
  });

  it('enforces Backend cancel, rollback, and completion eligibility strictly', () => {
    const pendingQ = makeQuote({ id: 'q-p', version: 2, status: 'PENDING' });
    const acceptedQ = makeQuote({ id: 'q-a', version: 1, status: 'ACCEPTED' });

    // Customer IN_PROGRESS cancel allowed ONLY when a PENDING quote exists
    expect(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [acceptedQ])).toBe(false);
    expect(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [acceptedQ, pendingQ])).toBe(true);
    expect(canCustomerCancelBooking({ status: 'INSPECTING' }, [pendingQ])).toBe(true);
    expect(canCustomerCancelBooking({ status: 'WAITING_PAYMENT' }, [acceptedQ])).toBe(false);
    expect(canCustomerCancelBooking({ status: 'COMPLETED' }, [acceptedQ])).toBe(false);

    // Provider cancel forbidden in WAITING_PAYMENT / COMPLETED
    expect(canProviderCancelBooking({ status: 'IN_PROGRESS' })).toBe(true);
    expect(canProviderCancelBooking({ status: 'WAITING_PAYMENT' })).toBe(false);
    expect(canProviderCancelBooking({ status: 'COMPLETED' })).toBe(false);

    // Complete requires IN_PROGRESS, exactly 1 ACCEPTED, 0 PENDING
    expect(canProviderCompleteBooking({ status: 'INSPECTING' }, [acceptedQ])).toBe(false);
    expect(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [])).toBe(false);
    expect(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [acceptedQ, pendingQ])).toBe(
      false,
    );
    expect(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [acceptedQ])).toBe(true);

    // Rollback requires IN_PROGRESS + 1 PENDING + 1 ACCEPTED
    expect(canProviderRollbackQuote({ status: 'INSPECTING' }, [pendingQ])).toBe(false);
    expect(canProviderRollbackQuote({ status: 'IN_PROGRESS' }, [acceptedQ])).toBe(false);
    expect(canProviderRollbackQuote({ status: 'IN_PROGRESS' }, [acceptedQ, pendingQ])).toBe(true);
  });

  it('enforces role/status tracking + route access and rejects older out-of-order location samples', () => {
    expect(canTrackProviderLocation({ status: 'SELECTED_PROVIDER' })).toBe(false);
    expect(canTrackProviderLocation({ status: 'PROVIDER_EN_ROUTE' })).toBe(true);
    expect(canTrackProviderLocation({ status: 'INSPECTING' })).toBe(false);

    expect(canViewBookingRoute({ status: 'SELECTED_PROVIDER' }, 'PROVIDER')).toBe(true);
    expect(canViewBookingRoute({ status: 'PROVIDER_SELECTED' }, 'PROVIDER')).toBe(true);
    expect(canViewBookingRoute({ status: 'SELECTED_PROVIDER' }, 'CUSTOMER')).toBe(false);
    expect(canViewBookingRoute({ status: 'PROVIDER_EN_ROUTE' }, 'CUSTOMER')).toBe(true);
    expect(canViewBookingRoute({ status: 'INSPECTING' }, 'CUSTOMER')).toBe(false);

    const current = {
      bookingId: 'b-1',
      providerId: 'p-1',
      latitude: 10.77,
      longitude: 106.69,
      accuracyM: 20,
      heading: null,
      speedMps: null,
      recordedAt: '2026-12-04T10:05:00',
      updatedAt: '2026-12-04T10:05:01',
      stale: false,
      message: null,
    };

    const older = {
      ...current,
      latitude: 10.76,
      recordedAt: '2026-12-04T10:04:30',
      updatedAt: '2026-12-04T10:05:05',
    };

    const newer = {
      ...current,
      latitude: 10.775,
      recordedAt: '2026-12-04T10:05:30',
      updatedAt: '2026-12-04T10:05:31',
    };

    expect(isNewerLocationSample(older, current)).toBe(false);
    expect(isNewerLocationSample(newer, current)).toBe(true);
  });
});
