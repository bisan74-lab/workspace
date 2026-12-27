import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { signPass } from "../lib/entitlement.ts";
import { CHOICE_START, EXAM_ID, FIGURE_ALT, FIGURE_PNG, LOCKED_SESSIONS, LOCKED_YEAR, stemStart } from "./fake-exams.ts";

// 이용권 없이는 잠긴 회차의 글과 정답이 어느 주소에서도 나오지 않는다. 자료는 모두 지어낸 2025년이다.
// 거절한 화면도 200이므로 상태 코드가 아니라 본문으로 가린다.

const LEAKS = {
  지문: new RegExp(LOCKED_SESSIONS.map(({ stage }) => stemStart(stage)).join("|")),
  보기: new RegExp(CHOICE_START),
  // RSC 자료가 HTML 안의 글자열로 들어가면 따옴표 앞에 `\`가 붙는다.
  // 그림은 HTML 안에 바이트로 든다. 머리는 다른 PNG와 같으므로 가운데 토막으로 가린다.
  그림: new RegExp(FIGURE_PNG.toString("base64").slice(300, 380).replaceAll("+", "\\+")),
  "그림의 글": new RegExp(FIGURE_ALT),
  "정답 파일": /"answers\\?"/,
  // 문항 쪽이 브라우저 조각에 넘기는 정답(`QuestionCheck`의 `accepted`). RSC 응답에는 `정답 ③` 같은 글이 없고 이것만 있다.
  "정답 값": /"accepted\\?"/,
  "정답 글": /정답 [①②③④⑤]/,
};
type Leak = keyof typeof LEAKS;

const leaksIn = (body: string) => (Object.keys(LEAKS) as Leak[]).filter((name) => LEAKS[name].test(body));

const PLAIN: Record<string, string> = {};
const RSC = { RSC: "1" };
const PREFETCH = { RSC: "1", "Next-Router-Prefetch": "1" };
const HEADERS = [PLAIN, RSC, PREFETCH];

/** 교시마다 읽기, 푸는 화면, 정답 파일, 1번 문항. 이용권이 있을 때 이 표의 글이 모두 나온다. */
const FIRST: Record<string, Leak[]> = {
  "": ["지문", "보기", "그림", "그림의 글"],
  "/cbt": ["지문", "보기", "그림", "그림의 글"],
  "/answers.json": ["정답 파일"],
  "/1": ["지문", "보기", "그림", "그림의 글", "정답 값", "정답 글"],
};

/** 이용권 쿠키. 지금부터 `expiresIn`밀리초 뒤까지다. */
const passCookie = (expiresIn: number) => ({
  name: "pass",
  value: signPass({ examId: EXAM_ID, expiresAt: Date.now() + expiresIn }, process.env.E2E_PASS_SECRET ?? ""),
  domain: "127.0.0.1",
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: false,
  sameSite: "Lax" as const,
});

/** 빌드가 2025년의 주소를 `/pass/…`로 넘기는가. 공개 묶음(2026년만)의 빌드에는 넘기는 줄이 없다. */
function buildRewritesLockedYear(): boolean {
  const manifest = JSON.parse(readFileSync(path.join(__dirname, "../.next/routes-manifest.json"), "utf8"));
  const { beforeFiles }: { beforeFiles: { regex: string; destination: string }[] } = manifest.rewrites;
  return beforeFiles.some(
    ({ regex, destination }) =>
      destination.startsWith("/pass/") && new RegExp(regex).test(`/${EXAM_ID}/${LOCKED_YEAR}/1-1`),
  );
}

test("이용권이 없으면 잠긴 회차의 어느 주소에서도 문항과 정답이 나오지 않는다", async ({ playwright, baseURL }) => {
  const roots = buildRewritesLockedYear() ? ["/pass", ""] : ["/pass"];
  const visitor = (expiresIn?: number) => {
    const cookies = expiresIn === undefined ? [] : [passCookie(expiresIn)];
    // `Cookie` 머리로 주면 307을 따라갈 때 빠진다(Playwright 1.65.2). 쿠키 저장소에 넣어야 RSC 요청에도 이용권이 간다.
    return playwright.request.newContext({ baseURL, storageState: { cookies, origins: [] } });
  };
  const sessions = roots.flatMap((root) =>
    LOCKED_SESSIONS.map(({ stage, period, count }) => ({
      path: `${root}/${EXAM_ID}/${LOCKED_YEAR}/${stage}-${period}`,
      count,
    })),
  );

  await test.step("같은 검사기가 이용권이 있는 응답에서는 글을 찾는다", async () => {
    const holder = await visitor(60 * 60_000);
    for (const session of sessions) {
      for (const [rest, expected] of Object.entries(FIRST)) {
        for (const headers of HEADERS) {
          // 쪽의 미리 받기에는 이용권이 있어도 문항이 없다(그릴 자리만 온다). 정답 파일은 머리와 상관없이 같다.
          if (headers === PREFETCH && rest !== "/answers.json") continue;
          const response = await holder.get(session.path + rest, { headers });
          expect(leaksIn(await response.text()), `${session.path}${rest} ${JSON.stringify(headers)}`).toEqual(
            headers === RSC ? expected.filter((leak) => leak !== "정답 글") : expected,
          );
        }
      }
    }
    await holder.dispose();
  });

  let sent = 0;
  for (const [who, expiresIn] of [["이용권 없음", undefined], ["기한이 지난 이용권", -60_000]] as const) {
    await test.step(who, async () => {
      const context = await visitor(expiresIn);
      for (const { path: session, count } of sessions) {
        const requests = Object.keys(FIRST).flatMap((rest) => HEADERS.map((headers) => ({ url: session + rest, headers })));
        if (expiresIn === undefined) {
          for (let number = 2; number <= count; number++) requests.push({ url: `${session}/${number}`, headers: PLAIN });
        }
        for (const { url, headers } of requests) {
          const where = `${who} ${url} ${JSON.stringify(headers)}`;
          // 307은 따라간다(RSC 요청은 `_rsc`를 붙인 주소로 한 번 넘겨진다).
          const response = await context.get(url, { headers });
          const body = await response.text();
          sent += 1;
          expect(leaksIn(body), where).toEqual([]);
          if (url.endsWith("/answers.json")) {
            expect(response.status(), where).toBe(404);
            expect(body, where).toBe("");
          } else if (headers === PLAIN) {
            expect(response.status(), where).toBe(200);
            expect(body, where).toContain("이용권은 아직 판매하지 않습니다.");
            expect(body, where).toMatch(/<meta name="robots" content="[^"]*noindex/);
          } else {
            expect(response.headers()["content-type"], where).toContain("text/x-component");
          }
        }
      }
      await context.dispose();
    });
  }
  await test.step("그림의 파일 이름으로도, 없는 번호의 404에서도 나오지 않는다", async () => {
    const context = await visitor();
    for (const { path: session } of sessions) {
      for (const url of [`${session}/figure.png`, `${path.dirname(session)}/figure.png`, `${session}/999`]) {
        const response = await context.get(url);
        const body = await response.body();
        expect(response.status(), url).toBe(404);
        expect(leaksIn(body.toString()), url).toEqual([]);
        expect(body.includes(FIGURE_PNG.subarray(60, 120)), url).toBe(false);
      }
    }
    await context.dispose();
  });
  // 뿌리마다: 이용권 없이 문항 200개와 교시 셋 × 세 주소를 한 번씩(209), 그 가운데 12개 주소를 RSC 두 꼴로 더(24),
  // 기한이 지난 이용권으로 12개 주소를 세 꼴로(36).
  expect(sent).toBe(roots.length * (209 + 24 + 36));
  console.log(`잠긴 주소: 앞 마디 ${roots.map((root) => root || "그대로").join(", ")}, 요청 ${sent}번`);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`이용권이 있으면 그림이 지문과 보기 사이에 칸의 너비로 나온다(${colorScheme})`, async ({ page, context }) => {
    await context.addCookies([passCookie(60 * 60_000)]);
    await page.emulateMedia({ colorScheme });
    const session = `/pass/${EXAM_ID}/${LOCKED_YEAR}/1-1`;
    for (const rest of ["", "/cbt", "/1"]) {
      await page.goto(session + rest);
      if (rest === "/cbt") await page.getByRole("button", { name: "시간 없이 풀기", exact: true }).click();
      const image = page.getByRole("img", { name: FIGURE_ALT, exact: true });
      await expect(image).toBeVisible();
      const seen = await image.evaluate((element: HTMLImageElement) => {
        const article = element.closest("article") as HTMLElement;
        const box = (target: Element) => target.getBoundingClientRect();
        return {
          loaded: element.complete && element.naturalWidth,
          width: box(element).width,
          ratio: box(element).width / box(element).height,
          background: getComputedStyle(element).backgroundColor,
          room: box(article).width,
          between:
            box(article.querySelector('[data-part="stem"]') as Element).bottom <= box(element).top &&
            box(element).bottom <= box(article.querySelector("ol, fieldset") as Element).top,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(seen, rest).toMatchObject({ loaded: 840, between: true, sideways: 0, width: seen.room });
      expect(seen.ratio, rest).toBeCloseTo(840 / 360, 1);
      // 색을 적는 꼴은 브라우저마다 다르다.
      expect(["rgb(255, 255, 255)", "lab(100 0 0)", "oklch(1 0 0)"], rest).toContain(seen.background);
    }
  });
}
