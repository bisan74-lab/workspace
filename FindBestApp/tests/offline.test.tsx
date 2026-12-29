// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as site from "@/lib/site";
import { FakeCaches } from "./fake-caches";

// 오프라인 안내(W-7b-1)와 받아 둔 교시를 꺼내고 지우는 워커(W-7b-2). 워커는 빌드가 내는 글을 그대로 가짜 브라우저에서 돌려 본다. 진짜 브라우저로는 `e2e/offline.spec.ts`가 본다.

/** 스위치를 `enabled`로 둔 빌드의 `/sw.js` 응답, 그 글, 뿌리 레이아웃의 HTML. */
async function build(enabled: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/site", () => ({ ...site, OFFLINE_ENABLED: enabled }));
  const route = await import("@/app/sw.js/route");
  const { default: RootLayout } = await import("@/app/layout");
  const response = route.GET();
  return { route, response, worker: await response.text(), html: renderToStaticMarkup(<RootLayout>본문</RootLayout>) };
}

interface WorkerEvent {
  request?: { method: string; destination: string; url: string };
  respondWith?: (response: Promise<Response>) => void;
  waitUntil?: (work: Promise<unknown>) => void;
}

const ORIGIN = "https://example.test";

/** 워커의 글을 돌린다. `names`는 이미 있는 캐시 묶음이다. */
function run(source: string, { names = [] as string[], caches = new FakeCaches(), fetch = vi.fn() } = {}) {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  for (const name of names) void caches.open(name);
  const self = {
    addEventListener: (type: string, listener: (event: WorkerEvent) => void) => listeners.set(type, listener),
    skipWaiting: vi.fn(),
    registration: { unregister: vi.fn(async () => true) },
    location: { origin: ORIGIN },
  };
  new Function("self", "caches", "fetch", source)(self, caches, fetch);
  /** 요청 하나를 넘긴다. 워커가 건드리지 않으면 undefined다. */
  const ask = async (request: NonNullable<WorkerEvent["request"]>) => {
    let answer: Promise<Response> | undefined;
    listeners.get("fetch")?.({ request, respondWith: (given) => (answer = given) });
    return answer;
  };
  return { listeners, self, caches, fetch, ask };
}

const open = (path: string) => ({ method: "GET", destination: "document", url: ORIGIN + path });
const OPEN = open("/");
const offline = () => vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")));

/** 켠 워커가 끊긴 때 내는 안내. */
async function offlinePage(caches = new FakeCaches()) {
  const response = await run((await build(true)).worker, { caches, fetch: offline() }).ask(OPEN);
  if (response === undefined) throw new Error("워커가 쪽을 여는 요청을 받지 않았다");
  return { response, html: await response.text() };
}

/** 받아 둔 교시 셋. 받은 날은 이 컴퓨터의 시간대로 2026년 3월 5일, 6일, 7일이다. */
const SAVED = ["/exam/2026/1-1/cbt", "/exam/2026/2-1/cbt", "/exam/2026/2-2/cbt"];
async function threeSaved(): Promise<FakeCaches> {
  const caches = new FakeCaches();
  for (const [index, path] of SAVED.entries()) {
    const cache = await caches.open(`saved:${path}`);
    await cache.put(`/_next/static/chunks/${index}.js`, new Response(`조각 ${index}`));
    const headers = {
      "X-Saved-At": String(new Date(2026, 2, 5 + index, 23, 59).getTime()),
      "X-Saved-Title": encodeURIComponent(`가 &amp; 나 ${index}교시 풀기`),
    };
    await cache.put(path, new Response(`받아 둔 ${index}`, { headers }));
  }
  return caches;
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.doUnmock("@/lib/site"));

test("저장소의 값은 끔이다", () => {
  expect(site.OFFLINE_ENABLED).toBe(false);
  // 푸는 화면이 받아 두는 단추를 가르는 값도 이 상수에서 온다. 환경 변수로는 켜지지 않는다.
  vi.stubEnv("OFFLINE_ENABLED", "true");
  expect(site.buildEnv().OFFLINE_ENABLED).toBe("false");
  vi.unstubAllEnvs();
});

test("켠 빌드의 쪽만 워커를 등록한다", async () => {
  const off = await build(false);
  expect(off.html).toContain("본문");
  expect(off.html).not.toMatch(/<script|serviceWorker|sw\.js/);
  const on = await build(true);
  expect(on.html).toContain('<script>navigator.serviceWorker?.register("/sw.js").catch(()=>{})</script>');
});

test.each([true, false])("/sw.js는 빌드할 때 굳고, 자바스크립트이고, 늘 다시 묻게 한다(켬: %s)", async (enabled) => {
  const { route, response, worker } = await build(enabled);
  expect(route.dynamic).toBe("force-static");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("no-cache");
  // 열린 쪽을 붙잡거나 다시 읽히지 않는다. 풀던 화면이 끊긴다.
  expect(worker).not.toMatch(/claim|navigate/);
  const { self, listeners } = run(worker);
  listeners.get("install")?.({});
  expect(self.skipWaiting).toHaveBeenCalledOnce();
});

test("빈 워커는 요청을 듣지 않고, 캐시를 모두 지운 뒤 등록을 푼다", async () => {
  const { worker } = await build(false);
  expect(worker).not.toMatch(/fetch|respondWith/);
  const { self, caches, listeners } = run(worker, { names: ["saved:x", "saved:y"] });
  expect([...listeners.keys()].sort()).toEqual(["activate", "install"]);
  let work: Promise<unknown> | undefined;
  listeners.get("activate")?.({ waitUntil: (given) => (work = given) });
  expect(self.registration.unregister).not.toHaveBeenCalled();
  await work;
  expect(await caches.keys()).toEqual([]);
  expect(self.registration.unregister).toHaveBeenCalledOnce();
});

test("캐시를 지우지 못해도 등록은 푼다", async () => {
  const { self, caches, listeners } = run((await build(false)).worker, { names: ["saved:x"] });
  caches.delete = async () => Promise.reject(new Error("지우지 못함"));
  let work: Promise<unknown> | undefined;
  listeners.get("activate")?.({ waitUntil: (given) => (work = given) });
  await expect(work).rejects.toThrow("지우지 못함");
  expect(self.registration.unregister).toHaveBeenCalledOnce();
});

test("켠 워커는 서버에 먼저 묻고, 서버의 응답은 404와 500도 그대로 준다", async () => {
  const { worker } = await build(true);
  for (const status of [200, 404, 500]) {
    const served = new Response("서버의 글", { status });
    const { ask, fetch } = run(worker, { fetch: vi.fn(async () => served) });
    expect(await ask(OPEN)).toBe(served);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(OPEN);
  }
});

test("켠 워커는 쪽을 여는 요청과 조각만 받고, 캐시에 넣는 코드가 없다", async () => {
  const { worker } = await build(true);
  const { ask, fetch } = run(worker, { fetch: offline() });
  for (const destination of ["", "script", "style", "image", "manifest"]) {
    expect(await ask({ ...OPEN, destination })).toBeUndefined();
    expect(await ask({ ...OPEN, destination, url: "https://other.test/_next/static/chunks/0.js" })).toBeUndefined();
  }
  expect(await ask({ ...open("/exam/2026/1-1/answers.json"), destination: "" })).toBeUndefined();
  expect(await ask({ ...OPEN, method: "POST" })).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(worker).not.toMatch(/\.\s*(put|add|addAll)\b|\[["'`]/);
});

test("조각은 받아 둔 것이 있으면 그것을, 없거나 캐시가 고장 났으면 서버의 것을 준다", async () => {
  const { worker } = await build(true);
  const served = new Response("서버의 조각");
  const piece = (name: string) => ({ method: "GET", destination: "script", url: `${ORIGIN}/_next/static/chunks/${name}` });
  const { ask, fetch, caches } = run(worker, { caches: await threeSaved(), fetch: vi.fn(async () => served) });
  expect(await (await ask(piece("1.js")))?.text()).toBe("조각 1");
  expect(fetch).not.toHaveBeenCalled();
  expect(await ask(piece("9.js"))).toBe(served);
  caches.match = async () => Promise.reject(new Error("고장"));
  expect(await ask(piece("1.js"))).toBe(served);
});

test("끊겼거나 서버가 5xx이면 받아 둔 교시를 내고, 묶음은 바이트까지 그대로다", async () => {
  const { worker } = await build(true);
  for (const status of [null, 500, 502, 503]) {
    const caches = await threeSaved();
    const before = await caches.dump();
    const served = new Response("서버의 글", { status: status ?? 200 });
    const { ask } = run(worker, { caches, fetch: status === null ? offline() : vi.fn(async () => served) });
    expect(await (await ask(open(`${SAVED[1]}?x=1`)))?.text(), String(status)).toBe("받아 둔 1");
    expect(await caches.dump(), String(status)).toEqual(before);
    // 받아 두지 않은 쪽은 5xx이면 서버의 응답, 끊겼으면 안내다.
    const other = await ask(open("/exam/2026/1-1"));
    if (status === null) expect(await other?.text()).toContain("<h2>받아 둔 교시</h2>");
    else expect(other).toBe(served);
  }
});

const CLOSED: [string, ResponseInit][] = [
  ["404", { status: 404 }],
  ["410", { status: 410 }],
  ["200에 no-store", { headers: { "Cache-Control": "no-store" } }],
  ["200에 private", { headers: { "Cache-Control": "private, no-cache, max-age=0" } }],
];

test.each(CLOSED)("무료였다가 잠긴 회차(%s): 그 묶음만 지우고 서버의 응답을 준다", async (_, init) => {
  const caches = await threeSaved();
  const served = new Response("바뀐 글", init);
  const { ask } = run((await build(true)).worker, { caches, fetch: vi.fn(async () => served) });
  expect(await ask(open(SAVED[1]))).toBe(served);
  expect(await caches.keys()).toEqual([`saved:${SAVED[0]}`, `saved:${SAVED[2]}`]);
});

test("연결된 채 여는 무료 쪽은 서버의 것이고 받아 둔 것은 그대로다", async () => {
  const caches = await threeSaved();
  const before = await caches.dump();
  const served = new Response("새 글", { headers: { "Cache-Control": "s-maxage=31536000" } });
  const { ask } = run((await build(true)).worker, { caches, fetch: vi.fn(async () => served) });
  expect(await ask(open(SAVED[0]))).toBe(served);
  expect(await caches.dump()).toEqual(before);
});

test("안내에 받아 둔 교시의 이름과 받은 날과 링크가 있고, 받은 것이 없으면 목록에 관한 글이 없다", async () => {
  const caches = await threeSaved();
  // 받다가 만 묶음과 다른 이름의 묶음은 목록에 없다.
  await caches.open("saved:/exam/2025/1-1/cbt");
  await (await caches.open("other")).put("/x", new Response("x"));
  const { html } = await offlinePage(caches);
  expect(html).toContain(
    "<h2>받아 둔 교시</h2><ul>" +
      SAVED.map(
        (path, index) => `<li><a href="${path}">가 &amp; 나 ${index}교시 풀기 <span>2026년 3월 ${5 + index}일에 받음</span></a></li>`,
      ).join("") +
      "</ul>",
  );
  expect(html).not.toMatch(/2025|<!--/);

  const { html: empty } = await offlinePage();
  expect(empty).not.toMatch(/받아 둔|받음|<li|<h2|<!--/);
  const broken = new FakeCaches();
  broken.keys = async () => Promise.reject(new Error("고장"));
  expect((await offlinePage(broken)).html).toBe(empty);
});

test("끊긴 때의 안내는 상태 200의 한글 화면이고 검색에 나오지 않는다", async () => {
  const { response, html } = await offlinePage();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(html).toContain('<html lang="ko">');
  expect(html).toContain('<meta name="robots" content="noindex">');
  expect(html).toContain(`<title>연결이 끊겨 화면을 열지 못했습니다 | ${site.SITE_NAME}</title>`);
  expect(html).toContain("<h1>연결이 끊겨 화면을 열지 못했습니다</h1>");
  expect(html).toContain("이 브라우저에 저장된 답과 기록은 그대로 있습니다.");
  expect(html).toMatch(/<button[^>]*onclick="location\.reload\(\)"[^>]*>다시 열기<\/button>/);
});

test("안내는 바깥 자원을 부르지 않고, 공단으로 오인될 말이 없다", async () => {
  const { html } = await offlinePage();
  expect(html).not.toMatch(/https?:|\bsrc=|\bhref=|url\(|@import|<link/);
  expect(html).not.toMatch(/공단|산업인력|큐넷|Q-?Net|HRDK|공식/i);
});
