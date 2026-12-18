interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  ux_mode?: 'popup' | 'redirect';
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

interface GoogleGsiApi {
  accounts: {
    id: {
      initialize: (config: GoogleIdConfig) => void;
      renderButton: (
        parent: HTMLElement,
        options: {
          theme?: 'outline' | 'filled_blue' | 'filled_black';
          size?: 'large' | 'medium' | 'small';
          text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
          shape?: 'rectangular' | 'pill' | 'circle' | 'square';
          width?: number | string;
          locale?: string;
        },
      ) => void;
      prompt: (momentListener?: (notification: {
        isNotDisplayed: () => boolean;
        isSkippedMoment: () => boolean;
        getNotDisplayedReason?: () => string;
        getSkippedReason?: () => string;
      }) => void) => void;
      disableAutoSelect?: () => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleGsiApi;
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let gisLoadPromise: Promise<GoogleGsiApi> | null = null;

export function getGoogleWebClientId(): string | null {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function loadGoogleIdentityScript(): Promise<GoogleGsiApi> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services chỉ hoạt động trên trình duyệt.'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<GoogleGsiApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.google?.accounts?.id) resolve(window.google);
        else reject(new Error('Không thể khởi tạo Google Identity Services.'));
      });
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new Error('Không thể tải Google Identity Services.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google);
      } else {
        gisLoadPromise = null;
        reject(new Error('Không thể khởi tạo Google Identity Services.'));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Không thể kết nối đến Google Identity Services.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}
