import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Metadata } from "next";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import QuestionPage, * as questionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import SessionPage from "@/app/[exam]/[year]/[session]/page";
import type { Question, SessionFile } from "@/lib/content";
import { questionDescription } from "@/lib/exams";
import { SITE_NAME } from "@/lib/site";
import {
  DIVIDED_SESSIONS,
  editJson,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  LOCKED_MARK,
  makeInventedRound,
  makeLockedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  REAL_EXAMS_DIR,
  removeDir,
  RENDER_CASES,
  setExamsDir,
} from "./exams/helpers";
import { checkExamsDir } from "@/scripts/content-files";
import { expectSameText } from "./question-helpers";

// 문항 쪽 `/<종목>/<연도>/<차수>-<교시>/<번호>`(W-4a). 실제 2026년 200문항의 쪽을 한 번 그려 여러 가지를 함께 본다.
// 고르고 채점하는 일은 지어낸 문항과 지어낸 정답으로 본다.

const SEGMENTS = ["1-1", "2-1", "2-2"] as const;
const NAMES = { "1-1": "1차 1교시", "2-1": "2차 1교시", "2-2": "2차 2교시" };
const MARKS = "①②③④⑤";
const SOURCE_URL = "https://www.q-net.or.kr/";

let root = "";
let one = "";
let locked = "";
/** 앞 문항들이 지어낸 예이고 정답이 지어낸 것인 폴더: 1번 ③, 2번 복수 정답 ②④, 3번 전항 정답, 나머지 ①. */
let cases = "";

const props = (year: string, session: string, number: string) => pageProps({ exam: EXAM_ID, year, session, number });
const page = (number: number, segment = "1-1", year = "2026") => QuestionPage(props(year, segment, String(number)));

interface Drawn {
  segment: (typeof SEGMENTS)[number];
  count: number;
  file: SessionFile;
  question: Question;
  accepted: number[];
  /** 자바스크립트를 돌리지 않은 HTML. */
  html: string;
  container: HTMLElement;
  metadata: Metadata;
}

/** 2026년의 문항 쪽 200개. */
const drawn: Drawn[] = [];

beforeAll(async () => {
  root = makeTempRoot("question-page");
  one = makeOneRound(path.join(root, "one"));
  locked = makeLockedRound(path.join(root, "locked"));
  cases = makeOneRound(path.join(root, "cases"));
  editJson(cases, `${EXAM_ID}/2026/1-1.json`, (draft) => {
    RENDER_CASES.forEach((question, i) => {
      draft.questions[i] = { ...question, number: i + 1 };
    });
  });
  editJson(cases, `${EXAM_ID}/2026/answers.json`, (draft) => {
    draft.sessions[0].answers = Array.from({ length: 80 }, (_, i) => [[3], [2, 4], [1, 2, 3, 4, 5]][i] ?? [1]);
  });
  Element.prototype.scrollIntoView = function () {};

  // 잠긴 회차가 함께 있는 폴더로 그린다. 새는 것이 있으면 표식이 보인다.
  setExamsDir(locked);
  const read = (name: string) => JSON.parse(readFileSync(path.join(REAL_EXAMS_DIR, EXAM_ID, "2026", name), "utf8"));
  const answers = read("answers.json").sessions;
  for (const [index, segment] of SEGMENTS.entries()) {
    const file: SessionFile = read(`${segment}.json`);
    for (const question of file.questions) {
      const html = renderToString(await page(question.number, segment));
      const container = document.createElement("div");
      container.innerHTML = html;
      const metadata = await questionPage.generateMetadata(props("2026", segment, String(question.number)));
      const accepted = answers[index].answers[question.number - 1];
      drawn.push({ segment, count: file.questions.length, file, question, accepted, html, container, metadata });
    }
  }
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(one);
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setExamsDir(null);
});

describe("2026년의 문항 쪽 200개", () => {
  test("모두 있고, 글이 교시 파일과 한 글자도 다르지 않으며, 다른 문항이 없다", () => {
    expect(drawn).toHaveLength(200);
    for (const { container, question } of drawn) {
      const articles = Array.from(container.querySelectorAll("article"));
      expect(articles.map(({ id }) => id)).toEqual([`q-${question.number}`]);
      expect(expectSameText(articles[0], question)).toBeGreaterThanOrEqual(6);
    }
  });

  test("h1이 하나이고 과목 이름이 있으며 제목의 단계를 건너뛰지 않는다", () => {
    for (const { container, segment, question, file } of drawn) {
      const headings = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6"));
      expect(headings.map((heading) => [heading.tagName, heading.textContent])).toEqual([
        ["H1", `2026년 제37회 공인중개사 ${NAMES[segment]} ${question.number}번`],
        ["H2", `${question.number}번`],
        ["H2", "출처"],
      ]);
      const subject = file.subjects.find(({ from, to }) => question.number >= from && question.number <= to);
      expect(container.querySelector("header")?.lastElementChild?.textContent).toBe(subject?.name);
    }
  });

  test("정답이 접힌 채 HTML 안에 글로 있고 정답 파일과 같다. 옮겨 적었다는 글이 곁에 있다", () => {
    for (const { container, html, accepted } of drawn) {
      expect(accepted).toHaveLength(1);
      expect(html).toContain(`>정답 ${MARKS[accepted[0] - 1]}<`);
      const details = container.querySelectorAll("details");
      expect(details).toHaveLength(1);
      expect(details[0].hasAttribute("open")).toBe(false);
      expect(details[0].firstElementChild?.tagName).toBe("SUMMARY");
      expect(details[0].textContent).toBe(
        `정답 보기정답 ${MARKS[accepted[0] - 1]}한국산업인력공단이 공개한 「2026년 제37회 공인중개사 최종정답」을 옮겨 적은 것입니다.`,
      );
    }
  });

  test("위로 가는 자리마다, 교시 쪽의 그 자리, 푸는 화면, 앞 문항과 뒤 문항으로 간다. 교시를 넘어 잇지 않는다", () => {
    for (const { container, segment, count, question: { number } } of drawn) {
      const base = `/gongin/2026/${segment}`;
      const links = Array.from(container.querySelectorAll("a"), (link) => [link.textContent, link.getAttribute("href")]);
      expect(links).toEqual([
        [SITE_NAME, "/"],
        ["공인중개사", "/gongin"],
        ["2026년 제37회", "/gongin/2026"],
        [NAMES[segment], base],
        ...(number === 1 ? [] : [[`← 앞 문항 ${number - 1}번`, `${base}/${number - 1}`]]),
        ...(number === count ? [] : [[`뒤 문항 ${number + 1}번 →`, `${base}/${number + 1}`]]),
        [`${NAMES[segment]} 풀기`, `${base}/cbt`],
        [`${NAMES[segment]} 문제 읽기`, `${base}#q-${number}`],
        ["큐넷(q-net.or.kr)", SOURCE_URL],
      ]);
    }
  });

  test("제목은 40자, 설명은 80자 이하이고 저마다 하나뿐이다. 태그와 TeX와 정답이 없고 검색에 나오지 않게 한다", () => {
    for (const { metadata, segment, question, file, accepted } of drawn) {
      const title = `2026년 제37회 공인중개사 ${NAMES[segment]} ${question.number}번 기출문제`;
      expect(metadata.title).toEqual({ absolute: title });
      expect(title.length).toBeLessThanOrEqual(40);
      const description = metadata.description ?? "";
      const subject = file.subjects.find(({ from, to }) => question.number >= from && question.number <= to);
      const head = `${NAMES[segment]} ${question.number}번 ${subject?.name}. `;
      expect(description.startsWith(head)).toBe(true);
      expect(description.length).toBeLessThanOrEqual(80);
      expect(description).not.toMatch(/[$\\]|<\/?(?:u|sup|sub)>/);
      expect(description).not.toContain(`정답 ${MARKS[accepted[0] - 1]}`);
      // 머리 뒤의 글은 지문의 앞부분이다.
      const plain = question.stem.replaceAll(/<\/?(?:u|sup|sub)>/g, "");
      expect(plain.startsWith(description.slice(head.length).replace(/…$/, ""))).toBe(true);
      expect(metadata.robots).toEqual({ index: false });
    }
    expect(new Set(drawn.map(({ metadata }) => JSON.stringify(metadata.title))).size).toBe(200);
    expect(new Set(drawn.map(({ metadata }) => metadata.description)).size).toBe(200);
  });

  test("출처 한 줄, 출처 표시, 공단의 채점이 아니라는 글이 있고, 문항 밖의 글에 쓰면 안 되는 표현이 없다", () => {
    for (const { container, html, segment, question } of drawn) {
      const line = `출처: 2026년 제37회 공인중개사 ${NAMES[segment]} ${question.number}번, 한국산업인력공단`;
      expect(html.split(line)).toHaveLength(2);
      expect(container.querySelector("article")?.lastElementChild?.textContent).toBe(line);
      expect(container.textContent).toContain("한국산업인력공단의 공식 채점이 아닙니다.");
      const source = container.querySelector('[aria-labelledby="source-heading"]');
      expect(source?.textContent).toContain("「2026년 제37회 공인중개사 시험문제지」");
      // 문항의 글(지문·글상자·표·보기)을 빼고 남은 글. 요소마다 띄워 없는 낱말이 생기지 않게 한다.
      const rest = container.cloneNode(true) as HTMLElement;
      Array.from(rest.querySelector("article")?.children ?? []).slice(1, -1).forEach((part) => part.remove());
      const text = rest.innerHTML.replaceAll(/<[^>]*>/g, " ");
      expect(text).toContain("채점");
      expect(text).not.toMatch(FORBIDDEN_EXPRESSIONS);
      expect(text).not.toMatch(/해설|준비 중|예정|곧 /);
    }
  });

  test("오답노트에 관한 글이 HTML에 없다(W-15). 브라우저만 이 브라우저의 기록을 읽는다", () => {
    expect(drawn.filter(({ html }) => html.includes("노트"))).toEqual([]);
  });

  test("잠긴 회차의 글이 섞이지 않는다", () => {
    for (const { html, metadata } of drawn) {
      expect(html + JSON.stringify(metadata)).not.toContain(LOCKED_MARK);
      expect(html).not.toContain("2025년");
    }
  });

  test("33번(수식 보기)의 라디오 이름 다섯이 서로 다르고 말로 풀려 있다", () => {
    const found = drawn.find(({ segment, question }) => segment === "1-1" && question.number === 33);
    const names = Array.from(found?.container.querySelectorAll("input") ?? [], (radio) => radio.getAttribute("aria-label") ?? "");
    expect(names[4]).toMatch(/^⑤ 분수 시작 분자 1 분모 괄호 열고/);
    expect(new Set(names.map((name) => name.replaceAll(/[^가-힣0-9A-Za-z]/g, ""))).size).toBe(5);
    expect(names.join("")).not.toMatch(/33번 수식|[\\${]/);
  });
});

describe("주소", () => {
  test("미리 만드는 것은 무료 회차의 문항뿐이고 80·80·40개다", () => {
    setExamsDir(locked);
    const params = questionPage.generateStaticParams();
    expect(params).toEqual(
      drawn.map(({ segment, question }) => ({
        exam: EXAM_ID,
        year: "2026",
        session: segment,
        number: String(question.number),
      })),
    );
    expect(SEGMENTS.map((segment) => params.filter(({ session }) => session === segment).length)).toEqual([80, 80, 40]);
    expect(questionPage.dynamicParams).toBe(false);
  });

  test.each([
    ["2025", "1-1", "1"],
    ["2025", "2-2", "40"],
    ["2026", "1-1", "0"],
    ["2026", "1-1", "81"],
    ["2026", "1-1", "01"],
    ["2026", "1-1", "abc"],
    ["2026", "2-2", "41"],
    ["2026", "1-2", "1"],
  ])("잠긴 회차와 없는 번호 /gongin/%s/%s/%s는 없는 주소 화면으로 넘긴다", async (year, session, number) => {
    setExamsDir(locked);
    await expect(QuestionPage(props(year, session, number))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(await questionPage.generateMetadata(props(year, session, number))).toEqual({});
  });

  test("교시 이름을 쓰지 않는 해: 2차 120번까지 있고 `1교시`라는 말이 없다", async () => {
    setExamsDir(makeInventedRound(path.join(root, "2016")));
    expect(questionPage.generateStaticParams()).toHaveLength(200);
    const html = renderToString(await page(120, "2-1", "2016"));
    expect(html).toContain(">2016년 제27회 공인중개사 2차 120번</h1>");
    expect(html).toContain("출처: 2016년 제27회 공인중개사 2차 120번, 한국산업인력공단");
    expect(html).toContain("지어낸 과목 마");
    const metadata = await questionPage.generateMetadata(props("2016", "2-1", "120"));
    expect(metadata.title).toEqual({ absolute: "2016년 제27회 공인중개사 2차 120번 기출문제" });
    expect(html + JSON.stringify(metadata)).not.toContain("1교시");
    for (const [session, number] of [["2-1", "121"], ["2-2", "1"]]) {
      await expect(QuestionPage(props("2016", session, number))).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
    }
  });
});

describe("설명", () => {
  const describeStem = (stem: string) => questionDescription({ stage: 1, period: 1 }, "지어낸 과목", { number: 7, stem });

  test("태그를 떼고, 수식 앞에서 끊고, 80자를 넘지 않는다", () => {
    expect(describeStem("<u>옳은</u> 것은?")).toBe("1차 1교시 7번 지어낸 과목. 옳은 것은?");
    expect(describeStem("값이 $\\frac{1}{2}$인 것은?")).toBe("1차 1교시 7번 지어낸 과목. 값이…");
    expect(describeStem("$x$인 것은?")).toBe("1차 1교시 7번 지어낸 과목.…");
    const head = "1차 1교시 7번 지어낸 과목. ";
    expect(describeStem("가".repeat(80 - head.length))).toBe(head + "가".repeat(80 - head.length));
    expect(describeStem("가".repeat(81 - head.length))).toBe(`${head}${"가".repeat(79 - head.length)}…`);
  });
});

describe("글자 $(S-7a-4 수용 기준 4)", () => {
  // 1번은 머리글 없는 보기와 블록, 2번은 열 머리글이 있는 보기. 모두 지어낸 것이다.
  const cost = (what: string) => `${what} \\$70에서 \\$90`;
  const shown = (what: string) => `${what} $70에서 $90`;
  const CELLS = ["가", "나", "다", "라", "마"];

  beforeAll(() => {
    const dir = makeInventedRound(path.join(root, "dollar"), 2026, DIVIDED_SESSIONS);
    editJson(dir, `${EXAM_ID}/2026/1-1.json`, (draft) => {
      draft.subjects[0].notice = cost("안내");
      Object.assign(draft.questions[0], {
        stem: cost("지문"),
        blocks: [
          {
            type: "box",
            items: [
              { type: "text", level: 0, text: cost("○ 머리 기호") },
              { type: "text", level: 0, text: cost("머리 기호 없음") },
              { type: "table", level: 0, headerRows: 0, headerCols: 0, rows: [[{ text: cost("글상자의 칸") }]] },
            ],
          },
          { type: "table", headerRows: 1, headerCols: 0, rows: [[{ text: cost("머리 칸") }], [{ text: cost("칸") }]] },
          { type: "footnote", text: cost("각주") },
        ],
        choices: CELLS.map((name) => cost(`보기 ${name}`)),
      });
      Object.assign(draft.questions[1], {
        stem: cost("둘째 지문"),
        choiceHeaders: [cost("열 하나"), "열 둘"],
        choices: CELLS.map((name) => [cost(`칸 ${name}`), `\\$7${name}`]),
      });
    });
    expect(checkExamsDir(dir, dir).problems).toEqual([]);
  });

  /** 쪽의 HTML을 보고 그 안의 문항들을 돌려준다. 글과 속성 어디에도 `\$`가 없다. */
  const draw = (body: React.ReactElement, numbers: number[]) => {
    const html = renderToString(body);
    expect(html).not.toContain("\\$");
    const container = document.createElement("div");
    container.innerHTML = html;
    expect(container.querySelector('[data-part="notice"] p')?.textContent).toBe(shown("안내"));
    const file: SessionFile = JSON.parse(readFileSync(path.join(root, "dollar", EXAM_ID, "2026", "1-1.json"), "utf8"));
    for (const number of numbers) {
      const article = container.querySelector(`#q-${number}`) as Element;
      expectSameText(article, file.questions[number - 1]);
      const places =
        number === 1
          ? ["지문", "○ 머리 기호", "머리 기호 없음", "글상자의 칸", "머리 칸", "칸", "각주", ...CELLS.map((name) => `보기 ${name}`)]
          : ["둘째 지문", "열 하나", ...CELLS.map((name) => `칸 ${name}`)];
      // 머리 기호는 따로 그려질 수 있어 글을 모두 이은 것에서 찾는다.
      const text = (article.textContent ?? "").replaceAll(/\s+/g, "");
      for (const what of places) expect(text).toContain(shown(what).replaceAll(" ", ""));
    }
    return container;
  };

  const radioNames = (container: Element, number: number) =>
    Array.from(container.querySelectorAll(`#q-${number} input[type="radio"]`), (radio) => radio.getAttribute("aria-label"));
  const PLAIN = CELLS.map((name, i) => `${MARKS[i]} ${shown(`보기 ${name}`)}`);
  const COLUMNS = CELLS.map((name, i) => `${MARKS[i]} ${shown("열 하나")} ${shown(`칸 ${name}`)} 열 둘 $7${name}`);

  beforeEach(() => setExamsDir(path.join(root, "dollar")));

  test("교시 쪽과 푸는 화면: 자리마다 `$70`이고 `\\$`가 없다", async () => {
    const at = pageProps({ exam: EXAM_ID, year: "2026", session: "1-1" });
    draw(await SessionPage(at), [1, 2]);
    const cbt = draw(await CbtPage(at), [1, 2]);
    expect(radioNames(cbt, 1)).toEqual(PLAIN);
    expect(radioNames(cbt, 2)).toEqual(COLUMNS);
  });

  test.each([
    [1, "지문", PLAIN],
    [2, "둘째 지문", COLUMNS],
  ])("문항 쪽 %i번: 글, 라디오의 이름, 제목, 설명", async (number, stem, names) => {
    const container = draw(await page(number), [number]);
    expect(radioNames(container, number)).toEqual(names);
    const metadata = await questionPage.generateMetadata(props("2026", "1-1", String(number)));
    expect(JSON.stringify(metadata)).not.toContain("\\\\$");
    expect(metadata.description).toContain(shown(stem));
  });
});

describe("고르고 채점하기", () => {
  const open = async (number: number) => {
    setExamsDir(cases);
    return render(await page(number)).container;
  };
  const radio = (container: HTMLElement, choice: number) =>
    container.querySelector(`input[value="${choice}"]`) as HTMLInputElement;
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const details = (container: HTMLElement) => container.querySelector("details") as HTMLDetailsElement;
  const line = (container: HTMLElement) => container.querySelector("[data-grade]")?.textContent ?? null;
  const marks = (container: HTMLElement) =>
    [1, 2, 3, 4, 5].map((choice) =>
      Array.from(
        radio(container, choice).closest("label")?.querySelectorAll("[data-grade-marks] > *") ?? [],
        (mark) => mark.textContent,
      ).join(),
    );

  test("맞고 틀린 것이 글자로 나오고 정답이 펴진다. 다시 풀 수 있다. 요청과 저장이 없다", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const saved = '{"v":2,"answers":{"1":5},"current":1,"run":{"state":"untimed"}}';
    window.localStorage.setItem("cbt:gongin-2026-1-1", saved);

    const container = await open(1);
    expect([details(container).open, line(container), marks(container).join("")]).toEqual([false, null, ""]);
    fireEvent.click(radio(container, 2));
    press("채점");
    expect(line(container)).toBe("틀림: 내 답 ②, 정답 ③");
    expect(document.activeElement).toBe(container.querySelector("[data-grade]"));
    expect(details(container).open).toBe(true);
    expect(marks(container)).toEqual(["", "내 답", "정답", "", ""]);
    expect(radio(container, 1).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "채점" })).toBeNull();

    press("다시 풀기");
    expect([details(container).open, line(container), marks(container).join("")]).toEqual([false, null, ""]);
    expect(container.querySelectorAll("input:checked, input:disabled")).toHaveLength(0);
    expect(document.activeElement?.id).toBe("q-1-heading");

    fireEvent.click(radio(container, 3));
    press("채점");
    expect(line(container)).toBe("맞음: 내 답 ③, 정답 ③");
    expect(marks(container)).toEqual(["", "", "내 답,정답", "", ""]);

    expect(request).not.toHaveBeenCalled();
    expect(window.localStorage).toHaveLength(1);
    expect(window.localStorage.getItem("cbt:gongin-2026-1-1")).toBe(saved);
  });

  test("고르지 않고 누르면 고르라고 알리고 정답을 펴지 않는다. 고르면 그 글이 사라진다", async () => {
    const container = await open(1);
    press("채점");
    expect(screen.getByRole("status").textContent).toBe("보기를 먼저 고르세요.");
    expect([details(container).open, line(container)]).toEqual([false, null]);
    fireEvent.click(radio(container, 3));
    expect(screen.getByRole("status").textContent).toBe("");
  });

  test("복수 정답과 전항 정답", async () => {
    const texts: unknown[] = [];
    for (const [number, choice] of [[2, 4], [2, 1], [3, 5]]) {
      const container = await open(number);
      const answer = container.querySelector("[data-answer]")?.textContent;
      fireEvent.click(radio(container, choice));
      press("채점");
      texts.push([answer, line(container)?.slice(0, 2)]);
      cleanup();
    }
    expect(texts).toEqual([
      ["정답 ②, ④ (복수 정답)", "맞음"],
      ["정답 ②, ④ (복수 정답)", "틀림"],
      ["전항 정답", "맞음"],
    ]);
  });

  test("표로 된 보기는 줄의 다른 칸을 눌러도 골라진다", async () => {
    const container = await open(6);
    fireEvent.click(radio(container, 1).closest("tr")?.lastElementChild as Element);
    press("채점");
    expect(line(container)).toBe("맞음: 내 답 ①, 정답 ①");
  });

  test("폼이 보내지지 않는다: 기본 단추는 꺼져 있고 나머지는 `type=\"button\"`이다", async () => {
    const container = await open(1);
    const buttons = Array.from(container.querySelectorAll("button"), (button) => [button.type, button.disabled]);
    expect(buttons).toEqual([["submit", true], ["button", false]]);
    expect(fireEvent.submit(container.querySelector("form") as HTMLFormElement)).toBe(false);
  });

  test("자바스크립트가 붙기 전에 고른 보기와 펴 둔 정답이 그대로이고, 그 보기로 채점된다", async () => {
    setExamsDir(cases);
    const element = await page(1);
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(element);
    expect(within(container).getByRole<HTMLButtonElement>("button", { name: "채점" }).disabled).toBe(true);
    radio(container, 4).checked = true;
    details(container).open = true;
    const errors: unknown[] = [];
    const app = await act(async () => hydrateRoot(container, element, { onRecoverableError: (error) => errors.push(error) }));
    expect(errors).toEqual([]);
    expect(details(container).open).toBe(true);
    press("채점");
    expect(line(container)).toBe("틀림: 내 답 ④, 정답 ③");
    act(() => app.unmount());
    container.remove();
  });
});
