import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { getInstallStore } from './pwa/installStore';
import { analytics } from './utils/analytics';
import { consent } from './utils/consent';

// Listen for the one-shot install event before any screen mounts.
getInstallStore();

// Consent Mode advanced: gtag always loads with regional defaults; a saved or new choice then
// updates them (cookies allowed, or cookieless pings only). Undecided keeps the regional default.
analytics.init();
const applyConsent = () => {
  const choice = consent.get();
  if (choice) analytics.setConsent(choice === 'granted');
};
applyConsent();
consent.subscribe(applyConsent);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
