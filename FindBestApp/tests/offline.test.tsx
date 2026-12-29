// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as site from "@/lib/site";

// 오프라인 안내(W-7b-1). 워커는 빌드가 내는 글을 그대로 가짜 브라우저에서 돌려 본다. 진짜 브라우저로는 `e2e/offline.spec.ts`가 본다.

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
  request?: { method: string; destination: string };
  respondWith?: (response: Promise<Response>) => void;
  waitUntil?: (work: Promise<unknown>) => void;
}

/** 워커의 글을 돌린다. `names`는 이미 있는 캐시 묶음이다. */
function run(source: string, { names = [] as string[], fetch = vi.fn() } = {}) {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const kept = new Set(names);
  const self = {
    addEventListener: (type: string, listener: (event: WorkerEvent) => void) => listeners.set(type, listener),
    skipWaiting: vi.fn(),
    registration: { unregister: vi.fn(async () => true) },
  };
  const caches = { keys: async () => [...kept], delete: vi.fn(async (name: string) => kept.delete(name)) };
  new Function("self", "caches", "fetch", source)(self, caches, fetch);
  /** 요청 하나를 넘긴다. 워커가 건드리지 않으면 undefined다. */
  const ask = async (request: NonNullable<WorkerEvent["request"]>) => {
    let answer: Promise<Response> | undefined;
    listeners.get("fetch")?.({ request, respondWith: (given) => (answer = given) });
    return answer;
  };
  return { listeners, kept, self, caches, fetch, ask };
}

const OPEN = { method: "GET", destination: "document" };
const offline = () => vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")));

/** 켠 워커가 끊긴 때 내는 안내. */
async function offlinePage() {
  const response = await run((await build(true)).worker, { fetch: offline() }).ask(OPEN);
  if (response === undefined) throw new Error("워커가 쪽을 여는 요청을 받지 않았다");
  return { response, html: await response.text() };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.doUnmock("@/lib/site"));

test("저장소의 값은 끔이다", () => {
  expect(site.OFFLINE_ENABLED).toBe(false);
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
  const { self, kept, listeners } = run(worker, { names: ["saved:x", "saved:y"] });
  expect([...listeners.keys()].sort()).toEqual(["activate", "install"]);
  let work: Promise<unknown> | undefined;
  listeners.get("activate")?.({ waitUntil: (given) => (work = given) });
  expect(self.registration.unregister).not.toHaveBeenCalled();
  await work;
  expect([...kept]).toEqual([]);
  expect(self.registration.unregister).toHaveBeenCalledOnce();
});

test("캐시를 지우지 못해도 등록은 푼다", async () => {
  const { self, caches, listeners } = run((await build(false)).worker, { names: ["saved:x"] });
  caches.delete.mockRejectedValue(new Error("지우지 못함"));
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

test("켠 워커는 쪽을 여는 요청만 받고, 캐시에 손대지 않는다", async () => {
  const { worker } = await build(true);
  const { ask, fetch } = run(worker, { fetch: offline() });
  for (const destination of ["", "script", "style", "image", "manifest"]) {
    expect(await ask({ method: "GET", destination })).toBeUndefined();
  }
  expect(await ask({ method: "POST", destination: "document" })).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(worker).not.toMatch(/caches|\.\s*(put|add|addAll)\b/);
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
