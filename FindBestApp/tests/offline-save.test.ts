// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as source from "@/lib/offline-save";
import { FakeCaches } from "./fake-caches";

// 무료 교시를 받아 두는 함수(W-7b-2). 잠긴 회차의 글과 정답이 어떤 캐시에도 남지 않는 것이 가장 중요하다.
// 진짜 브라우저로는 `e2e/offline.spec.ts`가 본다.

/** 브라우저 안에서 바로 부를 수 있게 바깥의 이름을 쓰지 않는다. 그래서 글로 옮겨 다시 만든 것으로 시험한다. */
const saveSession: typeof source.saveSession = new Function(`return ${source.saveSession.toString()}`)();

const PATH = "/exam/2026/1-1/cbt";
const NAME = `saved:${PATH}`;
const A = "/_next/static/chunks/a.js";
const B = "/_next/static/chunks/b~1.css";
const C = "/_next/static/chunks/c-2.js";
const PUBLIC = "s-maxage=31536000";

const html = (...pieces: string[]) =>
  `<!DOCTYPE html><h1 class="x">가 &amp; 나 <b>1교시</b> 풀기</h1>${pieces.map((piece) => `<script src="${piece}"></script>`).join("")}`;

interface Reply {
  body?: string;
  status?: number;
  cacheControl?: string | null;
  redirected?: boolean;
}

/** 주소마다 서버가 줄 것. 없는 주소는 404다. */
let server: Record<string, Reply>;
let caches: FakeCaches;
let registration: object | undefined;
const fetch = vi.fn(async (url: string, options: RequestInit) => {
  void options;
  const { body = "", status = 200, cacheControl = PUBLIC, redirected = false } = server[url] ?? { status: 404 };
  const response = new Response(body, { status, headers: cacheControl === null ? {} : { "Cache-Control": cacheControl } });
  Object.defineProperty(response, "redirected", { value: redirected });
  return response;
});

beforeEach(() => {
  server = { [PATH]: { body: html(A, B, A) }, [A]: { body: "조각 a" }, [B]: { body: "조각 b" }, [C]: { body: "조각 c" } };
  caches = new FakeCaches();
  registration = {};
  fetch.mockClear();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("HTML과 그 조각을 한 묶음에 두고, 받은 때와 이름을 브라우저가 적는다", async () => {
  const before = Date.now();
  expect(await saveSession(PATH)).toBe("saved");
  expect(await caches.dump()).toEqual({ [NAME]: { [A]: "조각 a", [B]: "조각 b", [PATH]: html(A, B, A) } });
  const saved = await caches.match(PATH);
  expect(Object.fromEntries(saved?.headers ?? [])).toEqual({
    "content-type": "text/html; charset=utf-8",
    "server-timing": "saved",
    "x-saved-at": expect.stringMatching(/^\d+$/),
    "x-saved-title": encodeURIComponent("가 &amp; 나 1교시 풀기"),
  });
  const at = await source.savedAt(PATH);
  expect(at).toBeGreaterThanOrEqual(before);
  expect(at).toBeLessThanOrEqual(Date.now());
});

test("거르기 ㉮: 쪽도 조각도 쿠키 없이 받는다", async () => {
  await saveSession(PATH);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([PATH, A, B]);
  for (const [url, options] of fetch.mock.calls) expect(options.credentials, url).toBe("omit");
});

// 다른 거르기가 대신 막지 않게, 저마다 나머지 둘에는 걸리지 않는 응답으로 본다.
const REFUSED: [string, Reply][] = [
  ["㉯ 404", { status: 404 }],
  ["㉯ 410", { status: 410 }],
  ["㉯ 500", { status: 500 }],
  ["㉯ 203", { status: 203 }],
  ["㉯ 다른 주소로 넘어감", { redirected: true }],
  ["㉰ no-store", { cacheControl: "no-store" }],
  ["㉰ private", { cacheControl: "private, max-age=0" }],
  ["㉰ 잠긴 회차의 머리글", { cacheControl: "private, no-cache, no-store, max-age=0, must-revalidate" }],
  ["㉰ 대문자", { cacheControl: "Private" }],
];

test.each(REFUSED)("거르기 %s: 저장하지 않고 묶음도 남기지 않는다", async (_, reply) => {
  server[PATH] = { ...server[PATH], ...reply };
  expect(await saveSession(PATH)).toBe("failed");
  expect(await caches.keys()).toEqual([]);
  // 조각이 그래도 저장하지 않는다.
  server[PATH] = { body: html(A, B) };
  server[B] = { body: "조각 b", ...reply };
  expect(await saveSession(PATH)).toBe("failed");
  expect(await caches.keys()).toEqual([]);
});

test("머리글이 없는 응답은 받는다", async () => {
  server[PATH].cacheControl = null;
  expect(await saveSession(PATH)).toBe("saved");
});

test("등록된 워커가 없으면 아무것도 받지 않고, 받는 사이에 없어졌으면 묶음을 지운다", async () => {
  registration = undefined;
  expect(await saveSession(PATH)).toBe("failed");
  expect(fetch).not.toHaveBeenCalled();
  expect(await caches.keys()).toEqual([]);

  registration = {};
  caches.beforePut = () => (registration = undefined);
  expect(await saveSession(PATH)).toBe("failed");
  expect(await caches.keys()).toEqual([]);
});

test("워커도 캐시도 없는 브라우저에서는 던지지 않고 받지 못했다고 답한다", async () => {
  vi.stubGlobal("navigator", {});
  expect(await saveSession(PATH)).toBe("failed");
  vi.stubGlobal("caches", undefined);
  expect(await saveSession(PATH)).toBe("failed");
});

test.each([A, B, PATH])("자리가 모자라면(%s) 그렇게 답하고 반쯤 찬 묶음을 남기지 않는다", async (stuck) => {
  caches.beforePut = (url) => {
    if (url.endsWith(stuck)) throw new DOMException("자리가 없다", "QuotaExceededError");
  };
  expect(await saveSession(PATH)).toBe("full");
  expect(await caches.keys()).toEqual([]);
});

test("새것으로 바꾸기: 받아 두지 않은 교시는 아무것도 받지 않는다", async () => {
  expect(await saveSession(PATH, true)).toBe("failed");
  expect(fetch).not.toHaveBeenCalled();
  expect(await caches.keys()).toEqual([]);
});

test("새것으로 바꾸기: 새 HTML과 새 조각이 들어가고 옛 조각은 남지 않는다. 이미 있는 조각은 다시 받지 않는다", async () => {
  await saveSession(PATH);
  fetch.mockClear();
  server[PATH] = { body: html(B, C) };
  expect(await saveSession(PATH, true)).toBe("saved");
  expect(await caches.dump()).toEqual({ [NAME]: { [B]: "조각 b", [C]: "조각 c", [PATH]: html(B, C) } });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([PATH, C]);
});

test("새것으로 바꾸다 실패하면 앞의 묶음이 바이트까지 그대로다", async () => {
  await saveSession(PATH);
  const before = await caches.dump();
  const newer = { body: html(B, C) };
  const failures: Record<string, () => void> = {
    "조각이 404": () => delete server[C],
    "서버가 503": () => (server[PATH] = { status: 503 }),
    "잠긴 회차가 됨": () => (server[PATH] = { ...newer, cacheControl: "private, no-store" }),
    "조각을 넣을 자리가 없음": () => (caches.beforePut = (url) => fail(url.endsWith(C))),
    "HTML을 넣을 자리가 없음": () => (caches.beforePut = (url) => fail(url.endsWith(PATH))),
  };
  const fail = (now: boolean) => {
    if (now) throw new DOMException("자리가 없다", "QuotaExceededError");
  };
  for (const [name, breakIt] of Object.entries(failures)) {
    server = { ...server, [PATH]: newer, [C]: { body: "조각 c" } };
    caches.beforePut = () => {};
    breakIt();
    expect(await saveSession(PATH, true), name).not.toBe("saved");
    expect(await caches.dump(), name).toEqual(before);
  }
});

test("새것으로 바꾸는 사이에 지우면 되살아나지 않는다", async () => {
  await saveSession(PATH);
  server[PATH] = { body: html(B, C) };
  fetch.mockImplementationOnce(async () => {
    await source.forgetSession(PATH);
    return new Response(html(B, C));
  });
  await saveSession(PATH, true);
  expect(await caches.keys()).toEqual([]);
});

test("지우기는 그 교시의 묶음만 지우고, 받은 때는 캐시를 보고 답한다", async () => {
  const other = "/exam/2026/2-1/cbt";
  server[other] = { body: html(A) };
  await saveSession(PATH);
  await saveSession(other);
  expect(await source.savedAt(PATH)).not.toBeNull();
  await source.forgetSession(PATH);
  expect(await source.savedAt(PATH)).toBeNull();
  expect(await caches.keys()).toEqual([`saved:${other}`]);
});
