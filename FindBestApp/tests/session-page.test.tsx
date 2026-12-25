import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import SessionPage, * as sessionPage from "@/app/[exam]/[year]/[session]/page";
import type { SessionFile } from "@/lib/content";
import { SITE_NAME } from "@/lib/site";
import {
  ABSENT_FEATURES,
  editJson,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  LOCKED_MARK,
  makeLockedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  REAL_EXAMS_DIR,
  removeDir,
  setExamsDir,
} from "./exams/helpers";
import { expectSameText } from "./question-helpers";

// 교시 쪽 `/<종목>/<연도>/<차수>-<교시>`(W-2a). 실제 2026년 200문항을 모두 그려 본다.
// 2026년 폴더를 콕 집어 쓰므로 다른 회차가 저장소에 들어와도 바뀌지 않는다.

const SEGMENTS = ["1-1", "2-1", "2-2"] as const;
const COUNTS = { "1-1": 80, "2-1": 80, "2-2": 40 };
const NAMES = { "1-1": "1차 1교시", "2-1": "2차 1교시", "2-2": "2차 2교시" };
const SOURCE_URL = "https://www.q-net.or.kr/";

let root = "";
let one = "";
let locked = "";

beforeAll(() => {
  root = makeTempRoot("session-page");
  one = makeOneRound(path.join(root, "one"));
  locked = makeLockedRound(path.join(root, "locked"));
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(one);
});

afterEach(() => {
  setExamsDir(null);
});

const props = (exam: string, year: string, session: string) => pageProps({ exam, year, session });

function sourceFile(segment: string): SessionFile {
  return JSON.parse(readFileSync(path.join(REAL_EXAMS_DIR, EXAM_ID, "2026", `${segment}.json`), "utf8"));
}

async function show(segment: string): Promise<HTMLElement> {
  return render(await SessionPage(props(EXAM_ID, "2026", segment))).container;
}

const articles = (container: HTMLElement) => Array.from(container.querySelectorAll('[id^="q-"]:not([id$="heading"])'));

function question(container: HTMLElement, number: number): HTMLElement {
  const found = container.querySelector<HTMLElement>(`#q-${number}`);
  if (found === null) throw new Error(`${number}번이 없다`);
  return found;
}

describe.each(SEGMENTS)("/gongin/2026/%s", (segment) => {
  test("제목, 과목, 번호 순의 문항, 돌아가는 링크, 출처가 있다", async () => {
    const container = await show(segment);
    const file = sourceFile(segment);
    const title = `2026년 제37회 공인중개사 ${NAMES[segment]} 기출문제`;

    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([title]);
    expect((await sessionPage.generateMetadata(props(EXAM_ID, "2026", segment))).title).toBe(title);

    // 과목마다 제목과 번호 범위가 있고, 위의 링크가 그 제목으로 간다.
    const jumps = within(screen.getByRole("navigation", { name: "과목" })).getAllByRole("link");
    expect(jumps).toHaveLength(file.subjects.length);
    file.subjects.forEach((subject, i) => {
      const target = container.querySelector(jumps[i].getAttribute("href") ?? "");
      expect(target?.tagName).toBe("H2");
      expect(target?.textContent).toBe(subject.name);
      expect(jumps[i].textContent).toBe(`${subject.name}${subject.from}~${subject.to}번`);
      const section = target?.closest("section");
      expect(section?.textContent).toContain(`${subject.from}~${subject.to}번`);
      expect(articles(section as HTMLElement).map((article) => article.id)).toEqual(
        Array.from({ length: subject.to - subject.from + 1 }, (_, k) => `q-${subject.from + k}`),
      );
    });

    const found = articles(container);
    expect(found.map((article) => article.id)).toEqual(Array.from({ length: COUNTS[segment] }, (_, i) => `q-${i + 1}`));
    expect(found.map((article) => within(article as HTMLElement).getByRole("heading").textContent)).toEqual(
      found.map((_, i) => `${i + 1}번`),
    );

    // 제목의 단계를 건너뛰지 않는다.
    const levels = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6"), (h) => Number(h.tagName[1]));
    expect(levels[0]).toBe(1);
    levels.slice(1).forEach((level, i) => expect(level).toBeLessThanOrEqual(levels[i] + 1));

    expect(screen.getByRole("link", { name: "2026년 제37회" }).getAttribute("href")).toBe("/gongin/2026");
    const source = screen.getByRole("region", { name: "출처" });
    expect(source.textContent).toContain("「2026년 제37회 공인중개사 시험문제지」");
    expect(within(source).getByRole("link").getAttribute("href")).toBe(SOURCE_URL);
  });

  test("지문·글상자·표·보기의 글이 교시 파일과 한 글자도 다르지 않다", async () => {
    const found = articles(await show(segment));
    const { questions } = sourceFile(segment);
    expect(found).toHaveLength(questions.length);
    const compared = questions.reduce((sum, item, i) => sum + expectSameText(found[i], item), 0);
    // 문항마다 적어도 지문 하나와 보기 다섯을 견줬다.
    expect(compared).toBeGreaterThanOrEqual(questions.length * 6);
  });

  test("문항마다 출처 한 줄이 이어진 글자열로 있다", async () => {
    const html = renderToString(await SessionPage(props(EXAM_ID, "2026", segment)));
    const lines = html.match(/출처: 2026년 제37회 공인중개사 [12]차 [12]교시 \d+번, 한국산업인력공단/g);
    expect(lines).toEqual(
      Array.from(
        { length: COUNTS[segment] },
        (_, i) => `출처: 2026년 제37회 공인중개사 ${NAMES[segment]} ${i + 1}번, 한국산업인력공단`,
      ),
    );
  });

  test("아직 없는 곳으로 가는 링크·버튼이 없고, 문항 밖의 글에 쓰면 안 되는 표현이 없다", async () => {
    const container = await show(segment);
    const outside = Array.from(container.querySelectorAll("a[href]"), (link) => link.getAttribute("href") ?? "").filter(
      (href) => !href.startsWith("#"),
    );
    const numbers = Array.from({ length: COUNTS[segment] }, (_, i) => i + 1);
    expect(outside).toEqual([
      "/",
      "/gongin",
      "/gongin/2026",
      `/gongin/2026/${segment}/cbt`,
      ...numbers.map((number) => `/gongin/2026/${segment}/${number}`),
      SOURCE_URL,
    ]);
    // 문항 쪽으로 가는 링크는 그 문항 바로 뒤에 있다.
    expect(articles(container).map((article) => article.nextElementSibling?.textContent)).toEqual(
      numbers.map((number) => `${number}번 풀고 정답 보기`),
    );
    const solve = screen.getByRole("link", { name: `${NAMES[segment]} 풀기` });
    expect(solve.getAttribute("href")).toBe(`/gongin/2026/${segment}/cbt`);
    solve.remove();
    expect(container.querySelectorAll("button, form, input, img, svg, picture, script, style")).toHaveLength(0);
    // 문항의 글(지문·글상자·표·보기)을 지우고 남은 화면 글.
    for (const article of articles(container)) {
      Array.from(article.children).slice(1, -1).forEach((part) => part.remove());
    }
    expect(container.textContent).toContain(`${NAMES[segment]} 80번`.slice(0, 7));
    expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(container.textContent).not.toMatch(/준비 중/);
    expect(container.textContent).not.toMatch(ABSENT_FEATURES);
  });
});

describe("실제 문항의 꼴", () => {
  test("밑줄 72개, 글상자 71개, 표 3개, 위첨자, 수식 8개", async () => {
    let [underlines, boxes, tables, sups, maths] = [0, 0, 0, 0, 0];
    for (const segment of SEGMENTS) {
      const container = await show(segment);
      underlines += container.querySelectorAll('[data-part="stem"] u').length;
      boxes += container.querySelectorAll('[data-part="box"]').length;
      tables += container.querySelectorAll("table").length;
      sups += container.querySelectorAll("sup").length;
      maths += container.querySelectorAll("math").length;
      cleanup();
    }
    expect({ underlines, boxes, tables, maths }).toEqual({ underlines: 72, boxes: 71, tables: 3, maths: 8 });
    const all = SEGMENTS.map((segment) => JSON.stringify(sourceFile(segment).questions)).join("");
    expect(sups).toBe(all.match(/<sup>/g)?.length);
  });

  /** 표의 칸을 행마다 `th:col`, `th:row`, `td`로 적는다. */
  const shape = (table: Element) =>
    Array.from(table.querySelectorAll("tr"), (row) =>
      Array.from(row.children, (cell) => (cell.tagName === "TH" ? `th:${cell.getAttribute("scope")}` : "td")),
    );
  const repeat = <T,>(count: number, item: T): T[] => Array.from({ length: count }, () => item);

  test("표 셋의 행·열·머리 칸", async () => {
    const land = question(await show("1-1"), 40);
    expect(shape(land.querySelector("table") as Element)).toEqual([repeat(5, "th:col"), ...repeat(2, repeat(5, "td"))]);
    expect(land.querySelector("table")?.closest("[data-level]")?.getAttribute("data-level")).toBe("1");
    cleanup();

    const container = await show("2-2");
    expect(shape(question(container, 38).querySelector("table") as Element)).toEqual([
      repeat(3, "th:col"),
      ...repeat(4, ["th:row", "td", "td"]),
    ]);
    expect(question(container, 38).querySelector("th")?.textContent).toBe("");
    expect(shape(question(container, 39).querySelector("table") as Element)).toEqual([
      repeat(4, "th:col"),
      ...repeat(3, ["th:row", "td", "td", "td"]),
    ]);
  });

  test("2차 1교시 55번: 세 단계로 들여쓰고, 기호가 있는 항목만 두 칸으로 나뉜다", async () => {
    const items = Array.from(question(await show("2-1"), 55).querySelectorAll<HTMLElement>("[data-level]"));
    expect(items.map((item) => item.dataset.level)).toEqual(["0", "1", "2", "2"]);
    expect(items.map((item) => item.style.paddingLeft)).toEqual(["", "1.25em", "2.5em", "2.5em"]);
    expect(items.map((item) => (item.classList.contains("flex") ? item.children[0].textContent : null))).toEqual([
      null,
      "1. ",
      "가. ",
      "나. ",
    ]);
  });

  test("빈 괄호 38곳은 저마다 줄이 갈리지 않는 칸에 있다", async () => {
    let count = 0;
    for (const segment of SEGMENTS) {
      const container = await show(segment);
      const held = Array.from(container.querySelectorAll(".whitespace-nowrap"), (span) => span.textContent ?? "");
      count += held.filter((text) => /\( ([ㄱ-ㅎ] )?\)/.test(text)).length;
      cleanup();
    }
    const all = SEGMENTS.map((segment) => JSON.stringify(sourceFile(segment).questions)).join("");
    expect(count).toBe(all.match(/\( ([ㄱ-ㅎ] )?\)/g)?.length);
    expect(count).toBe(38);
  });

  test("수식: 19번 지문에 셋, 33번 보기에 하나씩이고 화면 글에 TeX가 없다", async () => {
    const container = await show("1-1");
    expect(question(container, 19).querySelectorAll('[data-part="stem"] math')).toHaveLength(3);
    const choices = question(container, 33).querySelectorAll("ol > li");
    expect(Array.from(choices, (choice) => choice.querySelectorAll("math").length)).toEqual([1, 1, 1, 1, 1]);
    expect(container.textContent).not.toMatch(/\$|\\|\{,\}/);
    // `-1`이 지수 안(③)인지 밖(①②④)인지가 보기를 가른다.
    expect(Array.from(choices, (choice) => choice.querySelectorAll("msup > mrow").length)).toEqual([1, 1, 2, 2, 1]);
    const exponents = Array.from(choices[2].querySelectorAll("msup > mrow"), (sup) => sup.textContent);
    expect(exponents).toEqual(["12×10−1", "12×10"]);
  });
});

describe("주소", () => {
  test("미리 만드는 것은 무료 회차의 교시뿐이다", () => {
    const expected = SEGMENTS.map((session) => ({ exam: EXAM_ID, year: "2026", session }));
    expect(sessionPage.generateStaticParams()).toEqual(expected);
    setExamsDir(locked);
    expect(sessionPage.generateStaticParams()).toEqual(expected);
    expect(sessionPage.dynamicParams).toBe(false);
  });

  test.each([
    [EXAM_ID, "2025", "1-1"],
    [EXAM_ID, "2025", "2-1"],
    [EXAM_ID, "2025", "2-2"],
    [EXAM_ID, "2026", "1-2"],
    [EXAM_ID, "2026", "3-1"],
    [EXAM_ID, "2026", "11"],
    ["nope", "2026", "1-1"],
  ])("잠긴 회차와 없는 교시 /%s/%s/%s는 없는 주소 화면으로 넘긴다", async (exam, year, session) => {
    setExamsDir(locked);
    await expect(SessionPage(props(exam, year, session))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(await sessionPage.generateMetadata(props(exam, year, session))).toEqual({});
  });

  test("잠긴 회차가 있어도 무료 회차의 쪽에 그 글이 섞이지 않는다", async () => {
    setExamsDir(locked);
    for (const segment of SEGMENTS) {
      const html = renderToString(await SessionPage(props(EXAM_ID, "2026", segment)));
      expect(html).not.toContain(LOCKED_MARK);
      expect(html).not.toContain("2025년 제36회");
    }
  });
});

test("정답을 모두 바꿔도 쪽이 그대로다(정답이 쪽에 들어가지 않는다)", async () => {
  const pages = async () =>
    Promise.all(SEGMENTS.map(async (segment) => renderToString(await SessionPage(props(EXAM_ID, "2026", segment)))));
  const before = await pages();
  const changed = makeOneRound(path.join(root, "changed"));
  editJson(changed, `${EXAM_ID}/2026/answers.json`, (draft) => {
    for (const session of draft.sessions) {
      session.answers = session.answers.map((answer: number[]) => [(answer[0] % 5) + 1]);
    }
  });
  setExamsDir(changed);
  expect(await pages()).toEqual(before);
});

test("제목 뒤에 사이트 이름이 붙을 자리가 비어 있다(레이아웃이 붙인다)", async () => {
  const { title } = await sessionPage.generateMetadata(props(EXAM_ID, "2026", "1-1"));
  expect(title).not.toContain(SITE_NAME);
});
