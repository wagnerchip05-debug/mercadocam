import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Register the service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Service Workers require HTTP/HTTPS and cannot be registered from blob: URLs (common in preview environments)
    if (window.location.protocol === 'blob:' || window.location.protocol === 'data:') {
      console.log('Service Worker registration skipped due to unsupported protocol:', window.location.protocol);
      return;
    }

    try {
      // Construct the SW URL manually to avoid "Invalid URL" errors with new URL()
      // in environments where window.location.href might be problematic, 
      // while still avoiding origin mismatch issues caused by <base> tags.
      const basePath = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
      const swUrl = `${window.location.protocol}//${window.location.host}${basePath}sw.js`;
      
      navigator.serviceWorker.register(swUrl).then(registration => {
        console.log('ServiceWorker registered with scope:', registration.scope);
      }).catch(error => {
        console.error('ServiceWorker registration failed:', error);
      });
    } catch (e) {
      console.error('Error registering service worker:', e);
    }
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);