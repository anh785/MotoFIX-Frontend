import { httpClient } from '@/api/httpClient';
import type { UploadedMedia } from '@/types/media';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export function validateAvatarFile(file: File): string | null {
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
    return 'Chỉ hỗ trợ tệp ảnh làm ảnh đại diện.';
  }

  if (!hasValidExt) {
    return 'Đuôi tệp phải là .jpg, .jpeg, .png hoặc .webp.';
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return 'Dung lượng ảnh không được vượt quá 5 MB.';
  }

  return null;
}

export async function uploadMediaApi(files: File[]): Promise<UploadedMedia[]> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  const response = await httpClient.post<UploadedMedia[]>('/media', formData, {
    headers: {
      // Let browser/Axios set multipart boundary automatically
      'Content-Type': undefined,
    },
  });

  return response.data;
}
