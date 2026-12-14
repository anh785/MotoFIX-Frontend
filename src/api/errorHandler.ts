import axios, { AxiosError } from 'axios';
import { toast } from 'sonner';
import type { BackendErrorResponse } from '@/types/auth';

export const SERVER_WAKING_UP_MESSAGE =
  'Máy chủ Render đang ngủ đông. Vui lòng đợi 2–3 phút để hệ thống khởi động rồi thử lại.';
export const SERVER_WAKING_UP_TOAST_ID = 'api-err-render-waking-up';
const SERVER_WAKING_UP_TOAST_COOLDOWN_MS = 8_000;

let lastServerWakingUpNotifiedAt = 0;

export function resetErrorNotificationState(): void {
  lastServerWakingUpNotifiedAt = 0;
}

function isRenderWakingUpStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export interface ApiErrorInit {
  status: number;
  message: string;
  bookingId?: string;
  bookingStatus?: string;
  retryAfter?: number;
  isNetworkError?: boolean;
  isTimeout?: boolean;
  isCanceled?: boolean;
  isServerWakingUp?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly bookingId?: string;
  readonly bookingStatus?: string;
  readonly retryAfter?: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly isCanceled: boolean;
  readonly isServerWakingUp: boolean;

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
    this.isServerWakingUp = Boolean(init.isServerWakingUp);
  }
}

const KNOWN_SAFE_MESSAGES: Record<string, string> = {
  'Invalid email or password': 'Email hoặc mật khẩu không chính xác.',
  'Account is locked': 'Tài khoản của bạn đang bị khóa. Vui lòng liên hệ hỗ trợ.',
  'Invalid or expired refresh token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Invalid login session': 'Phiên đăng nhập không hợp lệ hoặc đã kết thúc.',
  'User is not authenticated': 'Vui lòng đăng nhập để tiếp tục.',
  'Email already exists': 'Email này đã được đăng ký. Vui lòng sử dụng email khác.',
  'Phone already exists': 'Số điện thoại này đã được đăng ký.',
  'Email does not exist': 'Không tìm thấy tài khoản với email này.',
  'Invalid or expired password reset token': 'Mã đặt lại mật khẩu không đúng hoặc đã hết hiệu lực.',
  'Password reset token has expired': 'Mã đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu mã mới.',
  'New password and confirmation password do not match': 'Mật khẩu xác nhận không khớp.',
  'New password must not be the same as the current password':
    'Mật khẩu mới không được trùng với mật khẩu hiện tại.',
  'Current password is incorrect': 'Mật khẩu hiện tại không chính xác.',
  'Target role must be either CUSTOMER or PROVIDER':
    'Chỉ hỗ trợ chuyển đổi giữa vai trò Khách hàng và Thợ sửa xe.',
  'Full name cannot be empty': 'Họ và tên không được để trống.',
  'Phone number cannot be empty': 'Số điện thoại không được để trống.',
  'You do not own this vehicle': 'Bạn không có quyền thao tác trên phương tiện này.',
  'Vehicle not found': 'Không tìm thấy phương tiện yêu cầu.',
  'Brand cannot be empty': 'Hãng xe không được để trống.',
  'Model cannot be empty': 'Dòng xe không được để trống.',
  'Unsupported image type': 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn JPG, PNG hoặc WebP.',
  'Only image or video files are allowed': 'Tệp tải lên không hợp lệ.',
  'File is empty': 'Tệp tải lên đang trống.',
  'File is too large (max 5 MB)': 'Dung lượng ảnh vượt quá giới hạn tối đa 5 MB.',
  'Profile already existed': 'Bạn đã đăng ký hồ sơ thợ sửa xe trước đó.',
  'Offer has already been responded to or has expired':
    'Yêu cầu này đã được phản hồi trước đó hoặc đã hết hạn.',
  'Offer has expired': 'Yêu cầu cứu hộ đã hết hiệu lực.',
  'Booking is no longer accepting offers': 'Đơn cứu hộ này không còn tiếp nhận phản hồi mới.',
  'User not yet a provider': 'Tài khoản của bạn chưa có hồ sơ thợ sửa xe.',
  'Booking is no longer in SEARCHING status or a provider has already been selected':
    'Đơn cứu hộ không còn ở trạng thái tìm thợ hoặc đã có thợ được chọn.',
  'Only ACCEPTED offers can be selected': 'Đề xuất này không còn ở trạng thái đồng ý để lựa chọn.',
  'You do not have permission to select an offer for this booking':
    'Bạn không có quyền chọn thợ cho đơn cứu hộ này.',
  'You are not the assigned provider for this booking':
    'Bạn không phải là thợ được phân công cho đơn cứu hộ này.',
  'You are not the customer of this booking': 'Bạn không phải là khách hàng của đơn cứu hộ này.',
  'You do not have permission to view this booking': 'Bạn không có quyền xem đơn cứu hộ này.',
  'You do not have permission to view quotes for this booking':
    'Bạn không có quyền xem báo giá của đơn cứu hộ này.',
  'You do not have permission to view provider location for this booking':
    'Bạn không có quyền theo dõi vị trí thợ cho đơn cứu hộ này.',
  'You do not have permission to view route for this booking':
    'Bạn không có quyền xem tuyến đường của đơn cứu hộ này.',
  'You do not have permission to cancel this booking': 'Bạn không có quyền hủy đơn cứu hộ này.',
  'Booking is already cancelled': 'Đơn cứu hộ này đã được hủy trước đó.',
  'Customer cannot cancel booking during IN_PROGRESS unless there is a pending quote under negotiation':
    'Bạn chỉ có thể hủy đơn đang sửa chữa khi có báo giá phát sinh đang chờ duyệt.',
  'Initial quote (version 1) already exists for this booking':
    'Đơn này đã có báo giá chẩn đoán ban đầu.',
  'Booking must have exactly one active ACCEPTED quote to complete repair':
    'Cần có đúng một báo giá đã được khách hàng chấp nhận để hoàn thành sửa chữa.',
  'Cannot complete repair while there is a PENDING quote awaiting approval':
    'Không thể hoàn thành sửa chữa khi vẫn còn báo giá đang chờ khách duyệt.',
  'No PENDING quote found to rollback for booking':
    'Không có báo giá phát sinh đang chờ để hủy bỏ.',
  'Booking not found': 'Không tìm thấy đơn cứu hộ.',
  'Quote not found': 'Không tìm thấy báo giá.',
  'Payment method is required': 'Vui lòng chọn phương thức thanh toán.',
  'This booking has already been reviewed': 'Bạn đã đánh giá đơn cứu hộ này trước đó.',
  'Booking has no assigned provider to review': 'Đơn này chưa có thợ được phân công để đánh giá.',
  'Điểm đánh giá (rating) phải từ 1 đến 5': 'Điểm đánh giá phải là số nguyên từ 1 đến 5 sao.',
  'Điểm đánh giá rating không được để trống': 'Vui lòng chọn số sao đánh giá.',
  'Rating tối thiểu là 1': 'Điểm đánh giá tối thiểu là 1 sao.',
  'Rating tối đa là 5': 'Điểm đánh giá tối đa là 5 sao.',
  'Thời hạn đánh giá cho đơn cứu hộ đã kết thúc (tối đa 168 giờ sau khi hoàn tất thanh toán)':
    'Thời hạn đánh giá cho đơn cứu hộ đã kết thúc (tối đa 168 giờ sau khi hoàn tất thanh toán).',
  'Lịch sử đơn chỉ bao gồm các đơn đã kết thúc (COMPLETED hoặc CANCELLED)':
    'Lịch sử đơn chỉ hỗ trợ lọc các đơn đã hoàn thành hoặc đã hủy.',
  'Vui lòng đăng nhập để gửi tin nhắn': 'Vui lòng đăng nhập để gửi tin nhắn.',
  'Vui lòng đăng nhập để xem lịch sử trò chuyện': 'Vui lòng đăng nhập để xem lịch sử trò chuyện.',
  'Bạn không có quyền tham gia trò chuyện trong đơn này':
    'Bạn không có quyền tham gia trò chuyện trong đơn này.',
  'Bạn không có quyền xem lịch sử trò chuyện của đơn này':
    'Bạn không có quyền xem lịch sử trò chuyện của đơn này.',
  'Chưa thể trò chuyện khi đơn đang ở trạng thái tìm thợ. Khách hàng cần chọn thợ trước.':
    'Chưa thể trò chuyện khi đơn đang ở trạng thái tìm thợ. Khách hàng cần chọn thợ trước.',
  'Cuộc trò chuyện chưa được mở khi đơn đang ở trạng thái tìm thợ':
    'Cuộc trò chuyện chưa được mở khi đơn đang ở trạng thái tìm thợ.',
  'Nội dung tin nhắn không được để trống': 'Nội dung tin nhắn không được để trống.',
  'Nội dung tin nhắn không được vượt quá 1000 ký tự':
    'Nội dung tin nhắn không được vượt quá 1.000 ký tự.',
  'Provider not found': 'Không tìm thấy hồ sơ thợ sửa xe.',
  'Only pending providers can be approved':
    'Hồ sơ này không còn ở trạng thái chờ duyệt (có thể đã được xử lý trước đó).',
  'Only pending providers can be rejected':
    'Hồ sơ này không còn ở trạng thái chờ duyệt (có thể đã được xử lý trước đó).',
  'Rejection reason is required': 'Vui lòng nhập lý do từ chối hồ sơ.',
  'Rejection reason must not exceed 500 characters': 'Lý do từ chối không được vượt quá 500 ký tự.',
  'Loại giấy tờ không hợp lệ': 'Loại giấy tờ xác minh không hợp lệ.',
  'Không được lưu Signed URL có thời hạn vào hồ sơ.':
    'Đường dẫn giấy tờ không hợp lệ (không lưu liên kết tạm). Vui lòng tải lại ảnh giấy tờ.',
  'Giấy tờ này không sử dụng đường dẫn kho riêng tư':
    'Giấy tờ này sử dụng đường dẫn cũ hoặc không thuộc kho bảo mật.',
  'Bạn không có quyền sử dụng đường dẫn giấy tờ của tài khoản khác':
    'Bạn không có quyền sử dụng đường dẫn giấy tờ của tài khoản khác.',
  'Nội dung tệp ảnh không khớp định dạng JPG, PNG hoặc WebP.':
    'Nội dung tệp ảnh không đúng định dạng JPG, PNG hoặc WebP hợp lệ.',
};

function sanitizeBackendMessage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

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
    case 502:
    case 503:
    case 504:
      return SERVER_WAKING_UP_MESSAGE;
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
    if (
      error.code === 'ECONNABORTED' ||
      error.code === 'ETIMEDOUT' ||
      error.message.toLowerCase().includes('timeout')
    ) {
      if (isBrowserOffline()) {
        return new ApiError({
          status: 0,
          message: 'Mất kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng.',
          isNetworkError: true,
        });
      }

      return new ApiError({
        status: 0,
        message: SERVER_WAKING_UP_MESSAGE,
        isTimeout: true,
        isServerWakingUp: true,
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
      const wakingUp = isRenderWakingUpStatus(status);
      return new ApiError({
        status,
        message: wakingUp ? SERVER_WAKING_UP_MESSAGE : defaultMessageForStatus(status),
        isServerWakingUp: wakingUp,
      });
    }

    const safeBackendMsg = sanitizeBackendMessage(payload.message);
    const mappedMsg =
      (safeBackendMsg ? KNOWN_SAFE_MESSAGES[safeBackendMsg] : undefined) ??
      safeBackendMsg ??
      defaultMessageForStatus(status);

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

  if (apiError.isServerWakingUp) {
    const now = Date.now();
    if (now - lastServerWakingUpNotifiedAt >= SERVER_WAKING_UP_TOAST_COOLDOWN_MS) {
      lastServerWakingUpNotifiedAt = now;
      toast.error(SERVER_WAKING_UP_MESSAGE, {
        id: SERVER_WAKING_UP_TOAST_ID,
        duration: SERVER_WAKING_UP_TOAST_COOLDOWN_MS,
      });
    }
    return apiError;
  }

  const message = apiError.message || fallbackMessage || 'Đã có lỗi xảy ra.';
  const toastId = `api-err-${apiError.status}-${message}`;
  toast.error(message, { id: toastId });
  return apiError;
}
