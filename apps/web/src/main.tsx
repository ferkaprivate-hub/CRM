// First: paints the remembered theme before anything renders.
import './lib/theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { startGoogleAds } from './lib/googleAds';
import { startTelegram } from './lib/telegram';
import './index.css';

// Opened from a Telegram bot's menu button: Telegram's script first, so the
// app starts inside Telegram knowing it is there. Resolves at once otherwise.
void startTelegram().then(() => {
  // Production's public pages only, and never inside Telegram; see lib/googleAds.ts.
  startGoogleAds();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
