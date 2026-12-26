import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import RoundPage, * as roundPage from "@/app/[exam]/[year]/page";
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

// 회차 `/<종목>/<연도>`(W-1 수용 기준 8·9·10). 잠긴 회차는 지어낸 두 회차 폴더 `T`의 2025년으로 본다.

let root = "";
let one = "";
let two = "";

beforeAll(() => {
  root = makeTempRoot("round-page");
  one = makeOneRound(path.join(root, "one"));
  two = makeTwoRounds(path.join(root, "two"));
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

const props = (exam: string, year: string) => pageProps({ exam, year });

const SOURCE_URL = "https://www.q-net.or.kr/";
const SESSION_PATHS = ["/gongin/2026/1-1", "/gongin/2026/2-1", "/gongin/2026/2-2"];
const SOLVE_PATHS = SESSION_PATHS.map((path) => `${path}/cbt`);
const LOCKED_LINE = "이용권이 있어야 풀 수 있는 회차입니다.";

/** 교시 목록의 항목들. 교시 목록은 위치 표시를 빼면 쪽에서 하나뿐인 `<ol>`이다. */
function sessionItems(container: HTMLElement): HTMLElement[] {
  const lists = container.querySelectorAll("ol:not(nav ol)");
  expect(lists).toHaveLength(1);
  return Array.from(lists[0].children) as HTMLElement[];
}

function expectSessions(container: HTMLElement): void {
  const items = sessionItems(container);
  expect(items).toHaveLength(3);

  // 종목 정의의 순서대로: 이름, 시험 시간, 문항 수, 과목 이름과 번호 범위.
  const expected = [
    {
      head: ["1차 1교시", "100분", "80문항"],
      subjects: [
        ["부동산학개론", "1~40번"],
        ["민법 및 민사특별법 중 부동산 중개에 관련되는 규정", "41~80번"],
      ],
    },
    {
      head: ["2차 1교시", "100분", "80문항"],
      subjects: [
        ["공인중개사의 업무 및 부동산 거래신고에 관한 법령 및 중개실무", "1~40번"],
        ["부동산공법 중 부동산 중개에 관련되는 규정", "41~80번"],
      ],
    },
    {
      head: ["2차 2교시", "50분", "40문항"],
      subjects: [["부동산공시에 관한 법령 및 부동산 관련 세법", "1~40번"]],
    },
  ];
  items.forEach((item, i) => {
    expect(within(item).getByRole("heading", { level: 3 }).textContent).toBe(expected[i].head[0]);
    expect(within(item).getByText(expected[i].head[1])).toBeDefined();
    expect(within(item).getByText(expected[i].head[2])).toBeDefined();
    const subjects = within(item).getAllByRole("listitem");
    expect(subjects.map((subject) => Array.from(subject.children).map((child) => child.textContent))).toEqual(
      expected[i].subjects,
    );
  });
}

/** 출처 표시(제목이 `출처`인 구역)의 글과 그 안의 링크. */
function sourceSection(): { text: string; links: HTMLElement[] } {
  const section = screen.getByRole("region", { name: "출처" });
  return { text: section.textContent ?? "", links: within(section).queryAllByRole("link") };
}

test("실제 content/exams/의 /gongin/2026이 그려진다", async () => {
  setExamsDir(null);
  const { container } = render(await RoundPage(props("gongin", "2026")));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2026년 제37회 공인중개사 기출문제");
  expectSessions(container);
  expect(sourceSection().text).toContain("「2026년 제37회 공인중개사 시험문제지」");
});

describe("무료 회차: 한 회차 폴더의 /gongin/2026", () => {
  beforeEach(() => {
    setExamsDir(one);
  });

  test("h1이 하나이고 연도·회차·종목 이름이 들어 있다. 종목 홈으로 가는 링크가 있다", async () => {
    render(await RoundPage(props("gongin", "2026")));

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe("2026년 제37회 공인중개사 기출문제");

    const back = screen.getByRole("link", { name: "공인중개사" });
    expect(back.getAttribute("href")).toBe("/gongin");
  });

  test("교시 셋이 종목 정의의 순서로 나오고, 교시마다 시험 시간·문항 수·과목 이름·번호 범위가 있다", async () => {
    const { container } = render(await RoundPage(props("gongin", "2026")));
    expectSessions(container);
  });

  test("무료 표시가 있고 이용권이라는 글은 없다", async () => {
    const { container } = render(await RoundPage(props("gongin", "2026")));
    const header = container.querySelector("header");
    expect(header?.textContent).toContain("무료");
    expect(header?.textContent).toContain("200문항");
    expect(container.textContent).not.toContain("이용권");
  });

  test("출처 표시에 꼭 들어갈 요소 여덟 가지가 있다", async () => {
    render(await RoundPage(props("gongin", "2026")));
    const { text, links } = sourceSection();

    // 1 기관, 2 저작물 이름, 3 작성 연도, 4 유형(공단이 개방한 꼴), 5 작성자, 6 원본이 있는 곳, 8 옮겨 적은 자료라는 말
    for (const needed of [
      "한국산업인력공단",
      "「2026년 제37회 공인중개사 시험문제지」",
      "「2026년 제37회 공인중개사 최종정답」",
      "2026년에 작성",
      "공공누리 제1유형으로 개방한",
      "작성자: 인문교육출제부",
      "큐넷",
      "q-net.or.kr",
      "자격별 자료실",
      "무료로 내려받을 수 있습니다",
      "옮겨 적은 것",
    ]) {
      expect(text).toContain(needed);
    }
    expect(text).toBe(
      "출처" +
        "이 회차의 문제와 정답은 한국산업인력공단이 2026년에 작성하여 공공누리 제1유형으로 개방한 「2026년 제37회 공인중개사 시험문제지」와 「2026년 제37회 공인중개사 최종정답」(작성자: 인문교육출제부)을 옮겨 적은 것입니다." +
        "원본은 한국산업인력공단 큐넷(q-net.or.kr)의 자격별 자료실에서 무료로 내려받을 수 있습니다.",
    );

    // 7 큐넷으로 가는 실제 링크
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe(SOURCE_URL);
    expect(links[0].textContent).toBe("큐넷(q-net.or.kr)");
  });

  test("교시마다 푸는 화면과 교시 쪽으로 가는 링크가 하나씩 있고, 이름만 읽어도 어느 교시인지 안다", async () => {
    const { container } = render(await RoundPage(props("gongin", "2026")));
    const links = sessionItems(container).map((item) => within(item).getAllByRole("link"));
    expect(links.map((found) => found.map((link) => link.getAttribute("href")))).toEqual(
      SESSION_PATHS.map((path, i) => [SOLVE_PATHS[i], path]),
    );
    expect(links.flat().map((link) => link.textContent)).toEqual([
      "1차 1교시 풀기",
      "1차 1교시 문제 읽기",
      "2차 1교시 풀기",
      "2차 1교시 문제 읽기",
      "2차 2교시 풀기",
      "2차 2교시 문제 읽기",
    ]);
  });

  test("링크는 홈, 종목 홈, 교시마다 푸는 화면과 교시 쪽, 큐넷뿐이고, 아직 없는 곳으로 가는 링크·버튼·그림과 쓰면 안 되는 표현이 없다", async () => {
    const { container } = render(await RoundPage(props("gongin", "2026")));

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/gongin",
      ...SESSION_PATHS.flatMap((path, i) => [SOLVE_PATHS[i], path]),
      SOURCE_URL,
    ]);
    for (const link of links.filter((link) => !SOLVE_PATHS.includes(link.getAttribute("href") ?? ""))) {
      expect(link.textContent).not.toMatch(ABSENT_FEATURES);
      expect(link.getAttribute("href")).not.toMatch(ABSENT_FEATURES);
    }
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelectorAll("img, svg, picture, form, input")).toHaveLength(0);
    expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(container.textContent).not.toMatch(/준비 중|가격|결제|구매|출시|예정|[0-9]원/);
  });

  test("문항의 글은 화면에 없다", async () => {
    const { container } = render(await RoundPage(props("gongin", "2026")));
    // 보기 표식과 문항 번호 꼴의 글이 없고, 쪽의 글은 머리 값과 출처 표시뿐이라 짧다.
    expect(container.textContent).not.toMatch(/[①②③④⑤]/);
    expect((container.textContent ?? "").length).toBeLessThan(700);
  });

  test("미리 만든 HTML에서 기준이 찾는 글자열이 끊기지 않고 이어져 있다", async () => {
    const html = renderToString(await RoundPage(props("gongin", "2026")));
    for (const text of [
      "2026년 제37회 공인중개사 기출문제",
      "1차 1교시",
      "2차 1교시",
      "2차 2교시",
      "100분",
      "50분",
      "80문항",
      "40문항",
      "1~40번",
      "41~80번",
      "부동산학개론",
      "공공누리 제1유형",
      "한국산업인력공단",
      "「2026년 제37회 공인중개사 시험문제지」",
      "작성자: 인문교육출제부",
      `<a href="${SOURCE_URL}"`,
      "큐넷(q-net.or.kr)",
    ]) {
      expect(html).toContain(text);
    }
    expect(html.indexOf("1차 1교시")).toBeLessThan(html.indexOf("2차 1교시"));
    expect(html.indexOf("2차 1교시")).toBeLessThan(html.indexOf("2차 2교시"));
  });

  test("제목은 `<연도>년 제<회차>회 <종목 이름> 기출문제`다", async () => {
    const metadata = await roundPage.generateMetadata(props("gongin", "2026"));
    expect(metadata.title).toBe("2026년 제37회 공인중개사 기출문제");
    expect(roundPage.generateStaticParams()).toEqual([{ exam: "gongin", year: "2026" }]);
  });
});

describe("잠긴 회차: 두 회차 폴더 T의 /gongin/2025", () => {
  test("같은 내용이 2025년 제36회로 나오고, 이용권 표시와 이용권이 있어야 풀 수 있다는 한 줄이 있다", async () => {
    setExamsDir(two);
    const { container } = render(await RoundPage(props("gongin", "2025")));

    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([
      "2025년 제36회 공인중개사 기출문제",
    ]);
    expectSessions(container);

    const header = container.querySelector("header");
    expect(within(header as HTMLElement).getByText("이용권")).toBeDefined();
    expect(header?.textContent).not.toContain("무료");
    expect(screen.getAllByText(LOCKED_LINE)).toHaveLength(1);
    expect(screen.getByRole("link", { name: "공인중개사" }).getAttribute("href")).toBe("/gongin");
  });

  test("출처 표시의 값은 파일에서 온다(2025년 제36회로 나온다)", async () => {
    setExamsDir(two);
    render(await RoundPage(props("gongin", "2025")));
    const { text, links } = sourceSection();

    expect(text).toContain("한국산업인력공단이 2025년에 작성하여 공공누리 제1유형으로 개방한");
    expect(text).toContain("「2025년 제36회 공인중개사 시험문제지」");
    expect(text).toContain("「2025년 제36회 공인중개사 최종정답」");
    expect(text).not.toContain("2026");
    expect(text).not.toContain("제37회");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([SOURCE_URL]);
  });

  test("링크는 위치 표시와 교시마다의 둘과 큐넷뿐이고, 판매하지 않는다는 문장 말고 값·파는 곳·결제 방법·출시 시기를 말하는 글이 없다", async () => {
    setExamsDir(two);
    const { container } = render(await RoundPage(props("gongin", "2025")));

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/gongin",
      ...["1-1", "2-1", "2-2"].flatMap((session) => [`/gongin/2025/${session}/cbt`, `/gongin/2025/${session}`]),
      SOURCE_URL,
    ]);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    const rest = container.textContent?.replace("이용권은 아직 판매하지 않습니다.", "");
    expect(rest).not.toMatch(/준비 중|가격|결제|구매|판매|출시|예정|[0-9]원/);
  });

  test("T의 /gongin/2026은 무료 회차로 그대로 나온다", async () => {
    setExamsDir(two);
    const { container } = render(await RoundPage(props("gongin", "2026")));
    expect(container.querySelector("header")?.textContent).toContain("무료");
    expect(container.textContent).not.toContain("이용권");
    expect(screen.queryAllByText(LOCKED_LINE)).toHaveLength(0);
  });

  test("미리 만들 주소는 공개 회차마다 하나이고 값은 모두 문자열이다", () => {
    setExamsDir(two);
    expect(roundPage.generateStaticParams()).toEqual([
      { exam: "gongin", year: "2026" },
      { exam: "gongin", year: "2025" },
    ]);
    expect(roundPage.dynamicParams).toBe(false);
  });

  test("미리 만든 HTML에 `2025년 제36회`와 `이용권`이 글자로 있다", async () => {
    setExamsDir(two);
    const html = renderToString(await RoundPage(props("gongin", "2025")));
    for (const text of ["2025년 제36회 공인중개사 기출문제", ">이용권<", LOCKED_LINE, "200문항"]) {
      expect(html).toContain(text);
    }
  });
});

describe("없는 회차", () => {
  test.each([
    ["gongin", "2025"],
    ["gongin", "1999"],
    ["gongin", "abc"],
    ["nope", "2026"],
  ])("한 회차 폴더의 /%s/%s는 없는 주소 화면으로 넘긴다", async (exam, year) => {
    setExamsDir(one);
    await expect(RoundPage(props(exam, year))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(await roundPage.generateMetadata(props(exam, year))).toEqual({});
  });

  test.each(UNPUBLISHED_SHAPES)(
    "($name) $what: /gongin/2025는 없는 주소이고 /gongin/2026은 그대로 나온다",
    async ({ name, apply }) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      const dir = makeTwoRounds(path.join(root, `shape-${name}`));
      apply(dir);
      setExamsDir(dir);

      expect(roundPage.generateStaticParams()).toEqual([{ exam: "gongin", year: "2026" }]);
      await expect(RoundPage(props("gongin", "2025"))).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
      render(await RoundPage(props("gongin", "2026")));
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2026년 제37회 공인중개사 기출문제");
    },
  );
});
