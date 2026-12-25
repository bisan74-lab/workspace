import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import ExamPage, * as examPage from "@/app/[exam]/page";
import { SITE_NAME } from "@/lib/site";
import {
  ABSENT_FEATURES,
  FORBIDDEN_EXPRESSIONS,
  makeOneRound,
  makeTempRoot,
  makeTwoRounds,
  pageProps,
  removeDir,
  UNPUBLISHED_SHAPES,
  setExamsDir,
} from "./exams/helpers";

// 종목 홈 `/<종목>`(W-1 수용 기준 4·7·9). 잠긴 회차는 지어낸 두 회차 폴더 `T`로 본다.

let root = "";
let two = "";

beforeAll(() => {
  root = makeTempRoot("exam-page");
  two = makeTwoRounds(path.join(root, "two"));
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

const props = (exam: string) => pageProps({ exam });

/** 회차 목록. 위치 표시의 목록과 가른다. */
const roundList = () => within(screen.getByRole("region", { name: "회차" })).getByRole("list");

describe("두 회차 폴더 T의 /gongin", () => {
  test("h1이 하나이고 종목 이름이 들어 있다. 위치 표시에 홈으로 가는 링크가 있다", async () => {
    setExamsDir(two);
    render(await ExamPage(props("gongin")));

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe("공인중개사 기출문제");

    const home = within(screen.getByRole("navigation", { name: "위치" })).getByRole("link", { name: SITE_NAME });
    expect(home.getAttribute("href")).toBe("/");
  });

  test("회차 목록은 연도가 큰 것부터이고, 항목마다 회차·무료/이용권 표시·문항 수·회차로 가는 링크가 있다", async () => {
    setExamsDir(two);
    render(await ExamPage(props("gongin")));

    const list = roundList();
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);

    const [latest, older] = items;
    expect(latest.textContent).toContain("2026년 제37회");
    expect(latest.textContent).toContain("200문항");
    expect(latest.textContent).toContain("무료");
    expect(latest.textContent).not.toContain("이용권");
    expect(within(latest).getByRole("link").getAttribute("href")).toBe("/gongin/2026");

    expect(older.textContent).toContain("2025년 제36회");
    expect(older.textContent).toContain("200문항");
    expect(older.textContent).toContain("이용권");
    expect(older.textContent).not.toContain("무료");
    expect(within(older).getByRole("link").getAttribute("href")).toBe("/gongin/2025");
  });

  test("합격 기준이 한 줄 있고 종목 정의의 값이 들어 있다", async () => {
    setExamsDir(two);
    render(await ExamPage(props("gongin")));

    const lines = screen.getAllByText(/합격 기준/);
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe("합격 기준: 과목마다 100점 만점에 40점 이상, 전 과목 평균 60점 이상");
  });

  test("링크는 홈과 기록 쪽과 공개 회차뿐이고, 아직 없는 곳으로 가는 링크·버튼과 쓰면 안 되는 표현이 없다", async () => {
    setExamsDir(two);
    const { container } = render(await ExamPage(props("gongin")));

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/", "/gongin/record", "/gongin/2026", "/gongin/2025"]);
    for (const link of links) {
      expect(link.textContent).not.toMatch(ABSENT_FEATURES);
      expect(link.getAttribute("href")).not.toMatch(ABSENT_FEATURES);
    }
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelectorAll("img, svg, form, input")).toHaveLength(0);
    expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(container.textContent).not.toMatch(/준비 중|가격|결제|구매|출시|예정|[0-9]원/);
  });

  test("미리 만든 HTML에서 기준이 찾는 글자열이 끊기지 않고 이어져 있다", async () => {
    setExamsDir(two);
    const html = renderToString(await ExamPage(props("gongin")));
    for (const text of ["2026년 제37회", "2025년 제36회", "200문항", "40점", "60점", "공인중개사 기출문제"]) {
      expect(html).toContain(text);
    }
    expect(html.indexOf("2026년 제37회")).toBeLessThan(html.indexOf("2025년 제36회"));

    // 목록 항목(<li>)마다: 2026년에는 `무료`만, 2025년에는 `이용권`만 글자로 있다.
    const items = html.slice(html.indexOf("<section")).match(/<li[\s>][\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("2026년 제37회");
    expect(items[0]).toContain("무료");
    expect(items[0]).not.toContain("이용권");
    expect(items[1]).toContain("2025년 제36회");
    expect(items[1]).toContain("이용권");
    expect(items[1]).not.toContain("무료");
  });

  test("제목은 `<종목 이름> 기출문제`이고, 미리 만들 주소는 공개 회차가 있는 종목뿐이다", async () => {
    setExamsDir(two);
    expect(examPage.generateStaticParams()).toEqual([{ exam: "gongin" }]);
    const metadata = await examPage.generateMetadata(props("gongin"));
    expect(metadata.title).toBe("공인중개사 기출문제");
    expect(metadata.description).toContain("공인중개사");
  });

  test("목록에 없는 주소는 미리 만들지 않고 요청 때도 그리지 않는다", () => {
    expect(examPage.dynamicParams).toBe(false);
  });

  test("없는 종목이면 없는 주소 화면으로 넘긴다", async () => {
    setExamsDir(two);
    await expect(ExamPage(props("nope"))).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(await examPage.generateMetadata(props("nope"))).toEqual({});
  });
});

describe("다른 폴더", () => {
  test("실제 content/exams/: 종목 홈이 그려지고 가장 위의 회차가 무료다", async () => {
    setExamsDir(null);
    render(await ExamPage(props("gongin")));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("공인중개사 기출문제");
    const items = within(roundList()).getAllByRole("listitem");
    expect(items[0].textContent).toContain("무료");
    expect(items[0].textContent).not.toContain("이용권");
  });

  test("한 회차 폴더: 회차는 2026년 제37회 하나이고 무료다", async () => {
    setExamsDir(makeOneRound(path.join(root, "one")));
    render(await ExamPage(props("gongin")));

    const items = within(roundList()).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("2026년 제37회");
    expect(items[0].textContent).toContain("무료");
    expect(items[0].textContent).not.toContain("이용권");
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/", "/gongin/record", "/gongin/2026"]);
  });

  test("2025년의 정답 파일이 없는 폴더: 목록에 2025년이 없고 2026년이 그대로 무료다", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const dir = makeTwoRounds(path.join(root, "no-answers"));
    UNPUBLISHED_SHAPES[0].apply(dir);
    setExamsDir(dir);
    const { container } = render(await ExamPage(props("gongin")));

    const items = within(roundList()).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("2026년 제37회");
    expect(items[0].textContent).toContain("무료");
    expect(container.textContent).not.toContain("2025년");
    expect(container.textContent).not.toMatch(/준비 중/);
  });
});
