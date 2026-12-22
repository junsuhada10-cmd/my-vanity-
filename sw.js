// ===== service worker: 인터넷이 끊겨도 앱 화면이 열리게 해 주는 파일 =====
// 브라우저가 이 파일을 앱 뒤편에서 따로 돌린다.
// 1) 처음 열 때 앱 파일들을 휴대폰 안(캐시 = 임시 보관함)에 복사해 둔다.
// 2) 인터넷이 되면 늘 새 파일을 받아 쓰고, 받은 것을 보관함에도 새로 넣는다.
// 3) 인터넷이 끊기면 보관함에 있는 파일로 화면을 연다.
// 화장품·사진 기록은 원래부터 브라우저 안(localStorage, IndexedDB)에 있어서 인터넷과 상관없다.

// 앱 파일을 새로 추가하면 아래 목록에도 넣고, 버전 숫자를 하나 올린다.
const CACHE_NAME = "my-vanity-v10";
const APP_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./order.js",
  "./app.js",
  "./ingredients.js",
  "./analysis.js",
  "./ai-summary.js",
  "./sellers.js",
  "./title-reader.js",
  "./price.js",
  "./sales.js",
  "./restock.js",
  "./sync-config.js",
  "./sync.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

// 설치될 때: 앱 파일을 보관함에 복사
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES))
  );
  self.skipWaiting(); // 새 버전이 있으면 바로 바꿔 끼움
});

// 켜질 때: 예전 버전 보관함은 지움
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// 파일을 요청할 때: 인터넷 먼저, 안 되면 보관함
self.addEventListener("fetch", (event) => {
  const request = event.request;
  // 우리 앱 파일을 읽는 요청만 다룸 (다른 사이트, 저장 요청 등은 그대로 통과)
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  // 서버 함수(/api/...) 답은 보관하지 않음: 늘 서버에 직접 물어봄
  if (new URL(request.url).pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          // 화면(페이지)을 열려는데 보관함에 없으면 첫 화면을 대신 보여 줌
          if (request.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        })
      )
  );
});
