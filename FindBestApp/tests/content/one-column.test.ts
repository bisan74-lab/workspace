// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { ContentError, SessionFile } from "@/lib/content";
import { diffSessionFiles } from "@/lib/content/diff";
import { type MergeResult, mergeParts } from "@/lib/content/merge";
import { compareStructure, type StructureFile, validateStructureFile } from "@/lib/content/structure";
import { findStructure } from "@/scripts/content-files";
import { type Draft, footnote, questionIndex, readJson, ROOT, sampleDraft } from "./helpers";

// 1단 쪽의 구조 요약과 글상자 뒤의 글(S-7a-1 수용 기준 2·3·4).
// 커밋된 요약만 읽는다. 원본 PDF와 Python 도구는 쓰지 않는다. 교시 파일은 모두 지어낸 것이다.

const FILE = path.join(ROOT, "content", "structure", "jutaek", "2026.json");

function structureOf(data: unknown): StructureFile {
  const result = validateStructureFile(data);
  if (!result.ok) throw new Error(`구조 요약이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  return result.value;
}

const structure = structureOf(readJson(FILE));

function asSession(draft: Draft): SessionFile {
  const result = validateSessionFile(draft);
  if (!result.ok) throw new Error(`지어낸 파일이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** 한 쪽에서 문항의 것으로 남는 값. */
interface PageCounts {
  boxes?: number;
  underlines?: number;
  tables?: [rows: number, cols: number][];
}

interface Paper {
  name: string;
  period: number;
  pageCount: number;
  subjects: { name: string; from: number; to: number }[];
  /** 눈으로 센 값. 적지 않은 쪽은 모두 0이다. */
  counts: Record<number, PageCounts>;
}

const PAPERS: Paper[] = [
  {
    name: "1-1",
    period: 1,
    pageCount: 22,
    subjects: [
      { name: "가나", from: 1, to: 40 },
      { name: "다라", from: 41, to: 80 },
    ],
    counts: {
      2: { boxes: 2 },
      3: { boxes: 3, underlines: 2 },
      4: { boxes: 2, tables: [[5, 5]] },
      5: { underlines: 2, tables: [[2, 4]] },
      6: { boxes: 1 },
      7: { boxes: 1, underlines: 2, tables: [[3, 5]] },
      8: { boxes: 1, underlines: 2, tables: [[3, 5]] },
      9: { underlines: 2, tables: [[3, 4]] },
      10: { boxes: 2 },
      11: { boxes: 1 },
      12: { tables: [[5, 5], [2, 5]] },
      15: { boxes: 1 },
      16: { boxes: 1 },
      18: { boxes: 1 },
      19: { boxes: 1 },
      21: { boxes: 1 },
    },
  },
  {
    name: "1-2",
    period: 2,
    pageCount: 12,
    subjects: [{ name: "마바", from: 1, to: 40 }],
    counts: { 3: { boxes: 1 }, 5: { boxes: 1 }, 8: { boxes: 1 }, 12: { boxes: 1 } },
  },
];

const box = (): Draft => ({ type: "box", items: [{ type: "text", level: 0, text: "○ 지어낸 항목" }] });
const table = ([rows, cols]: [number, number]): Draft => ({
  type: "table",
  headerRows: 1,
  headerCols: 0,
  rows: Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ text: "칸" }))),
});

/** 그 값대로 지어낸 교시 파일. 쪽마다 문항이 있고, 그 쪽의 글상자·표·밑줄은 첫 문항에 다 들어 있다. */
function paperDraft({ period, pageCount, subjects, counts }: Paper): Draft {
  const total = subjects[subjects.length - 1].to;
  let before = 0;
  return {
    kind: "session",
    schemaVersion: 1,
    exam: { id: "jutaek", name: "주택관리사보", year: 2026, round: 29, publisher: "한국산업인력공단" },
    session: { stage: 1, period, form: "A" },
    source: {
      artlSeq: 1,
      download: structure.download,
      sha256: structure.sha256,
      pdf: structure.pdfs[period - 1].pdf,
      pageCount,
    },
    method: "image",
    complete: true,
    subjects,
    questions: Array.from({ length: total }, (_, i) => {
      const page = Math.floor((i * pageCount) / total) + 1;
      const { boxes = 0, underlines = 0, tables = [] } = page === before ? {} : (counts[page] ?? {});
      before = page;
      return {
        number: i + 1,
        page,
        verification: "none",
        stem: ["지어낸 지문", ...Array<string>(underlines).fill("<u>밑줄</u>")].join(" "),
        blocks: [...Array.from({ length: boxes }, box), ...tables.map(table)],
        choices: ["하나", "둘", "셋", "넷", "다섯"],
      };
    }),
  };
}

describe("커밋된 구조 요약(주택관리사보 2026년)", () => {
  test("받은 파일은 받은 원본 목록의 것이고, PDF 둘은 22쪽과 12쪽이며 sha256과 이름으로 찾아진다", () => {
    expect(readFileSync(path.join(ROOT, "content", "sources", "jutaek.json"), "utf8")).toContain(structure.sha256);
    expect(structure.pdfs.map((pdf) => pdf.pages.length)).toEqual([22, 12]);
    for (const pdf of structure.pdfs) {
      const found = findStructure(structure.sha256, pdf.pdf);
      expect(found.ok && found.file).toBe(FILE);
      expect(found.ok && found.pdf).toEqual(pdf);
    }
  });

  test("1단이라 34쪽 모두 단 구분선이 없고, 가르지 못한 묶음도 없다", () => {
    const pages = structure.pdfs.flatMap((pdf) => pdf.pages);
    expect(pages).toHaveLength(34);
    expect(pages.every((page) => page.columnRules === 0 && page.other === 0)).toBe(true);
  });

  test("사람이 준 값은 그 쪽에만 있고 센 값은 그대로다", () => {
    const given = structure.pdfs.map((pdf) =>
      pdf.pages.flatMap(({ page, boxes, outsideBoxes, underlines, outsideUnderlines, seenTables }) => [
        ...(outsideBoxes === undefined ? [] : [`${page}쪽 글상자 ${outsideBoxes}/${boxes}`]),
        ...(outsideUnderlines === undefined ? [] : [`${page}쪽 밑줄 ${outsideUnderlines}/${underlines}`]),
        ...(seenTables === undefined ? [] : [`${page}쪽 표 ${seenTables.map((t) => `${t.rows}x${t.cols}`).join()}`]),
      ]),
    );
    expect(given).toEqual([
      [
        "1쪽 글상자 2/2",
        "3쪽 밑줄 2/4",
        "5쪽 밑줄 2/4",
        "7쪽 밑줄 4/6",
        "8쪽 밑줄 2/4",
        "9쪽 밑줄 2/4",
        "9쪽 표 3x4",
        "12쪽 글상자 2/2",
        "12쪽 밑줄 14/14",
        "12쪽 표 5x5,2x5",
        "13쪽 글상자 1/1",
      ],
      ["1쪽 글상자 1/1"],
    ]);
  });
});

describe.each(PAPERS)("눈으로 센 값대로 지어낸 교시 파일($name)", (paper) => {
  const source = structure.pdfs[paper.period - 1];
  const compare = (change: (draft: Draft) => void = () => {}) => {
    const draft = paperDraft(paper);
    change(draft);
    return compareStructure(asSession(draft), source);
  };
  const pages = Array.from({ length: paper.pageCount }, (_, i) => i + 1);
  /** 그 쪽의 첫 문항. */
  const first = (draft: Draft, page: number): Draft => draft.questions.find((q: Draft) => q.page === page);

  test("모든 쪽을 견주어 어긋남이 0이다", () => {
    const { pages: compared, mismatches } = compare();
    expect(compared).toEqual(pages);
    expect(mismatches).toEqual([]);
  });

  test.each(pages)("%i쪽에 글상자·표·밑줄을 하나 더하거나 빼면 그 쪽의 그 종류만 걸린다", (page) => {
    const { boxes = 0, underlines = 0, tables = [] } = paper.counts[page] ?? {};
    const drop = (type: string) => (d: Draft) => {
      const { blocks } = first(d, page);
      blocks.splice(blocks.findIndex((block: Draft) => block.type === type), 1);
    };
    const changes: [string, boolean, (draft: Draft) => void][] = [
      ["글상자", true, (d) => first(d, page).blocks.push(box())],
      ["표", true, (d) => first(d, page).blocks.push(table([2, 2]))],
      ["밑줄", true, (d) => (first(d, page).choices[0] = "<u>하나</u>")],
      ["글상자", boxes > 0, drop("box")],
      ["표", tables.length > 0, drop("table")],
      ["밑줄", underlines > 0, (d) => (first(d, page).stem = first(d, page).stem.replace(" <u>밑줄</u>", ""))],
    ];
    for (const [kind, possible, change] of changes) {
      if (!possible) continue;
      expect(compare(change).mismatches.map((m) => [m.page, m.kind])).toEqual([[page, kind]]);
    }
  });
});

test("센 값 대신 사람이 본 값으로 견준 쪽마다 알림을 낸다", () => {
  const notices = PAPERS.flatMap((paper) =>
    compareStructure(asSession(paperDraft(paper)), structure.pdfs[paper.period - 1]).notices,
  );
  const about = (word: string) => notices.filter((notice) => notice.includes(word));
  expect(about("원본의 글상자").map((notice) => notice.split(" ")[0])).toEqual(["1쪽", "12쪽", "13쪽", "1쪽"]);
  expect(about("사람이 본 것")).toEqual([
    "9쪽 알림: 원본의 표는 선으로 센 것(2 × 4) 대신 사람이 본 것(3 × 4)과 견줬습니다",
    "12쪽 알림: 원본의 표는 선으로 센 것(없음) 대신 사람이 본 것(2 × 5, 5 × 5)과 견줬습니다",
  ]);
  expect(notices).toContain("12쪽 알림: 원본의 글상자 2개 가운데 문항 밖의 2개를 빼고 견줬습니다");
});

describe("그림의 선이 표로 세어졌고 실제로는 표가 없는 쪽(`seenTables: []`. S-7a-3)", () => {
  // 1-1의 4쪽은 표가 하나(5 × 5)다. 그것이 표가 아니라 그림의 선이었다고 본다.
  const [paper] = PAPERS;
  const compare = (change: (draft: Draft) => void) => {
    const summary = readJson(FILE) as Draft;
    summary.pdfs[0].pages[3].seenTables = [];
    const draft = paperDraft(paper);
    const first = draft.questions.find((q: Draft) => q.page === 4);
    first.blocks = first.blocks.filter((block: Draft) => block.type !== "table");
    change(first);
    return compareStructure(asSession(draft), structureOf(summary).pdfs[0]);
  };

  test("표가 없는 옮긴 파일과 어긋남이 없고, 사람이 본 것이 없음이라고 알린다", () => {
    const { mismatches, notices } = compare(() => {});
    expect(mismatches).toEqual([]);
    expect(notices).toContain(
      "4쪽 알림: 원본의 표는 선으로 센 것(5 × 5) 대신 사람이 본 것(없음)과 견줬습니다",
    );
  });

  test("표를 하나 적은 옮긴 파일과는 어긋난다", () => {
    const { mismatches } = compare((question) => question.blocks.push(table([5, 5])));
    expect(mismatches.map(({ line }) => line.split("(")[0])).toEqual(["4쪽 표: 원본 없음, 옮긴 파일 5 × 5"]);
  });
});

describe("요약의 형식 검사: outsideBoxes와 seenTables", () => {
  // 1-1의 2쪽은 글상자가 2개다.
  const at = "pdfs[0].pages[1]";
  const broken = (key: string, value: unknown, page = 2) => {
    const draft = readJson(FILE) as Draft;
    draft.pdfs[0].pages[page - 1][key] = value;
    const result = validateStructureFile(draft);
    return result.ok ? [] : result.errors.map((error) => error.path);
  };

  test("outsideBoxes는 1 이상 boxes 이하이고, 없어도 된다", () => {
    for (const value of [1, 2]) expect(broken("outsideBoxes", value), String(value)).toEqual([]);
    for (const value of [0, 3, -1, 1.5, "1", null]) {
      expect(broken("outsideBoxes", value), String(value)).toEqual([`${at}.outsideBoxes`]);
    }
  });

  test("seenTables는 { rows, cols } 배열이고, 선으로 센 표가 있는 쪽에서만 빌 수 있다", () => {
    expect(broken("seenTables", [{ rows: 3, cols: 4 }])).toEqual([]);
    // 2쪽에는 선으로 센 표가 없고 4쪽에는 있다.
    expect(broken("seenTables", [], 4)).toEqual([]);
    for (const value of [[], null, "3x4", {}]) expect(broken("seenTables", value)).toEqual([`${at}.seenTables`]);
    expect(broken("seenTables", [3])).toEqual([`${at}.seenTables[0]`]);
    expect(broken("seenTables", [{ rows: 3, cols: 4 }, { rows: 0, cols: 4 }])).toEqual([`${at}.seenTables[1].rows`]);
    expect(broken("seenTables", [{ rows: 3 }])).toEqual([`${at}.seenTables[0].cols`]);
    expect(broken("seenTables", [{ rows: 3, cols: 4, merged: false }])).toEqual([`${at}.seenTables[0].merged`]);
  });
});

describe("글상자 뒤의 글(수용 기준 4)", () => {
  const QUESTION = "위 자료로 셈한 값은 ₩1,000인가?";
  /** 표본에서 글상자가 있는 1쪽의 문항. 글상자 뒤에 글을 더해도 구조 요약과 어긋나지 않는다. */
  const boxed: number = sampleDraft().questions.find(
    (q: Draft) => q.page === 1 && q.blocks.length === 1 && q.blocks[0].type === "box",
  ).number;
  const draftWith = (change: (blocks: Draft[]) => void): Draft => {
    const draft = sampleDraft();
    delete draft.note;
    draft.questions = draft.questions.filter((q: Draft) => q.page === 1);
    change(draft.questions[questionIndex(draft, boxed)].blocks);
    return draft;
  };
  const errorsWith = (change: (blocks: Draft[]) => void): ContentError[] => {
    const result = validateSessionFile(draftWith(change));
    return result.ok ? [] : result.errors;
  };

  test("글상자 뒤와, 그 뒤에 이어진 글은 통과한다", () => {
    expect(errorsWith((blocks) => blocks.push(footnote(QUESTION)))).toEqual([]);
    expect(errorsWith((blocks) => blocks.push(footnote("(1) 가나"), footnote(QUESTION)))).toEqual([]);
  });

  test("맨 앞과 그림 뒤는 오류이고, 오류 글이 세 자리를 말한다", () => {
    const figure = { type: "figure", file: "1-1-1.png", sha256: "0".repeat(64), alt: "가마을." };
    const cases: [number, (blocks: Draft[]) => void][] = [
      [0, (blocks) => blocks.unshift(footnote(QUESTION))],
      [2, (blocks) => blocks.push(figure, footnote(QUESTION))],
    ];
    for (const [at, change] of cases) {
      const errors = errorsWith(change);
      expect(errors.map((error) => error.path)).toEqual([
        `questions[${questionIndex(sampleDraft(), boxed)}].blocks[${at}]`,
      ]);
      for (const place of ['"table"', '"box"', '"footnote"']) expect(errors[0].message).toContain(place);
    }
  });

  test("content:diff가 그 글의 한 글자 차이를 잡는다", () => {
    const withText = (text: string) => asSession(draftWith((blocks) => blocks.push(footnote(text))));
    const entries = (text: string) =>
      diffSessionFiles(withText(QUESTION), withText(text)).entries.map((e) => `${e.number}번 ${e.place} ${e.kind}`);
    expect(entries(QUESTION)).toEqual([]);
    expect(entries(QUESTION.replace("1,000", "1,008"))).toEqual([`${boxed}번 blocks[1].text 글자`]);
  });

  test("content:merge를 거쳐도 글과 차례가 그대로다", () => {
    const added = [footnote("(1) 가나"), footnote(QUESTION)];
    const make = () => draftWith((blocks) => blocks.push(...added));
    const result: MergeResult = mergeParts(
      [{ range: { first: 1, last: 1 }, part: make(), recheck: make() }],
      findStructure,
    );
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    const blocks = result.file.questions[questionIndex(result.file, boxed)].blocks;
    expect(blocks.map((block) => block.type)).toEqual(["box", "footnote", "footnote"]);
    expect(blocks.slice(1)).toEqual(added);
  });
});
