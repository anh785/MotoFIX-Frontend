import { create } from 'zustand';

export type AnalyticsConsentStatus = 'unset' | 'granted' | 'denied';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'motofix_analytics_consent_v1';

function readStoredConsent(): AnalyticsConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  try {
    const raw = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    if (raw === 'granted' || raw === 'denied') {
      return raw;
    }
    return 'unset';
  } catch {
    return 'unset';
  }
}

function writeStoredConsent(status: AnalyticsConsentStatus): void {
  if (typeof window === 'undefined') return;
  try {
    if (status === 'unset') {
      window.localStorage.removeItem(ANALYTICS_CONSENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, status);
    }
  } catch {
    // Ignore storage errors (private browsing / restricted storage)
  }
}

interface AnalyticsConsentState {
  consent: AnalyticsConsentStatus;
  setConsent: (status: 'granted' | 'denied') => void;
  resetConsent: () => void;
}

export const useAnalyticsConsentStore = create<AnalyticsConsentState>((set) => ({
  consent: readStoredConsent(),
  setConsent: (status) => {
    writeStoredConsent(status);
    set({ consent: status });
  },
  resetConsent: () => {
    writeStoredConsent('unset');
    set({ consent: 'unset' });
  },
}));
