import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { I18nProvider } from '@/i18n';
import { AuthProvider } from '@/lib/auth';
import { SocketProvider } from '@/lib/socket';
import { ApiError } from '@/api/http';
import { FeedbackHost } from '@/components/FeedbackHost';
import { TelegramWebNote } from '@/components/TelegramWebNote';
import { isTelegramWebFrame } from '@/lib/telegram';
import { router } from '@/router/routes';

/**
 * Query defaults.
 *
 * `refetchOnWindowFocus` is off deliberately. This is an internal ERP that
 * people leave open all day, and the pre-rewrite app never refetched at all —
 * turning every tab switch into a burst of requests would read as a regression,
 * not an improvement. Freshness comes from the socket and from explicit
 * invalidation after mutations instead.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Never retry an auth or validation failure: the answer will not change,
      // and retrying only delays the error the user needs to see.
      retry: (count, error) => {
        if (error instanceof ApiError && error.status < 500) return false;
        return count < 2;
      },
    },
  },
});

export default function App() {
  // Telegram Web's frame gets no sign-in cookies, so the app would only fail there.
  if (isTelegramWebFrame()) return <TelegramWebNote />;
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <I18nProvider>
          <SocketProvider>
            <RouterProvider router={router} />
          </SocketProvider>
          {/* Popups and confirmations for every screen (lib/feedback). */}
          <FeedbackHost />
        </I18nProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
