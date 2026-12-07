import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { analytics } from '@/services/analytics';
import { useAnalyticsConsentStore } from '@/stores/analyticsConsentStore';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';

export function AnalyticsTracker() {
  const location = useLocation();
  const consent = useAnalyticsConsentStore((state) => state.consent);
  const user = useAuthStore((state) => state.user);
  const prevConsentRef = useRef(consent);

  useEffect(() => {
    analytics.applyConsent(consent);

    if (consent === 'granted' && prevConsentRef.current !== 'granted') {
      analytics.trackPageView(location.pathname, location.search, {
        role: resolveActiveRole(user) ?? 'GUEST',
        force: true,
      });
    }

    prevConsentRef.current = consent;
  }, [consent, location.pathname, location.search, user]);

  useEffect(() => {
    if (consent !== 'granted') return;
    analytics.trackPageView(location.pathname, location.search, {
      role: resolveActiveRole(user) ?? 'GUEST',
    });
  }, [consent, location.pathname, location.search, user]);

  return null;
}
