import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { signPass } from "@/lib/entitlement";
import { EXAM_ID, makeLockedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";
import { FakeCaches } from "./fake-caches";

// 받아 두는 단추(W-7b-2). 켠 빌드의 무료 회차의 시작 화면에만 있다. 저장하는 함수는 `offline-save.test.ts`가 본다.

const state = vi.hoisted(() => ({ pass: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => ({ name, value: state.pass }) }) }));

const PATH = `/${EXAM_ID}/2026/1-1/cbt`;
const NAME = `saved:${PATH}`;
const SECRET = "가짜 열쇠 ".repeat(4);
const BUTTONS = /받아 두기|받은 것 지우기/;

let root = "";
let caches: FakeCaches;
let registration: object | undefined;
let serverTiming: { name: string }[];
/** 서버가 준 쪽. */
let page: string;
const fetch = vi.fn(async (url: string) => {
  if (url !== PATH && !url.startsWith("/_next/static/")) return new Response("", { status: 404 });
  return new Response(url === PATH ? page : "조각");
});

beforeAll(() => {
  root = makeTempRoot("cbt-save");
  makeLockedRound(root);
  Element.prototype.scrollIntoView = function () {};
});
afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(root);
  vi.stubEnv("PASS_SECRET", SECRET);
  vi.stubEnv("OFFLINE_ENABLED", "true");
  state.pass = signPass({ examId: EXAM_ID, expiresAt: Date.now() + 60_000 }, SECRET);
  window.localStorage.clear();
  caches = new FakeCaches();
  registration = {};
  serverTiming = [];
  page = '<h1>풀기</h1><script src="/_next/static/chunks/a.js"></script>';
  fetch.mockClear();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("fetch", fetch);
  setWorker({ ready: Promise.resolve({}), getRegistration: async () => registration });
  vi.spyOn(performance, "getEntriesByType").mockImplementation(
    () => [{ name: `https://example.test${PATH}`, serverTiming }] as unknown as PerformanceEntryList,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setExamsDir(null);
});

function setWorker(value: unknown): void {
  Object.defineProperty(navigator, "serviceWorker", { value, configurable: true });
}

async function element(locked = false) {
  const { default: Page } = locked
    ? await import("@/app/pass/[exam]/[year]/[session]/cbt/page")
    : await import("@/app/[exam]/[year]/[session]/cbt/page");
  return Page(pageProps({ exam: EXAM_ID, year: locked ? "2025" : "2026", session: "1-1" }));
}
/** 열고, 기다리던 일이 모두 끝나게 한다. */
async function openPage(locked = false) {
  const view = render(await element(locked));
  await act(() => new Promise((done) => setTimeout(done, 20)));
  return view;
}
const button = (name: string) => screen.findByRole("button", { name });
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일에 받아 두었습니다.`;
};

test("받아 두고 지운다: 받은 날이 나오고, 지우면 그 묶음만 없어지고, 저장된 답은 그대로다", async () => {
  await (await caches.open("saved:/other")).put("/other", new Response("다른 묶음"));
  window.localStorage.setItem("다른 값", "그대로");
  await openPage();
  expect(screen.queryByText(/받아 두었습니다/)).toBeNull();
  const press = await button("받아 두기");
  press.focus();
  fireEvent.click(press);
  await button("받은 것 지우기");
  expect(document.activeElement?.textContent).toBe("받은 것 지우기");
  expect(screen.getByText(today())).toBeTruthy();
  expect(await caches.keys()).toEqual(["saved:/other", NAME]);
  fireEvent.click(await button("받은 것 지우기"));
  await button("받아 두기");
  expect(await caches.keys()).toEqual(["saved:/other"]);
  expect({ ...window.localStorage }).toEqual({ "다른 값": "그대로" });
  expect(fetch.mock.calls.filter(([url]) => url.includes("answers.json"))).toEqual([]);
});

test("받지 못하면 까닭을 가려 말하고, 받아 두었다고 하지 않는다", async () => {
  await openPage();
  caches.beforePut = () => {
    throw new DOMException("자리가 없다", "QuotaExceededError");
  };
  fireEvent.click(await button("받아 두기"));
  await screen.findByText(/^자리가 모자라 받지 못했습니다\./);
  caches.beforePut = () => {};
  fetch.mockImplementationOnce(async () => Promise.reject(new TypeError("Failed to fetch")));
  fireEvent.click(await button("받아 두기"));
  await screen.findByText(/^받지 못했습니다\./);
  registration = undefined;
  fireEvent.click(await button("받아 두기"));
  await screen.findByText(/^받지 못했습니다\./);
  expect(screen.queryByText(/받아 두었습니다/)).toBeNull();
  expect(await caches.keys()).toEqual([]);
});

test("브라우저가 묶음을 지웠으면 다시 볼 때 받아 두었다고 하지 않는다", async () => {
  await openPage();
  fireEvent.click(await button("받아 두기"));
  await button("받은 것 지우기");
  caches.all.clear();
  document.dispatchEvent(new Event("visibilitychange"));
  await button("받아 두기");
  expect(screen.queryByText(/받아 두었습니다/)).toBeNull();
});

test("연결된 채 열면 받아 둔 것이 새것이 된다. 풀던 중이라 시작 화면이 없는 때도 같다", async () => {
  const { unmount } = await openPage();
  fireEvent.click(await button("받아 두기"));
  await button("받은 것 지우기");
  fireEvent.click(screen.getByRole("button", { name: "시간 없이 풀기" }));
  expect(screen.queryByRole("button", { name: BUTTONS })).toBeNull();
  unmount();
  page = '<h1>풀기</h1><script src="/_next/static/chunks/b.js"></script>';
  await openPage();
  expect(screen.queryByRole("heading", { name: "시작하기 전에" })).toBeNull();
  await waitFor(async () => {
    expect(await caches.dump()).toEqual({ [NAME]: { "/_next/static/chunks/b.js": "조각", [PATH]: page } });
  });
});

test("받아 둔 것에서 열렸으면 서버에 묻지 않고, 받아 두지 않은 교시는 열기만 해서는 저장되지 않는다", async () => {
  const { unmount } = await openPage();
  expect(fetch).not.toHaveBeenCalled();
  expect(await caches.keys()).toEqual([]);
  fireEvent.click(await button("받아 두기"));
  await button("받은 것 지우기");
  unmount();
  fetch.mockClear();
  serverTiming = [{ name: "saved" }];
  await openPage();
  expect(fetch).not.toHaveBeenCalled();
  await button("받은 것 지우기");
});

test("워커가 막혔거나 없는 브라우저에는 단추가 없다", async () => {
  for (const worker of [{ ready: new Promise(() => {}), getRegistration: async () => undefined }, undefined]) {
    setWorker(worker);
    const { unmount } = await openPage();
    expect(screen.getByRole("button", { name: "시간 없이 풀기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTONS })).toBeNull();
    unmount();
  }
});

test("이용권으로 연 잠긴 회차와 끈 빌드에는 단추와 그 글이 없다", async () => {
  const { container, unmount } = await openPage(true);
  expect(screen.getByRole("button", { name: "시간 없이 풀기" })).toBeTruthy();
  expect(container.textContent).not.toMatch(/받아 두|받은 것/);
  unmount();
  // 단추는 브라우저가 시작 화면을 그릴 때 나온다. 켠 빌드에서도 서버의 HTML에는 없다.
  expect(renderToString(await element())).not.toMatch(/받아 두|받은 것/);
  vi.stubEnv("OFFLINE_ENABLED", "false");
  const { container: off } = await openPage();
  expect(screen.getByRole("button", { name: "시간 없이 풀기" })).toBeTruthy();
  expect(off.textContent).not.toMatch(/받아 두|받은 것/);
});
