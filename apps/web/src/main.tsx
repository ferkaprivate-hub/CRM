// First: paints the remembered theme before anything renders.
import './lib/theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { startGoogleAds } from './lib/googleAds';
import './index.css';

// Production's public pages only; see lib/googleAds.ts.
startGoogleAds();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
