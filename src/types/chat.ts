export interface ChatMessageResponse {
  id: string;
  bookingId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  message: string;
  createdAt: string;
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
