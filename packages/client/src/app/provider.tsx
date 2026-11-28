import { DialogProvider } from '@client/components/Dialog/DialogProvider';
import { ToastProvider } from '@client/components/Toast/ToastProvider';
import { queryClient } from '@client/lib/queryClient';
import { useThemeStore } from '@client/stores/theme';
import { FluentProvider, webDarkTheme, webLightTheme } from '@fluentui/react-components';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, Suspense } from 'react';

export function AppProvider({ children }: { children: ReactNode }) {
  const theme = useThemeStore((state) => state.theme);
  return (
    <FluentProvider theme={theme === 'light' ? webLightTheme : webDarkTheme}>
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
