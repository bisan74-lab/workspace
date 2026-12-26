import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as answersRoute from "@/app/pass/[exam]/[year]/[session]/answers.json/route";
import CbtPage, * as cbtPage from "@/app/pass/[exam]/[year]/[session]/cbt/page";
import QuestionPage, * as questionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import SessionPage, * as sessionPage from "@/app/pass/[exam]/[year]/[session]/page";
import type { SessionFile } from "@/lib/content";
import { signPass } from "@/lib/entitlement";
import {
  EXAM_ID,
  LOCKED_MARK,
  makeInventedRound,
  makeLockedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";
import { expectSameText } from "./question-helpers";

// 잠긴 회차의 주소 넷(M-1c-2). 요청의 쿠키만 흉내 내고, 이용권을 읽고 판정하는 코드는 실제 것을 그대로 돌린다.
// 잠긴 회차는 글마다 표식을 붙인 지어낸 2025년이다.

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "pass" && request.pass !== undefined ? { name, value: request.pass } : undefined),
  }),
}));

const SECRET = "가짜 열쇠 ".repeat(4);
const MINUTE = 60_000;
const pass = (minutes: number, examId = EXAM_ID, secret = SECRET) =>
  signPass({ examId, expiresAt: Date.now() + minutes * MINUTE }, secret);

let root = "";
let locked = "";

beforeAll(() => {
  root = makeTempRoot("pass-pages");
  locked = makeLockedRound(path.join(root, "locked"));
  makeInventedRound(locked, 2016);
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(locked);
  vi.stubEnv("PASS_SECRET", SECRET);
  // 검색에 내는 빌드에서도 잠긴 쪽은 `noindex`여야 한다.
  vi.stubEnv("SITE_URL", "https://example.test");
  request.pass = pass(60);
});

afterEach(() => {
  vi.unstubAllEnvs();
  setExamsDir(null);
});

/** 화면 셋: 몸과 메타데이터. */
const PAGES = {
  읽기: (year: string, session: string) => {
    const props = pageProps({ exam: EXAM_ID, year, session });
    return { body: () => SessionPage(props), metadata: () => sessionPage.generateMetadata(props) };
  },
  cbt: (year: string, session: string) => {
    const props = pageProps({ exam: EXAM_ID, year, session });
    return { body: () => CbtPage(props), metadata: () => cbtPage.generateMetadata(props) };
  },
  문항: (year: string, session: string, number = "1") => {
    const props = pageProps({ exam: EXAM_ID, year, session, number });
    return { body: () => QuestionPage(props), metadata: () => questionPage.generateMetadata(props) };
  },
};
const answersOf = (year: string, session: string) =>
  answersRoute.GET(new Request("http://localhost/"), { params: Promise.resolve({ exam: EXAM_ID, year, session }) });

/** 네 주소가 모두 거절하고, 거절에 표식도 까닭도 없다. */
async function expectAllRefused(year: string, session: string, number = "1") {
  for (const open of Object.values(PAGES)) {
    const { body, metadata } = open(year, session, number);
    await expect(body()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(await metadata()).toEqual({});
  }
  await expectAnswersRefused(year, session);
}
async function expectAnswersRefused(year: string, session: string) {
  const response = await answersOf(year, session);
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("");
  expectNotStored(response);
}
function expectNotStored(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex");
}

test("네 파일이 모두 요청 때 그린다", () => {
  expect([sessionPage, cbtPage, questionPage, answersRoute].map(({ dynamic }) => dynamic)).toEqual(
    Array.from({ length: 4 }, () => "force-dynamic"),
  );
});

describe("이용권이 있으면", () => {
  test.each(["1-1", "2-1", "2-2"])("2025/%s의 읽기와 푸는 화면에 파일의 글이 그대로 있고, 정답은 없다", async (session) => {
    const file: SessionFile = JSON.parse(readFileSync(path.join(locked, EXAM_ID, "2025", `${session}.json`), "utf8"));
    for (const open of [PAGES.읽기, PAGES.cbt]) {
      const container = document.createElement("div");
      container.innerHTML = renderToString(await open("2025", session).body());
      const articles = Array.from(container.querySelectorAll("article"));
      expect(articles).toHaveLength(file.questions.length);
      articles.forEach((article, i) => expectSameText(article, file.questions[i]));
      expect(container.textContent).toContain(LOCKED_MARK);
      expect(container.textContent).not.toMatch(/정답 [①②③④⑤]/);
    }
  });

  test("문항 쪽에 그 문항과 정답이 있고, 링크는 `/pass`가 없는 주소다", async () => {
    const html = renderToString(await PAGES.문항("2025", "1-1", "2").body());
    expect(html).toContain(LOCKED_MARK);
    expect(html).toMatch(/>정답 [①②③④⑤]</);
    const container = document.createElement("div");
    container.innerHTML = html;
    expect(container.querySelectorAll("article")).toHaveLength(1);
    const links = Array.from(container.querySelectorAll("a"), (link) => link.getAttribute("href") ?? "");
    for (const rest of ["/1", "/3", "/cbt", "#q-2"]) expect(links).toContain(`/gongin/2025/1-1${rest}`);
    expect(links.filter((href) => href.startsWith("/pass"))).toEqual([]);
  });

  test("정답 파일이 그 교시의 정답을 주고, 저장하지 말라고 적는다", async () => {
    const { sessions } = JSON.parse(readFileSync(path.join(locked, EXAM_ID, "2025", "answers.json"), "utf8"));
    for (const { stage, period, answers } of sessions) {
      const response = await answersOf("2025", `${stage}-${period}`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ answers });
      expectNotStored(response);
    }
  });

  test("화면 셋은 제목이 있고 `noindex`이며 canonical과 구조화 데이터가 없다", async () => {
    for (const open of Object.values(PAGES)) {
      const { body, metadata } = open("2025", "1-1");
      const { title, robots, alternates } = await metadata();
      expect(JSON.stringify(title)).toContain("2025년 제36회");
      expect([robots, alternates]).toEqual([{ index: false }, undefined]);
      expect(renderToString(await body())).not.toContain("application/ld+json");
    }
  });

  test("옛 꼴의 2차는 이름이 `2차`이고 `1교시`라는 말이 없다", async () => {
    for (const open of Object.values(PAGES)) {
      const { body, metadata } = open("2016", "2-1", "120");
      const text = renderToString(await body()) + JSON.stringify(await metadata());
      expect(text).toContain("2016년 제27회 공인중개사 2차");
      expect(text).not.toContain("1교시");
    }
    await expectAllRefused("2016", "2-2");
  });

  test("무료 회차, 없는 교시, 없는 번호는 404다", async () => {
    await expectAllRefused("2026", "1-1");
    await expectAllRefused("2025", "9-9");
    for (const number of ["0", "81", "01"]) {
      await expect(PAGES.문항("2025", "1-1", number).body()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  });
});

describe("이용권이 통하지 않으면 네 주소가 모두 거절한다", () => {
  test.each([
    ["이용권 없음", () => undefined],
    ["1분 지남", () => pass(-1)],
    ["다른 종목", () => pass(60, "nope")],
    ["다른 열쇠로 서명", () => pass(60, EXAM_ID, "다른 열쇠 ".repeat(4))],
  ])("%s", async (_name, make) => {
    request.pass = make();
    for (const session of ["1-1", "2-1", "2-2"]) await expectAllRefused("2025", session);
  });

  test("서버에 열쇠가 없음", async () => {
    vi.stubEnv("PASS_SECRET", undefined);
    await expectAllRefused("2025", "1-1");
  });

  test("연 바로 뒤에 이용권 없이 요청", async () => {
    expect((await answersOf("2025", "1-1")).status).toBe(200);
    request.pass = undefined;
    await expectAllRefused("2025", "1-1");
  });
});
