export type ChatMessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'CALL';
export type ChatMediaType = 'IMAGE' | 'VIDEO';

export interface ChatMessageResponse {
  id: string;
  bookingId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  message: string;
  messageType?: ChatMessageType;
  mediaType?: ChatMediaType | null;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  mediaSizeBytes?: number | null;
  callId?: string | null;
  callStatus?: string | null;
  callDurationSeconds?: number | null;
  createdAt: string;
}

export interface ChatContactResponse {
  bookingId: string;
  counterpartName: string;
  counterpartPhone: string | null;
  counterpartRole: string;
  canCall: boolean;
}

export interface UploadChatMediaResponse {
  mediaPath: string;
  mediaType: ChatMediaType;
  mimeType: string;
  fileSizeBytes: number;
}

export interface ChatMediaUrlResponse {
  messageId: string;
  mediaType: ChatMediaType;
  url: string;
  expiresInSeconds: number;
}

export interface SendChatMessagePayload {
  message?: string;
  mediaPath?: string;
  mediaType?: ChatMediaType;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
}

export interface ChatPageMeta {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export interface RawChatMessagePageResponse {
  content: ChatMessageResponse[];
  number?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
  first?: boolean;
  last?: boolean;
  empty?: boolean;
  page?: {
    number?: number;
    size?: number;
    totalElements?: number;
    totalPages?: number;
  };
}

export interface ChatMessagePageResponse extends ChatPageMeta {
  content: ChatMessageResponse[];
}

export interface ChatHistoryCache {
  messages: ChatMessageResponse[];
  earliestLoadedPage: number;
  latestLoadedPage?: number;
  totalPages: number;
  totalElements: number;
  pageSize: number;
  hasMoreOlder: boolean;
  hydratedFromServer: boolean;
}
