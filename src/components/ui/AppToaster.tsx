import { Toaster } from 'sonner';

export function AppToaster() {
  return (
    <Toaster
      position="top-right"
      offset={{ top: 68, right: 78 }}
      mobileOffset={{ top: 66, right: 16 }}
      richColors
      closeButton
      duration={4000}
      toastOptions={{
        style: {
          fontFamily: 'var(--font-sans)',
          borderRadius: 'var(--radius)',
        },
      }}
    />
  );
}
