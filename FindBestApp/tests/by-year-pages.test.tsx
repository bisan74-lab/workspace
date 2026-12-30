import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import SessionPage, * as sessionPage from "@/app/[exam]/[year]/[session]/page";
import RoundPage from "@/app/[exam]/[year]/page";
import { questionSource } from "@/lib/attribution";
import { findRound, loadCatalog, sessionTitle } from "@/lib/exams";
import { examDefinitionDraft } from "./content/helpers";
import {
  EXAM_ID,
  makeInventedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  remove,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 교시 구성이 다른 해의 목록과 화면(C-2j 수용 기준 1·6·7). 2016년은 모두 지어낸 것이고 글에 `교시`라는 말이 없다.

let root = "";
/** 지어낸 2016년 하나(무료 회차가 된다). */
let alone = "";
/** 실제 2026년과 지어낸 2016년(2016년은 잠긴 회차다). */
let both = "";

beforeAll(() => {
  root = makeTempRoot("by-year-pages");
  alone = makeInventedRound(path.join(root, "alone"));
  both = makeInventedRound(makeOneRound(path.join(root, "both")));
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

const roundProps = (year: string) => pageProps({ exam: EXAM_ID, year });
const sessionProps = (year: string, session: string) => pageProps({ exam: EXAM_ID, year, session });

/** 회차 쪽의 교시 칸마다: 이름, 시험 시간·문항 수, 과목과 번호 범위. 링크는 따로 본다(칸에 링크가 더 생길 수 있다). */
function sessionCards(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>("section > ol > li"), (item) => ({
    name: within(item).getByRole("heading", { level: 3 }).textContent,
    head: item.querySelector("p")?.textContent,
    subjects: within(item)
      .getAllByRole("listitem")
      .map((subject) => subject.textContent),
  }));
}

describe("목록", () => {
  test("2016년은 교시 둘, 200문항이고 periodNames가 false다. 같이 있는 2026년에는 그 키가 없다", () => {
    setExamsDir(both);
    const old = findRound(EXAM_ID, "2016");
    expect(old).toMatchObject({ round: 27, free: false, questionCount: 200 });
    expect(old?.sessions).toEqual([
      expect.objectContaining({ stage: 1, period: 1, minutes: 100, questionCount: 80, periodNames: false }),
      expect.objectContaining({ stage: 2, period: 1, minutes: 150, questionCount: 120, periodNames: false }),
    ]);
    const now = findRound(EXAM_ID, "2026");
    expect(now?.sessions).toHaveLength(3);
    expect(JSON.stringify(now)).not.toContain("periodNames");
    expect(loadCatalog().unpublished).toEqual([]);
  });

  test("2차 파일이 없는 2016년의 까닭은 2차 1교시 하나만 말한다", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const dir = makeInventedRound(makeOneRound(path.join(root, "partial")));
    remove(dir, `${EXAM_ID}/2016/2-1.json`);
    remove(dir, `${EXAM_ID}/2016/answers.json`);
    setExamsDir(dir);
    expect(loadCatalog().unpublished).toEqual([
      { examId: EXAM_ID, year: 2016, reasons: ["교시 파일이 없는 교시 2차 1교시", "정답 파일(answers.json) 없음"] },
    ]);
    expect(log).toHaveBeenCalledTimes(1);
  });
});

test("periodNames가 false일 때만 이름에서 교시를 뺀다. 차수와 교시만 주면 전과 같은 글이다", () => {
  const { attribution } = examDefinitionDraft();
  const round = { examName: "공인중개사", publisher: "한국산업인력공단", year: 2016, round: 27, attribution };
  expect(sessionTitle({ stage: 2, period: 1, periodNames: false })).toBe("2차");
  expect(sessionTitle({ stage: 2, period: 1 })).toBe("2차 1교시");
  expect(questionSource(round, { stage: 2, period: 1, periodNames: false }, 120)).toBe(
    "출처: 2016년 제27회 공인중개사 2차 120번, 한국산업인력공단",
  );
  expect(questionSource(round, { stage: 1, period: 1 }, 7)).toBe(
    "출처: 2016년 제27회 공인중개사 1차 1교시 7번, 한국산업인력공단",
  );
});

describe("지어낸 2016년 하나만 든 폴더", () => {
  test("/gongin/2016: 1차와 2차 둘, 2차에 과목 셋과 번호 범위, 읽는 링크. `1교시`라는 글이 없다", async () => {
    setExamsDir(alone);
    const page = await RoundPage(roundProps("2016"));
    const { container } = render(page);
    expect(sessionCards(container)).toEqual([
      { name: "1차", head: "100분·80문항", subjects: ["지어낸 과목 가1~40번", "지어낸 과목 나41~80번"] },
      {
        name: "2차",
        head: "150분·120문항",
        subjects: ["지어낸 과목 다1~40번", "지어낸 과목 라41~80번", "지어낸 과목 마81~120번"],
      },
    ]);
    expect(screen.getByRole("link", { name: "1차 문제 읽기" }).getAttribute("href")).toBe("/gongin/2016/1-1");
    expect(screen.getByRole("link", { name: "2차 문제 읽기" }).getAttribute("href")).toBe("/gongin/2016/2-1");
    expect(container.querySelector("header")?.textContent).toContain("200문항");
    expect(renderToString(page)).not.toContain("1교시");
  });

  test.each([
    { segment: "1-1", name: "1차", count: 80, minutes: 100 },
    { segment: "2-1", name: "2차", count: 120, minutes: 150 },
  ])("/gongin/2016/$segment: 제목과 출처 줄이 `$name`이고 1번부터 $count 번까지 차례로 있다", async (want) => {
    setExamsDir(alone);
    const page = await SessionPage(sessionProps("2016", want.segment));
    const { container } = render(page);
    const title = `2016년 제27회 공인중개사 ${want.name} 기출문제`;
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect((await sessionPage.generateMetadata(sessionProps("2016", want.segment))).title).toBe(title);
    expect(container.querySelector("header p")?.textContent).toBe(`시험 시간 ${want.minutes}분, ${want.count}문항`);

    const numbers = Array.from({ length: want.count }, (_, i) => i + 1);
    const ids = Array.from(container.querySelectorAll("[id]"), ({ id }) => id).filter((id) => /^q-\d+$/.test(id));
    expect(ids).toEqual(numbers.map((number) => `q-${number}`));
    expect(screen.getAllByText(/^출처: /).map((line) => line.textContent)).toEqual(
      numbers.map((number) => `출처: 2016년 제27회 공인중개사 ${want.name} ${number}번, 한국산업인력공단`),
    );
    expect(renderToString(page)).not.toContain("1교시");
  });

  test("교시 주소는 둘뿐이고 /gongin/2016/2-2는 없는 주소다", async () => {
    setExamsDir(alone);
    expect(sessionPage.generateStaticParams().map(({ session }) => session)).toEqual(["1-1", "2-1"]);
    await expect(SessionPage(sessionProps("2016", "2-2"))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});

describe("실제 2026년과 같이 든 폴더", () => {
  test("잠긴 /gongin/2016은 1차·2차이고, /gongin/2026은 1차 1교시·2차 1교시·2차 2교시 그대로다", async () => {
    setExamsDir(both);
    const old = render(await RoundPage(roundProps("2016")));
    expect(sessionCards(old.container).map(({ name }) => name)).toEqual(["1차", "2차"]);
    const links = within(old.container).queryAllByRole("link", { name: /문제 읽기/ });
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["1차 문제 읽기", "/gongin/2016/1-1"],
      ["2차 문제 읽기", "/gongin/2016/2-1"],
    ]);
    old.unmount();
    const now = render(await RoundPage(roundProps("2026")));
    expect(sessionCards(now.container).map(({ name }) => name)).toEqual(["1차 1교시", "2차 1교시", "2차 2교시"]);
  });

  test("2026년 1차의 출처 줄은 `1차 1교시`다(그 차수에 교시가 하나뿐이어도 이름을 빼지 않는다)", async () => {
    setExamsDir(both);
    render(await SessionPage(sessionProps("2026", "1-1")));
    const lines = screen.getAllByText(/^출처: /).map((line) => line.textContent);
    expect(lines).toHaveLength(80);
    expect(lines[0]).toBe("출처: 2026년 제37회 공인중개사 1차 1교시 1번, 한국산업인력공단");
  });
});
