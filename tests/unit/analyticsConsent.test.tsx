import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsConsentBanner } from '@/components/analytics/AnalyticsConsentBanner';
import { AppErrorBoundary } from '@/components/analytics/AppErrorBoundary';
import { analytics } from '@/services/analytics';
import { useAnalyticsConsentStore } from '@/stores/analyticsConsentStore';

describe('AnalyticsConsentBanner', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAnalyticsConsentStore.getState().resetConsent();
  });

  it('does not render in ineligible test environment by default', () => {
    const { container } = render(<AnalyticsConsentBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders when eligible and unset, and persists user choice', () => {
    const firstRender = render(<AnalyticsConsentBanner forceEligible />);

    expect(
      screen.getByRole('region', { name: /Tùy chọn quyền riêng tư và phân tích/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đồng ý' }));
    expect(useAnalyticsConsentStore.getState().consent).toBe('granted');
    expect(
      screen.queryByRole('region', { name: /Tùy chọn quyền riêng tư và phân tích/i }),
    ).toBeNull();

    firstRender.unmount();
    useAnalyticsConsentStore.getState().resetConsent();
    render(<AnalyticsConsentBanner forceEligible />);
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    expect(useAnalyticsConsentStore.getState().consent).toBe('denied');
  });
});

describe('AppErrorBoundary', () => {
  it('catches render errors, renders fallback UI, and reports app_error', () => {
    const trackErrorSpy = vi.spyOn(analytics, 'trackAppError').mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    function BrokenComponent(): null {
      throw new TypeError('Simulated render crash');
    }

    render(
      <AppErrorBoundary>
        <BrokenComponent />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Đã xảy ra sự cố hiển thị');
    expect(trackErrorSpy).toHaveBeenCalledWith({
      errorSource: 'react',
      errorCode: 'TypeError',
      fatal: true,
    });

    trackErrorSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });
});
