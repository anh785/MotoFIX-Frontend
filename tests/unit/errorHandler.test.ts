import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, normalizeApiError, notifyApiError } from '@/api/errorHandler';

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

function makeAxiosError(status: number, data: unknown, headers?: Record<string, string>) {
  return new AxiosError(
    `Request failed with status ${status}`,
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    {
      status,
      statusText: 'Error',
      headers: headers ?? {},
      config: { headers: new AxiosHeaders() },
      data,
    },
  );
}

describe('errorHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes 400 and 422 backend messages', () => {
    const err400 = normalizeApiError(
      makeAxiosError(400, { message: 'email: Invalid email format' }),
    );
    expect(err400.status).toBe(400);
    expect(err400.message).toBe('email: Invalid email format');

    const err422 = normalizeApiError(makeAxiosError(422, {}));
    expect(err422.status).toBe(422);
    expect(err422.message).toContain('không hợp lệ');
  });

  it('normalizes 401, 403, 404, 409, 413, 429', () => {
    expect(
      normalizeApiError(makeAxiosError(401, { message: 'Invalid email or password' })).message,
    ).toBe('Email hoặc mật khẩu không chính xác.');
    expect(normalizeApiError(makeAxiosError(403, {})).message).toContain('không có quyền');
    expect(normalizeApiError(makeAxiosError(404, {})).message).toContain('Không tìm thấy');

    const conflict = normalizeApiError(
      makeAxiosError(409, {
        message: 'Không thể đăng xuất khi đang có đơn cứu hộ chưa hoàn tất',
        bookingId: 'b-1',
        bookingStatus: 'IN_PROGRESS',
      }),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.bookingId).toBe('b-1');
    expect(conflict.bookingStatus).toBe('IN_PROGRESS');

    expect(normalizeApiError(makeAxiosError(413, {})).message).toContain('Dung lượng');
    const rateLimit = normalizeApiError(makeAxiosError(429, {}, { 'retry-after': '30' }));
    expect(rateLimit.retryAfter).toBe(30);
    expect(rateLimit.message).toContain('quá nhiều lần');
  });

  it('masks internal 500 errors and never leaks stack/SQL messages', () => {
    const err500 = normalizeApiError(
      makeAxiosError(500, { message: 'Internal server error: JDBC Connection failed' }),
    );
    expect(err500.status).toBe(500);
    expect(err500.message).toBe('Hệ thống đang gặp sự cố. Vui lòng thử lại sau.');
  });

    it('classifies 502, 503, 504 as temporary server unavailability without Render hibernation messaging', () => {
      for (const status of [502, 503, 504]) {
        const err = normalizeApiError(makeAxiosError(status, 'Bad Gateway'));
        expect(err.status).toBe(status);
        expect(err.isNetworkError).toBe(false);
        expect(err.message).toBe('Máy chủ tạm thời không khả dụng. Vui lòng thử lại sau.');
        expect(err.message).not.toMatch(/render|ngủ đông/i);
      }

      const errWithSafeMsg = normalizeApiError(
        makeAxiosError(503, { message: 'Dịch vụ gọi thoại chưa được cấu hình' }),
      );
      expect(errWithSafeMsg.status).toBe(503);
      expect(errWithSafeMsg.message).toBe('Dịch vụ gọi thoại chưa được cấu hình');
    });

      it('detects network error vs timeout (and distinguishes offline timeout)', () => {
        const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
        const normalizedNetwork = normalizeApiError(networkErr);
        expect(normalizedNetwork.isNetworkError).toBe(true);
        expect(normalizedNetwork.isTimeout).toBe(false);
        expect(normalizedNetwork.message).toBe(
          'Mất kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng.',
        );

        const timeoutErr = new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED');
        const normalizedTimeout = normalizeApiError(timeoutErr);
        expect(normalizedTimeout.isTimeout).toBe(true);
        expect(normalizedTimeout.isNetworkError).toBe(false);
        expect(normalizedTimeout.message).toBe(
          'Yêu cầu quá thời gian chờ. Máy chủ không phản hồi kịp, vui lòng thử lại.',
        );
        expect(normalizedTimeout.message).not.toMatch(/render|ngủ đông/i);

        vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
        const offlineTimeout = normalizeApiError(new AxiosError('timeout', 'ETIMEDOUT'));
        expect(offlineTimeout.isNetworkError).toBe(true);
        expect(offlineTimeout.isTimeout).toBe(false);
        expect(offlineTimeout.message).toBe(
          'Mất kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng.',
        );
      });

        it('deduplicates error toasts via deterministic toast id', () => {
          const err = new ApiError({ status: 403, message: 'Không có quyền' });
          notifyApiError(err);
          expect(toast.error).toHaveBeenCalledWith('Không có quyền', {
            id: 'api-err-403-Không có quyền',
          });

          vi.clearAllMocks();
          notifyApiError(makeAxiosError(503, 'Service Unavailable'));
          expect(toast.error).toHaveBeenCalledTimes(1);
          expect(toast.error).toHaveBeenCalledWith(
            'Máy chủ tạm thời không khả dụng. Vui lòng thử lại sau.',
            {
              id: 'api-err-503-Máy chủ tạm thời không khả dụng. Vui lòng thử lại sau.',
            },
          );
        });
      });
