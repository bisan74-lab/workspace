// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { SessionFile } from "@/lib/content";
import {
  compareStructure,
  countTranscribedPages,
  formatNumberList,
  type StructureFile,
  type StructurePdf,
  validateStructureFile,
} from "@/lib/content/structure";
import { findStructure } from "@/scripts/content-files";
import {
  type Draft,
  questionIndex,
  readJson,
  ROOT,
  sampleDraft,
  STRUCTURE_MUTATIONS,
  STRUCTURE_PATH,
  STRUCTURE_PATHS,
} from "./helpers";

// 구조 요약(content/structure/gongin/2026.json)과, 그것을 옮긴 교시 파일과 견주는 일(C-4a 수용 기준 6·8·9).
// 구조 요약은 커밋된 파일만 읽는다. 원본 PDF와 Python 도구는 여기서 쓰지 않는다.

function committedStructure(): StructureFile {
  const result = validateStructureFile(readJson(STRUCTURE_PATH));
  if (!result.ok) throw new Error(`구조 요약이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  return result.value;
}

const structure = committedStructure();
const [first11, second21, second22] = structure.pdfs;

/** 사본을 검증기에 통과시켜 SessionFile로 좁힌다. 통과하지 못하면 던진다(어긋난 사본도 형식에는 맞아야 한다). */
function asSession(draft: Draft): SessionFile {
  const result = validateSessionFile(draft);
  if (!result.ok) throw new Error(`사본이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  return result.value;
}

function sum(pdf: StructurePdf, pick: (page: StructurePdf["pages"][number]) => number): number {
  return pdf.pages.reduce((total, page) => total + pick(page), 0);
}

function sizes(pdf: StructurePdf, page: number): string[] {
  return pdf.pages[page - 1].tables.map((table) => `${table.rows} × ${table.cols} ${table.merged}`);
}

describe("커밋된 구조 요약(2026년 제37회)", () => {
  test("꼴이 맞고 받은 파일의 SHA-256이 표본의 source.sha256과 같다", () => {
    const sample = sampleDraft();
    expect(structure.kind).toBe("structure");
    expect(structure.download).toBe(sample.source.download);
    expect(structure.sha256).toBe(sample.source.sha256);
    expect(Object.keys(structure)).toEqual(["kind", "download", "sha256", "pdfs"]);
    expect(Object.keys(first11.pages[0])).toEqual([
      "page",
      "boxes",
      "underlines",
      "tables",
      "subjectBoxes",
      "columnRules",
      "other",
    ]);
  });

  test("PDF는 1차 1교시·2차 1교시·2차 2교시 순이고 쪽수는 12·12·6이다", () => {
    expect(structure.pdfs.map((pdf) => pdf.pdf)).toEqual([
      "2026년 제37회 공인중개사 1차 1교시 문제지.pdf",
      "2026년 제37회 공인중개사 2차 1교시 문제지.pdf",
      "2026년 제37회 공인중개사 2차 2교시 문제지.pdf",
    ]);
    expect(structure.pdfs.map((pdf) => pdf.pages.length)).toEqual([12, 12, 6]);
    expect(first11.pdf).toBe(sampleDraft().source.pdf);
  });

  test("PDF별 합계: 글상자 32·27·12, 밑줄 29·25·18, 표 1·0·2, 과목 제목 상자 2·2·1, 단 구분선 12·12·6", () => {
    expect(structure.pdfs.map((pdf) => sum(pdf, (page) => page.boxes))).toEqual([32, 27, 12]);
    expect(structure.pdfs.map((pdf) => sum(pdf, (page) => page.underlines))).toEqual([29, 25, 18]);
    expect(structure.pdfs.map((pdf) => sum(pdf, (page) => page.tables.length))).toEqual([1, 0, 2]);
    expect(structure.pdfs.map((pdf) => sum(pdf, (page) => page.subjectBoxes))).toEqual([2, 2, 1]);
    expect(structure.pdfs.map((pdf) => sum(pdf, (page) => page.columnRules))).toEqual([12, 12, 6]);
  });

  test("가르지 못한 묶음(other)은 30쪽 모두 0이다", () => {
    const others = structure.pdfs.flatMap((pdf) => pdf.pages.map((page) => page.other));
    expect(others).toHaveLength(30);
    expect(others.every((other) => other === 0)).toBe(true);
  });

  test("1차 1교시 1·5·6쪽: 글상자 5·4·2, 밑줄 1·1·1, 6쪽에 표 3 × 5(병합 없음)", () => {
    const pick = [1, 5, 6].map((page) => first11.pages[page - 1]);
    expect(pick.map((page) => page.boxes)).toEqual([5, 4, 2]);
    expect(pick.map((page) => page.underlines)).toEqual([1, 1, 1]);
    expect(sizes(first11, 1)).toEqual([]);
    expect(sizes(first11, 6)).toEqual(["3 × 5 false"]);
  });

  test("2차 2교시 6쪽에 표 5 × 3과 4 × 4가 있고, 2차 1교시에는 표가 없다", () => {
    expect(sizes(second22, 6)).toEqual(["5 × 3 false", "4 × 4 false"]);
    expect(second21.pages.every((page) => page.tables.length === 0)).toBe(true);
  });

  test("source.sha256과 source.pdf로 찾으면 이 파일의 그 PDF가 나온다", () => {
    const sample = sampleDraft();
    const found = findStructure(sample.source.sha256, sample.source.pdf);
    expect(found.ok).toBe(true);
    if (found.ok) {
      expect(found.file).toBe(STRUCTURE_PATH);
      expect(found.pdf.pages).toHaveLength(12);
    }
  });

  test("SHA-256이 다르거나 PDF 이름이 다르면 찾지 못하고 까닭을 말한다", () => {
    const sample = sampleDraft();
    const otherHash = findStructure("0".repeat(64), sample.source.pdf);
    expect(otherHash.ok).toBe(false);
    if (!otherHash.ok) expect(otherHash.reason).toContain("source.sha256");
    const otherPdf = findStructure(sample.source.sha256, "없는 문제지.pdf");
    expect(otherPdf.ok).toBe(false);
    if (!otherPdf.ok) expect(otherPdf.reason).toContain("없는 문제지.pdf");
  });
});

describe("커밋된 구조 요약(2025년 제36회, C-4f-1 수용 기준 2·5)", () => {
  const file = path.join(ROOT, "content", "structure", "gongin", "2025.json");
  const sha256 = "540d822e940901ec55c49db3ac0ccd744ddd8ca1e833e10fff27b70d110a5551";
  const names = [
    "2025년 제36회 공인중개사 1차 1교시 문제지.pdf",
    "2025년 제36회 공인중개사 2차 1교시 문제지.pdf",
    "2025년 제36회 공인중개사 2차 2교시 문제지.pdf",
  ];
  const result = validateStructureFile(readJson(file));
  if (!result.ok) throw new Error(`구조 요약이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  const older = result.value;

  test("꼴이 맞고, 받은 파일의 이름과 SHA-256, PDF 이름 셋, 쪽수 12·12·6이 맞다", () => {
    expect(older.kind).toBe("structure");
    expect(older.download).toBe("2025년 제36회 공인중개사 시험문제지.zip");
    expect(older.sha256).toBe(sha256);
    expect(older.pdfs.map((pdf) => pdf.pdf)).toEqual(names);
    expect(older.pdfs.map((pdf) => pdf.pages.length)).toEqual([12, 12, 6]);
  });

  test("쪽마다 글상자/밑줄이 눈으로 센 값과 같다(합계 31/37, 26/35, 13/19)", () => {
    expect(older.pdfs.map((pdf) => pdf.pages.map((page) => `${page.boxes}/${page.underlines}`).join(", "))).toEqual([
      "3/6, 1/1, 5/0, 3/2, 2/4, 3/2, 1/4, 3/5, 0/6, 3/3, 4/2, 3/2",
      "3/3, 2/3, 5/3, 2/3, 2/3, 2/3, 1/3, 2/3, 1/2, 2/2, 2/2, 2/5",
      "0/5, 4/0, 2/6, 2/4, 1/3, 4/1",
    ]);
    expect(older.pdfs.map((pdf) => sum(pdf, (page) => page.boxes))).toEqual([31, 26, 13]);
    expect(older.pdfs.map((pdf) => sum(pdf, (page) => page.underlines))).toEqual([37, 35, 19]);
  });

  test("표는 1차 1교시 3쪽의 3 × 4 하나뿐이다(겹줄이 끊겨 있어 merged는 true)", () => {
    const tables = older.pdfs.flatMap((pdf) =>
      pdf.pages.flatMap((page) => sizes(pdf, page.page).map((size) => [pdf.pdf, page.page, size])),
    );
    expect(tables).toEqual([[names[0], 3, "3 × 4 true"]]);
  });

  test("과목 제목 상자는 과목이 시작하는 쪽에 1, 단 구분선은 쪽마다 1, other는 30쪽 모두 0이다", () => {
    const titled = older.pdfs.map((pdf) => pdf.pages.filter((page) => page.subjectBoxes > 0));
    expect(titled.map((pages) => pages.map((page) => [page.page, page.subjectBoxes]))).toEqual([
      [
        [1, 1],
        [7, 1],
      ],
      [
        [1, 1],
        [7, 1],
      ],
      [[1, 1]],
    ]);
    const pages = older.pdfs.flatMap((pdf) => pdf.pages);
    expect(pages).toHaveLength(30);
    expect(pages.map((page) => page.columnRules)).toEqual(pages.map(() => 1));
    expect(pages.map((page) => page.other)).toEqual(pages.map(() => 0));
  });

  test("source.sha256과 source.pdf로 찾으면 이 파일의 그 PDF가 나온다", () => {
    names.forEach((name, index) => {
      const found = findStructure(sha256, name);
      expect(found.ok, name).toBe(true);
      if (!found.ok) return;
      expect(found.file).toBe(file);
      expect(found.pdf).toEqual(older.pdfs[index]);
    });
    expect(findStructure(sha256, "2026년 제37회 공인중개사 1차 1교시 문제지.pdf").ok).toBe(false);
  });
});

// 쪽마다 글상자/밑줄. 눈으로 센 값이다(docs/facts.md "2024~2022년 형식 (C-5a-2a 분석)"의 표에서 그 절이 "눈"으로 고친 세 쪽을 반영했다).
describe.each([
  {
    year: 2024,
    download: "2024년 제35회 공인중개사 시험문제지.zip",
    names: ["1차_1교시", "2차_1교시", "2차_2교시"].map((session) => `2024년 제35회 시험문제지 ${session}.pdf`),
    pages: [
      "4/2, 3/1, 3/2, 3/3, 4/1, 3/2, 3/1, 2/4, 2/4, 3/2, 1/3, 0/2",
      "1/4, 3/4, 2/4, 1/4, 1/2, 3/2, 1/1, 0/3, 2/4, 2/3, 1/4, 2/3",
      "2/6, 2/2, 3/2, 0/1, 2/2, 2/3",
    ],
    totals: ["31/27", "19/38", "11/16"],
    tables: ["1차_1교시 4쪽 7 × 6", "2차_2교시 6쪽 5 × 4"],
  },
  {
    year: 2023,
    download: "2023년 제34회 시험문제지.zip",
    names: ["1차 1교시", "2차 1교시", "2차 2교시"].map((session) => `2023년 제34회 시험문제지_${session}.pdf`),
    pages: [
      "1/2, 1/2, 7/5, 3/4, 5/1, 2/2, 2/4, 2/3, 2/2, 2/4, 2/4, 2/3",
      "2/3, 1/5, 3/2, 2/2, 3/3, 4/5, 3/3, 2/2, 2/4, 3/2, 2/2, 3/2",
      "2/2, 3/4, 2/4, 0/3, 0/6, 1/2",
    ],
    totals: ["31/36", "30/35", "8/21"],
    tables: ["1차 1교시 2쪽 7 × 4", "1차 1교시 2쪽 3 × 4", "1차 1교시 5쪽 3 × 5", "2차 2교시 6쪽 4 × 4", "2차 2교시 6쪽 4 × 3"],
  },
  {
    year: 2022,
    download: "2022년 제33회 시험문제지.zip",
    names: ["1차 1교시", "2차 1교시", "2차 2교시"].map((session) => `2022년 제33회 시험문제지_${session}.pdf`),
    pages: [
      "1/2, 5/1, 6/0, 2/5, 4/3, 2/2, 1/2, 2/2, 3/1, 3/1, 4/4, 2/1",
      "3/2, 2/2, 4/2, 3/2, 5/2, 2/2, 0/0, 3/2, 1/5, 3/2, 2/2, 2/4",
      "2/4, 3/3, 0/5, 2/4, 1/1, 1/2",
    ],
    totals: ["35/24", "30/27", "9/19"],
    tables: ["2차 2교시 5쪽 4 × 3"],
  },
])("커밋된 구조 요약($year 년, C-4g 수용 기준 2·3·4)", ({ year, download, names, pages, totals, tables }) => {
  const file = path.join(ROOT, "content", "structure", "gongin", `${year}.json`);
  const result = validateStructureFile(readJson(file));
  if (!result.ok) throw new Error(`구조 요약이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  const summary = result.value;

  test("받은 파일의 이름과 SHA-256(받은 원본 목록), PDF 이름 셋이 맞다", () => {
    const sources = readFileSync(path.join(ROOT, "content", "sources", "gongin.json"), "utf8");
    expect(summary.download).toBe(download);
    expect(sources).toContain(summary.sha256);
    expect(summary.pdfs.map((pdf) => pdf.pdf)).toEqual(names);
    for (const [index, name] of names.entries()) {
      const found = findStructure(summary.sha256, name);
      expect(found.ok && found.file, name).toBe(file);
      expect(found.ok && found.pdf, name).toEqual(summary.pdfs[index]);
    }
  });

  test("쪽마다 글상자/밑줄과 표가 눈으로 센 값과 같다", () => {
    expect(summary.pdfs.map((pdf) => pdf.pages.map((page) => `${page.boxes}/${page.underlines}`).join(", "))).toEqual(pages);
    expect(summary.pdfs.map((pdf) => `${sum(pdf, (page) => page.boxes)}/${sum(pdf, (page) => page.underlines)}`)).toEqual(totals);
    expect(
      summary.pdfs.flatMap((pdf) =>
        pdf.pages.flatMap((page) =>
          page.tables.map((table) => `${pdf.pdf.slice(-10, -4)} ${page.page}쪽 ${table.rows} × ${table.cols}`),
        ),
      ),
    ).toEqual(tables);
  });

  test("과목 제목 상자는 1·7쪽, 1·7쪽, 1쪽에 하나씩, 단 구분선은 쪽마다 1, other는 모두 0이다", () => {
    const titled = summary.pdfs.map((pdf) => pdf.pages.flatMap((page) => Array(page.subjectBoxes).fill(page.page)));
    expect(titled).toEqual([[1, 7], [1, 7], [1]]);
    const all = summary.pdfs.flatMap((pdf) => pdf.pages);
    expect(all).toHaveLength(30);
    expect(all.every((page) => page.columnRules === 1 && page.other === 0)).toBe(true);
  });
});

// 값은 docs/facts.md "2016~2014년 형식"의 질문 2의 표다. 두 1쪽의 밑줄은 문항 밖의 것까지 센 수다.
describe("커밋된 구조 요약(2014년 A형, C-2k 수용 기준 2)", () => {
  const result = validateStructureFile(readJson(path.join(ROOT, "content", "structure", "gongin", "2014.json")));
  if (!result.ok) throw new Error(`구조 요약이 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  const { pdfs } = result.value;
  const papers = pdfs.filter((pdf) => pdf.pdf.endsWith("A형.pdf"));

  test("쪽마다 글상자/밑줄, 표가 맞다", () => {
    expect(papers.map((pdf) => pdf.pages.map((page) => `${page.boxes}/${page.underlines}`).join(", "))).toEqual([
      "1/3, 1/5, 2/4, 3/4, 2/2, 3/5, 0/6, 1/5, 0/4, 1/4, 1/4, 0/5",
      "1/6, 3/2, 0/4, 3/4, 2/3, 2/4, 1/6, 0/9, 1/4, 3/3, 3/4, 1/5, 0/6, 2/3, 0/4, 1/3",
    ]);
    expect(papers.map((pdf) => pdf.pages.flatMap((page) => sizes(pdf, page.page).map((size) => `${page.page}쪽 ${size}`)))).toEqual([
      ["3쪽 5 × 4 true", "5쪽 5 × 3 false"],
      [],
    ]);
  });

  test("문항 밖 밑줄은 두 PDF의 1쪽에만 있고 1개와 3개다", () => {
    const marked = pdfs.flatMap((pdf) =>
      pdf.pages.flatMap((page) => ("outsideUnderlines" in page ? [[pdf.pdf, page.page, page.outsideUnderlines]] : [])),
    );
    expect(marked).toEqual([
      ["2014년 제25회 공인중개사 1차 A형.pdf", 1, 1],
      ["2014년 제25회 공인중개사 2차 A형.pdf", 1, 3],
    ]);
  });
});

describe("구조 요약의 형식 검사", () => {
  const broken = (change: (draft: Draft) => void): string[] => {
    const draft = readJson(STRUCTURE_PATH) as Draft;
    change(draft);
    const result = validateStructureFile(draft);
    return result.ok ? [] : result.errors.map((error) => error.path);
  };

  test("어긋난 사본은 어긋난 자리가 나온다", () => {
    expect(broken((d) => (d.kind = "session"))).toEqual(["kind"]);
    expect(broken((d) => (d.sha256 = "abc"))).toEqual(["sha256"]);
    expect(broken((d) => (d.pdfs = []))).toEqual(["pdfs"]);
    expect(broken((d) => delete d.pdfs[0].pages[0].underlines)).toEqual(["pdfs[0].pages[0].underlines"]);
    expect(broken((d) => (d.pdfs[0].pages[1].page = 3))).toEqual(["pdfs[0].pages[1].page"]);
    expect(broken((d) => (d.pdfs[0].pages[5].tables[0].rows = 0))).toEqual([
      "pdfs[0].pages[5].tables[0].rows",
    ]);
    expect(broken((d) => (d.pdfs[1].pdf = d.pdfs[0].pdf))).toEqual(["pdfs[1].pdf"]);
    expect(broken((d) => (d.pdfs[2].pages[0].extra = 1))).toEqual(["pdfs[2].pages[0].extra"]);
  });

  test("outsideUnderlines는 1 이상 underlines 이하이고, 없어도 된다(C-2k 수용 기준 3)", () => {
    const at = "pdfs[0].pages[1].outsideUnderlines";
    // 2026년 1차 1교시 2쪽의 밑줄은 4개다.
    const given = (value: unknown) => broken((d) => (d.pdfs[0].pages[1].outsideUnderlines = value));
    for (const value of [1, 4]) expect(given(value), String(value)).toEqual([]);
    for (const value of [0, 5, -1, 1.5, "1", null]) expect(given(value), String(value)).toEqual([at]);
  });

  test("객체가 아니면 맨 위에서 걸린다", () => {
    const result = validateStructureFile([]);
    expect(result.ok).toBe(false);
  });
});

describe("옮긴 파일에서 세기", () => {
  const pages = countTranscribedPages(asSession(sampleDraft()));

  test("표본은 1·5·6쪽에 문항이 있다", () => {
    expect(Array.from(pages.keys())).toEqual([1, 5, 6]);
    expect(pages.get(1)?.numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(pages.get(6)?.numbers).toEqual([38, 39, 40]);
  });

  test("글상자는 box 블록 수, 표는 행 × 열, 밑줄은 <u> 수다", () => {
    expect(pages.get(1)).toMatchObject({ boxes: 5, tables: [], underlines: 1 });
    expect(pages.get(5)).toMatchObject({ boxes: 4, tables: [], underlines: 1 });
    expect(pages.get(6)).toMatchObject({ boxes: 2, tables: ["3 × 5"], underlines: 1 });
  });

  test("밑줄은 지문, 보기, 글상자 글 항목, 표 칸의 것을 모두 센다", () => {
    const draft = sampleDraft();
    const question = draft.questions[questionIndex(draft, 40)];
    question.stem = `<u>다음</u> ${question.stem}`;
    question.choices[4] = `<u>${question.choices[4]}</u>`;
    question.blocks[0].items[0].text = `${question.blocks[0].items[0].text} <u>밑줄</u>`;
    question.blocks[0].items[7].rows[1][1].text = "<u>C동</u> <u>320번지</u>";
    // 38번의 1개 + 위의 5개. 수식 안의 글자는 태그가 아니다.
    expect(countTranscribedPages(asSession(draft)).get(6)?.underlines).toBe(6);
  });

  test("글상자 밖의 표도 세고, 열 수는 병합을 펼친 너비다", () => {
    const draft = sampleDraft();
    draft.questions[questionIndex(draft, 5)].blocks.push({
      type: "table",
      headerRows: 1,
      headerCols: 0,
      rows: [
        [{ text: "구분", colSpan: 2 }, { text: "값" }],
        [{ text: "가" }, { text: "나" }, { text: "다" }],
      ],
    });
    const page = countTranscribedPages(asSession(draft)).get(1);
    expect(page?.tables).toEqual(["2 × 3"]);
    // 글상자 밖의 표는 글상자로 세지 않는다.
    expect(page?.boxes).toBe(5);
  });
});

describe("견주기(수용 기준 8)", () => {
  test("표본은 1·5·6쪽을 견주고 어긋난 곳이 없다", () => {
    const comparison = compareStructure(asSession(sampleDraft()), first11);
    expect(comparison.pages).toEqual([1, 5, 6]);
    expect(comparison.mismatches).toEqual([]);
    expect(comparison.notices).toEqual([]);
  });

  test("extraPages로 준 쪽은 문항이 없어도 견준다: 1-2를 주면 2쪽이 글상자 3 대 0, 밑줄 4 대 0", () => {
    const comparison = compareStructure(asSession(sampleDraft()), first11, { extraPages: [1, 2] });
    expect(comparison.pages).toEqual([1, 2, 5, 6]);
    expect(
      comparison.mismatches.map(({ page, kind, source, transcribed }) => ({ page, kind, source, transcribed })),
    ).toEqual([
      { page: 2, kind: "글상자", source: "3", transcribed: "0" },
      { page: 2, kind: "밑줄", source: "4", transcribed: "0" },
    ]);
    expect(comparison.mismatches[0].line).toBe("2쪽 글상자: 원본 3, 옮긴 파일 0(옮긴 문항 없음)");
  });

  test("complete가 true이면 1 ~ pageCount를 모두 견준다", () => {
    // 과목을 1~9번으로 줄이고 문항을 1쪽의 9개만 남기면 형식에 맞는 complete 파일이 된다.
    const draft = sampleDraft();
    draft.subjects = [{ name: draft.subjects[0].name, from: 1, to: 9 }];
    draft.questions = draft.questions.filter((question: Draft) => question.number <= 9);
    draft.complete = true;
    const comparison = compareStructure(asSession(draft), first11);
    expect(comparison.pages).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // 1쪽은 맞고, 문항이 없는 2~12쪽은 원본에 있는 글상자·밑줄·표만큼 어긋난다.
    expect(comparison.mismatches.some((mismatch) => mismatch.page === 1)).toBe(false);
    expect(new Set(comparison.mismatches.map((mismatch) => mismatch.page))).toEqual(
      new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    );
    expect(comparison.mismatches.find((mismatch) => mismatch.kind === "표")).toMatchObject({
      page: 6,
      source: "3 × 5",
      transcribed: "없음",
    });
  });

  test("표는 순서와 관계없이 행 × 열 묶음으로 견준다", () => {
    // 구조 예(2차 2교시)는 38·39번만 있고 둘 다 6쪽의 표 문항이다.
    const session = asSession(readJson(STRUCTURE_PATHS[2]) as Draft);
    const comparison = compareStructure(session, second22);
    // 6쪽의 글상자는 원본 3개 가운데 2개만 옮겨져 있고, 표는 둘 다 있다.
    expect(comparison.pages).toEqual([6]);
    expect(comparison.mismatches.map((mismatch) => mismatch.kind)).not.toContain("표");

    const reversed = { ...second22, pages: second22.pages.map((page) => ({ ...page, tables: [...page.tables].reverse() })) };
    expect(compareStructure(session, reversed).mismatches.map((mismatch) => mismatch.kind)).not.toContain("표");
  });

  test("source.pageCount가 요약의 쪽수와 다르면 쪽수가 어긋났다고 한다", () => {
    const comparison = compareStructure(asSession(sampleDraft()), second22);
    expect(comparison.mismatches[0]).toMatchObject({
      kind: "쪽수",
      page: null,
      source: "6쪽",
      transcribed: "12쪽",
    });
  });

  test("요약에 병합 칸 표나 가르지 못한 묶음이 있는 쪽은 알림을 낸다(어긋남으로 세지는 않는다)", () => {
    const marked = {
      ...first11,
      pages: first11.pages.map((page) =>
        page.page === 6
          ? { ...page, other: 2, tables: page.tables.map((table) => ({ ...table, merged: true })) }
          : page,
      ),
    };
    const comparison = compareStructure(asSession(sampleDraft()), marked);
    expect(comparison.mismatches).toEqual([]);
    expect(comparison.notices).toHaveLength(2);
    expect(comparison.notices[0]).toContain("6쪽 알림");
    expect(comparison.notices[0]).toContain("병합 칸");
    expect(comparison.notices[1]).toContain("2개");
  });
});

describe("어긋난 사본(수용 기준 9)", () => {
  test.each(STRUCTURE_MUTATIONS)("($row) $what", (mutation) => {
    const draft = sampleDraft();
    mutation.apply(draft);
    const comparison = compareStructure(asSession(draft), first11);
    expect(
      comparison.mismatches.map(({ page, kind, source, transcribed }) => ({ page, kind, source, transcribed })),
    ).toEqual(mutation.expected);
    // 줄마다 쪽(또는 문항 번호)·종류·원본 값·옮긴 파일 값이 들어 있다.
    for (const mismatch of comparison.mismatches) {
      expect(mismatch.line).toContain(mismatch.kind);
      expect(mismatch.line).toContain(mismatch.source);
      expect(mismatch.line).toContain(mismatch.transcribed);
      if (mismatch.page !== null) expect(mismatch.line.startsWith(`${mismatch.page}쪽 `)).toBe(true);
    }
  });

  test("(마) 쪽 순서 줄은 줄어든 문항의 번호로 시작한다", () => {
    const draft = sampleDraft();
    draft.questions[questionIndex(draft, 5)].page = 2;
    const [order] = compareStructure(asSession(draft), first11).mismatches;
    expect(order.line).toBe("6번 쪽 순서: page가 번호 순서에서 줄어듭니다(5번 2쪽 → 6번 1쪽)");
  });
});

describe("번호 줄여 적기", () => {
  test("셋 이상 이어진 번호만 ~로 줄인다", () => {
    expect(formatNumberList([])).toBe("");
    expect(formatNumberList([1, 5, 6], "·")).toBe("1·5·6");
    expect(formatNumberList([1, 2, 3, 7])).toBe("1~3, 7");
    expect(formatNumberList([1, 2, 5, 6, 7, 8], "·")).toBe("1·2·5~8");
  });
});
