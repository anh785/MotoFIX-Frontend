import axios, { AxiosError } from 'axios';
import { toast } from 'sonner';
import type { BackendErrorResponse } from '@/types/auth';

export interface ApiErrorInit {
  status: number;
  message: string;
  bookingId?: string;
  bookingStatus?: string;
  retryAfter?: number;
  isNetworkError?: boolean;
  isTimeout?: boolean;
  isCanceled?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly bookingId?: string;
  readonly bookingStatus?: string;
  readonly retryAfter?: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly isCanceled: boolean;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.bookingId = init.bookingId;
    this.bookingStatus = init.bookingStatus;
    this.retryAfter = init.retryAfter;
    this.isNetworkError = Boolean(init.isNetworkError);
    this.isTimeout = Boolean(init.isTimeout);
    this.isCanceled = Boolean(init.isCanceled);
  }
}

const KNOWN_SAFE_401_MESSAGES: Record<string, string> = {
  'Invalid email or password': 'Email hoặc mật khẩu không chính xác.',
  'Account is locked': 'Tài khoản của bạn đang bị khóa. Vui lòng liên hệ hỗ trợ.',
  'Invalid or expired refresh token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Invalid login session': 'Phiên đăng nhập không hợp lệ hoặc đã kết thúc.',
};

function sanitizeBackendMessage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Guard against leaking stack traces, SQL exceptions, or Java internals
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('internal server error:') ||
    lower.includes('sqlstate') ||
    lower.includes('jdbc') ||
    lower.includes('hibernate') ||
    lower.includes('exception') ||
    trimmed.length > 240
  ) {
    return undefined;
  }

  return trimmed;
}

function defaultMessageForStatus(status: number): string {
  switch (status) {
    case 400:
    case 422:
      return 'Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại.';
    case 401:
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 403:
      return 'Bạn không có quyền thực hiện thao tác này.';
    case 404:
      return 'Không tìm thấy dữ liệu yêu cầu.';
    case 409:
      return 'Thao tác xung đột với trạng thái hiện tại.';
    case 413:
      return 'Dung lượng tệp tải lên vượt quá giới hạn cho phép.';
    case 429:
      return 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.';
    default:
      if (status >= 500) {
        return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.';
      }
      return 'Đã có lỗi xảy ra khi xử lý yêu cầu.';
  }
}

export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (axios.isCancel(error)) {
    return new ApiError({
      status: 0,
      message: 'Yêu cầu đã được hủy.',
      isCanceled: true,
    });
  }

  if (error instanceof AxiosError) {
    if (error.code === 'ECONNABORTED' || error.message.toLowerCase().includes('timeout')) {
      return new ApiError({
        status: 0,
        message: 'Yêu cầu quá thời gian phản hồi. Vui lòng thử lại.',
        isTimeout: true,
      });
    }

    if (!error.response) {
      return new ApiError({
        status: 0,
        message: 'Mất kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng.',
        isNetworkError: true,
      });
    }

    const { status, data, headers } = error.response;
    const payload = (data && typeof data === 'object' ? data : {}) as BackendErrorResponse;
    const rawRetryAfter = headers?.['retry-after'];
    const retryAfter = rawRetryAfter ? Number(rawRetryAfter) : undefined;

    if (status >= 500) {
      return new ApiError({
        status,
        message: defaultMessageForStatus(status),
      });
    }

    const safeBackendMsg = sanitizeBackendMessage(payload.message);
    const mappedMsg =
      status === 401 && safeBackendMsg && KNOWN_SAFE_401_MESSAGES[safeBackendMsg]
        ? KNOWN_SAFE_401_MESSAGES[safeBackendMsg]
        : (safeBackendMsg ?? defaultMessageForStatus(status));

    return new ApiError({
      status,
      message: mappedMsg,
      bookingId: payload.bookingId,
      bookingStatus: payload.bookingStatus,
      retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
    });
  }

  if (error instanceof Error) {
    return new ApiError({
      status: 0,
      message: error.message || 'Đã có lỗi xảy ra.',
    });
  }

  return new ApiError({
    status: 0,
    message: 'Đã có lỗi xảy ra.',
  });
}

export function notifyApiError(error: unknown, fallbackMessage?: string): ApiError {
  const apiError = normalizeApiError(error);
  if (apiError.isCanceled) {
    return apiError;
  }

  const message = apiError.message || fallbackMessage || 'Đã có lỗi xảy ra.';
  const toastId = `api-err-${apiError.status}-${message}`;
  toast.error(message, { id: toastId });
  return apiError;
}
