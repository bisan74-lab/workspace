import path from "node:path";
import { render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, describe, expect, test } from "vitest";
import { QuestionView } from "@/app/_components/question/question-view";
import { questionSource } from "@/lib/attribution";
import type { Question } from "@/lib/content";
import { checkExamsDir } from "@/scripts/content-files";
import { examDefinitionDraft } from "./content/helpers";
import {
  editJson,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeOneRound,
  makeTempRoot,
  removeDir,
  RENDER_CASES,
} from "./exams/helpers";
import { expectSameText, sourceText } from "./question-helpers";

// 문항 조각(W-2a 수용 기준 5·6·7·12). 실제 자료에 없거나 드문 꼴은 지어낸 예로 본다.

const root = makeTempRoot("question-view");
afterAll(() => removeDir(root));

const { attribution } = examDefinitionDraft();
const ROUND = { examName: "공인중개사", publisher: "한국산업인력공단", year: 2026, round: 37, attribution };
const SESSION = { stage: 1, period: 1 };

const view = (question: Question) => <QuestionView round={ROUND} session={SESSION} question={question} />;

function show(question: Question): HTMLElement {
  return render(view(question)).container.firstElementChild as HTMLElement;
}

/** 지어낸 문항 하나. */
function made(change: { stem?: string; choices?: string[]; blocks?: Question["blocks"] }): Question {
  return {
    number: 7,
    page: 1,
    verification: "independent",
    stem: "지어낸 지문",
    blocks: [],
    choices: ["하나", "둘", "셋", "넷", "다섯"],
    ...change,
  };
}

const byNumber = (number: number) => {
  const found = RENDER_CASES.find((question) => question.number === number);
  if (found === undefined) throw new Error(`지어낸 예 ${number}번이 없다`);
  return found;
};

describe("지어낸 예(render-cases.json)", () => {
  test("교시 파일에 넣으면 형식 검사를 통과한다", () => {
    const dir = makeOneRound(path.join(root, "cases"));
    editJson(dir, `${EXAM_ID}/2026/1-1.json`, (draft) => {
      RENDER_CASES.forEach((question, i) => {
        draft.questions[i] = question;
      });
    });
    expect(checkExamsDir(dir, dir).problems).toEqual([]);
  });

  test.each(RENDER_CASES)("$number 번: 글이 한 글자도 다르지 않다", (question) => {
    expect(expectSameText(show(question), question)).toBeGreaterThanOrEqual(6);
  });

  test("합친 칸: colSpan·rowSpan이 그대로 나오고, 머리 칸은 합친 칸을 헤아려 정한다", () => {
    const table = show(byNumber(2)).querySelector("table") as HTMLTableElement;
    const cells = Array.from(table.rows, (row) =>
      Array.from(row.cells, (cell) => [cell.textContent, cell.colSpan, cell.rowSpan, cell.getAttribute("scope")]),
    );
    expect(cells).toEqual([
      [
        ["이름", 1, 2, "col"],
        ["봄", 2, 1, "col"],
        ["가을", 2, 1, "col"],
      ],
      ["낮", "밤", "낮", "밤"].map((text) => [text, 1, 1, "col"]),
      [
        ["가람", 1, 1, "row"],
        ["1", 1, 1, null],
        ["2", 1, 2, null],
        ["3", 1, 1, null],
        ["4", 1, 1, null],
      ],
      [
        ["나루", 1, 1, "row"],
        ["5", 1, 1, null],
        ["6", 2, 1, null],
      ],
    ]);
  });

  test("위에서 내려온 합친 칸이 왼쪽 열을 차지하면 다음 행의 첫 칸은 이름표가 아니다", () => {
    const rows = [[{ text: "가", rowSpan: 2 }, { text: "1" }], [{ text: "2" }]];
    const article = show(made({ blocks: [{ type: "table", headerRows: 0, headerCols: 1, rows }] }));
    expect(Array.from(article.querySelectorAll("th, td"), (cell) => `${cell.tagName}${cell.textContent}`)).toEqual([
      "TH가",
      "TD1",
      "TD2",
    ]);
  });

  test("이름표 열을 넘어 걸친 칸은 이름표가 아니고, 머리 행이나 이름표 열 안에서 합친 칸은 이름표다(C-2n)", () => {
    const rows = [
      [{ text: "제목", colSpan: 4 }],
      [{ text: "가", colSpan: 2 }, { text: "1" }, { text: "2" }],
      [{ text: "나" }, { text: "다" }, { text: "3" }, { text: "4" }],
      [{ text: "라" }, { text: "이어진 값", colSpan: 3 }],
      [{ text: "모두에 걸친 글", colSpan: 4 }],
    ];
    const article = show(made({ blocks: [{ type: "table", headerRows: 1, headerCols: 2, rows }] }));
    const cells = Array.from(article.querySelectorAll("th, td"), (cell) => [
      cell.textContent,
      cell.tagName === "TH" ? cell.getAttribute("scope") : "td",
    ]);
    expect(cells).toEqual([
      ["제목", "col"],
      ["가", "row"],
      ["1", "td"],
      ["2", "td"],
      ["나", "row"],
      ["다", "row"],
      ["3", "td"],
      ["4", "td"],
      ["라", "row"],
      ["이어진 값", "td"],
      ["모두에 걸친 글", "td"],
    ]);
  });

  test("머리 행 0·머리 열 0인 표에는 머리 칸이 없고, 8열 표는 열이 여덟이다", () => {
    const [plain, wide] = Array.from(show(byNumber(4)).querySelectorAll("table"));
    expect(plain.querySelectorAll("th")).toHaveLength(0);
    expect(plain.querySelectorAll("td")).toHaveLength(4);
    expect(wide.rows[0].cells).toHaveLength(8);
  });

  test("글상자 안의 표는 딸린 단계만큼 들여쓰고 원문 순서를 지킨다", () => {
    const items = Array.from(show(byNumber(3)).querySelectorAll<HTMLElement>("[data-level]"));
    expect(items.map((item) => [item.dataset.level, item.querySelector("table") !== null])).toEqual([
      ["0", false],
      ["1", false],
      ["2", false],
      ["3", true],
      ["2", false],
      ["2", true],
    ]);
    expect(items[3].style.paddingLeft).toBe("3.75em");
  });

  test("표 아래의 각주는 표 밖, 표 뒤, 보기 앞에 글상자 없이 나오고 칸의 번호는 위첨자다(C-2g)", () => {
    const article = show(byNumber(8));
    const notes = Array.from(article.querySelectorAll('[data-part="footnote"]'));
    expect(notes).toHaveLength(1);
    const [note] = notes;
    expect(note.closest('table, [data-part="box"]')).toBeNull();
    const children = Array.from(article.children);
    const at = children.indexOf(note);
    expect(children[at - 1].querySelector("table")).not.toBeNull();
    expect(children[at + 1].tagName).toBe("OL");
    expect(note.querySelector("u")?.textContent).toBe("해마다");
    expect(article.querySelector('th[scope="col"] sup')?.textContent).toBe("1)");
  });

  test("글상자 뒤의 글: 지문 → 글상자 → 글 → 보기 순이고 글상자 밖에 나온다(S-7a-1)", () => {
    const question = made({
      blocks: [
        { type: "box", items: [{ type: "text", level: 0, text: "○ 지어낸 항목 ₩1,000" }] },
        { type: "footnote", text: "위 자료로 셈한 값은?" },
      ],
    });
    const article = show(question);
    expect(expectSameText(article, question)).toBe(8);
    const parts = Array.from(article.children);
    const at = (selector: string) => parts.findIndex((child) => child.matches(selector));
    const order = ['[data-part="stem"]', '[data-part="box"]', '[data-part="footnote"]', "ol"].map(at);
    expect(order[0]).toBeGreaterThan(-1);
    expect(order).toEqual([0, 1, 2, 3].map((step) => order[0] + step));
  });

  test("테두리 없는 표: 칸의 선과 바탕색이 없고, 표와 머리 칸의 짜임과 밀리는 칸은 같다(C-2k)", () => {
    const table = {
      type: "table" as const,
      headerRows: 1,
      headerCols: 1,
      rows: [
        [{ text: "" }, { text: "<u>과일</u>" }, { text: "<u>빛깔</u>" }],
        [{ text: "ㄱ." }, { text: "사과" }, { text: "빨강" }],
      ],
    };
    const plain = made({ blocks: [{ ...table, border: false }] });
    const lined = made({ blocks: [table] });
    const cellsOf = (question: Question) => Array.from(show(question).querySelectorAll("th, td"));
    const shape = (cell: Element) => [cell.tagName, cell.getAttribute("scope"), cell.innerHTML];

    expect(expectSameText(show(plain), plain)).toBeGreaterThanOrEqual(6);
    expect(cellsOf(plain).map(shape)).toEqual(cellsOf(lined).map(shape));
    expect(cellsOf(plain).map((cell) => cell.tagName)).toEqual(["TH", "TH", "TH", "TH", "TD", "TD"]);
    for (const cell of cellsOf(plain)) expect(cell.className).not.toMatch(/border|bg-/);
    expect(show(plain).querySelector("table")?.closest(".overflow-x-auto")?.getAttribute("aria-label")).toBe("7번 표");

    // 테두리 있는 표의 모습은 그대로다.
    const td = "border border-neutral-500 px-2 py-1.5 text-center";
    const th = `${td} bg-neutral-100 font-semibold dark:bg-neutral-900`;
    expect(cellsOf(lined).map((cell) => cell.className)).toEqual([th, th, th, th, td, td]);
  });

  test.each([6, 7])("%i번: 보기의 열 머리글과 모든 칸이 열이 맞는 표로 나온다", (number) => {
    const question = byNumber(number);
    if (question.choiceHeaders === undefined) throw new Error("열 머리글이 있는 예여야 한다");
    const table = within(show(question)).getByRole("group", { name: `${number}번 보기` }).querySelector("table");
    const rows = Array.from(table?.rows ?? []);
    expect(rows).toHaveLength(6);
    for (const row of rows) expect(row.cells).toHaveLength(question.choiceHeaders.length + 1);
    const headers = Array.from(rows[0].cells).slice(1);
    expect(headers.map((cell) => [cell.tagName, cell.scope, cell.textContent])).toEqual(
      question.choiceHeaders.map((text) => ["TH", "col", text.replaceAll(/<\/?u>/g, "")]),
    );
    expect(headers.some((cell) => cell.querySelector("u") !== null)).toBe(true);
  });

  test("밀리는 칸(표, 긴 수식)은 모두 초점이 가고 이름이 있다", () => {
    for (const question of RENDER_CASES) {
      const article = show(question);
      const areas = Array.from(article.querySelectorAll(".overflow-x-auto"));
      for (const area of areas) {
        expect(area.getAttribute("tabindex")).toBe("0");
        expect(area.getAttribute("role")).toBe("group");
        expect(area.getAttribute("aria-label")).toMatch(new RegExp(`^${question.number}번 (표|수식|보기)$`));
      }
      for (const table of Array.from(article.querySelectorAll("table"))) {
        expect(table.closest(".overflow-x-auto")).not.toBeNull();
      }
    }
    // 5번: 지문, 글상자, 보기의 긴 수식 셋과 표 하나. 표 안의 긴 수식은 표가 밀리므로 따로 두지 않는다.
    const names = Array.from(show(byNumber(5)).querySelectorAll("[aria-label]"), (area) => area.getAttribute("aria-label"));
    expect(names).toEqual(["5번 수식", "5번 수식", "5번 표", "5번 수식"]);
  });
});

describe("글", () => {
  test("`a < b & c`와 태그가 아닌 꺾쇠가 글자 그대로 보인다", () => {
    const article = show(made({ stem: "a < b & c, &lt;b&gt; <3" }));
    expect(article.querySelector('[data-part="stem"]')?.textContent).toBe("a < b & c, &lt;b&gt; <3");
    expect(renderToString(view(made({ stem: "a < b & c" })))).toContain("a &lt; b &amp; c");
  });

  test("밑줄과 첨자는 요소로 나온다", () => {
    const article = show(made({ stem: "<u>밑줄 ( ㄱ )</u> m<sup>2</sup> H<sub>2</sub>O" }));
    expect(article.querySelector("u")?.textContent).toBe("밑줄 ( ㄱ )");
    expect(article.querySelector("u .whitespace-nowrap")?.textContent).toBe("( ㄱ )");
    expect(article.querySelector("sup")?.textContent).toBe("2");
    expect(article.querySelector("sub")?.textContent).toBe("2");
  });

  test("빈 괄호는 앞뒤에 붙은 글자와 같은 줄에 두고, 이어진 괄호는 저마다 묶는다", () => {
    const article = show(made({ stem: "제( ㄱ )조와 ( ㄴ )( )에 (단, 보통 괄호)" }));
    const held = Array.from(article.querySelectorAll(".whitespace-nowrap"), (span) => span.textContent);
    expect(held).toEqual(["제( ㄱ )조", "( ㄴ )", "( )에"]);
  });

  test("글자 $: `\\$`가 `$`로 나오고, 견주는 도구가 `\\$` 사이의 글을 수식으로 지우지 않는다(S-7a-4)", () => {
    expect(sourceText("사과는 \\$70이고 <u>배</u>는 \\$90, $x$는 \\$7")).toBe("사과는 $70이고 배는 $90, □는 $7");
    const question = made({ stem: "사과는 \\$70이고 배는 \\$90, $x$는 \\$7" });
    const article = show(question);
    expect(expectSameText(article, question)).toBe(6);
    expect(article.querySelector('[data-part="stem"]')?.textContent).toBe("사과는 $70이고 배는 $90, x는 $7");
  });

  test("짧은 수식은 앞뒤에 붙은 글자와 같은 줄에 둔다", () => {
    const article = show(made({ stem: "값은 (단, $P$는 값이고 $x$,$y$ 는 둘)" }));
    const held = Array.from(article.querySelectorAll(".whitespace-nowrap"), (span) => span.textContent);
    expect(held).toEqual(["P는", "x,", "y"]);
    expect(article.querySelector('[data-part="stem"]')?.textContent).toBe("값은 (단, P는 값이고 x,y 는 둘)");
  });
});

describe("그리지 못하는 글은 문항의 자리를 붙여 던진다", () => {
  const place = "2026년 제37회 공인중개사 1차 1교시 7번: ";

  test.each([
    ["지문", made({ stem: "값은 $a\\timesb$이다" })],
    ["보기", made({ choices: ["하나", "둘", "셋", "넷", "$a\\timesb$"] })],
    [
      "글상자",
      made({ blocks: [{ type: "box", items: [{ type: "text", level: 0, text: "ㄱ. $a\\timesb$" }] }] }),
    ],
    [
      "각주",
      made({
        blocks: [
          { type: "table", headerRows: 0, headerCols: 0, rows: [[{ text: "가" }]] },
          { type: "footnote", text: "1) $a\\timesb$" },
        ],
      }),
    ],
    ["칸", made({ blocks: [{ type: "table", headerRows: 0, headerCols: 0, rows: [[{ text: "$a\\timesb$" }]] }] })],
  ])("%s의 모르는 수식 명령", (_, question) => {
    expect(() => renderToString(view(question))).toThrow(`${place}수식 a\\timesb 의 2번째 글자: 모르는 명령 \\timesb`);
  });

  test("글 문법에 어긋난 글", () => {
    expect(() => renderToString(view(made({ stem: "<b>굵게</b>" })))).toThrow(`${place}글을 그리지 못했습니다. `);
  });
});

test("문항의 출처 한 줄은 lib/attribution.ts에서 오고 값은 받은 것이다", () => {
  const line = questionSource({ ...ROUND, year: 2025, round: 36 }, { stage: 2, period: 1 }, 12);
  expect(line).toBe("출처: 2025년 제36회 공인중개사 2차 1교시 12번, 한국산업인력공단");
  expect(line).not.toMatch(FORBIDDEN_EXPRESSIONS);
  expect(show(made({})).lastElementChild?.textContent).toBe(questionSource(ROUND, SESSION, 7));
});
