/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_TIMEOUT_MS?: string;
  readonly VITE_WS_URL?: string;
  readonly VITE_API_PROXY_TARGET?: string;
  readonly VITE_WS_PROXY_TARGET?: string;
  readonly VITE_MAPBOX_ACCESS_TOKEN?: string;
  readonly VITE_MAPBOX_GEOCODING_PERMANENT?: string;
  readonly VITE_PROVIDER_LOCATION_MAX_ACCURACY_M?: string;
  readonly VITE_SUPPORT_HOTLINE?: string;
  readonly VITE_SUPPORT_EMAIL?: string;
  readonly VITE_SUPPORT_ADDRESS?: string;
  readonly VITE_GA_MEASUREMENT_ID?: string;
  readonly VITE_GA_ENABLE_IN_DEV?: string;
  readonly VITE_GA_DEBUG?: string;
  readonly VITE_GA_ALLOWED_HOSTS?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
