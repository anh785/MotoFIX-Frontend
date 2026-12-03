/**
 * Selective persistence helper for non-sensitive UI preferences only.
 * Never store tokens, credentials, messages, payment details, or exact locations.
 */
const ALLOWED_UI_KEYS = ['motofix.ui.sidebarCollapsed'] as const;
export type SafeStorageKey = (typeof ALLOWED_UI_KEYS)[number];

const ALLOWED_SET = new Set<string>(ALLOWED_UI_KEYS);

function assertSafeKey(key: SafeStorageKey): void {
  if (!ALLOWED_SET.has(key)) {
    throw new Error(`Unsafe storage key rejected: ${key}`);
  }
}

export function getSafePreference<T>(key: SafeStorageKey, fallback: T): T {
  assertSafeKey(key);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setSafePreference<T>(key: SafeStorageKey, value: T): void {
  assertSafeKey(key);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function clearSafePreferences(): void {
  try {
    for (const key of ALLOWED_UI_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}
