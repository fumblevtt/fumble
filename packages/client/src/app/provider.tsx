import { DialogProvider } from '@client/components/Dialog/DialogProvider';
import { ToastProvider } from '@client/components/Toast/ToastProvider';
import { queryClient } from '@client/lib/queryClient';
import { useResolvedTheme } from '@client/stores/theme';
import { FluentProvider } from '@fluentui/react-components';
import { lightTheme, darkTheme } from '@client/lib/theme';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, Suspense } from 'react';

export function AppProvider({ children }: { children: ReactNode }) {
  const theme = useResolvedTheme();
  return (
    <FluentProvider theme={theme === 'light' ? lightTheme : darkTheme}>
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          {/* Translations load lazily. */}
          <Suspense fallback={null}>
            <DialogProvider>{children}</DialogProvider>
          </Suspense>
        </QueryClientProvider>
      </ToastProvider>
    </FluentProvider>
  );
}
