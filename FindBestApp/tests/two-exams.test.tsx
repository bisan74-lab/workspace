import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import RoundPage, * as roundPage from "@/app/[exam]/[year]/page";
import ExamPage, * as examPage from "@/app/[exam]/page";
import RecordPage from "@/app/[exam]/record/page";
import HomePage from "@/app/page";
import sitemap from "@/app/sitemap";
import { accessOf, findExam, findLockedSession, listExams, onlyStageNotice } from "@/lib/exams";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeInventedRound,
  makeTempRoot,
  makeTwoExams,
  pageProps,
  remove,
  removeDir,
  SECOND_EXAM_ID,
  setExamsDir,
} from "./exams/helpers";

// 종목이 둘일 때(S-6). 두 종목 모두 2026년이 무료, 2025년이 잠긴 회차이고 회차는 모두 지어낸 것이다.
// 둘째 종목은 1차만 싣는다(`onlyStage`). 정답은 1번부터 ①②③④⑤가 되풀이된다.

const NOTICE = "1차 전용입니다. 2차 시험 문제는 싣지 않았습니다.";
const U = "https://example.test";

let root = "";
let both = "";

beforeAll(() => {
  root = makeTempRoot("two-exams");
  both = makeTwoExams(path.join(root, "both"));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Element.prototype.scrollIntoView = function () {};
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(both);
  window.localStorage.clear();
  vi.stubEnv("SITE_URL", U);
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json({ answers: Array.from({ length: url.includes("/1-2/") ? 40 : 80 }, (_, i) => [(i % 5) + 1]) }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setExamsDir(null);
});

const examHtml = async (exam: string) => renderToString(await ExamPage(pageProps({ exam })));
const roundHtml = async (exam: string, year: string) => renderToString(await RoundPage(pageProps({ exam, year })));
const count = (text: string, piece: string) => text.split(piece).length - 1;

describe("종목 정의만 있고 회차가 없는 종목", () => {
  test("홈의 카드, 미리 만들 주소, sitemap이 그 종목이 없을 때와 같고 종목 홈은 404다", async () => {
    const seen = () => [renderToString(<HomePage />), examPage.generateStaticParams(), roundPage.generateStaticParams(), sitemap()];
    const dir = makeInventedRound(path.join(root, "alone"), 2026, DIVIDED_SESSIONS);
    setExamsDir(dir);
    const before = seen();

    makeTwoExams(dir);
    remove(dir, `${EXAM_ID}/2025`);
    for (const year of [2025, 2026]) remove(dir, `${SECOND_EXAM_ID}/${year}`);
    expect(seen()).toEqual(before);
    expect(examPage.generateStaticParams()).toEqual([{ exam: EXAM_ID }]);
    await expect(ExamPage(pageProps({ exam: SECOND_EXAM_ID }))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});

describe("한 차수만 싣는 종목이라는 표시", () => {
  test("홈: 카드가 둘이고 둘째 종목의 카드에만 `1차 전용`이 있다", () => {
    render(<HomePage />);
    const cards = within(screen.getByRole("region", { name: "종목" })).getAllByRole("link");
    expect(cards.map((card) => [card.getAttribute("href"), ...Array.from(card.querySelectorAll("span:not(:has(span))"), (line) => line.textContent)])).toEqual([
      ["/gongin", "공인중개사", "2개 회차"],
      ["/jutaek", "주택관리사보", "1차 전용", "1개 회차"],
    ]);
  });

  test("종목 홈과 회차 쪽: 제목에 차수가 있고 바로 아래에 알리는 문장이 한 번 있다", async () => {
    for (const [html, title] of [
      [await examHtml("jutaek"), "주택관리사보 1차 기출문제"],
      [await roundHtml("jutaek", "2026"), "2026년 제29회 주택관리사보 1차 기출문제"],
      [await roundHtml("jutaek", "2025"), "2025년 제28회 주택관리사보 1차 기출문제"],
    ]) {
      const page = new DOMParser().parseFromString(html, "text/html");
      const heading = page.querySelector("h1");
      expect(heading?.textContent).toBe(title);
      expect(heading?.nextElementSibling?.textContent).toBe(NOTICE);
      expect(count(html, "1차 전용")).toBe(1);
      expect(page.body.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    }
    expect(await examPage.generateMetadata(pageProps({ exam: "jutaek" }))).toMatchObject({
      title: "주택관리사보 1차 기출문제",
      description: "주택관리사보 1차 기출문제의 회차 목록과 합격 기준",
    });
    expect(await roundPage.generateMetadata(pageProps({ exam: "jutaek", year: "2026" }))).toMatchObject({
      title: "2026년 제29회 주택관리사보 1차 기출문제",
    });
  });

  test("공인중개사의 화면에는 없고 제목이 그대로다", async () => {
    const pages = [await examHtml("gongin"), await roundHtml("gongin", "2026"), await roundHtml("gongin", "2025")];
    for (const html of pages) expect(html).not.toContain("전용");
    expect(pages[0]).toContain(">공인중개사 기출문제</h1>");
    expect(pages[1]).toContain(">2026년 제37회 공인중개사 기출문제</h1>");
  });

  test("출처의 저작물 이름에 차수가 있고 작성자는 종목 정의의 것이다", async () => {
    const html = await roundHtml("jutaek", "2026");
    expect(html).toContain(
      `「2026년 제29회 주택관리사보 1차 시험문제지」와 「2026년 제29회 주택관리사보 1차 최종정답」(작성자: 인문교육출제부)`,
    );
    expect(await roundHtml("gongin", "2026")).toContain("「2026년 제37회 공인중개사 시험문제지」");
  });

  test("알리는 문장: 1차가 아닌 차수만 싣는 종목이면 있지 않은 차수를 말하지 않는다", () => {
    expect(onlyStageNotice(1)).toBe(NOTICE);
    expect(onlyStageNotice(2)).toBe("2차 전용입니다. 다른 차수의 시험 문제는 싣지 않았습니다.");
  });
});

describe("무료 회차와 이용권은 종목마다 갈린다", () => {
  test("종목마다 2026년이 무료다. 둘째 종목의 2025년은 아직 열지 않은 회차다", async () => {
    expect(listExams().map(({ id, rounds }) => [id, ...rounds.map((round) => [round.year, accessOf(round)])])).toEqual([
      ["gongin", [2026, "free"], [2025, "pass"]],
      ["jutaek", [2026, "free"], [2025, "unopened"]],
    ]);
    expect(await roundHtml("jutaek", "2026")).toContain(">무료<");
    expect(await roundHtml("jutaek", "2025")).toContain(">아직 열지 않음<");
    expect(await roundHtml("gongin", "2026")).toContain(">무료<");
  });

  test("공인중개사 이용권으로 둘째 종목의 2025년이 열리지 않는다", () => {
    const grants = [{ examId: EXAM_ID, expiresAt: 2 }];
    expect(findLockedSession(EXAM_ID, "2025", "1-1", grants, 1)?.questions).toHaveLength(80);
    expect(findLockedSession(SECOND_EXAM_ID, "2025", "1-1", grants, 1)).toBeNull();
  });

  test("sitemap: 둘째 종목의 주소가 124개다(종목 1, 회차 1, 교시 2, 문항 120)", () => {
    const urls = sitemap().map(({ url }) => url);
    const own = urls.filter((url) => url.startsWith(`${U}/jutaek`));
    expect(own).toHaveLength(124);
    expect(own.slice(0, 3)).toEqual([`${U}/jutaek`, `${U}/jutaek/2026`, `${U}/jutaek/2026/1-1`]);
    expect(own.filter((url) => url.includes("2025"))).toEqual([]);
    // 공인중개사: 종목 1, 회차 1, 교시 3, 문항 200. 그리고 홈.
    expect(urls).toHaveLength(124 + 205 + 1);
  });
});

/** 과목마다 앞에서 `correct`개씩 맞힌 답. */
const answersFor = (...correct: number[]): Record<number, number> =>
  Object.fromEntries(
    correct.flatMap((right, subject) =>
      Array.from({ length: right }, (_, i) => [subject * 40 + i + 1, (i % 5) + 1]),
    ),
  );

/** 제출해 둔 풀이를 저장한다. */
function submit(exam: string, session: string, answers: Record<number, number>): void {
  const run = { state: "submitted", at: Date.UTC(2026, 0, 2, 3), elapsed: 1000, late: false };
  window.localStorage.setItem(`cbt:${exam}-2026-${session}`, JSON.stringify({ v: 2, answers, current: 1, run }));
}

/** 푸는 화면을 열고 정답이 올 때까지 기다린다. */
async function openCbt(exam: string, session: string): Promise<HTMLElement> {
  cleanup();
  const page = await CbtPage(pageProps({ exam, year: "2026", session }));
  return act(async () => render(page).container);
}
const judgement = () => screen.getByRole("region", { name: "1차 합격 기준" }).textContent ?? "";

describe("한 차수가 두 교시인 종목의 채점", () => {
  test("1교시만 내면 2교시까지 풀어야 한다고 하고, 2차라는 말이 없다", async () => {
    submit("jutaek", "1-1", answersFor(30, 30));
    const container = await openCbt("jutaek", "1-1");
    expect(judgement()).toContain("1차의 합격 기준은 2교시까지 풀어야 볼 수 있습니다.");
    expect(screen.getByRole("link", { name: "1차 2교시 풀기" }).getAttribute("href")).toBe("/jutaek/2026/1-2/cbt");
    expect(container.textContent).not.toContain("2차");
    expect(container.textContent).toContain("정답의 출처: 2026년 제29회 주택관리사보 1차 최종정답, 한국산업인력공단");
  });

  test.each([
    { what: "셋 다 60점", first: [24, 24], second: [24], average: "60", passed: true },
    { what: "한 과목이 37.5점이고 평균은 60점을 넘음", first: [40, 40], second: [15], average: "79.17", passed: false },
    { what: "과락은 없고 평균이 60점에 모자람", first: [24, 24], second: [23], average: "59.17", passed: false },
  ])("둘 다 내면 3과목 평균과 판정이 나온다: $what", async ({ first, second, average, passed }) => {
    submit("jutaek", "1-1", answersFor(...first));
    submit("jutaek", "1-2", answersFor(...second));
    await openCbt("jutaek", "1-1");
    await openCbt("jutaek", "1-2");
    expect(judgement()).toContain(`1차 3과목 평균 ${average}점`);
    expect(judgement()).toContain(passed ? "합격 기준을 넘었습니다." : "합격 기준을 넘지 못했습니다.");
  });

  test("과목 하나만 푼 풀이: 그 과목의 점수가 나오고 판정은 하지 않는다", async () => {
    submit("jutaek", "1-2", answersFor(40));
    await openCbt("jutaek", "1-2");
    submit("jutaek", "1-1", answersFor(40));
    const container = await openCbt("jutaek", "1-1");
    expect(container.textContent).toContain("맞은 문항 40/40");
    expect(judgement()).toContain("풀지 않은 과목이 있어 1차의 합격 기준을 볼 수 없습니다: 지어낸 과목 나");
    expect(judgement()).not.toMatch(/넘었습니다|넘지 못했습니다/);
  });
});

describe("두 종목의 기록은 섞이지 않는다", () => {
  test("같은 연도와 교시를 하나씩 풀면 기록 쪽에 자기 것만 나오고, 한쪽을 지워도 다른 쪽이 남는다", async () => {
    submit("gongin", "1-1", answersFor(10, 10));
    submit("jutaek", "1-1", answersFor(30, 30));
    await openCbt("gongin", "1-1");
    await openCbt("jutaek", "1-1");

    const openRecord = async (exam: string) => {
      cleanup();
      return render(await RecordPage(pageProps({ exam }))).container;
    };
    const own = [
      ["gongin", "2026년 제37회 1차 1교시", "맞은 문항 10/40", "맞은 문항 30/40"],
      ["jutaek", "2026년 제29회 1차 1교시", "맞은 문항 30/40", "맞은 문항 10/40"],
    ];
    for (const [exam, title, mine, theirs] of own) {
      const container = await openRecord(exam);
      expect(screen.getAllByRole("region", { name: /지난 풀이$/ }).map((part) => part.getAttribute("aria-label")).filter(Boolean)).toEqual([
        `${title} 지난 풀이`,
      ]);
      expect(container.textContent).toContain(mine);
      expect(container.textContent).not.toContain(theirs);
    }

    await openRecord("gongin");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "기록 모두 지우기" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "모두 지우기" })));
    expect((await openRecord("gongin")).textContent).toContain("아직 기록이 없습니다");
    expect((await openRecord("jutaek")).textContent).toContain("맞은 문항 30/40");
    expect(Object.keys(window.localStorage).filter((key) => key.includes("gongin"))).toEqual([]);
  });

  test("홈의 이어 풀기에 종목 이름이 든 두 줄이 나온다", () => {
    for (const exam of ["gongin", "jutaek"]) {
      window.localStorage.setItem(`cbt:${exam}-2026-1-1`, JSON.stringify({ v: 2, answers: { 1: 1 }, current: 1, run: { state: "untimed" } }));
    }
    render(<HomePage />);
    const links = within(screen.getByRole("region", { name: "이어 풀기" })).getAllByRole("link");
    expect(links.map((link) => [link.getAttribute("href"), link.querySelector("span")?.textContent])).toEqual([
      ["/gongin/2026/1-1/cbt", "2026년 제37회 공인중개사 1차 1교시"],
      ["/jutaek/2026/1-1/cbt", "2026년 제29회 주택관리사보 1차 1교시"],
    ]);
  });
});

test("종목 정의의 순서대로 교시 둘이 나온다. 종목의 값에 다른 종목의 것이 섞이지 않는다", () => {
  expect(findExam("jutaek")).toMatchObject({ name: "주택관리사보", onlyStage: 1 });
  expect(findExam("gongin")).not.toHaveProperty("onlyStage");
  expect(findExam("jutaek")?.rounds[0].sessions.map(({ stage, period, minutes, questionCount }) => [stage, period, minutes, questionCount])).toEqual([
    [1, 1, 100, 80],
    [1, 2, 50, 40],
  ]);
});
