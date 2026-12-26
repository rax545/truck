/* বান্দরবান এক্সপ্রেস — Service Worker (offline support)
   App shell is precached; GLB models/mp3s are cached
   runtime-first with immutable lifetime. Live FM audio
   streams are never intercepted. Bump VERSION to update. */
var VERSION = 'bbx-v21-0';
var CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'vendor/three.min.js',
  'vendor/tailwind.css',
  'js/sound-v2.js',
  'js/traffic.js',
  'js/chase.js',
  'js/drift-career.js',
  'js/garage-visual.js',
  'js/truck-mod.js',
  'js/flood.js',
  'js/ghost.js',
  'js/pwa.js',
  'js/phase-a.js',
  'js/phase-b.js',
  'js/phase-c.js',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon.svg',
  'assets/helper_warn.mp3',
  'assets/helper_fell.mp3',
  'map.html',
  'map-data/bd-places.json',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/peerjs/peerjs.min.js',
  'js/convoy.js',
  'js/progress.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      // cache each file independently so one failure can't block the shell
      return Promise.all(CORE.map(function (u) {
        return cache.add(u).catch(function () { /* optional asset */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== VERSION) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isImmutableAsset(url) {
  return /\.(glb|mp3|png|svg)$/i.test(url.pathname) ||
         url.pathname.indexOf('/vendor/') >= 0 ||
         url.pathname.indexOf('/js/') >= 0;
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // never touch cross-origin streams (live FM radio) or other origins
  if (url.origin !== self.location.origin) return;

  // navigations: network-first, fall back to cached shell (offline play)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put('index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('index.html');
      })
    );
    return;
  }

  // immutable assets: cache-first, then network + store
  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            var copy = res.clone();
            caches.open(VERSION).then(function (c) { c.put(req, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  // everything else same-origin: stale-while-revalidate
  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
