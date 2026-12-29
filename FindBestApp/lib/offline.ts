import { SITE_NAME } from "./site.ts";

// 끊긴 때의 안내와 서비스 워커(W-7b-1, W-7b-2). `/sw.js`(app/sw.js/route.ts)가 내는 글과 `app/layout.tsx`가 넣는 등록 글이 여기 있다.
// 워커는 캐시에 아무것도 넣지 않는다. 받아 둔 교시를 꺼내고 지울 뿐이고, 넣는 일은 `lib/offline-save.ts`가 한다.
// 안내의 HTML은 워커 안의 글이고 바깥 자원을 부르지 않는다.

/** 켠 빌드의 모든 쪽에 넣는 등록 글. 워커가 없거나 막힌 브라우저에서는 조용히 넘어간다. */
export const REGISTER_WORKER = 'navigator.serviceWorker?.register("/sw.js").catch(()=>{})';

const TITLE = "연결이 끊겨 화면을 열지 못했습니다";
/** 안내에서 받아 둔 교시의 목록이 들어가는 자리. */
const LIST = "<!--받아 둔 교시-->";

/** 색과 폭은 사이트의 것(`app/layout.tsx`, `app/globals.css`의 `--container-page`)과 같다. 바꾸면 함께 바꾼다. */
const OFFLINE_PAGE = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a">
<title>${TITLE} | ${SITE_NAME}</title>
<style>
* { box-sizing: border-box; margin: 0; }
body { background: #fff; color: #171717; font: 1rem/1.5 system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; }
main { display: flex; flex-direction: column; justify-content: center; gap: 0.75rem; max-width: 36rem; min-height: 100vh; min-height: 100dvh; margin: 0 auto; padding: 4rem 1.25rem; text-align: center; word-break: keep-all; overflow-wrap: anywhere; }
h1 { font-size: 1.5rem; line-height: 1.35; text-wrap: balance; }
h2 { margin-top: 1.5rem; font-size: 1.125rem; }
ul { display: flex; flex-direction: column; gap: 0.75rem; padding: 0; list-style: none; }
a { display: flex; flex-direction: column; justify-content: center; min-height: 4rem; padding: 0.75rem 1rem; border: 1px solid #737373; border-radius: 0.75rem; color: inherit; font-weight: 600; text-decoration: none; }
a span { font-size: 0.875rem; font-weight: 400; }
button { min-height: 3rem; margin-top: 0.75rem; padding: 0.75rem; border: 0; border-radius: 0.5rem; background: #171717; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
@media (prefers-color-scheme: dark) {
  body { background: #0a0a0a; color: #f5f5f5; }
  button { background: #f5f5f5; color: #0a0a0a; }
}
</style>
</head>
<body>
<main>
<p>${SITE_NAME}</p>
<h1>${TITLE}</h1>
<p>이 브라우저에 저장된 답과 기록은 그대로 있습니다. 인터넷에 다시 연결한 뒤 아래 단추를 눌러 주세요.</p>
<button type="button" onclick="location.reload()">다시 열기</button>
${LIST}
</main>
</body>
</html>
`;

/**
 * 켠 빌드의 워커. 쪽을 여는 요청은 늘 서버에 먼저 묻는다. 서버에 닿지 못하거나 서버가 5xx이면 받아 둔 교시를 내고,
 * 받아 둔 것이 없으면 안내(5xx는 서버의 응답 그대로)를 낸다. 그 밖의 응답은 404도 그대로 두되, 그 교시가 없어졌거나
 * 저장하지 말라는 응답이면 받아 둔 것을 지운다. 무료였다가 잠긴 회차가 그렇다.
 * 새 워커가 와도 열린 쪽을 다시 읽히지 않는다(풀던 화면이 끊긴다).
 */
const WORKER = `// 쪽을 열 때 서버에 먼저 묻고, 닿지 못하면 받아 둔 교시나 안내를 보인다. 캐시에 아무것도 넣지 않는다.
const PAGE = ${JSON.stringify(OFFLINE_PAGE)};
const saved = (path) => caches.match(path, { cacheName: "saved:" + path }).catch(() => undefined);

async function guide() {
  const items = [];
  try {
    for (const name of (await caches.keys()).sort()) {
      const path = name.slice(6);
      const response = name.startsWith("saved:") ? await saved(path) : undefined;
      if (response === undefined) continue;
      const at = new Date(Number(response.headers.get("X-Saved-At")));
      const day = at.getFullYear() + "년 " + (at.getMonth() + 1) + "월 " + at.getDate() + "일에 받음";
      items.push('<li><a href="' + path + '">' + decodeURIComponent(response.headers.get("X-Saved-Title")) + " <span>" + day + "</span></a></li>");
    }
  } catch {}
  const list = items.length === 0 ? "" : "<h2>받아 둔 교시</h2><ul>" + items.join("") + "</ul>";
  return new Response(PAGE.replace("${LIST}", () => list), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function page(request) {
  const { pathname } = new URL(request.url);
  let response;
  try {
    response = await fetch(request);
  } catch {
    return (await saved(pathname)) ?? guide();
  }
  if (response.status >= 500) return (await saved(pathname)) ?? response;
  const closed = response.status === 200 && /private|no-store/i.test(response.headers.get("Cache-Control") ?? "");
  if (closed || response.status === 404 || response.status === 410) await caches.delete("saved:" + pathname).catch(() => false);
  return response;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.destination === "document") event.respondWith(page(request));
  else if (request.url.startsWith(self.location.origin + "/_next/static/")) {
    // 조각의 이름은 내용에서 나온다. 받아 둔 것이 있으면 서버의 것과 같다.
    event.respondWith(caches.match(request).catch(() => undefined).then((piece) => piece ?? fetch(request)));
  }
});
`;

/**
 * 끈 빌드의 빈 워커. 켠 적이 있는 브라우저에서 앞의 워커를 밀어내고, 캐시를 모두 지우고, 등록을 스스로 푼다.
 * `/sw.js`를 없애면 앞의 워커가 그대로 남으므로, 끈 빌드도 이 글을 같은 주소에 낸다.
 */
const EMPTY_WORKER = `// 오프라인 안내를 껐다. 캐시를 모두 지우고 등록을 푼다.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .finally(() => self.registration.unregister()),
  );
});
`;

/** `/sw.js`의 글. */
export const workerSource = (enabled: boolean): string => (enabled ? WORKER : EMPTY_WORKER);
