import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { analytics } from '@/services/analytics';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    analytics.trackAppError({
      errorSource: 'react',
      errorCode: error.name || 'RenderError',
      fatal: true,
    });
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'var(--bg, #f8fafc)',
          }}
        >
          <div
            style={{
              maxWidth: 420,
              width: '100%',
              background: 'var(--surface, #ffffff)',
              border: '1px solid var(--border, #e5e7eb)',
              borderRadius: 16,
              padding: 24,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <AlertTriangle size={36} color="var(--danger, #dc2626)" aria-hidden="true" />
            <h1 style={{ margin: 0, fontSize: 18, color: 'var(--text, #111827)' }}>
              Đã xảy ra sự cố hiển thị
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted, #4b5563)' }}>
              Ứng dụng vừa gặp lỗi không mong muốn. Vui lòng tải lại trang để tiếp tục sử dụng.
            </p>
            <Button
              type="button"
              leftIcon={<RotateCw size={16} />}
              onClick={this.handleReload}
            >
              Tải lại trang
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
