const CACHE_NAME = 'golf-handicap-v2.0.0';
const STATIC_CACHE = 'golf-static-v2.0.0';
const DYNAMIC_CACHE = 'golf-dynamic-v2.0.0';

// Resources to cache immediately
const staticResources = [
  './',
  './index.html',
  './manifest.json'
];

// Dynamic resources that can be cached as needed
const dynamicResources = [
  // Add any external resources here if needed
];

// Install event - cache static resources
self.addEventListener('install', event => {
  console.log('[SW] Installing service worker version:', CACHE_NAME);
  
  event.waitUntil(
    Promise.all([
      // Cache static resources
      caches.open(STATIC_CACHE).then(cache => {
        console.log('[SW] Caching static resources');
        return cache.addAll(staticResources);
      }),
      // Pre-cache dynamic resources
      caches.open(DYNAMIC_CACHE).then(cache => {
        console.log('[SW] Preparing dynamic cache');
        return cache.addAll(dynamicResources);
      })
    ]).then(() => {
      console.log('[SW] Installation complete, skip waiting');
      return self.skipWaiting();
    })
  );
});

// Activate event - clean old caches and claim clients
self.addEventListener('activate', event => {
  console.log('[SW] Activating service worker version:', CACHE_NAME);
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      const deletePromises = cacheNames.map(cacheName => {
        // Delete old versions of caches
        if (cacheName !== STATIC_CACHE && cacheName !== DYNAMIC_CACHE) {
          console.log('[SW] Deleting old cache:', cacheName);
          return caches.delete(cacheName);
        }
      });
      
      return Promise.all(deletePromises);
    }).then(() => {
      console.log('[SW] Cache cleanup complete');
      return self.clients.claim();
    }).then(() => {
      console.log('[SW] Service worker activated and controlling all clients');
    })
  );
});

// Fetch event - serve from cache with intelligent fallback
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip cross-origin requests that aren't essential
  if (url.origin !== location.origin && !isEssentialResource(url)) {
    return;
  }
  
  event.respondWith(handleFetch(request));
});

async function handleFetch(request) {
  const url = new URL(request.url);
  
  try {
    // Strategy 1: Cache First for static resources
    if (isStaticResource(url)) {
      return await cacheFirst(request);
    }
    
    // Strategy 2: Network First for dynamic content with cache fallback
    return await networkFirst(request);
    
  } catch (error) {
    console.log('[SW] Fetch failed for:', request.url, error);
    return await handleOfflineFallback(request);
  }
}

// Cache First strategy - for static resources
async function cacheFirst(request) {
  const cachedResponse = await caches.match(request);
  
  if (cachedResponse) {
    console.log('[SW] Serving from cache:', request.url);
    return cachedResponse;
  }
  
  console.log('[SW] Cache miss, fetching from network:', request.url);
  const networkResponse = await fetch(request);
  
  // Cache the response for next time
  if (networkResponse.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, networkResponse.clone());
  }
  
  return networkResponse;
}

// Network First strategy - for dynamic content
async function networkFirst(request) {
  try {
    console.log('[SW] Trying network first for:', request.url);
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
    
  } catch (error) {
    console.log('[SW] Network failed, trying cache for:', request.url);
    const cachedResponse = await caches.match(request);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    throw error; // Re-throw to trigger offline fallback
  }
}

// Offline fallback handling
async function handleOfflineFallback(request) {
  const url = new URL(request.url);
  
  // For navigation requests, serve the main page
  if (request.mode === 'navigate' || (request.method === 'GET' && request.headers.get('accept').includes('text/html'))) {
    console.log('[SW] Serving offline fallback for navigation');
    const cachedPage = await caches.match('./index.html');
    if (cachedPage) {
      return cachedPage;
    }
  }
  
  // For other resources, return a generic offline response
  console.log('[SW] No offline fallback available for:', request.url);
  return new Response('Offline - Content not available', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain' }
  });
}

// Helper functions
function isStaticResource(url) {
  const staticExtensions = ['.html', '.css', '.js', '.ico', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.woff', '.woff2'];
  const staticPaths = ['/', '/index.html', '/manifest.json'];
  
  return staticPaths.includes(url.pathname) || 
         staticExtensions.some(ext => url.pathname.endsWith(ext));
}

function isEssentialResource(url) {
  // Define which cross-origin resources are essential for offline functionality
  const essentialDomains = [
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'cdnjs.cloudflare.com'
  ];
  
  return essentialDomains.some(domain => url.hostname.includes(domain));
}

// Handle skip waiting message from main thread
self.addEventListener('message', event => {
  console.log('[SW] Message received:', event.data);
  
  if (event.data && event.data.action === 'skipWaiting') {
    console.log('[SW] Skipping waiting...');
    self.skipWaiting();
  }
});

// Background sync for data persistence when online
self.addEventListener('sync', event => {
  console.log('[SW] Background sync triggered:', event.tag);
  
  if (event.tag === 'background-sync') {
    event.waitUntil(doBackgroundSync());
  }
});

async function doBackgroundSync() {
  try {
    console.log('[SW] Performing background sync...');
    // Here you could sync any pending data when the device comes back online
    // For this golf app, we mainly use localStorage which doesn't need syncing
    // But you could implement course data backup/restore here if needed
    
    // Example: Notify all clients that sync is complete
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({ 
        action: 'sync-complete',
        message: 'Data synchronized successfully' 
      });
    });
    
    return Promise.resolve();
  } catch (error) {
    console.error('[SW] Background sync failed:', error);
    return Promise.reject(error);
  }
}

// Push notifications support (for future features)
self.addEventListener('push', event => {
  console.log('[SW] Push notification received:', event);
  
  const options = {
    body: event.data ? event.data.text() : 'Nueva actualización disponible',
    icon: './icons/apple-touch-icon-192x192.png',
    badge: './icons/favicon-32x32.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 'golf-notification'
    },
    actions: [
      {
        action: 'open-app',
        title: 'Abrir App',
        icon: './icons/favicon-32x32.png'
      }
    ]
  };

  event.waitUntil(
    self.registration.showNotification('Golf Handicap Calculator', options)
  );
});

// Notification click handling
self.addEventListener('notificationclick', event => {
  console.log('[SW] Notification clicked:', event);
  
  event.notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(clients => {
      // Check if app is already open
      for (let client of clients) {
        if (client.url.includes('index.html') && 'focus' in client) {
          return client.focus();
        }
      }
      
      // Open new window if app is not open
      if (self.clients.openWindow) {
        return self.clients.openWindow('./index.html');
      }
    })
  );
});

// Error handling
self.addEventListener('error', event => {
  console.error('[SW] Service Worker error:', event.error);
});

self.addEventListener('unhandledrejection', event => {
  console.error('[SW] Unhandled promise rejection:', event.reason);
});

// Periodic background sync (if supported)
self.addEventListener('periodicsync', event => {
  console.log('[SW] Periodic sync triggered:', event.tag);
  
  if (event.tag === 'course-data-backup') {
    event.waitUntil(performPeriodicSync());
  }
});

async function performPeriodicSync() {
  try {
    console.log('[SW] Performing periodic sync...');
    // Implement periodic data backup or cleanup here if needed
    return Promise.resolve();
  } catch (error) {
    console.error('[SW] Periodic sync failed:', error);
    return Promise.reject(error);
  }
}

console.log('[SW] Service Worker script loaded successfully - Version:', CACHE_NAME);