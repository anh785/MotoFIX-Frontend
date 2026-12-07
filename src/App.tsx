import { AppErrorBoundary } from './components/analytics/AppErrorBoundary';
import { AppProviders } from './app/providers';
import { AppRoutes } from './app/router';

export function App() {
  return (
    <AppProviders>
      <AppErrorBoundary>
        <AppRoutes />
      </AppErrorBoundary>
    </AppProviders>
  );
}

export default App;
