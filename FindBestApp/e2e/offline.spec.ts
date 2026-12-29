import { createServer, request as forward, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page, test } from "@playwright/test";
import { signPass } from "../lib/entitlement.ts";
import { saveSession } from "../lib/offline-save.ts";
import { workerSource } from "../lib/offline.ts";
import { OFFLINE_ENABLED } from "../lib/site.ts";
import { EXAM_ID, FREE_YEAR, LOCKED_YEAR } from "./fake-exams.ts";

// 오프라인 안내(W-7b-1)와 무료 교시 받아 두기(W-7b-2). 저장소의 스위치를 읽어 끈 빌드와 켠 빌드에서 서로 다른 것을 본다.
// 브라우저와 서버 사이에 중계 서버를 두어 연결을 끊는다. 워커가 보내는 요청도 여기를 지난다.

const SESSION = `/${EXAM_ID}/${FREE_YEAR}/1-1`;
const SCREENS = [
  "/",
  `/${EXAM_ID}`,
  `/${EXAM_ID}/record`,
  `${SESSION}/cbt`,
  `${SESSION}/1`,
  `/pass/${EXAM_ID}/${LOCKED_YEAR}/1-1`,
];

/** 중계 서버의 상태. `worker`가 있으면 `/sw.js`에 서버의 것 대신 그 글을 준다. */
let relay: { url: string; cut: boolean; worker: string | null; seen: string[]; server: Server };

test.beforeEach(async () => {
  const server = createServer((incoming, outgoing) => {
    if (relay.cut) return void incoming.socket.destroy();
    const url = incoming.url ?? "/";
    relay.seen.push(url);
    if (url === "/sw.js" && relay.worker !== null) {
      return void outgoing.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(relay.worker);
    }
    const { method, headers } = incoming;
    const sent = forward(new URL(url, process.env.E2E_URL), { method, headers }, (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    });
    sent.on("error", () => outgoing.destroy());
    incoming.pipe(sent);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  relay = { url: `http://127.0.0.1:${port}`, cut: false, worker: null, seen: [], server };
});

test.afterEach(() => {
  relay.server.close();
  relay.server.closeAllConnections();
});

/** 이 주소에 남은 등록과 캐시 묶음의 수. */
const kept = (page: Page) =>
  page.evaluate(async () => ({
    registrations: (await navigator.serviceWorker.getRegistrations()).length,
    caches: (await caches.keys()).length,
  }));

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

if (OFFLINE_ENABLED) {
  test("켠 빌드는 어느 화면에서나 워커를 하나 등록하고 캐시를 만들지 않는다", async ({ browser }) => {
    for (const screen of SCREENS) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors = watchErrors(page);
      await page.goto(relay.url + screen, { waitUntil: "networkidle" });
      const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
      expect(scope, screen).toBe(`${relay.url}/`);
      expect(await kept(page), screen).toEqual({ registrations: 1, caches: 0 });
      expect(errors, screen).toEqual([]);
      await context.close();
    }
  });

  test("끊긴 채 쪽을 열면 안내가 나오고, 다시 이은 뒤 다시 열면 그 쪽이 열린다", async ({ page, context }) => {
    const heading = (on: Page) => on.getByRole("heading", { name: "연결이 끊겨 화면을 열지 못했습니다" });
    await page.goto(`${relay.url}/${EXAM_ID}`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    // 연결된 때의 404는 서버의 것이다.
    const missing = await page.goto(`${relay.url}/no-such-page`);
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
    await page.goto(relay.url);

    relay.cut = true;
    const before = relay.seen.length;
    for (const path of ["/", `/${EXAM_ID}`, `${SESSION}/cbt`, `/${EXAM_ID}/${LOCKED_YEAR}/1-1`]) {
      const tab = await context.newPage();
      const response = await tab.goto(relay.url + path);
      expect(response?.status(), path).toBe(200);
      await expect(heading(tab), path).toBeVisible();
      await expect(tab.getByText("이 브라우저에 저장된 답과 기록은 그대로 있습니다."), path).toBeVisible();
      expect(tab.url(), path).toBe(relay.url + path);
      await tab.close();
    }
    // 앱의 링크(`Link`)는 미리 받아 둔 쪽을 열 수 있다. 미리 받지 않는 보통의 링크로 누른다.
    await page.evaluate((href) => {
      const link = Object.assign(document.createElement("a"), { href, textContent: "끊긴 채 누르는 링크" });
      document.body.append(link);
    }, `${SESSION}/cbt`);
    await page.getByRole("link", { name: "끊긴 채 누르는 링크" }).click();
    await expect(heading(page)).toBeVisible();
    await expect(page).toHaveURL(`${relay.url}${SESSION}/cbt`);
    expect(relay.seen.length, "끊긴 동안 서버에 간 요청").toBe(before);

    relay.cut = false;
    await page.getByRole("button", { name: "다시 열기" }).click();
    await expect(page.getByRole("heading", { name: "시작하기 전에" })).toBeVisible();
    await expect(page).toHaveURL(`${relay.url}${SESSION}/cbt`);
    expect(await kept(page)).toEqual({ registrations: 1, caches: 0 });
  });

  test("무료 교시를 받아 두고, 끊긴 채 안내의 목록에서 열어 풀고, 지운다", async ({ page, context }) => {
    const errors = watchErrors(page);
    const cbt = relay.url + SESSION + "/cbt";
    const press = (on: Page, name: string) => on.getByRole("button", { name, exact: true }).click();
    const choice = (on: Page, number: number, value: number) => on.locator(`input[name="q-${number}"][value="${value}"]`);
    await page.goto(cbt);
    await press(page, "받아 두기");
    await expect(page.getByText(/일에 받아 두었습니다\./)).toBeVisible();
    expect(await kept(page)).toEqual({ registrations: 1, caches: 1 });
    expect(relay.seen.filter((url) => url.includes("answers.json")), "받아 두어도 정답은 받지 않는다").toEqual([]);

    relay.cut = true;
    const before = relay.seen.length;
    const tab = await context.newPage();
    const offline = watchErrors(tab);
    await tab.goto(relay.url);
    await expect(tab.getByRole("heading", { name: "받아 둔 교시" })).toBeVisible();
    await tab.getByRole("link", { name: /1차 1교시 풀기 .*일에 받음$/ }).click();
    await expect(tab).toHaveURL(cbt);
    await press(tab, "시간 재고 풀기");
    await choice(tab, 1, 3).check();
    await press(tab, "다음");
    await choice(tab, 2, 4).check();
    await tab.reload();
    await expect(choice(tab, 2, 4)).toBeVisible();
    await expect(choice(tab, 2, 4)).toBeChecked();
    await expect(tab.getByRole("button", { name: "답안 표 2/80 답함" })).toBeVisible();
    expect(offline, "끊긴 동안의 콘솔 오류").toEqual([]);
    expect(relay.seen.length, "끊긴 동안 서버에 간 요청").toBe(before);
    await tab.close();

    relay.cut = false;
    await page.goto(relay.url);
    await expect(page.getByRole("region", { name: "이어 풀기" }).getByRole("link")).toContainText("답한 문항 2개");
    await page.evaluate(() => localStorage.clear());
    await page.goto(cbt);
    await press(page, "받은 것 지우기");
    await expect(page.getByRole("button", { name: "받아 두기", exact: true })).toBeVisible();
    expect(await kept(page)).toEqual({ registrations: 1, caches: 0 });
    relay.cut = true;
    await page.goto(relay.url);
    await expect(page.getByRole("heading", { name: "연결이 끊겨 화면을 열지 못했습니다" })).toBeVisible();
    await expect(page.getByText("받아 둔 교시")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("이용권으로 연 잠긴 회차에는 받아 두는 단추가 없고, 어느 주소를 받아 두려 해도 남지 않는다", async ({ page, context }) => {
    const value = signPass({ examId: EXAM_ID, expiresAt: Date.now() + 60 * 60_000 }, process.env.E2E_PASS_SECRET ?? "");
    await context.addCookies([{ name: "pass", value, url: relay.url }]);
    const locked = `/pass/${EXAM_ID}/${LOCKED_YEAR}/1-1`;
    await page.goto(`${relay.url}${locked}/cbt`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect(page.getByRole("button", { name: "시간 없이 풀기" })).toBeVisible();
    await expect(page.getByRole("button", { name: "받아 두기" })).toHaveCount(0);
    for (const path of ["", "/cbt", "/1", "/answers.json"]) {
      // 이용권이 있는 브라우저는 이 주소를 열 수 있다. 저장하는 함수만 받지 못한다.
      expect(await page.evaluate(async (url) => (await fetch(url)).status, locked + path), path).toBe(200);
      expect(await page.evaluate(saveSession, locked + path), path).toBe("failed");
    }
    expect(await kept(page)).toEqual({ registrations: 1, caches: 0 });
    // 같은 함수가 무료 교시는 받는다(위의 거절이 헛돌지 않는다).
    expect(await page.evaluate(saveSession, `${SESSION}/cbt`)).toBe("saved");
  });
} else {
  test("끈 빌드는 어느 화면에서도 워커를 찾지 않고 등록과 캐시가 없다", async ({ page }) => {
    const errors = watchErrors(page);
    for (const screen of SCREENS) {
      await page.goto(relay.url + screen, { waitUntil: "networkidle" });
      expect(await kept(page), screen).toEqual({ registrations: 0, caches: 0 });
    }
    expect(relay.seen).toContain(SCREENS[0]);
    expect(relay.seen).not.toContain("/sw.js");
    expect(errors).toEqual([]);
  });

  test("켰다가 끄면 심은 등록과 캐시를 빈 워커가 지우고 저장된 답은 남긴다", async ({ page }) => {
    relay.worker = workerSource(true);
    await page.goto(relay.url);
    await page.evaluate(async () => {
      localStorage.setItem("cbt:심은-풀이", "그대로 남을 값");
      await (await caches.open("saved:x")).put("/x", new Response("심은 글"));
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    expect(await kept(page)).toEqual({ registrations: 1, caches: 1 });

    relay.worker = null;
    await page.goto(`${relay.url}/${EXAM_ID}`);
    await expect.poll(() => kept(page)).toEqual({ registrations: 0, caches: 0 });
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ "cbt:심은-풀이": "그대로 남을 값" });
    // 워커가 정말 없으면 끊긴 채 여는 것은 브라우저의 오류다.
    relay.cut = true;
    await expect(page.goto(relay.url)).rejects.toThrow(/net::ERR_/);
  });
}
