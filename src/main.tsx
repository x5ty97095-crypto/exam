import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Service Worker for offline PWA caching (auto-updates silently when online)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Silently ignore in restricted preview iframes without blocking app startup
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
