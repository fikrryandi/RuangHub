import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { initPwaInstallListener } from './hooks/usePwaInstall';
import { registerServiceWorker } from './utils/pwaPush';

// Tangkap event install PWA sedini mungkin & daftarkan Service Worker untuk mode Aplikasi + Background Push
initPwaInstallListener();
registerServiceWorker();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
