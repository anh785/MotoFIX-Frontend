import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('masks internal 5xx errors and never leaks stack/SQL messages', () => {
    const err500 = normalizeApiError(
      makeAxiosError(500, { message: 'Internal server error: JDBC Connection failed' }),
    );
    expect(err500.status).toBe(500);
    expect(err500.message).toBe('Hệ thống đang gặp sự cố. Vui lòng thử lại sau.');
  });

  it('detects network error and timeout', () => {
    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    expect(normalizeApiError(networkErr).isNetworkError).toBe(true);

    const timeoutErr = new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED');
    expect(normalizeApiError(timeoutErr).isTimeout).toBe(true);
  });

  it('deduplicates error toasts via deterministic toast id', () => {
    const err = new ApiError({ status: 403, message: 'Không có quyền' });
    notifyApiError(err);
    expect(toast.error).toHaveBeenCalledWith('Không có quyền', {
      id: 'api-err-403-Không có quyền',
    });
  });
});
