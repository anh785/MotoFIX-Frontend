import { httpClient } from '@/api/httpClient';
import type {
  ChatContactResponse,
  ChatMediaUrlResponse,
  ChatMessagePageResponse,
  ChatMessageResponse,
  RawChatMessagePageResponse,
  SendChatMessagePayload,
  UploadChatMediaResponse,
} from '@/types/chat';

export const CHAT_PAGE_SIZE = 50;
export const CHAT_MAX_LENGTH = 1000;

export function normalizeChatPage(
  raw: RawChatMessagePageResponse,
  requestedPage: number,
  requestedSize: number,
): ChatMessagePageResponse {
  const content = Array.isArray(raw?.content) ? raw.content : [];
  const nested = raw?.page;
  const size = Number(raw?.size ?? nested?.size ?? requestedSize) || requestedSize;
  const number = Number(raw?.number ?? nested?.number ?? requestedPage);
  const totalElements = Number(raw?.totalElements ?? nested?.totalElements ?? content.length);
  const rawTotalPages = raw?.totalPages ?? nested?.totalPages;
  const computedTotalPages =
    rawTotalPages != null && Number.isFinite(Number(rawTotalPages))
      ? Number(rawTotalPages)
      : totalElements > 0
        ? Math.ceil(totalElements / Math.max(1, size))
        : 0;

  return {
    content,
    number: Number.isFinite(number) && number >= 0 ? number : requestedPage,
    size,
    totalElements: Number.isFinite(totalElements) ? totalElements : content.length,
    totalPages: Math.max(0, computedTotalPages),
    first: typeof raw?.first === 'boolean' ? raw.first : number <= 0,
    last:
      typeof raw?.last === 'boolean'
        ? raw.last
        : computedTotalPages === 0 || number >= computedTotalPages - 1,
    empty: typeof raw?.empty === 'boolean' ? raw.empty : content.length === 0,
  };
}

export async function getBookingMessagesApi(
  bookingId: string,
  page = 0,
  size = CHAT_PAGE_SIZE,
  signal?: AbortSignal,
): Promise<ChatMessagePageResponse> {
  const response = await httpClient.get<RawChatMessagePageResponse>(
    `/bookings/${bookingId}/messages`,
    {
      params: { page, size },
      signal,
    },
  );
  return normalizeChatPage(response.data, page, size);
}

export async function sendBookingMessageApi(
  bookingId: string,
  payload: string | SendChatMessagePayload,
): Promise<ChatMessageResponse> {
  const body: SendChatMessagePayload =
    typeof payload === 'string' ? { message: payload } : payload;
  const response = await httpClient.post<ChatMessageResponse>(
    `/bookings/${bookingId}/messages`,
    body,
  );
  return response.data;
}

export async function getBookingChatContactApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<ChatContactResponse> {
  const response = await httpClient.get<ChatContactResponse>(
    `/bookings/${bookingId}/chat/contact`,
    { signal },
  );
  return response.data;
}

export async function uploadChatMediaApi(
  bookingId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<UploadChatMediaResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await httpClient.post<UploadChatMediaResponse>(
    `/bookings/${bookingId}/chat/media`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000,
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      },
    },
  );
  return response.data;
}

export async function getChatMessageMediaUrlApi(
  bookingId: string,
  messageId: string,
  signal?: AbortSignal,
): Promise<ChatMediaUrlResponse> {
  const response = await httpClient.get<ChatMediaUrlResponse>(
    `/bookings/${bookingId}/messages/${messageId}/media-url`,
    { signal },
  );
  return response.data;
}
