import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import FreeCbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import * as answersRoute from "@/app/pass/[exam]/[year]/[session]/answers.json/route";
import CbtPage, * as cbtPage from "@/app/pass/[exam]/[year]/[session]/cbt/page";
import QuestionPage, * as questionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import SessionPage, * as sessionPage from "@/app/pass/[exam]/[year]/[session]/page";
import type { SessionFile } from "@/lib/content";
import { signPass } from "@/lib/entitlement";
import {
  DIVIDED_SESSIONS,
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
  makeInventedRound(locked, 2018, DIVIDED_SESSIONS);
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

/** 화면 셋이 안내를 내고(M-2) 정답은 404다. 안내에 표식도, 문항도, 거절한 까닭도 없다. 화면마다의 HTML을 낸다. */
async function expectGuides(year: string, session: string, number = "1"): Promise<string[]> {
  const seen: string[] = [];
  for (const open of Object.values(PAGES)) {
    const { body, metadata } = open(year, session, number);
    const page = await body();
    const html = renderToString(page);
    const data = await metadata();
    for (const text of [html, JSON.stringify(data), JSON.stringify(page)]) {
      expect(text).not.toContain(LOCKED_MARK);
      expect(text).not.toMatch(/<article|정답 [①②③④⑤]|"(stem|choices|answers|accepted)"/);
      expect(text).not.toMatch(/서명|만료|기한|쿠키/);
    }
    expect(data).toMatchObject({ robots: { index: false } });
    expect(data.alternates).toBeUndefined();
    expect(html).not.toContain("application/ld+json");
    seen.push(html);
  }
  await expectAnswersRefused(year, session);
  return seen;
}
/** 없는 주소: 네 주소가 모두 404다. */
async function expectAllMissing(year: string, session: string, number = "1") {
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
    await expectAllMissing("2016", "2-2");
  });

  test("무료 회차, 없는 교시, 없는 번호는 404다", async () => {
    await expectAllMissing("2026", "1-1");
    await expectAllMissing("2025", "9-9");
    await expectAllMissing("1999", "1-1");
    for (const number of ["0", "81", "01"]) {
      await expect(PAGES.문항("2025", "1-1", number).body()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  });
});

describe("이용권이 통하지 않으면 화면 셋은 안내를, 정답 파일은 404를 낸다", () => {
  const TITLE = "2025년 제36회 공인중개사 1차 1교시";
  const ends = (html: string) => {
    const container = document.createElement("div");
    container.innerHTML = html;
    return container;
  };

  test.each([
    ["이용권 없음", () => undefined],
    ["1분 지남", () => pass(-1)],
    ["다른 종목", () => pass(60, "nope")],
    ["다른 열쇠로 서명", () => pass(60, EXAM_ID, "다른 열쇠 ".repeat(4))],
  ])("%s", async (_name, make) => {
    request.pass = make();
    const guides = await Promise.all(["1-1", "2-1", "2-2"].map((session) => expectGuides("2025", session)));
    request.pass = undefined;
    expect(guides).toEqual(await Promise.all(["1-1", "2-1", "2-2"].map((session) => expectGuides("2025", session))));
  });

  test("안내의 제목은 하나이고 회차와 교시, 문항이면 번호까지 말한다. 회차 쪽과 무료 회차로 간다", async () => {
    request.pass = undefined;
    const guides = (await expectGuides("2025", "1-1", "12")).map(ends);
    expect(guides.map((guide) => Array.from(guide.querySelectorAll("h1"), (h1) => h1.textContent))).toEqual([
      [TITLE],
      [`${TITLE} 풀기`],
      [`${TITLE} 12번`],
    ]);
    for (const guide of guides) {
      const links = Array.from(guide.querySelectorAll("main > div a"), (link) => link.getAttribute("href"));
      expect(links).toEqual(["/gongin/2026", "/gongin/2025"]);
      expect(guide.textContent).toContain("이용권이 있어야 풀 수 있는 회차입니다.");
      expect(guide.querySelectorAll("button, input, form")).toHaveLength(0);
    }
  });

  test("없는 교시와 번호는 안내가 아니라 404다", async () => {
    request.pass = undefined;
    await expectAllMissing("2025", "9-9");
    for (const year of ["2025", "2018"]) {
      for (const number of ["0", "81", "01", "1.0", "-1", "1e1", " 1", "", "cbt"]) {
        const { body, metadata } = PAGES.문항(year, "1-1", number);
        await expect(body()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
        expect(await metadata()).toEqual({});
      }
    }
  });

  test("서버에 열쇠가 없음", async () => {
    vi.stubEnv("PASS_SECRET", undefined);
    await expectGuides("2025", "1-1");
  });

  test("연 바로 뒤에 이용권 없이 요청", async () => {
    expect((await answersOf("2025", "1-1")).status).toBe(200);
    request.pass = undefined;
    await expectGuides("2025", "1-1");
  });
});

test("아직 열지 않은 회차: 이용권이 있어도 없어도 같은 안내이고, 이용권을 말하지 않는다", async () => {
  const withPass = await expectGuides("2018", "2-1", "80");
  request.pass = undefined;
  expect(await expectGuides("2018", "2-1", "80")).toEqual(withPass);
  for (const html of withPass) {
    expect(html).toContain("2018년 제29회 공인중개사 2차 1교시");
    expect(html).toContain(">아직 열지 않음<");
    expect(html).toContain("아직 풀 수 없는 회차입니다.");
    expect(html).not.toMatch(/이용권|예정|곧|판매/);
    expect(html).not.toMatch(/href="\/gongin\/2018\/2-1\/cbt"/);
  }
});

describe("푸는 도중에 기한이 지난다", () => {
  const REFUSED =
    "정답을 받지 못해 채점하지 못했습니다. 고른 답은 그대로 있습니다. 인터넷 연결이 아니라 이용권 때문일 수 있습니다. 이용권이 없거나 기한이 지났으면 정답을 받을 수 없습니다. 이용권이 있을 때 다시 채점해 주세요.";
  const OFFLINE =
    "정답을 받지 못해 채점하지 못했습니다. 고른 답은 그대로 있습니다. 인터넷 연결을 확인하고 다시 채점해 주세요.";
  const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  const status = () => document.querySelector("[data-panel] [role=status]")?.textContent;
  const stored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? "null");

  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState(null, "");
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    Element.prototype.scrollIntoView = function () {};
    // 실제 정답 파일의 코드에 묻는다. 그때의 쿠키로 판정한다.
    vi.stubGlobal("fetch", async (url: string) => answersOf("2025", url.split("/")[3]));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function solve(page: Promise<React.ReactElement>, fail: () => void) {
    const element = await page;
    const { container } = await act(async () => render(element));
    await press("시간 없이 풀기");
    fireEvent.click(container.querySelector('input[name="q-1"][value="3"]') as Element);
    fail();
    await press("제출");
    await press("제출하기");
    return container;
  }

  test("404면 이용권일 수 있다고 말하고, 답이 남고, 0점으로 적지 않는다. 이용권이 돌아오면 채점된다", async () => {
    const container = await solve(PAGES.cbt("2025", "2-2").body(), () => (request.pass = undefined));
    expect(status()).toBe(REFUSED);
    expect(container.querySelector("[data-panel]")?.textContent).not.toMatch(/\d점|과락/);
    expect(stored("cbt:gongin-2025-2-2")).toMatchObject({ answers: { 1: 3 }, run: { state: "submitted" } });
    expect(stored("cbt:gongin-2025-2-2").run.result).toBeUndefined();
    expect(stored("cbt-log:gongin-2025-2-2").attempts[0].result).toBeUndefined();
    request.pass = pass(60);
    await press("다시 채점");
    expect(status()).toBe("채점했습니다.");
    expect(stored("cbt:gongin-2025-2-2").run.result.correct).toHaveLength(1);
  });

  test.each([
    ["연결이 끊김", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["서버 오류", async () => new Response(null, { status: 500 })],
  ])("%s이면 전과 같은 글이다", async (_name, failure) => {
    await solve(PAGES.cbt("2025", "2-2").body(), () => vi.stubGlobal("fetch", failure));
    expect(status()).toBe(OFFLINE);
  });

  test("무료 회차는 404여도 전과 같은 글이고, 결과 화면에 이용권이라는 말이 없다", async () => {
    const page = FreeCbtPage(pageProps({ exam: EXAM_ID, year: "2026", session: "2-2" }));
    const container = await solve(page, () => vi.stubGlobal("fetch", async () => new Response(null, { status: 404 })));
    expect(status()).toBe(OFFLINE);
    expect(container.textContent).not.toContain("이용권");
    expect(JSON.stringify(await FreeCbtPage(pageProps({ exam: EXAM_ID, year: "2026", session: "2-2" })))).not.toContain("이용권");
  });
});
