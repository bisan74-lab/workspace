import { mkdirSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import ExamPage from "@/app/[exam]/page";
import HomePage from "@/app/page";
import { listExams } from "@/lib/exams";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeInventedRound,
  makeOneRound,
  makeTempRoot,
  makeTwoRounds,
  pageProps,
  remove,
  removeDir,
  SECOND_EXAM_ID,
  setExamsDir,
} from "./exams/helpers";

// 홈 `/`(W-1 수용 기준 6). 종목은 읽기 계층이 낸 것만 나온다.

let root = "";
let one = "";

beforeAll(() => {
  root = makeTempRoot("home");
  one = makeOneRound(path.join(root, "one"));
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  setExamsDir(null);
});

function expectOneHeading(): void {
  const headings = screen.getAllByRole("heading", { level: 1 });
  expect(headings).toHaveLength(1);
  expect(headings[0].textContent).toBe(SITE_NAME);
}

test("실제 content/exams/: h1이 하나이고 사이트 이름이다. 종목 홈으로 가는 링크가 있고 준비 중이라는 글이 없다", () => {
  const { container } = render(<HomePage />);

  expectOneHeading();
  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(listExams().map(({ id }) => `/${id}`));
  expect(links.find((link) => link.getAttribute("href") === "/gongin")?.textContent).toContain("공인중개사");
  expect(container.textContent).not.toMatch(/준비 중/);
});

test("실제 content/exams/: 카드는 공인중개사와 주택관리사보 둘이고, 둘째에 `1차 전용`과 회차 수가 있다(S-8)", async () => {
  const { open } = await countOnExamPage(SECOND_EXAM_ID);
  expect(open).toBeGreaterThan(0);
  render(<HomePage />);

  const cards = within(screen.getByRole("region", { name: "종목" })).getAllByRole("link");
  expect(cards.map((card) => card.getAttribute("href"))).toEqual(["/gongin", "/jutaek"]);
  expect(cards[0].textContent).not.toContain("전용");
  expect(cards[1].textContent).toBe(`주택관리사보1차 전용${open}개 회차`);
  // 폭 320에 글자 200%면 종목 이름이 카드보다 길다. 이름이 낱말 안에서도 줄을 바꿔야 카드의 여백을 넘지 않는다.
  for (const card of cards) expect(card.classList).toContain("wrap-anywhere");
});

test("홈의 설명은 실제로 싣는 종목을 모두 부르고, 한 차수만 싣는 종목은 그 차수까지 적는다(S-8)", () => {
  render(<HomePage />);
  expect(screen.getByText(SITE_DESCRIPTION)).toBeDefined();
  for (const { name, onlyStage } of listExams()) {
    expect(SITE_DESCRIPTION).toContain(onlyStage === undefined ? name : `${name} ${onlyStage}차`);
  }
});

/** 종목 홈의 회차 가운데 표시가 `아직 열지 않음`이 아닌 것의 수와 모든 회차의 수. */
async function countOnExamPage(exam = EXAM_ID): Promise<{ open: number; all: number }> {
  render(await ExamPage(pageProps({ exam })));
  const list = within(screen.getByRole("region", { name: "회차" })).getByRole("list");
  const items = within(list).getAllByRole("listitem").map((item) => item.textContent ?? "");
  cleanup();
  for (const text of items) expect(text).toMatch(/(무료|이용권|아직 열지 않음)$/);
  return { open: items.filter((text) => !text.endsWith("아직 열지 않음")).length, all: items.length };
}

describe("회차의 수는 아직 열지 않은 회차를 빼고 센다(W-12)", () => {
  test("실제 content/exams/: 종목 홈의 표시 가운데 `아직 열지 않음`이 아닌 것의 수와 같다", async () => {
    const { open } = await countOnExamPage();
    const { container } = render(<HomePage />);
    expect(container.querySelector('a[href="/gongin"]')?.lastElementChild?.textContent).toBe(`${open}개 회차`);
  });

  test("지어낸 폴더: 2026·2025년은 세고 열지 않은 2018·2017년은 세지 않는다", async () => {
    const dir = makeOneRound(path.join(root, "mixed"));
    for (const year of [2025, 2018, 2017]) makeInventedRound(dir, year, DIVIDED_SESSIONS);
    setExamsDir(dir);

    expect(await countOnExamPage()).toEqual({ open: 2, all: 4 });
    const html = renderToString(<HomePage />);
    expect(html).toContain(">2개 회차<");
    expect(html).not.toContain("4개 회차");
  });
});

describe("한 회차 폴더(종목 정의와 2026년 제37회)", () => {
  test("h1이 하나이고 사이트 이름이다", () => {
    setExamsDir(one);
    render(<HomePage />);
    expectOneHeading();
  });

  test("공개 회차가 있는 종목의 이름과 그 종목 홈으로 가는 링크가 있고, 준비 중이라는 글이 없다", () => {
    setExamsDir(one);
    const { container } = render(<HomePage />);

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/gongin");
    expect(links[0].textContent).toContain("공인중개사");
    expect(links[0].textContent).toContain("1개 회차");

    expect(container.textContent).not.toMatch(/준비 중/);
    expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelectorAll("img, svg, form, input")).toHaveLength(0);
  });

  test("미리 만든 HTML에서 종목 이름과 회차 수가 끊기지 않은 글자열로 있다", () => {
    setExamsDir(one);
    const html = renderToString(<HomePage />);
    expect(html).toContain(">공인중개사<");
    expect(html).toContain(">1개 회차<");
    expect(html).toContain('href="/gongin"');
  });
});

describe("지어낸 회차 폴더", () => {
  test("두 회차 폴더: 종목 링크는 하나이고 회차 수가 2개다", () => {
    setExamsDir(makeTwoRounds(path.join(root, "two")));
    render(<HomePage />);

    expectOneHeading();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/gongin"]);
    expect(links[0].textContent).toContain("2개 회차");
  });

  test("빈 폴더: 준비 중이라고 알리고 종목 링크가 없다", () => {
    const empty = path.join(root, "empty");
    mkdirSync(empty);
    setExamsDir(empty);
    render(<HomePage />);

    expectOneHeading();
    expect(screen.getByText("준비 중입니다.")).toBeDefined();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  test("공개 회차가 하나도 없는 종목은 홈에 나오지 않는다", () => {
    const dir = makeTwoRounds(path.join(root, "none-public"));
    remove(dir, "gongin/2026");
    remove(dir, "gongin/2025/answers.json");
    setExamsDir(dir);
    const { container } = render(<HomePage />);

    expect(screen.getByText("준비 중입니다.")).toBeDefined();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.textContent).not.toContain("공인중개사");
  });
});
