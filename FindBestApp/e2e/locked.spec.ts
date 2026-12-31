import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { signPass } from "../lib/entitlement.ts";
import {
  CHOICE_FIGURE_MARK,
  CHOICE_START,
  EXAM_ID,
  FIGURE_ALT,
  FIGURE_PNG,
  FIGURED,
  figuredIn,
  LOCKED_SESSIONS,
  LOCKED_YEAR,
  stemStart,
} from "./fake-exams.ts";

// 이용권 없이는 잠긴 회차의 글과 정답이 어느 주소에서도 나오지 않는다. 자료는 모두 지어낸 2025년이다.
// 거절한 화면도 200이므로 상태 코드가 아니라 본문으로 가린다.

const CHOICE_FIGURES = LOCKED_SESSIONS.flatMap(({ stage, period }) => figuredIn(`${stage}-${period}`));
/** 바이트의 가운데 토막. 머리는 다른 PNG와 같다. */
const middleOf = (png: Buffer) => png.toString("base64").slice(300, 380).replaceAll("+", "\\+");

const LEAKS = {
  지문: new RegExp(LOCKED_SESSIONS.map(({ stage }) => stemStart(stage)).join("|")),
  보기: new RegExp(CHOICE_START),
  // RSC 자료가 HTML 안의 글자열로 들어가면 따옴표 앞에 `\`가 붙는다.
  // 그림은 HTML 안에 바이트로 든다.
  그림: new RegExp(middleOf(FIGURE_PNG)),
  "그림의 글": new RegExp(FIGURE_ALT),
  "보기의 그림": new RegExp(CHOICE_FIGURES.flatMap(({ pngs }) => pngs.map(middleOf)).join("|")),
  "보기의 그림의 글": new RegExp(CHOICE_FIGURE_MARK.trim()),
  // 이용권이 있어도 나오지 않는다.
  "그림 파일의 이름과 해시": new RegExp(
    ["figure\\.png", ...CHOICE_FIGURES.flatMap(({ choiceFigures }) => choiceFigures.flatMap(({ file, sha256 }) => [file, sha256]))].join("|"),
  ),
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

/** 교시마다 읽기, 푸는 화면, 정답 파일, 그림이 있는 문항 셋(1번 지문, 2·3번 보기). 이용권이 있을 때 이 표의 글이 모두 나온다. */
const FIRST: Record<string, Leak[]> = {
  "": ["지문", "보기", "그림", "그림의 글", "보기의 그림", "보기의 그림의 글"],
  "/cbt": ["지문", "보기", "그림", "그림의 글", "보기의 그림", "보기의 그림의 글"],
  "/answers.json": ["정답 파일"],
  "/1": ["지문", "보기", "그림", "그림의 글", "정답 값", "정답 글"],
  "/2": ["지문", "보기", "보기의 그림", "보기의 그림의 글", "정답 값", "정답 글"],
  "/3": ["지문", "보기의 그림", "보기의 그림의 글", "정답 값", "정답 글"],
};

/** 이용권 쿠키. 지금부터 `expiresIn`밀리초 뒤까지다. */
const passCookie = (expiresIn: number, examId = EXAM_ID) => ({
  name: "pass",
  value: signPass({ examId, expiresAt: Date.now() + expiresIn }, process.env.E2E_PASS_SECRET ?? ""),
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
  const visitor = (expiresIn?: number, examId?: string) => {
    const cookies = expiresIn === undefined ? [] : [passCookie(expiresIn, examId)];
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
  for (const [who, expiresIn, examId] of [
    ["이용권 없음"],
    ["기한이 지난 이용권", -60_000],
    ["다른 종목의 이용권", 60 * 60_000, "jutaek"],
  ] as const) {
    await test.step(who, async () => {
      const context = await visitor(expiresIn, examId);
      for (const { path: session, count } of sessions) {
        const requests = Object.keys(FIRST).flatMap((rest) => HEADERS.map((headers) => ({ url: session + rest, headers })));
        if (expiresIn === undefined) {
          for (let number = 4; number <= count; number++) requests.push({ url: `${session}/${number}`, headers: PLAIN });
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
  await test.step("그림의 파일 이름으로도, 없는 번호의 404에서도 나오지 않는다. 맞는 이용권이 있어도 같다", async () => {
    for (const expiresIn of [undefined, 60 * 60_000]) {
      const context = await visitor(expiresIn);
      for (const { path: session } of sessions) {
        const files = ["figure.png", ...figuredIn(path.basename(session)).map(({ choiceFigures }) => choiceFigures[1].file)];
        for (const url of [...files.flatMap((file) => [`${session}/${file}`, `${path.dirname(session)}/${file}`]), `${session}/999`]) {
          const response = await context.get(url);
          const body = await response.body();
          expect(response.status(), url).toBe(404);
          // 404의 쪽에는 찾은 주소가 적힌다. 파일 이름은 찾는 사람이 이미 아는 것이다.
          expect(leaksIn(body.toString().replaceAll(path.basename(url), "")), url).toEqual([]);
          expect(body.includes(FIGURE_PNG.subarray(60, 120)), url).toBe(false);
        }
      }
      await context.dispose();
    }
  });
  // 뿌리마다: 이용권 없이 문항 200개와 교시 셋 × 세 주소를 한 번씩(209), 그 가운데 18개 주소를 RSC 두 꼴로 더(36),
  // 기한이 지난 이용권과 다른 종목의 이용권으로 18개 주소를 세 꼴로(54씩).
  expect(sent).toBe(roots.length * (209 + 36 + 54 + 54));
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

const SESSION = `/pass/${EXAM_ID}/${LOCKED_YEAR}/1-1`;
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const row = (page: Page, number: number, choice: number) =>
  page.locator(`#q-${number}`).locator("fieldset label, ol > li").nth(choice - 1);

/** 보기에 그림이 있는 문항을 화면 셋에서 차례로 연다. */
async function eachFiguredQuestion(page: Page, look: (number: number, where: string) => Promise<void>): Promise<void> {
  for (const { number } of FIGURED) {
    for (const rest of ["", "/cbt", `/${number}`]) {
      await page.goto(SESSION + rest);
      if (rest === "/cbt") {
        // 앞에서 시작해 둔 풀이가 있으면 멈춘 그 문항에서 열린다.
        // 서버가 그린 화면에는 어느 쪽이든 꺼진 `답안 표`가 먼저 보인다. 켜진 것만 세어야 저장을 읽은 뒤의 화면으로 가린다.
        const start = page.getByRole("button", { name: "시간 없이 풀기", exact: true });
        const sheet = page.getByRole("button", { name: /^답안 표/, disabled: false });
        await expect(start.or(sheet)).toBeVisible();
        if (await start.isVisible()) await start.click();
        await sheet.click();
        await page.getByRole("dialog", { name: "답안 표" }).getByRole("button", { name: new RegExp(`^${number}번`) }).click();
      }
      await expect(row(page, number, 5).getByRole("img")).toBeVisible();
      await look(number, rest);
    }
  }
}

for (const width of [320, 390]) {
  for (const scale of [100, 200]) {
    test(`보기의 그림이 보기 칸 안에 들고 비가 그대로다(폭 ${width}, 글자 ${scale}%)`, async ({ page, context }) => {
      await context.addCookies([passCookie(60 * 60_000)]);
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((size) => {
        // 브라우저의 기본 글자 크기를 바꾼 것과 같다.
        new MutationObserver(() => {
          if (document.documentElement !== null) document.documentElement.style.fontSize = size;
        }).observe(document, { childList: true });
      }, `${scale}%`);
      await eachFiguredQuestion(page, async (number, rest) => {
        const seen = await page.locator(`#q-${number}`).evaluate((article) => {
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
          const texts = (scope: Element) => {
            const rects: DOMRect[] = [];
            const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
            while (walker.nextNode() !== null) {
              // 표시의 글(`정답` 등)까지 그림과 겹치지 않는지 본다.
              const range = document.createRange();
              range.selectNodeContents(walker.currentNode);
              rects.push(...Array.from(range.getClientRects()));
            }
            scope.querySelectorAll("input").forEach((input) => rects.push(input.getBoundingClientRect()));
            return rects;
          };
          return {
            rem,
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            rows: Array.from(article.querySelectorAll("fieldset label, ol > li"), (choice) => {
              const image = choice.querySelector("img") as HTMLImageElement;
              const box = image.getBoundingClientRect();
              const around = choice.getBoundingClientRect();
              const right = around.right - parseFloat(getComputedStyle(choice).paddingRight);
              return {
                loaded: image.complete && image.naturalWidth > 0,
                inside:
                  box.right <= right + 0.5 && box.left >= around.left && box.top >= around.top - 0.5 && box.bottom <= around.bottom + 0.5,
                ratio: box.width / box.height / (image.naturalWidth / image.naturalHeight),
                height: box.height,
                grown: box.width > image.naturalWidth + 0.5,
                overlaps: texts(choice).filter(
                  (text) => text.right > box.left + 0.5 && text.left < box.right - 0.5 && text.bottom > box.top + 0.5 && text.top < box.bottom - 0.5,
                ).length,
                pressable: choice.matches("label") ? around.height : null,
              };
            }),
          };
        });
        const where = `${number}번 ${rest || "읽는 화면"}`;
        expect(seen.rem, where).toBe((16 * scale) / 100);
        expect(seen.sideways, where).toBeLessThanOrEqual(0);
        expect(seen.rows, where).toHaveLength(5);
        for (const [i, choice] of seen.rows.entries()) {
          expect(choice, `${where} ${i + 1}`).toMatchObject({ loaded: true, inside: true, grown: false, overlaps: 0 });
          expect(Math.abs(choice.ratio - 1), `${where} ${i + 1} 비`).toBeLessThan(0.01);
          expect(choice.height, `${where} ${i + 1} 높이`).toBeLessThanOrEqual(4 * seen.rem + 0.5);
          if (choice.pressable !== null) expect(choice.pressable, `${where} ${i + 1} 누르는 높이`).toBeGreaterThanOrEqual(48);
        }
      });
    });
  }
}

test("어두운 배색에서 보기의 그림은 흰 바탕이고, 고른 보기의 테두리가 글뿐인 보기와 같다", async ({ page, context }) => {
  await context.addCookies([passCookie(60 * 60_000)]);
  await page.emulateMedia({ colorScheme: "dark" });
  const borderOf = (number: number, choice: number) =>
    row(page, number, choice).evaluate((label) => {
      const { borderColor, borderWidth, boxShadow } = getComputedStyle(label);
      return { borderColor, borderWidth, boxShadow };
    });
  await page.goto(`${SESSION}/4`);
  const plain = [await borderOf(4, 1)];
  await row(page, 4, 1).click();
  plain.push(await borderOf(4, 1));
  expect(plain[0]).not.toEqual(plain[1]);
  await eachFiguredQuestion(page, async (number, rest) => {
    const backgrounds = await page
      .locator(`#q-${number}`)
      .getByRole("img")
      .evaluateAll((images) => images.map((image) => getComputedStyle(image).backgroundColor));
    expect(backgrounds, rest).toHaveLength(5);
    for (const color of backgrounds) expect(["rgb(255, 255, 255)", "lab(100 0 0)", "oklch(1 0 0)"], rest).toContain(color);
    if (rest === "") return;
    expect(await borderOf(number, 3), rest).toEqual(plain[0]);
    await row(page, number, 3).getByRole("img").click();
    await expect(row(page, number, 3).getByRole("radio")).toBeChecked();
    expect(await borderOf(number, 3), rest).toEqual(plain[1]);
  });
});

test("보기의 그림을 눌러 풀고, 새로 고쳐도 남고, 채점하고 다시 본다", async ({ page, context }) => {
  await context.addCookies([passCookie(60 * 60_000)]);
  await page.goto(`${SESSION}/cbt`);
  await press(page, "시간 없이 풀기");
  await press(page, "다음");
  // 정답은 1번부터 ①②③④⑤가 되풀이된다. 2번은 맞게, 3번은 틀리게 고른다.
  await row(page, 2, 2).getByRole("img").click();
  await press(page, "다음");
  await row(page, 3, 1).getByRole("img").click();
  await page.reload();
  await expect(row(page, 3, 1).getByRole("radio")).toBeChecked();
  await press(page, "제출");
  await page.getByRole("dialog", { name: "제출할까요?" }).getByRole("button", { name: "제출하기" }).click();
  await expect(page.getByText("맞은 문항 1/40")).toBeVisible();
  await page.getByRole("group", { name: "틀린 문항", exact: true }).getByRole("button", { name: /^3번/ }).click();
  await expect(page.locator("[data-grade]")).toHaveText("틀림: 내 답 ①, 정답 ③");
  const { choiceFigures } = figuredIn("1-1")[1];
  await expect(row(page, 3, 1).getByRole("radio")).toHaveAccessibleName(`① ${choiceFigures[0].alt}, 내 답`);
  await expect(row(page, 3, 3).getByRole("radio")).toHaveAccessibleName(`③ ${choiceFigures[2].alt}, 정답`);
  await expect(row(page, 3, 5).getByRole("img", { name: choiceFigures[4].alt, exact: true })).toBeVisible();
});
