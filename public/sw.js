/* Астрея — service worker.
   Стратегии:
   - навигация: network-first с фолбэком на кэш (чтобы офлайн открывался шелл);
   - ассеты (js/css/webp/png/svg/шрифты): cache-first, т.к. имена файлов хэшированные;
     арт боевой арены лежит в blood-art/<hash>/... и тоже кэшируется cache-first;
   - всё остальное: просто сеть.
   При обновлении билда меняется CACHE_VERSION — старые кэши вычищаются. */
const CACHE_VERSION = 'grenka-v11';
const RUNTIME = `${CACHE_VERSION}-runtime`;

// 5.6 «Что нового»: список изменений этой версии. Страница получает его от свежего
// service worker после controllerchange (MessageChannel) — так старая вкладка узнаёт
// о том, что именно поменялось в новой версии, не скачивая новый бандл заранее.
const RELEASE = {
  version: CACHE_VERSION,
  title: 'Обновление игры',
  items: [
    'Доступность: фокус-ловушка в диалогах, возврат фокуса, ESC, стрелки в сетке героев и на досках',
    'Единые пустые состояния: поиск героев, лента боёв, журнал лиги, сейвы, реликвии Лабиринта',
    'Видимые лимиты: AFK-кап 12 ч и счётчик мгновенных наград N/3 прямо на кнопке',
    'Плавные анимации закрытия окон и подсветка фокуса в цветах игры',
    'Внутреннее: код разделён на модули — игра стала быстрее заводиться и стабильнее держать кадры',
  ],
};

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './blood-battle.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // PRECACHE конкретных файлов не должен ронять установку целиком
      Promise.allSettled(PRECACHE.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  const port = event.ports && event.ports[0];
  if (event.data && event.data.type === 'get-release' && port) {
    port.postMessage(RELEASE);
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

const isAsset = (url) =>
  /\/assets\/|\/src\/assets\/|\/models\/|\.(?:js|css|webp|png|jpg|jpeg|svg|woff2?|ttf|json|glb|gltf)$/i.test(url.pathname);

// Боевая арена — отдельный документ внутри iframe. Кэшируем её под своим ключом,
// чтобы навигация iframe не перетирала закэшированный index.html оболочки.
const isBattlePage = (url) => /\/blood-battle\.html$/.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    return;
  }

  // Боевая арена: network-first, офлайн — из кэша (в т.ч. предзагрузка при install)
  if (isBattlePage(url)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./blood-battle.html')))
    );
    return;
  }

  // Навигация оболочки: свежий HTML, офлайн — из кэша
  if (req.mode === 'navigate') {
    const isShell =
      url.pathname === new URL('./', self.location.href).pathname ||
      /\/index\.html$/.test(url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isShell && res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Ассеты: cache-first
  if (isAsset(url)) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
