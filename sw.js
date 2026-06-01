const CACHE_NAME = 'mercadocam-cache-v11';

// All local files + root path
const APP_SHELL_URLS = [
  './',
  './index.html',
  './index.tsx',
  './App.tsx',
  './types.ts',
  './hooks/useShoppingSession.ts',
  './hooks/usePriceHistory.ts',
  './services/geminiService.ts',
  './services/categoryService.ts',
  './data/categoryRules.ts',
  './data/productFamilyRules.ts',
  './data/produceData.ts',
  './utils/currency.ts',
  './screens/HomeScreen.tsx',
  './screens/HistoryScreen.tsx',
  './screens/PriceHistoryScreen.tsx',
  './screens/ConfirmItemScreen.tsx',
  './screens/AnalyticsDashboardScreen.tsx',
  './screens/HelpScreen.tsx',
  './screens/SettingsScreen.tsx',
  './screens/ProfileScreen.tsx',
  './screens/LoginScreen.tsx',
  './screens/RegisterScreen.tsx',
  './components/ChatMessage.tsx',
  './components/FinalPurchaseSummaryScreen.tsx',
  './components/NeonCart.tsx',
  './components/TrueFocusMercadoCam.tsx',
  './components/PrimaryGradientButton.tsx',
  './components/QuantityStepper.tsx',
  './components/SegmentedControl.tsx',
  './components/ItemDetailsModal.tsx'
];

self.addEventListener('install', (event) => {
  // Pre-cache the app shell. We don't cache CDN assets here because
  // we don't know the full list of URLs requested by the import map.
  // They will be cached on first use in the 'fetch' event.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('Service Worker: Caching App Shell');
      return cache.addAll(APP_SHELL_URLS);
    })
  );
});

self.addEventListener('activate', (event) => {
  // Clean up old caches
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('Service Worker: Deleting old cache', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});

self.addEventListener('fetch', (event) => {
  // Use a cache-first strategy for all requests.
  // This makes the app load fast and work offline.
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      // If we find a match in the cache, return it.
      if (cachedResponse) {
        return cachedResponse;
      }
      
      // If no match, fetch from the network.
      return fetch(event.request).then((networkResponse) => {
        // Clone the response because it's a stream and can only be consumed once.
        const responseToCache = networkResponse.clone();
        
        // Open the cache and add the new response.
        // We only cache successful GET requests.
        if (event.request.method === 'GET' && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
        }
        
        // Return the network response.
        return networkResponse;
      }).catch(() => {
          // If network fetch fails and it's a navigation request,
          // return the main index.html as a fallback.
          if (event.request.mode === 'navigate') {
              return caches.match('./index.html');
          }
      });
    })
  );
});