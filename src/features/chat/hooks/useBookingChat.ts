import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { normalizeApiError } from '@/api/errorHandler';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';
import type { ChatHistoryCache, ChatMessageResponse, SendChatMessagePayload } from '@/types/chat';
import { resolveActiveRole } from '@/utils/roles';
import {
  CHAT_PAGE_SIZE,
  getBookingChatContactApi,
  getBookingMessagesApi,
  sendBookingMessageApi,
} from '../api/chatApi';
import { useChatStore } from '../services/chatStore';
import { broadcastChatMessageSync } from '../services/chatTabSync';
import { mergeChatMessages, validateChatSubmission } from '../utils/chatMessages';

export interface FetchLatestHistoryResult {
  cache: ChatHistoryCache;
  freshlyFetched: ChatMessageResponse[];
}

const MAX_RECONNECT_CATCHUP_PAGES = 20;

export async function fetchLatestChatSnapshot(
  bookingId: string,
  existing: ChatHistoryCache | undefined,
  signal?: AbortSignal,
): Promise<FetchLatestHistoryResult> {
  // If we already know the latest page previously loaded, fetch from that boundary forward
  // so any missed messages (including >50 or crossing a page boundary) are recovered in order.
  if (existing?.hydratedFromServer) {
    const inferredLatestPage =
      existing.latestLoadedPage ??
      (existing.totalPages > 0 ? existing.totalPages - 1 : existing.earliestLoadedPage);
    const anchorPage = Math.max(0, inferredLatestPage);
    const anchorData = await getBookingMessagesApi(bookingId, anchorPage, CHAT_PAGE_SIZE, signal);
    const totalPages = Math.max(
      anchorData.totalPages,
      anchorData.content.length > 0 ? anchorPage + 1 : 0,
    );
    const lastPageIndex = Math.max(0, totalPages - 1);

    const startPage = Math.max(anchorPage, lastPageIndex - MAX_RECONNECT_CATCHUP_PAGES + 1);
    const collected: ChatMessageResponse[] =
      startPage === anchorPage ? [...anchorData.content] : [];
    const fetchFrom = startPage === anchorPage ? anchorPage + 1 : startPage;

    for (let page = fetchFrom; page <= lastPageIndex; page += 1) {
      const pageRes = await getBookingMessagesApi(bookingId, page, CHAT_PAGE_SIZE, signal);
      collected.push(...pageRes.content);
    }

    const earliestPage = Math.min(existing.earliestLoadedPage, anchorPage);
    const messages = mergeChatMessages(existing.messages, collected);
    return {
      cache: {
        messages,
        earliestLoadedPage: earliestPage,
        latestLoadedPage: lastPageIndex,
        totalPages,
        totalElements: anchorData.totalElements,
        pageSize: anchorData.size,
        hasMoreOlder: earliestPage > 0,
        hydratedFromServer: true,
      },
      freshlyFetched: collected,
    };
  }

  const firstPage = await getBookingMessagesApi(bookingId, 0, CHAT_PAGE_SIZE, signal);
  const totalPages = Math.max(firstPage.totalPages, firstPage.content.length > 0 ? 1 : 0);

  if (totalPages <= 1) {
    const messages = mergeChatMessages(existing?.messages ?? [], firstPage.content);
    return {
      cache: {
        messages,
        earliestLoadedPage: 0,
        latestLoadedPage: 0,
        totalPages,
        totalElements: firstPage.totalElements,
        pageSize: firstPage.size,
        hasMoreOlder: false,
        hydratedFromServer: true,
      },
      freshlyFetched: firstPage.content,
    };
  }

  const lastPageIndex = totalPages - 1;
  const lastPage = await getBookingMessagesApi(bookingId, lastPageIndex, CHAT_PAGE_SIZE, signal);
  const collected = [...lastPage.content];
  const earliestPage = lastPageIndex;

  const messages = mergeChatMessages(existing?.messages ?? [], collected);
  return {
    cache: {
      messages,
      earliestLoadedPage: earliestPage,
      latestLoadedPage: lastPageIndex,
      totalPages,
      totalElements: lastPage.totalElements,
      pageSize: lastPage.size,
      hasMoreOlder: earliestPage > 0,
      hydratedFromServer: true,
    },
    freshlyFetched: collected,
  };
}

export function useBookingChat(
  booking: Pick<ActiveBooking, 'id' | 'status'> | null | undefined,
  canRead: boolean,
  isOpen: boolean,
) {
  const queryClient = useQueryClient();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();

  const bookingId = booking?.id;
  const userId = user?.id;
  const queryKey = queryKeys.bookings.messages(userId, activeRole, bookingId);
  const enabled =
    status === 'authenticated' && Boolean(userId) && Boolean(bookingId) && canRead && isOpen;

  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const loadingOlderRef = useRef(false);
  const syncingLatestRef = useRef(false);

  const historyQuery = useQuery<ChatHistoryCache>({
    queryKey,
    queryFn: async ({ signal }) => {
      const existing = queryClient.getQueryData<ChatHistoryCache>(queryKey);
      const { cache, freshlyFetched } = await fetchLatestChatSnapshot(
        bookingId as string,
        existing,
        signal,
      );
      // Re-merge with whatever WS messages arrived while the HTTP request was in flight
      const currentAfter = queryClient.getQueryData<ChatHistoryCache>(queryKey);
      const mergedMessages = mergeChatMessages(currentAfter?.messages ?? [], cache.messages);
      useChatStore.getState().markSeenMessageIds(
        userId,
        activeRole,
        freshlyFetched.map((m) => m.id),
      );
      return {
        ...cache,
        messages: mergedMessages,
      };
    },
    enabled,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: (failureCount, err) => {
      const apiErr = normalizeApiError(err);
      if (
        apiErr.status === 401 ||
        apiErr.status === 403 ||
        apiErr.status === 404 ||
        apiErr.status === 409
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  const syncLatestMessages = useCallback(
    async (markUnseenForBadge = false): Promise<ChatMessageResponse[]> => {
      if (!bookingId || !userId || !canRead || syncingLatestRef.current) {
        return [];
      }
      syncingLatestRef.current = true;
      try {
        const current = queryClient.getQueryData<ChatHistoryCache>(queryKey);
        const { cache, freshlyFetched } = await fetchLatestChatSnapshot(bookingId, current);
        queryClient.setQueryData<ChatHistoryCache>(queryKey, (latest) => ({
          ...cache,
          messages: mergeChatMessages(latest?.messages ?? [], cache.messages),
        }));

        if (markUnseenForBadge) {
          for (const msg of freshlyFetched) {
            useChatStore.getState().recordIncomingChatMessage(userId, activeRole, msg);
          }
        } else {
          useChatStore.getState().markSeenMessageIds(
            userId,
            activeRole,
            freshlyFetched.map((m) => m.id),
          );
        }

        return cache.messages;
      } catch {
        return [];
      } finally {
        syncingLatestRef.current = false;
      }
    },
    [bookingId, userId, canRead, queryClient, queryKey, activeRole],
  );

  // Recover missed messages after STOMP reconnect
  useEffect(() => {
    if (!bookingId || !canRead) return;
    return wsClient.onReconnect(() => {
      const existing = queryClient.getQueryData<ChatHistoryCache>(queryKey);
      if (existing?.hydratedFromServer || isOpen) {
        void syncLatestMessages(!isOpen);
      }
    });
  }, [bookingId, canRead, isOpen, queryClient, queryKey, syncLatestMessages]);

  // Lightweight fallback polling ONLY when WS is disconnected/reconnecting while chat is open
  useEffect(() => {
    if (!enabled) return;
    if (wsStatus !== 'reconnecting' && wsStatus !== 'disconnected') return;
    const timer = setInterval(() => {
      void syncLatestMessages(false);
    }, 12_000);
    return () => clearInterval(timer);
  }, [enabled, wsStatus, syncLatestMessages]);

  const loadOlderMessages = useCallback(async (): Promise<number> => {
    if (!bookingId || !userId || !canRead || loadingOlderRef.current) {
      return 0;
    }
    const current = queryClient.getQueryData<ChatHistoryCache>(queryKey);
    if (!current || !current.hasMoreOlder || current.earliestLoadedPage <= 0) {
      return 0;
    }

    const targetPage = current.earliestLoadedPage - 1;
    loadingOlderRef.current = true;
    setIsLoadingOlder(true);
    setOlderError(null);

    try {
      const pageRes = await getBookingMessagesApi(bookingId, targetPage, CHAT_PAGE_SIZE);
      useChatStore.getState().markSeenMessageIds(
        userId,
        activeRole,
        pageRes.content.map((m) => m.id),
      );
      queryClient.setQueryData<ChatHistoryCache>(queryKey, (latest) => {
        const base = latest ?? current;
        const merged = mergeChatMessages(base.messages, pageRes.content);
        const nextEarliest = Math.min(base.earliestLoadedPage, targetPage);
        return {
          ...base,
          messages: merged,
          earliestLoadedPage: nextEarliest,
          totalPages: Math.max(base.totalPages, pageRes.totalPages),
          totalElements: Math.max(base.totalElements, pageRes.totalElements),
          hasMoreOlder: nextEarliest > 0,
        };
      });
      return pageRes.content.length;
    } catch (err) {
      setOlderError(normalizeApiError(err).message);
      return 0;
    } finally {
      loadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [bookingId, userId, activeRole, canRead, queryClient, queryKey]);

  return {
    messages: historyQuery.data?.messages ?? [],
    hasMoreOlder: Boolean(historyQuery.data?.hasMoreOlder),
    hydratedFromServer: Boolean(historyQuery.data?.hydratedFromServer),
    isLoading: historyQuery.isLoading,
    isError: historyQuery.isError,
    errorMessage: historyQuery.error ? normalizeApiError(historyQuery.error).message : null,
    isLoadingOlder,
    olderError,
    wsStatus,
    loadOlderMessages,
    syncLatestMessages,
    refetch: historyQuery.refetch,
  };
}

export function useBookingChatContact(bookingId: string | undefined, enabled: boolean) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: ['bookings', user?.id ?? 'anon', activeRole ?? 'NONE', bookingId ?? 'none', 'chatContact'],
    queryFn: ({ signal }) => getBookingChatContactApi(bookingId as string, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && Boolean(bookingId) && enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function useSendChatMessage(bookingId: string | undefined) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (payload: string | SendChatMessagePayload) => {
      if (!bookingId) {
        throw new Error('Không xác định được đơn cứu hộ.');
      }
      if (typeof payload === 'string') {
        const validation = validateChatSubmission(payload, false);
        if (!validation.valid) {
          throw new Error(validation.error);
        }
        return sendBookingMessageApi(bookingId, validation.trimmed);
      }
      const hasMedia = Boolean(payload.mediaPath);
      const validation = validateChatSubmission(payload.message ?? '', hasMedia);
      if (!validation.valid) {
        throw new Error(validation.error);
      }
      return sendBookingMessageApi(bookingId, {
        ...payload,
        message: validation.trimmed,
      });
    },
    onSuccess: (created: ChatMessageResponse) => {
      setSendError(null);
      if (!bookingId || !user?.id) return;

      useChatStore.getState().markSeenMessageIds(user.id, activeRole, [created.id]);
      const queryKey = queryKeys.bookings.messages(user.id, activeRole, bookingId);
      queryClient.setQueryData<ChatHistoryCache>(queryKey, (current) => {
        const merged = mergeChatMessages(current?.messages ?? [], [created]);
        return {
          messages: merged,
          earliestLoadedPage: current?.earliestLoadedPage ?? 0,
          totalPages: Math.max(current?.totalPages ?? 1, 1),
          totalElements: Math.max(current?.totalElements ?? merged.length, merged.length),
          pageSize: current?.pageSize ?? CHAT_PAGE_SIZE,
          hasMoreOlder: current?.hasMoreOlder ?? false,
          hydratedFromServer: current?.hydratedFromServer ?? true,
        };
      });

      if (activeRole) {
        broadcastChatMessageSync(user.id, activeRole, bookingId, created);
      }
    },
    onError: async (error) => {
      const apiErr =
        error instanceof Error && !('status' in error) ? null : normalizeApiError(error);
      if (!apiErr) {
        setSendError(error instanceof Error ? error.message : 'Không thể gửi tin nhắn.');
        return;
      }

      if (apiErr.isTimeout || apiErr.status === 0) {
        setSendError(
          'Mất kết nối hoặc quá thời gian khi gửi tin. Đã đồng bộ lại lịch sử trò chuyện để bạn kiểm tra trước khi gửi lại.',
        );
        if (bookingId && user?.id) {
          try {
            const key = queryKeys.bookings.messages(user.id, activeRole, bookingId);
            const existing = queryClient.getQueryData<ChatHistoryCache>(key);
            const { cache } = await fetchLatestChatSnapshot(bookingId, existing);
            queryClient.setQueryData<ChatHistoryCache>(key, (latest) => ({
              ...cache,
              messages: mergeChatMessages(latest?.messages ?? [], cache.messages),
            }));
          } catch {
            // Keep existing draft and let user retry manually
          }
        }
        return;
      }

      if (apiErr.status === 409 && bookingId && user?.id) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.detail(user.id, activeRole, bookingId),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.active(user.id, activeRole),
        });
      }

      setSendError(apiErr.message);
    },
  });

  const sendMessage = useCallback(
    async (payload: string | SendChatMessagePayload): Promise<boolean> => {
      if (sendingRef.current || mutation.isPending) {
        return false;
      }
      const rawText = typeof payload === 'string' ? payload : (payload.message ?? '');
      const hasMedia = typeof payload !== 'string' && Boolean(payload.mediaPath);
      const validation = validateChatSubmission(rawText, hasMedia);
      if (!validation.valid) {
        setSendError(validation.error);
        return false;
      }
      sendingRef.current = true;
      setSendError(null);
      try {
        const finalPayload =
          typeof payload === 'string'
            ? validation.trimmed
            : { ...payload, message: validation.trimmed };
        await mutation.mutateAsync(finalPayload);
        return true;
      } catch {
        return false;
      } finally {
        sendingRef.current = false;
      }
    },
    [mutation],
  );

  const clearSendError = useCallback(() => {
    setSendError(null);
  }, []);

  return {
    sendMessage,
    isSending: mutation.isPending,
    sendError,
    clearSendError,
  };
}
