import { httpClient } from '@/api/httpClient';
import type { MediaType, UploadedMedia } from '@/types/media';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_BOOKING_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_BOOKING_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_BOOKING_MEDIA_FILES = 10;
export const MAX_MULTIPART_BATCH_BYTES = 55 * 1024 * 1024;

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm'];

function getLowerExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export function validateImageUploadFile(file: File, targetLabel = 'tệp ảnh'): string | null {
  if (!file || file.size === 0) {
    return 'Tệp ảnh không hợp lệ hoặc đang trống.';
  }

  const fileName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) => fileName.endsWith(ext));
  const mime = (file.type || '').toLowerCase();

  if (mime.startsWith('video/') || (!ALLOWED_IMAGE_MIME_TYPES.has(mime) && !hasValidExt)) {
    return 'Chỉ hỗ trợ ảnh định dạng JPG, JPEG, PNG hoặc WebP.';
  }

  if (mime && !mime.startsWith('image/')) {
    return `Chỉ hỗ trợ tệp ảnh làm ${targetLabel}.`;
  }

  if (!hasValidExt) {
    return 'Đuôi tệp phải là .jpg, .jpeg, .png hoặc .webp.';
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return 'Dung lượng ảnh không được vượt quá 5 MB.';
  }

  return null;
}

export function validateAvatarFile(file: File): string | null {
  return validateImageUploadFile(file, 'ảnh đại diện');
}

export function validateProviderDocumentFile(file: File): string | null {
  return validateImageUploadFile(file, 'giấy tờ xác minh');
}

export type BookingMediaValidation =
  { valid: true; mediaType: MediaType } | { valid: false; message: string };

export function validateBookingMediaFile(file: File): BookingMediaValidation {
  if (!file || file.size === 0) {
    return { valid: false, message: 'Tệp không hợp lệ hoặc đang trống.' };
  }

  const ext = getLowerExtension(file.name);
  const mime = (file.type || '').toLowerCase();

  const isImageByMime = mime.startsWith('image/');
  const isVideoByMime = mime.startsWith('video/');
  const isImageByExt = ALLOWED_IMAGE_EXTENSIONS.includes(ext);
  const isVideoByExt = ALLOWED_VIDEO_EXTENSIONS.includes(ext);

  if (isImageByMime || (!isVideoByMime && isImageByExt)) {
    if (!ALLOWED_IMAGE_EXTENSIONS.includes(ext) || (mime && !ALLOWED_IMAGE_MIME_TYPES.has(mime))) {
      return { valid: false, message: 'Ảnh chỉ hỗ trợ định dạng JPG, JPEG, PNG hoặc WebP.' };
    }
    if (file.size > MAX_BOOKING_IMAGE_BYTES) {
      return { valid: false, message: 'Mỗi ảnh không được vượt quá 5 MB.' };
    }
    return { valid: true, mediaType: 'IMAGE' };
  }

  if (isVideoByMime || isVideoByExt) {
    if (!ALLOWED_VIDEO_EXTENSIONS.includes(ext) || (mime && !ALLOWED_VIDEO_MIME_TYPES.has(mime))) {
      return { valid: false, message: 'Video chỉ hỗ trợ định dạng MP4, MOV hoặc WebM.' };
    }
    if (file.size > MAX_BOOKING_VIDEO_BYTES) {
      return { valid: false, message: 'Mỗi video không được vượt quá 50 MB.' };
    }
    return { valid: true, mediaType: 'VIDEO' };
  }

  return {
    valid: false,
    message: 'Chỉ hỗ trợ ảnh (JPG, PNG, WebP) hoặc video (MP4, MOV, WebM).',
  };
}

/**
 * Splits validated media files into batches so no single multipart request exceeds Backend's 60 MB limit.
 */
export function splitMediaIntoBatches<T extends { file: File }>(
  items: T[],
  maxBatchBytes = MAX_MULTIPART_BATCH_BYTES,
): T[][] {
  if (items.length === 0) return [];
  const batches: T[][] = [];
  let currentBatch: T[] = [];
  let currentBytes = 0;

  for (const item of items) {
    const fileSize = item.file.size;
    if (currentBatch.length > 0 && currentBytes + fileSize > maxBatchBytes) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }
    currentBatch.push(item);
    currentBytes += fileSize;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

export interface UploadMediaOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadMediaApi(
  files: File[],
  options: UploadMediaOptions = {},
): Promise<UploadedMedia[]> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  const response = await httpClient.post<UploadedMedia[]>('/media', formData, {
    signal: options.signal,
    timeout: 60_000,
    headers: {
      // Let browser/Axios set multipart boundary automatically
      'Content-Type': undefined,
    },
    onUploadProgress: (event) => {
      if (!options.onProgress) return;
      const total = event.total;
      if (total && total > 0) {
        const pct = Math.min(100, Math.round((event.loaded * 100) / total));
        options.onProgress(pct);
      }
    },
  });

  return response.data;
}

export interface UploadProviderDocumentResponse {
  objectPath: string;
  mediaType: string;
}

export async function uploadProviderDocumentApi(
  file: File,
  signal?: AbortSignal,
): Promise<UploadProviderDocumentResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await httpClient.post<UploadProviderDocumentResponse>(
    '/providers/documents',
    formData,
    {
      signal,
      timeout: 60_000,
      headers: {
        'Content-Type': undefined,
      },
    },
  );

  return response.data;
}
