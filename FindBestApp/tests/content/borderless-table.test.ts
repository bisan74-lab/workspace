// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { SessionFile } from "@/lib/content";
import { diffSessionFiles } from "@/lib/content/diff";
import { mergeParts } from "@/lib/content/merge";
import { compareStructure, countTranscribedPages, type StructurePdf } from "@/lib/content/structure";
import { findStructure } from "@/scripts/content-files";
import { type Draft, footnote, footnoteTable, readJson, ROOT, runScript, sampleDraft } from "./helpers";

// 문항 밖 밑줄(구조 요약의 `outsideUnderlines`)과 테두리 없는 표(`border: false`)(C-2k 수용 기준 3·4).
// 문항은 모두 지어낸 것이다. 견주는 구조 요약은 커밋된 2014년 것이다(쪽별 개수뿐이다).

const structure = readJson(path.join(ROOT, "content", "structure", "gongin", "2014.json")) as {
  download: string;
  sha256: string;
};

const FIRST = { stage: 1, pdf: "2014년 제25회 공인중개사 1차 A형.pdf", pageCount: 12, inside: 2 };
const SECOND = { stage: 2, pdf: "2014년 제25회 공인중개사 2차 A형.pdf", pageCount: 16, inside: 3 };

/** 지어낸 테두리 없는 표. 칸의 밑줄은 둘이다. 부를 때마다 새 객체다. */
function plainTable(): Draft {
  return {
    type: "table",
    border: false,
    headerRows: 1,
    headerCols: 1,
    rows: [
      [{ text: "" }, { text: "<u>과일</u>" }, { text: "<u>빛깔</u>" }],
      [{ text: "ㄱ." }, { text: "사과" }, { text: "빨강" }],
      [{ text: "ㄴ." }, { text: "참외" }, { text: "노랑" }],
    ],
  };
}

function made(number: number, change: Draft = {}): Draft {
  return {
    number,
    page: 1,
    verification: "none",
    stem: "지어낸 지문이다. 옳은 것은?",
    blocks: [],
    choices: ["하나", "둘", "셋", "넷", "다섯"],
    ...change,
  };
}

/** 1쪽에 글상자 하나와 밑줄 `underlines`개를 둔 지어낸 교시 파일. 밑줄은 문항마다 하나다. */
function firstPage(paper: typeof FIRST, underlines: number): Draft {
  const questions = Array.from({ length: underlines }, (_, i) =>
    made(i + 1, { stem: "지어낸 지문이다. <u>틀린</u> 것은?" }),
  );
  questions.push(made(underlines + 1, { blocks: [{ type: "box", items: [{ type: "text", level: 0, text: "가나" }] }] }));
  return {
    kind: "session",
    schemaVersion: 1,
    exam: { id: "gongin", name: "공인중개사", year: 2014, round: 25, publisher: "한국산업인력공단" },
    session: { stage: paper.stage, period: 1, form: "A" },
    source: {
      artlSeq: 5112604,
      download: structure.download,
      sha256: structure.sha256,
      pdf: paper.pdf,
      pageCount: paper.pageCount,
    },
    method: "image",
    complete: false,
    subjects: [{ name: "지어낸 과목", from: 1, to: 40 }],
    questions,
  };
}

function asSession(draft: Draft): SessionFile {
  const result = validateSessionFile(draft);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

/** 표본의 5번(1쪽) `blocks`를 바꾼 사본. */
function sampleWith(...blocks: Draft[]): Draft {
  const draft = sampleDraft();
  draft.questions[4].blocks = blocks;
  return draft;
}

const withoutBorder = () => {
  const table = plainTable();
  delete table.border;
  return table;
};

let dir = "";
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "content-borderless-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("문항 밖 밑줄을 뺀 견주기: content:structure를 실제로 돌린다(수용 기준 3)", () => {
  const run = (name: string, draft: Draft) => {
    const file = path.join(dir, name);
    writeFileSync(file, JSON.stringify(draft));
    const result = runScript("content:structure", [file, "--pages", "1"]);
    return { status: result.status, lines: result.stdout.trimEnd().split("\n").map((line) => line.slice(file.length + 2)) };
  };

  test.each([FIRST, SECOND])("$stage 차 1쪽: 밑줄 $inside 개면 어긋난 곳 0이고, 뺀 것을 알린다", (paper) => {
    const { status, lines } = run(`${paper.stage}-ok.json`, firstPage(paper, paper.inside));
    expect(lines.at(-1)).toBe("견준 쪽 1쪽, 어긋난 곳 0");
    expect(status).toBe(0);
    const outside = paper === FIRST ? 1 : 3;
    expect(lines).toContain(
      `1쪽 알림: 원본의 밑줄 ${paper.inside + outside}개 가운데 문항 밖의 ${outside}개를 빼고 견줬습니다`,
    );
  });

  test.each([
    [FIRST, 1],
    [FIRST, -1],
    [SECOND, 1],
    [SECOND, -1],
  ])("%o: 밑줄이 %i개 다르면 걸린다", (paper, by) => {
    const { status, lines } = run(`${paper.stage}-${by}.json`, firstPage(paper, paper.inside + by));
    expect(status).toBe(1);
    expect(lines.filter((line) => line.startsWith("1쪽 밑줄:"))).toEqual([
      expect.stringContaining(`원본 ${paper.inside}, 옮긴 파일 ${paper.inside + by}(`),
    ]);
    expect(lines.at(-1)).toBe("견준 쪽 1쪽, 어긋난 곳 1");
  });
});

describe("테두리 없는 표(수용 기준 4)", () => {
  const errorsWith = (...blocks: Draft[]) => {
    const result = validateSessionFile(sampleWith(...blocks));
    return result.ok ? [] : result.errors;
  };

  test("false는 통과하고, 뒤에 각주도 올 수 있다", () => {
    expect(errorsWith(plainTable())).toEqual([]);
    expect(errorsWith(plainTable(), footnote())).toEqual([]);
  });

  test.each([true, null, 0, "false"])("border가 %j이면 그 자리에서 걸린다", (border) => {
    const errors = errorsWith({ ...plainTable(), border });
    expect(errors.map((error) => error.path)).toEqual(["questions[4].blocks[0].border"]);
    expect(errors[0].message).toContain("테두리 없는 표에만 false로 적습니다");
  });

  test("글상자 안의 표, 글상자, 각주에는 없는 키다", () => {
    const inBox = errorsWith({ type: "box", items: [{ ...plainTable(), level: 0 }] });
    expect(inBox).toEqual([{ path: "questions[4].blocks[0].items[0].border", message: "5번: 모르는 키입니다" }]);
    const box = { type: "box", border: false, items: [{ type: "text", level: 0, text: "가" }] };
    expect(errorsWith(box).map((error) => error.path)).toEqual(["questions[4].blocks[0].border"]);
    expect(errorsWith(plainTable(), { ...footnote(), border: false }).map((error) => error.path)).toEqual([
      "questions[4].blocks[1].border",
    ]);
  });

  test("표 수에서 빠지고 칸의 밑줄은 든다. 테두리 있는 표는 그대로 센다", () => {
    const countWith = (...blocks: Draft[]) => countTranscribedPages(asSession(sampleWith(...blocks))).get(1);
    const none = countWith();
    if (none === undefined) throw new Error("1쪽이 없다");
    const underlines = none.underlines + 2;
    expect(countWith(plainTable())).toEqual({ ...none, underlines });
    expect(countWith(withoutBorder())).toEqual({ ...none, tables: ["3 × 3"], underlines });
    expect(countWith(plainTable(), footnoteTable())?.tables).toEqual(["3 × 3"]);
  });

  test("요약에 표가 없는 쪽에서 border: false이면 맞고, 키를 빠뜨리면 표가 어긋난다", () => {
    const found = findStructure(structure.sha256, FIRST.pdf);
    if (!found.ok) throw new Error(found.reason);
    const pdf: StructurePdf = found.pdf;
    const kinds = (table: Draft) => {
      const draft = firstPage(FIRST, 0);
      draft.questions.push(made(2, { blocks: [table] }));
      return compareStructure(asSession(draft), pdf).mismatches.map((mismatch) => mismatch.kind);
    };
    expect(kinds(plainTable())).toEqual([]);
    expect(kinds(withoutBorder())).toEqual(["표"]);
  });

  test("한쪽에만 있으면 content:diff가 구조 불일치 한 건을 낸다", () => {
    const a = asSession(sampleWith(plainTable()));
    const b = asSession(sampleWith(withoutBorder()));
    expect(diffSessionFiles(a, a).entries).toEqual([]);
    const { entries } = diffSessionFiles(a, b);
    expect(entries).toEqual([
      { number: 5, place: "blocks[0].border", kind: "구조", a: "테두리 없음", b: "테두리 있음", position: null },
    ]);
    expect(diffSessionFiles(b, a).counts).toEqual({ 글자: 0, 띄어쓰기: 0, 구조: 1 });
  });

  test("content:merge가 키를 잃지 않고, 키의 차례는 적힌 차례와 상관없다", () => {
    const part = (table: Draft) => {
      const draft = firstPage(FIRST, 0);
      draft.questions.push(made(2, { blocks: [table] }));
      return draft;
    };
    const merge = (table: Draft) => {
      const result = mergeParts(
        [{ range: { first: 1, last: 1 }, part: part(table), recheck: part(plainTable()) }],
        findStructure,
      );
      if (!result.ok) throw new Error(JSON.stringify(result.problems));
      return result;
    };
    const { file, text } = merge(plainTable());
    expect(file.questions[1].blocks).toEqual([plainTable()]);
    expect(Object.keys(file.questions[1].blocks[0])).toEqual(["type", "border", "headerRows", "headerCols", "rows"]);
    expect(merge(Object.fromEntries(Object.entries(plainTable()).reverse())).text).toBe(text);
  });

  test("테두리 있는 표를 합치면 border 키가 생기지 않는다", () => {
    const draft = firstPage(FIRST, 0);
    draft.questions.push(made(2, { blocks: [withoutBorder()] }));
    const bundle = { range: { first: 1, last: 1 }, part: draft, recheck: draft };
    // 표가 하나 있는 요약을 지어내 준다.
    const result = mergeParts([bundle], (sha256, name) => {
      const found = findStructure(sha256, name);
      if (!found.ok) return found;
      const pages = found.pdf.pages.map((page) =>
        page.page === 1 ? { ...page, tables: [{ rows: 3, cols: 3, merged: false }] } : page,
      );
      return { ok: true, pdf: { ...found.pdf, pages } };
    });
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(Object.keys(result.file.questions[1].blocks[0])).toEqual(["type", "headerRows", "headerCols", "rows"]);
  });
});

describe("문서", () => {
  const read = (name: string) => readFileSync(path.join(ROOT, "docs", name), "utf8");

  test("content-format.md의 예는 검증기를 통과하고, 적힌 오류 줄은 검증기가 내는 줄이다", () => {
    const doc = read("content-format.md");
    const text = doc.slice(doc.indexOf("\n- **테두리 없는 표**"), doc.indexOf("\n- **글 문법**"));
    const example: Draft = JSON.parse(/```json\n([\s\S]*?)```/.exec(text)?.[1] ?? "null");
    expect(example.border).toBe(false);
    asSession(sampleWith(example));
    const result = validateSessionFile(sampleWith({ ...example, border: true }));
    const lines = result.ok ? [] : result.errors.map((error) => `\`${error.path}: ${error.message}\``);
    expect(lines).toHaveLength(1);
    expect(text).toContain(lines[0]);
  });

  test("transcription.md: 잣대와 2014년 요약을 만드는 명령이 있고, 명령의 인자가 커밋된 요약의 값과 같다", () => {
    const doc = read("transcription.md");
    expect(doc).toContain("\n### 테두리 없는 표\n");
    const command = doc.split("\n").find((line) => line.includes("cmp - content/structure/gongin/2014.json")) ?? "";
    const given = Array.from(command.matchAll(/--outside-underlines "([^"]+)" (\d+) (\d+)/g), (match) => [
      match[1],
      Number(match[2]),
      Number(match[3]),
    ]);
    const { pdfs } = structure as unknown as { pdfs: StructurePdf[] };
    const committed = pdfs.flatMap(({ pdf, pages }) =>
      pages.flatMap((page) => (page.outsideUnderlines === undefined ? [] : [[pdf, page.page, page.outsideUnderlines]])),
    );
    expect(given).toEqual([
      [FIRST.pdf, 1, 1],
      [SECOND.pdf, 1, 3],
    ]);
    expect(committed).toEqual(given);
  });
});
