// @vitest-environment node
import path from "node:path";
import { describe, expect, test } from "vitest";
import { parseRichText, validateSessionFile } from "@/lib/content";
import type { Block, Question, SessionFile } from "@/lib/content";
import { countTranscribedPages } from "@/lib/content/structure";
import { type Draft, footnote, footnoteTable, readJson, sampleDraft, STRUCTURE_PATHS } from "./helpers";

// 구조 예 파일이 docs/facts.md "정식 형식에 걸리는 구조 (C-2a 분석)"의 "구조 예의 값"과 같은지 본다.
// 아래 기대값은 그 절에서 옮겨 적은 것이다.

function load(file: string): SessionFile {
  const result = validateSessionFile(readJson(file));
  if (!result.ok) throw new Error(`${file}: ${JSON.stringify(result.errors)}`);
  return result.value;
}

const [first, second, third] = STRUCTURE_PATHS.map(load);
const X = "(생략)";

function question(file: SessionFile, number: number): Question {
  const found = file.questions.find((candidate) => candidate.number === number);
  if (!found) throw new Error(`${number}번이 없다`);
  return found;
}

function table(...rows: string[][]) {
  return rows.map((row) => row.map((text) => ({ text })));
}

describe("구조 예 파일의 머리", () => {
  const COMMON = {
    kind: "session",
    schemaVersion: 1,
    exam: { id: "gongin", name: "공인중개사", year: 2026, round: 37, publisher: "한국산업인력공단" },
    method: "image",
    complete: false,
  };
  const source = (pdf: string, pageCount: number) => ({
    artlSeq: 5281124,
    download: "2026년 제37회 공인중개사 시험문제지.zip",
    sha256: "0d7239f615045e20481cb97af2671d1285cf9e99b5cbf7793fca17b8805da841",
    pdf,
    pageCount,
  });

  test.each([
    {
      name: "1차 1교시",
      file: first,
      session: { stage: 1, period: 1, form: null },
      source: source("2026년 제37회 공인중개사 1차 1교시 문제지.pdf", 12),
      subjects: [
        { name: "부동산학개론", from: 1, to: 40 },
        { name: "민법 및 민사특별법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
      ],
      numbers: [10, 19],
    },
    {
      name: "2차 1교시",
      file: second,
      session: { stage: 2, period: 1, form: null },
      source: source("2026년 제37회 공인중개사 2차 1교시 문제지.pdf", 12),
      subjects: [
        { name: "공인중개사의 업무 및 부동산 거래신고에 관한 법령 및 중개실무", from: 1, to: 40 },
        { name: "부동산공법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
      ],
      numbers: [55],
    },
    {
      name: "2차 2교시",
      file: third,
      session: { stage: 2, period: 2, form: null },
      source: source("2026년 제37회 공인중개사 2차 2교시 문제지.pdf", 6),
      subjects: [{ name: "부동산공시에 관한 법령 및 부동산 관련 세법", from: 1, to: 40 }],
      numbers: [38, 39],
    },
  ])("$name", ({ file, session, source: expectedSource, subjects, numbers }) => {
    const { questions, note, ...head } = file;
    expect(head).toEqual({ ...COMMON, session, source: expectedSource, subjects });
    expect(questions.map((candidate) => candidate.number)).toEqual(numbers);
    expect(note).toContain("구조만 본뜬 예");
    expect(note).toContain("글은 옮기지 않았다");
    for (const candidate of questions) {
      expect(candidate.verification).toBe("none");
      expect(candidate.choices).toEqual([X, X, X, X, X]);
    }
  });

  test("파일 이름에 structures가 들어 있다", () => {
    for (const file of STRUCTURE_PATHS) expect(path.basename(file)).toContain("structures");
  });
});

describe("구조 예 문항", () => {
  test("줄 가: 1차 1교시 10번(2쪽). 여러 단에 늘어놓은 항목 6개를 level 0인 글 항목으로 푼다", () => {
    const q = question(first, 10);
    expect(q.page).toBe(2);
    expect(q.stem).toBe(X);
    expect(q.blocks).toEqual<Block[]>([
      {
        type: "box",
        items: ["ㄱ.", "ㄴ.", "ㄷ.", "ㄹ.", "ㅁ.", "ㅂ."].map((mark) => ({
          type: "text",
          level: 0,
          text: `${mark} ${X}`,
        })),
      },
    ]);
  });

  test("줄 라: 1차 1교시 19번(3쪽). 지문 속 수식 3곳, 블록 없음", () => {
    const q = question(first, 19);
    expect(q.page).toBe(3);
    expect(q.stem).toBe("(생략) $Q_D=120-\\frac{5}{2}P$ (생략) $P$ (생략) $Q_D$ (생략)");
    expect(q.blocks).toEqual([]);

    const parsed = parseRichText(q.stem);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const tex = parsed.nodes.flatMap((node) => (node.type === "math" ? [node.tex] : []));
      expect(tex).toEqual(["Q_D=120-\\frac{5}{2}P", "P", "Q_D"]);
      expect(parsed.nodes.some((node) => node.type === "sub")).toBe(false);
    }
  });

  test("줄 마: 2차 1교시 55번(9쪽). 들여쓰기 3단, 글 가운데의 원문자", () => {
    const q = question(second, 55);
    expect(q.page).toBe(9);
    expect(q.stem).toBe(X);
    expect(q.blocks).toEqual<Block[]>([
      {
        type: "box",
        items: [
          { type: "text", level: 0, text: "(생략) \u2460 (생략)" },
          { type: "text", level: 1, text: "1. (생략)" },
          { type: "text", level: 2, text: "가. (생략)" },
          { type: "text", level: 2, text: "나. (생략)" },
        ],
      },
    ]);
  });

  test("줄 나: 2차 2교시 38번(6쪽). 글상자 첫 항목이 표(5행 × 3열, 빈 모서리 칸), 그 아래 글 항목", () => {
    const q = question(third, 38);
    expect(q.page).toBe(6);
    expect(q.stem).toBe(X);
    expect(q.blocks).toEqual<Block[]>([
      {
        type: "box",
        items: [
          {
            type: "table",
            level: 0,
            headerRows: 1,
            headerCols: 1,
            rows: table(
              ["", "양도당시", "취득당시"],
              ["실지거래가액", X, "-"],
              ["매매사례가액", "-", "-"],
              ["감정가액", "-", "-"],
              ["기준시가", X, X],
            ),
          },
          { type: "text", level: 0, text: "○ (생략)" },
        ],
      },
    ]);
  });

  test("줄 다: 2차 2교시 39번(6쪽). 표(4행 × 4열, 모서리 칸에 이름표, 칸 안 위첨자), 그 아래 글 항목", () => {
    const q = question(third, 39);
    expect(q.page).toBe(6);
    expect(q.stem).toBe(X);
    expect(q.blocks).toEqual<Block[]>([
      {
        type: "box",
        items: [
          {
            type: "table",
            level: 0,
            headerRows: 1,
            headerCols: 1,
            rows: table(
              ["구분", "기준시가", "보증금", "월세"],
              ["A주택(59m<sup>2</sup>)", X, X, "-"],
              [X, X, X, X],
              [X, X, X, X],
            ),
          },
          { type: "text", level: 0, text: "○ (생략)" },
        ],
      },
    ]);
  });
});

describe("문항 blocks의 글 블록", () => {
  // facts.md의 그 절에 `글 블록 필요`로 갈린 줄이 없다. 그래서 글 블록 종류를 더하지 않았다.
  test('S의 1번 blocks 끝에 { type: "text", text: "가" }를 더하면 오류다', () => {
    const draft = sampleDraft();
    draft.questions[0].blocks.push({ type: "text", text: "가" });
    const result = validateSessionFile(draft);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.path)).toEqual(["questions[0].blocks[1].type"]);
      expect(result.errors[0].message).toContain("1번");
    }
  });
});

test("각주는 글상자로도 표로도 세지 않고, 각주의 밑줄은 센다(C-2g 수용 기준 4)", () => {
  const countWith = (...blocks: Draft[]) => {
    const draft = sampleDraft();
    draft.questions[4].blocks = blocks;
    const result = validateSessionFile(draft);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const page = countTranscribedPages(result.value).get(draft.questions[4].page);
    if (page === undefined) throw new Error("그 쪽이 없다");
    return page;
  };
  const plain = countWith(footnoteTable());
  expect(plain.tables).toContain("3 × 3");
  expect(countWith(footnoteTable(), footnote())).toEqual(plain);
  expect(countWith(footnoteTable(), footnote("1) 값은 <u>해마다</u> 정한다"))).toEqual({
    ...plain,
    underlines: plain.underlines + 1,
  });
});
