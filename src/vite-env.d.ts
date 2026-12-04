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
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
