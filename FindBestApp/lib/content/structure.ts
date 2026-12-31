import { parseRichText } from "./rich-text.ts";
import type { ContentError, Question, RichText, SessionFile, TableBody } from "./types.ts";

// 구조 요약(content/structure/<종목>/ 아래)의 형식과, 그것을 옮긴 교시 파일과 견주는 일(C-4a).
// zip 하나에 파일 하나다: zip이 하나인 회차는 <연도>.json, 교시마다 zip이 따로인 회차는 <연도>-<차수>-<교시>.json.
// 찾는 것은 파일 이름이 아니라 sha256과 PDF 이름이다.
// 구조 요약은 문제지 PDF의 쪽마다 굵은 선 묶음을 센 것이다(scripts/py/page_structure.py가 만든다).
// 문항의 글이 아니라 개수뿐이라 원본과 가상환경이 없는 곳에서도 옮긴 파일의 구조를 기계로 견줄 수 있다.
// 견주는 것은 쪽마다 셋이다: 글상자 수(요약의 것에서 문항 밖 글상자를 뺀 수), 표의 행 × 열 묶음(사람이 본 표가 있으면 그것),
// 밑줄 수(요약의 것에서 문항 밖 밑줄을 뺀 수).
// 이 모듈은 파일을 읽지 않는다. 명령은 scripts/content-structure.ts다.

export interface TableSize {
  rows: number;
  cols: number;
}

export interface StructureTable extends TableSize {
  /** 끊긴 선이 있다(병합된 칸). 그때 rows·cols는 병합을 펼친 격자의 크기다. */
  merged: boolean;
}

export interface StructurePage {
  /** 쪽(1부터). */
  page: number;
  /** 테두리 글상자 수(표가 든 글상자도 하나로 센다). */
  boxes: number;
  /**
   * `boxes` 가운데 문항의 글상자가 아닌 것(가는 선으로 그린 과목 제목 상자, 과목 안내, 표의 테두리)의 수.
   * 1 이상 `boxes` 이하이고, 없는 쪽에는 키가 없다. 견줄 때 `boxes`에서 뺀다. 사람이 세어 인자로 준 값이다.
   */
  outsideBoxes?: number;
  /** 밑줄 수. 문항에 딸리지 않은 것도 들어 있다. */
  underlines: number;
  /**
   * `underlines` 가운데 문항 밖의 것(시험명 아래의 긴 줄, 약칭 안내의 밑줄)의 수. 1 이상 `underlines` 이하이고,
   * 없는 쪽에는 키가 없다. 견줄 때 `underlines`에서 뺀다. 도구가 가린 것이 아니라 사람이 세어 인자로 준 값이다.
   */
  outsideUnderlines?: number;
  /** 표. 글상자 안의 표와 밖의 표를 가리지 않는다. 읽는 순서다. */
  tables: StructureTable[];
  /**
   * 선만으로 행·열을 셀 수 없는 쪽에서 사람이 본 표 전부. 있으면 `tables` 대신 이것과 견준다.
   * 빈 배열은 선으로 센 표가 있는데(`tables`가 1개 이상) 실제로는 표가 없는 쪽이다(그림의 선이 표로 세어진 것).
   * 없는 쪽에는 키가 없다.
   */
  seenTables?: TableSize[];
  /** 과목 제목 상자 수. 문항에 딸리지 않으므로 견주지 않는다. */
  subjectBoxes: number;
  /** 단 구분선 수. 견주지 않는다. */
  columnRules: number;
  /** 위 다섯으로 가르지 못한 굵은 선 묶음 수. 0이 아니면 그 쪽은 눈으로 확인해야 한다. */
  other: number;
}

export interface StructurePdf {
  /** 문제지 PDF 이름. 교시 파일의 `source.pdf`와 같다. */
  pdf: string;
  pages: StructurePage[];
}

export interface StructureFile {
  kind: "structure";
  /** 받은 파일 이름. */
  download: string;
  /** 받은 파일의 SHA-256. 교시 파일의 `source.sha256`과 같다. */
  sha256: string;
  pdfs: StructurePdf[];
}

export type StructureFileResult =
  | { ok: true; value: StructureFile }
  | { ok: false; errors: ContentError[] };

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}

const SHA256 = /^[0-9a-f]{64}$/;
const PAGE_COUNT_KEYS = ["boxes", "underlines", "subjectBoxes", "columnRules", "other"] as const;
/** 사람이 세어 준 문항 밖의 수와, 그것을 뺄 수. */
const OUTSIDE_KEYS = [
  ["outsideBoxes", "boxes"],
  ["outsideUnderlines", "underlines"],
] as const;

/** 구조 요약 파일의 꼴을 본다. 스크립트가 만든 파일이지만 읽는 쪽이 믿고 쓰기 전에 한 번 본다. */
export function validateStructureFile(data: unknown): StructureFileResult {
  const errors: ContentError[] = [];
  const report = (path: string, message: string) => errors.push({ path, message });
  // 아래 값 검사는 키가 있을 때만 한다(없다는 오류는 expectKeys가 이미 냈다).
  const has = (obj: Rec, name: string) => Object.hasOwn(obj, name);
  const expectKeys = (obj: Rec, path: string, keys: readonly string[], optional: readonly string[] = []) => {
    for (const name of keys) {
      if (!Object.hasOwn(obj, name)) report(`${path}${name}`, "필요한 키가 없습니다");
    }
    for (const name of Object.keys(obj)) {
      if (!keys.includes(name) && !optional.includes(name)) report(`${path}${name}`, "모르는 키입니다");
    }
  };

  if (!isRecord(data)) {
    return { ok: false, errors: [{ path: "(맨 위)", message: "객체여야 합니다" }] };
  }
  expectKeys(data, "", ["kind", "download", "sha256", "pdfs"]);
  if (has(data, "kind") && data.kind !== "structure") report("kind", '"structure"여야 합니다');
  if (has(data, "download") && (typeof data.download !== "string" || data.download === "")) {
    report("download", "비어 있지 않은 문자열이어야 합니다");
  }
  if (has(data, "sha256") && (typeof data.sha256 !== "string" || !SHA256.test(data.sha256))) {
    report("sha256", "소문자 16진수 64자여야 합니다");
  }
  if (!has(data, "pdfs")) return { ok: false, errors };
  if (!Array.isArray(data.pdfs) || data.pdfs.length === 0) {
    report("pdfs", "PDF가 1개 이상인 배열이어야 합니다");
    return { ok: false, errors };
  }

  const seenPdf = new Set<string>();
  data.pdfs.forEach((pdf: unknown, p) => {
    const pdfPath = `pdfs[${p}]`;
    if (!isRecord(pdf)) {
      report(pdfPath, "객체여야 합니다");
      return;
    }
    expectKeys(pdf, `${pdfPath}.`, ["pdf", "pages"]);
    if (has(pdf, "pdf")) {
      if (typeof pdf.pdf !== "string" || pdf.pdf === "") {
        report(`${pdfPath}.pdf`, "비어 있지 않은 문자열이어야 합니다");
      } else if (seenPdf.has(pdf.pdf)) {
        report(`${pdfPath}.pdf`, "같은 이름의 PDF가 앞에 있습니다");
      } else {
        seenPdf.add(pdf.pdf);
      }
    }
    if (!has(pdf, "pages")) return;
    if (!Array.isArray(pdf.pages) || pdf.pages.length === 0) {
      report(`${pdfPath}.pages`, "쪽이 1개 이상인 배열이어야 합니다");
      return;
    }
    pdf.pages.forEach((page: unknown, i) => {
      const pagePath = `${pdfPath}.pages[${i}]`;
      if (!isRecord(page)) {
        report(pagePath, "객체여야 합니다");
        return;
      }
      expectKeys(page, `${pagePath}.`, ["page", ...PAGE_COUNT_KEYS, "tables"], [
        "outsideBoxes",
        "outsideUnderlines",
        "seenTables",
      ]);
      // 쪽은 1부터 빠짐없이 차례로 적는다. 그래야 pages[쪽 - 1]로 찾을 수 있다.
      if (has(page, "page") && page.page !== i + 1) {
        report(`${pagePath}.page`, `${i + 1}이어야 합니다(1부터 차례로)`);
      }
      for (const name of PAGE_COUNT_KEYS) {
        if (has(page, name) && !isCount(page[name], 0)) {
          report(`${pagePath}.${name}`, "0 이상 정수여야 합니다");
        }
      }
      for (const [name, all] of OUTSIDE_KEYS) {
        if (!has(page, name)) continue;
        const outside = page[name];
        const counted = page[all];
        if (!isCount(outside, 1)) {
          report(`${pagePath}.${name}`, "1 이상 정수여야 합니다(없으면 키를 적지 않습니다)");
        } else if (isCount(counted, 0) && outside > counted) {
          report(`${pagePath}.${name}`, `${all}(${counted})보다 클 수 없습니다`);
        }
      }
      /** 표 하나의 꼴. `merged`는 센 표에만 있다. */
      const checkTable = (table: unknown, tablePath: string, keys: readonly string[]) => {
        if (!isRecord(table)) {
          report(tablePath, "객체여야 합니다");
          return;
        }
        expectKeys(table, `${tablePath}.`, keys);
        for (const name of ["rows", "cols"] as const) {
          if (has(table, name) && !isCount(table[name], 1)) {
            report(`${tablePath}.${name}`, "1 이상 정수여야 합니다");
          }
        }
        if (keys.includes("merged") && has(table, "merged") && typeof table.merged !== "boolean") {
          report(`${tablePath}.merged`, "true 또는 false여야 합니다");
        }
      };
      if (has(page, "seenTables")) {
        if (!Array.isArray(page.seenTables)) {
          report(`${pagePath}.seenTables`, "표의 배열이어야 합니다(사람이 본 것이 없으면 키를 적지 않습니다)");
        } else if (page.seenTables.length === 0 && !(Array.isArray(page.tables) && page.tables.length > 0)) {
          report(`${pagePath}.seenTables`, "빈 배열은 선으로 센 표(tables)가 1개 이상인 쪽에만 적습니다");
        } else {
          page.seenTables.forEach((table: unknown, t) =>
            checkTable(table, `${pagePath}.seenTables[${t}]`, ["rows", "cols"]),
          );
        }
      }
      if (!has(page, "tables")) return;
      if (!Array.isArray(page.tables)) {
        report(`${pagePath}.tables`, "배열이어야 합니다");
        return;
      }
      page.tables.forEach((table: unknown, t) =>
        checkTable(table, `${pagePath}.tables[${t}]`, ["rows", "cols", "merged"]),
      );
    });
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: data as unknown as StructureFile };
}

// ── 옮긴 파일에서 세기 ────────────────────────────────────────────────

/** 옮긴 교시 파일의 한 쪽에서 센 것. */
export interface TranscribedPage {
  /** 이 쪽에 있다고 적힌 문항 번호(오름차순). */
  numbers: number[];
  /** `box` 블록 수. */
  boxes: number;
  /** 표의 `행 × 열`(글상자 안팎 모두, 파일에 적힌 순서). 테두리 없는 표(`border: false`)는 넣지 않는다. */
  tables: string[];
  /** 그 쪽 문항의 모든 글에 있는 `<u>` 수. */
  underlines: number;
}

function sizeLabel(rows: number, cols: number): string {
  return `${rows} × ${cols}`;
}

/** 표의 `행 × 열`. 열 수는 병합을 펼친 너비다(첫 행에는 위에서 내려온 칸이 없으므로 첫 행의 colSpan 합이다). */
function tableSize(table: TableBody): string {
  const cols = table.rows[0].reduce((sum, cell) => sum + (cell.colSpan ?? 1), 0);
  return sizeLabel(table.rows.length, cols);
}

function underlineCount(text: RichText): number {
  const parsed = parseRichText(text);
  // 검증기를 통과한 파일의 글은 모두 글 문법에 맞는다.
  if (!parsed.ok) throw new Error(`글 문법에 어긋난 글은 셀 수 없습니다: ${parsed.message}`);
  return parsed.nodes.filter((node) => node.type === "u").length;
}

/** 문항 하나에서 글상자 수, 표의 크기, 밑줄 수를 센다. */
function countQuestion(question: Question): { boxes: number; tables: string[]; underlines: number } {
  let boxes = 0;
  const tables: string[] = [];
  const texts: RichText[] = [question.stem];
  if (question.choiceHeaders === undefined) texts.push(...question.choices);
  else texts.push(...question.choiceHeaders, ...question.choices.flat());
  const takeTable = (table: TableBody, bordered = true) => {
    // 구조 요약은 선을 센 것이라 테두리 없는 표가 들어 있지 않다. 칸의 밑줄은 센다.
    if (bordered) tables.push(tableSize(table));
    for (const row of table.rows) for (const cell of row) texts.push(cell.text);
  };
  for (const block of question.blocks) {
    if (block.type === "table") {
      takeTable(block, block.border !== false);
      continue;
    }
    if (block.type === "footnote") {
      texts.push(block.text);
      continue;
    }
    // 구조 요약은 글상자·표·밑줄만 센다. 그림의 선은 그 셋에 들지 않는다.
    if (block.type === "figure") continue;
    boxes += 1;
    for (const item of block.items) {
      if (item.type === "table") takeTable(item);
      else texts.push(item.text);
    }
  }
  const underlines = texts.reduce((sum, text) => sum + underlineCount(text), 0);
  return { boxes, tables, underlines };
}

/** 교시 파일의 문항을 `page`로 모아 쪽마다 센다. 문항이 없는 쪽은 들어 있지 않다. */
export function countTranscribedPages(session: SessionFile): Map<number, TranscribedPage> {
  const pages = new Map<number, TranscribedPage>();
  for (const question of session.questions) {
    let page = pages.get(question.page);
    if (page === undefined) {
      page = { numbers: [], boxes: 0, tables: [], underlines: 0 };
      pages.set(question.page, page);
    }
    const counted = countQuestion(question);
    page.numbers.push(question.number);
    page.boxes += counted.boxes;
    page.tables.push(...counted.tables);
    page.underlines += counted.underlines;
  }
  return pages;
}

// ── 견주기 ────────────────────────────────────────────────────────────

export type StructureMismatchKind = "글상자" | "표" | "밑줄" | "쪽수" | "쪽 순서";

export interface StructureMismatch {
  kind: StructureMismatchKind;
  /** 어긋난 쪽. 쪽수·쪽 순서처럼 한 쪽의 일이 아니면 null. */
  page: number | null;
  /** 원본(구조 요약)의 값. */
  source: string;
  /** 옮긴 파일의 값. */
  transcribed: string;
  /** 사람이 읽을 한 줄: 쪽·종류·원본 값·옮긴 파일 값. */
  line: string;
}

export interface StructureComparison {
  /** 견준 쪽(오름차순). */
  pages: number[];
  mismatches: StructureMismatch[];
  /**
   * 어긋남은 아니지만 눈으로 확인할 것(요약의 병합 칸 표, 가르지 못한 묶음)과, 센 값 대신 사람이 본 값으로 견준 것
   * (문항 밖 글상자와 밑줄, 본 표).
   */
  notices: string[];
}

export interface CompareStructureOptions {
  /** 문항이 없어도 견줄 쪽(쪽 묶음을 옮긴 뒤 그 묶음의 쪽을 준다). 기본으로 견주는 쪽에 더해진다. */
  extraPages?: readonly number[];
}

/** `[1, 2, 3, 7]` → `1~3, 7`. 셋 이상 이어진 번호만 `~`로 줄인다. */
export function formatNumberList(numbers: readonly number[], separator = ", "): string {
  const parts: string[] = [];
  let i = 0;
  while (i < numbers.length) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${numbers[i]}~${numbers[j]}`);
    else for (let k = i; k <= j; k += 1) parts.push(String(numbers[k]));
    i = j + 1;
  }
  return parts.join(separator);
}

/** 표 크기 묶음을 순서와 관계없이 견줄 수 있게 정렬해 적는다. 없으면 `없음`. */
function tablesLabel(sizes: readonly string[]): string {
  return sizes.length === 0 ? "없음" : [...sizes].sort().join(", ");
}

/**
 * 옮긴 교시 파일을 그 PDF의 구조 요약과 견준다.
 * 견주는 쪽: `complete`가 true이면 1 ~ `source.pageCount` 모두, false이면 문항이 하나라도 있는 쪽.
 * `extraPages`의 쪽은 문항이 없어도 견준다.
 * `session`은 검증기(`validateSessionFile`)를 통과한 것이어야 한다.
 */
export function compareStructure(
  session: SessionFile,
  structure: StructurePdf,
  options: CompareStructureOptions = {},
): StructureComparison {
  const mismatches: StructureMismatch[] = [];
  const notices: string[] = [];
  const pageCount = session.source.pageCount;

  if (structure.pages.length !== pageCount) {
    const source = `${structure.pages.length}쪽`;
    const transcribed = `${pageCount}쪽`;
    mismatches.push({
      kind: "쪽수",
      page: null,
      source,
      transcribed,
      line: `쪽수: 원본 ${source}, 옮긴 파일 ${transcribed}(source.pageCount)`,
    });
  }

  // page는 문항 번호를 따라 줄어들지 않는다(문제지는 번호 순서로 쪽이 넘어간다).
  for (let i = 1; i < session.questions.length; i += 1) {
    const before = session.questions[i - 1];
    const now = session.questions[i];
    if (now.page < before.page) {
      const source = `${before.number}번 ${before.page}쪽`;
      const transcribed = `${now.number}번 ${now.page}쪽`;
      mismatches.push({
        kind: "쪽 순서",
        page: null,
        source,
        transcribed,
        line: `${now.number}번 쪽 순서: page가 번호 순서에서 줄어듭니다(${source} → ${transcribed})`,
      });
    }
  }

  const counted = countTranscribedPages(session);
  const wanted = new Set<number>(options.extraPages ?? []);
  if (session.complete) {
    for (let page = 1; page <= pageCount; page += 1) wanted.add(page);
  } else {
    for (const page of counted.keys()) wanted.add(page);
  }
  const pages = Array.from(wanted).sort((a, b) => a - b);

  for (const page of pages) {
    const source = structure.pages[page - 1] as StructurePage | undefined;
    if (source === undefined) {
      // 요약에 없는 쪽이다. 쪽수가 어긋났다는 줄은 위에서 이미 냈다.
      continue;
    }
    const mine = counted.get(page) ?? { numbers: [], boxes: 0, tables: [], underlines: 0 };
    const who =
      mine.numbers.length === 0 ? "옮긴 문항 없음" : `옮긴 문항 ${formatNumberList(mine.numbers)}번`;
    const check = (kind: StructureMismatchKind, sourceValue: string, transcribedValue: string) => {
      if (sourceValue === transcribedValue) return;
      mismatches.push({
        kind,
        page,
        source: sourceValue,
        transcribed: transcribedValue,
        line: `${page}쪽 ${kind}: 원본 ${sourceValue}, 옮긴 파일 ${transcribedValue}(${who})`,
      });
    };
    const sourceTables = (tables: readonly TableSize[]) =>
      tablesLabel(tables.map((table) => sizeLabel(table.rows, table.cols)));
    const outsideBoxes = source.outsideBoxes ?? 0;
    const outsideUnderlines = source.outsideUnderlines ?? 0;
    check("글상자", String(source.boxes - outsideBoxes), String(mine.boxes));
    check("표", sourceTables(source.seenTables ?? source.tables), tablesLabel(mine.tables));
    check("밑줄", String(source.underlines - outsideUnderlines), String(mine.underlines));

    if (outsideBoxes > 0) {
      notices.push(
        `${page}쪽 알림: 원본의 글상자 ${source.boxes}개 가운데 문항 밖의 ${outsideBoxes}개를 빼고 견줬습니다`,
      );
    }
    if (outsideUnderlines > 0) {
      notices.push(
        `${page}쪽 알림: 원본의 밑줄 ${source.underlines}개 가운데 문항 밖의 ${outsideUnderlines}개를 빼고 견줬습니다`,
      );
    }
    if (source.seenTables !== undefined) {
      notices.push(
        `${page}쪽 알림: 원본의 표는 선으로 센 것(${sourceTables(source.tables)}) 대신 사람이 본 것(${sourceTables(source.seenTables)})과 견줬습니다`,
      );
    }

    if (source.tables.some((table) => table.merged)) {
      notices.push(
        `${page}쪽 알림: 원본의 표에 끊긴 선이 있습니다(병합 칸). 행 × 열과 colSpan·rowSpan을 눈으로 확인하십시오`,
      );
    }
    if (source.other > 0) {
      notices.push(
        `${page}쪽 알림: 원본에 가르지 못한 굵은 선 묶음이 ${source.other}개 있습니다. 이 쪽의 개수는 눈으로 확인하십시오`,
      );
    }
  }

  return { pages, mismatches, notices };
}
