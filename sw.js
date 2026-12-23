/* 마케팅 대시보드 서비스 워커 — v1.6
   · HTML(내비게이션 / .html / '/')은 항상 네트워크 우선 → 최신 index.html 반영, 실패 시에만 캐시 폴백
   · Apps Script 등 외부 API(script.google.com / script.googleusercontent.com) 요청은 가로채지 않고 그대로 통과
     (SW가 302 리다이렉트·CORS 응답을 감싸지 않아 모바일 Safari/PWA에서도 안전)
   · 아이콘·매니페스트 등 정적 자원만 캐시 우선
   · 캐시 이름을 올릴 때마다(v1.1 → v1.2 → v1.3 → v1.4 → v1.5 → v1.6) activate 단계에서 옛 캐시 자동 삭제 + skipWaiting/clients.claim으로 즉시 교체
*/
const CACHE_NAME = 'marketing-dashboard-v1.6';
const STATIC_ASSETS = [
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => Promise.all(
        STATIC_ASSETS.map(u =>
          c.add(new Request(u, { cache: 'reload' })).catch(() => {})
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = keys.filter(k => k !== CACHE_NAME);
    await Promise.all(stale.map(k => caches.delete(k)));
    await self.clients.claim();
    // 옛 버전(v1.1 cache-first) 캐시가 있던 기기: 그 캐시로 열린 페이지가 있으면
    // 새 워커 제어 하에 한 번 다시 불러와 최신 HTML을 받게 한다. (첫 설치 기기는 새로고침 없음)
    if (stale.length) {
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        try { client.navigate(client.url).catch(() => {}); } catch (err) { /* 무시 */ }
      }
    }
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isNavigation(request) {
  if (request.mode === 'navigate') return true;
  const p = new URL(request.url).pathname;
  return p.endsWith('/') || p.endsWith('.html') || p.endsWith('.htm');
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // 내비게이션 요청의 redirect:manual 특성과 무관하게 최신 HTML을 받아온다.
    const fresh = await fetch(new Request(request.url, {
      cache: 'no-store',
      redirect: 'follow',
      credentials: 'same-origin'
    }));
    if (fresh && fresh.ok && fresh.type === 'basic') {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const cached = (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./'));
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh && fresh.ok && fresh.type === 'basic') {
    cache.put(request, fresh.clone()).catch(() => {});
  }
  return fresh;
}

self.addEventListener('fetch', e => {
  const request = e.request;
  if (request.method !== 'GET') return; // POST 등은 서비스 워커가 손대지 않고 그대로 통과

  const url = new URL(request.url);
  // 외부 API(Apps Script 등)는 가로채지 않는다 → 캐시·리다이렉트 간섭 없이 브라우저가 직접 처리
  if (url.origin !== self.location.origin) return;

  if (isNavigation(request)) {
    e.respondWith(networkFirst(request));
    return;
  }
  e.respondWith(cacheFirst(request));
});
