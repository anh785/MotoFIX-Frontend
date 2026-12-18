import { toast } from 'sonner';
import { ApiError, normalizeApiError } from '@/api/errorHandler';
import { refreshSessionSingleFlight, registerHttpSessionCallbacks } from '@/api/httpClient';
import { clearPrivateQueryCache } from '@/api/queryClient';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { useChatStore } from '@/features/chat/services/chatStore';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type {
  ChangePasswordRequest,
  GoogleAuthResponse,
  GoogleCompleteRegistrationRequest,
  GoogleLinkAccountRequest,
  LoginRequest,
  LoginResponse,
  SwitchableRole,
  SwitchRoleResponse,
} from '@/types/auth';
import { resolveActiveRole } from '@/utils/roles';
import {
  changePasswordApi,
  completeGoogleRegistrationApi,
  googleAuthApi,
  linkGoogleAccountApi,
  loginApi,
  logoutApi,
  switchRoleApi,
} from '../api/authApi';
import {
  broadcastSessionCleared,
  broadcastSessionUpdated,
  requestPeerSession,
  subscribeSessionSync,
  type SessionSyncMessage,
} from './sessionSync';

let bootstrapPromise: Promise<boolean> | null = null;
let syncInitialized = false;
let pendingHydrateResolve: ((hydrated: boolean) => void) | null = null;

registerHttpSessionCallbacks({
  onTokenRefreshed: () => {
    wsClient.refreshAuthIfNeeded();
  },
  onSessionInvalidated: () => {
    providerLocationService.resetState();
    useRescueDraftStore.getState().clearDraft();
    useChatStore.getState().resetChatState();
    useNotificationStore.getState().resetNotifications();
    void wsClient.disconnect();
  },
});

wsClient.registerAuthRecovery(refreshSessionSingleFlight);

function applyRemoteSessionUpdate(
  msg: Extract<SessionSyncMessage, { type: 'SESSION_UPDATED' }>,
): void {
  const store = useAuthStore.getState();
  const prevUserId = store.user?.id;
  const prevRole = store.user?.currentRole;
  const roleOrUserChanged =
    prevUserId !== msg.user.id ||
    (prevRole ?? '').toUpperCase() !== (msg.user.currentRole ?? '').toUpperCase();

  const nextActiveRole =
    msg.reason === 'ROLE_SWITCH' && roleOrUserChanged ? resolveActiveRole(msg.user) : null;
  store.setSession(msg.accessToken, msg.user, nextActiveRole);

  if (pendingHydrateResolve) {
    const resolve = pendingHydrateResolve;
    pendingHydrateResolve = null;
    resolve(true);
    return;
  }

  if (msg.reason === 'ROLE_SWITCH' || roleOrUserChanged) {
    providerLocationService.resetState();
    useRescueDraftStore.getState().clearDraft();
    useChatStore.getState().resetChatState();
    useNotificationStore.getState().resetNotifications();
    clearPrivateQueryCache();
    void wsClient.reconnectWithNewToken();
    if (msg.reason === 'ROLE_SWITCH') {
      toast.info('Vai trò tài khoản đã được cập nhật từ một tab khác.', {
        id: 'sync-role-switch',
      });
    }
  } else {
    wsClient.refreshAuthIfNeeded();
  }
}

function applyRemoteSessionClear(
  msg: Extract<SessionSyncMessage, { type: 'SESSION_CLEARED' }>,
): void {
  const wasAuthenticated = useAuthStore.getState().status === 'authenticated';
  providerLocationService.resetState();
  useRescueDraftStore.getState().clearDraft();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  void wsClient.disconnect();
  clearPrivateQueryCache();
  useAuthStore.getState().clearSession();

  if (wasAuthenticated) {
    const message =
      msg.reason === 'PASSWORD_CHANGED'
        ? 'Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại.'
        : msg.reason === 'LOGOUT'
          ? 'Bạn đã đăng xuất ở một tab khác.'
          : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    toast.info(message, { id: `sync-clear-${msg.reason}` });
  }
}

export function initMultiTabSessionSync(): () => void {
  if (syncInitialized) {
    return () => {};
  }
  syncInitialized = true;

  const unsubscribe = subscribeSessionSync((msg) => {
    if (msg.type === 'SESSION_UPDATED') {
      applyRemoteSessionUpdate(msg);
      return;
    }

    if (msg.type === 'SESSION_CLEARED') {
      applyRemoteSessionClear(msg);
      return;
    }

    if (msg.type === 'SESSION_REQUEST') {
      const state = useAuthStore.getState();
      if (state.status === 'authenticated' && state.accessToken && state.user) {
        broadcastSessionUpdated('HYDRATE', state.accessToken, state.user);
      }
    }
  });

  return () => {
    unsubscribe();
    syncInitialized = false;
  };
}

function tryHydrateFromOpenTab(): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      pendingHydrateResolve = null;
      resolve(false);
    }, 250);

    pendingHydrateResolve = (hydrated: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pendingHydrateResolve = null;
      resolve(hydrated);
    };

    requestPeerSession();
  });
}

/**
 * Restores session on initial load / F5 via open peer tab or HttpOnly refresh cookie.
 * Shared in-flight promise prevents React StrictMode double-invoke from firing duplicate refresh calls.
 */
export function bootstrapSession(): Promise<boolean> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    initMultiTabSessionSync();

    const store = useAuthStore.getState();
    if (store.accessToken && store.user) {
      store.setStatus('authenticated');
      return true;
    }

    store.setStatus('bootstrapping');

    const hydrated = await tryHydrateFromOpenTab();
    if (hydrated && useAuthStore.getState().accessToken) {
      return true;
    }

    const token = await refreshSessionSingleFlight();
    if (token) {
      return true;
    }

    const latestAfter = useAuthStore.getState();
    if (latestAfter.status === 'authenticated' && latestAfter.accessToken && latestAfter.user) {
      return true;
    }

    useAuthStore.getState().clearSession();
    return false;
  })().finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}

export async function performLogin(payload: LoginRequest): Promise<LoginResponse> {
  const response = await loginApi({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });

  applyAuthenticatedSession(response);
  return response;
}

function applyAuthenticatedSession(response: LoginResponse): void {
  clearPrivateQueryCache();
  providerLocationService.resetState();
  useRescueDraftStore.getState().clearDraft();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  useAuthStore.getState().setSession(response.accessToken, response.user);
  wsClient.connect();
  broadcastSessionUpdated('LOGIN', response.accessToken, response.user);
}

export async function performGoogleLogin(idToken: string): Promise<GoogleAuthResponse> {
  const response = await googleAuthApi({ idToken });
  if (response.status === 'AUTHENTICATED' && response.accessToken && response.user) {
    applyAuthenticatedSession({
      accessToken: response.accessToken,
      tokenType: response.tokenType ?? 'Bearer',
      user: response.user,
    });
  }
  return response;
}

export async function performGoogleCompleteRegistration(
  payload: GoogleCompleteRegistrationRequest,
): Promise<LoginResponse> {
  const response = await completeGoogleRegistrationApi({
    ...payload,
    fullName: payload.fullName.trim(),
    phone: payload.phone.trim(),
  });
  applyAuthenticatedSession(response);
  return response;
}

export async function performGoogleLinkAccount(
  payload: GoogleLinkAccountRequest,
): Promise<LoginResponse> {
  const response = await linkGoogleAccountApi(payload);
  applyAuthenticatedSession(response);
  return response;
}

export async function performLogout(): Promise<void> {
  try {
    await logoutApi();
  } catch (error) {
    const apiError = normalizeApiError(error);
    // 409 means backend blocked logout due to active booking: preserve session and do NOT broadcast logout
    if (apiError.status === 409) {
      throw apiError;
    }
    if (apiError.status !== 401 && !(apiError instanceof ApiError && apiError.status === 401)) {
      throw apiError;
    }
  }

  await wsClient.disconnect();
  providerLocationService.resetState();
  useRescueDraftStore.getState().clearDraft();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  clearPrivateQueryCache();
  useAuthStore.getState().clearSession();
  broadcastSessionCleared('LOGOUT');
}

export async function performChangePassword(payload: ChangePasswordRequest): Promise<string> {
  const response = await changePasswordApi(payload);
  await wsClient.disconnect();
  providerLocationService.resetState();
  useRescueDraftStore.getState().clearDraft();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  clearPrivateQueryCache();
  useAuthStore.getState().clearSession();
  broadcastSessionCleared('PASSWORD_CHANGED');
  return response.message;
}

export async function performSwitchRole(targetRole: SwitchableRole): Promise<SwitchRoleResponse> {
  if (targetRole !== 'CUSTOMER' && targetRole !== 'PROVIDER') {
    throw new ApiError({
      status: 400,
      message: 'Chỉ hỗ trợ chuyển đổi giữa vai trò Khách hàng và Thợ sửa xe.',
    });
  }

  const response = await switchRoleApi({ targetRole });
  const nextRole: SwitchableRole =
    response.currentRole?.toUpperCase() === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER';

  clearPrivateQueryCache();
  providerLocationService.resetState();
  useRescueDraftStore.getState().clearDraft();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  useAuthStore.getState().updateRoleSession(response.token, nextRole);

  const updatedUser = useAuthStore.getState().user;
  if (updatedUser) {
    broadcastSessionUpdated('ROLE_SWITCH', response.token, updatedUser);
  }

  await wsClient.reconnectWithNewToken();
  return response;
}
