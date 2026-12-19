import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { backDepth, onBackChange, popBack } from '@/lib/backStack';
import { useTelegramApp } from '@/lib/telegram';

/**
 * Telegram's Back button, in the Telegram Mini App only (renders nothing).
 *
 * It shows whenever "back" has somewhere to go inside the app: an open dialog
 * or menu (closed first, newest first; see `lib/backStack`), or an earlier page
 * of this visit, the same history the browser's back button walks. On the
 * first page it hides, and Telegram's own close takes over. The phone's back
 * key inside Telegram presses it too.
 */
export function TelegramBridge() {
  const telegram = useTelegramApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [depth, setDepth] = useState(backDepth);
  useEffect(() => onBackChange(() => setDepth(backDepth())), []);

  // React Router numbers this visit's history entries; 0 is where it began.
  const pageIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const canGoBack = depth > 0 || pageIndex > 0;
  const supported = Boolean(telegram?.isVersionAtLeast('6.1'));

  useEffect(() => {
    if (!telegram || !supported) return;
    if (canGoBack) telegram.BackButton.show();
    else telegram.BackButton.hide();
  }, [telegram, supported, canGoBack, location.key]);

  useEffect(() => {
    if (!telegram || !supported) return;
    const back = () => {
      if (!popBack()) navigate(-1);
    };
    telegram.BackButton.onClick(back);
    return () => telegram.BackButton.offClick(back);
  }, [telegram, supported, navigate]);

  return null;
}
