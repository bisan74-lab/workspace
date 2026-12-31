import { formatNumberList } from "./structure.ts";
import type { Block, BoxItem, ChoiceFigure, Question, RichText, SessionFile, TableBlock, TableBody } from "./types.ts";

// 같은 교시를 따로 옮긴 두 파일을 견주는 일(C-4a). 독립 대조에서 쓴다:
// 옮기는 담당의 파일(A)과, 그 파일을 보지 않고 그림만 보고 따로 옮긴 파일(B)을 문항 번호로 맞춰 견준다.
//
// 견주는 것: 문항의 `page`, `stem`, `choiceHeaders[i]`, `choices[i]`(칸으로 나뉘면 `choices[i][j]`), `blocks`(블록·항목의 종류와 개수, `level`,
//           `headerRows`, `headerCols`, 글상자 밖 표의 `border`, 칸의 `text`·`colSpan`·`rowSpan`, 각주의 `text`, 그림의 `file`·`sha256`·`alt`),
//           `choiceFigures[i]`(보기의 그림. 블록의 그림과 같은 셋).
// 견주지 않는 것: `verification`, `note`, `complete`, `source`, `subjects`(옮긴 글이 아니거나 상태 표시다).
//
// 불일치의 종류는 셋이다.
//   글자: 두 글이 다르고, 공백을 모두 빼도 다르다.
//   띄어쓰기: 두 글이 다르지만 공백(U+0020)을 모두 빼면 같다.
//   구조: 글이 아닌 것이 다르다(쪽, 블록·항목·행·칸·보기 열 머리글의 종류와 개수, level, 머리줄·머리칸, 표의 테두리, 병합, 그림 파일의 이름과 해시, 보기의 그림이 있는지, 한쪽에만 있는 문항).
// 종류나 개수가 다른 묶음(블록, 항목, 행, 칸)은 그 안을 더 견주지 않는다. 짝이 밀려 엉뚱한 불일치가 쏟아지기 때문이다.
//
// 번호를 맞춰 견준 문항이 하나도 없으면(`compared`가 0) 견준 것이 아니다. "불일치 0건"으로 읽지 않는다
// (쪽을 잘못 주었거나 다른 묶음의 파일을 준 것이다). 그때 찍을 줄은 `formatNothingCompared`가 만든다.
//
// 이 모듈은 파일을 읽지 않는다. 명령은 scripts/content-diff.ts다.

export type DiffKind = "글자" | "띄어쓰기" | "구조";

export const DIFF_KINDS: readonly DiffKind[] = ["글자", "띄어쓰기", "구조"];

/** 문항 전체가 한쪽에만 있을 때의 자리 이름. */
export const WHOLE_QUESTION = "문항";

export interface DiffEntry {
  /** 문항 번호. */
  number: number;
  /** 문항 안의 자리: `stem`, `choices[2]`, `blocks[0].items[1].level`. 문항 전체는 `문항`. */
  place: string;
  kind: DiffKind;
  /** A의 값(글이면 글 전체). */
  a: string;
  /** B의 값. */
  b: string;
  /** 글이 처음 달라지는 글자 자리(1부터, 글자 단위). 글이 아닌 것은 null. */
  position: number | null;
}

export interface SessionDiff {
  entries: DiffEntry[];
  counts: Record<DiffKind, number>;
  /**
   * 번호를 맞춰 견준 문항 수(두 파일에 다 있는 문항). 한쪽에만 있는 문항은 세지 않는다.
   * 0이면 견주지 못한 것이다(`entries`가 비어 있어도 "불일치 없음"이 아니다).
   */
  compared: number;
}

export interface DiffOptions {
  /** 주면 어느 한쪽에서라도 `page`가 여기에 드는 문항만 견준다(쪽 묶음 하나만 따로 옮겼을 때). */
  pages?: ReadonlySet<number>;
}

/** 두 파일이 같은 교시의 것인지 견줄 때 쓰는 이름: `gongin 2026년 제37회 1차 1교시(형별 없음)`. */
export function sessionLabel(file: SessionFile): string {
  const { exam, session } = file;
  const form = session.form === null ? "형별 없음" : `${session.form}형`;
  return `${exam.id} ${exam.year}년 제${exam.round}회 ${session.stage}차 ${session.period}교시(${form})`;
}

/** 두 글이 처음 달라지는 글자 자리(1부터). 한쪽이 다른 쪽의 앞부분이면 짧은 쪽 길이 + 1. */
function firstDifference(a: readonly string[], b: readonly string[]): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i + 1;
}

function withoutSpaces(text: string): string {
  return text.replaceAll(" ", "");
}

type Push = (place: string, kind: DiffKind, a: string, b: string, position?: number) => void;

function compareText(push: Push, place: string, a: RichText, b: RichText): void {
  if (a === b) return;
  const kind: DiffKind = withoutSpaces(a) === withoutSpaces(b) ? "띄어쓰기" : "글자";
  push(place, kind, a, b, firstDifference(Array.from(a), Array.from(b)));
}

function compareValue(push: Push, place: string, a: string | number, b: string | number): boolean {
  if (a === b) return true;
  push(place, "구조", String(a), String(b));
  return false;
}

function compareTable(push: Push, place: string, a: TableBody, b: TableBody): void {
  compareValue(push, `${place}.headerRows`, a.headerRows, b.headerRows);
  compareValue(push, `${place}.headerCols`, a.headerCols, b.headerCols);
  if (!compareValue(push, `${place}.rows`, `${a.rows.length}행`, `${b.rows.length}행`)) return;
  a.rows.forEach((rowA, r) => {
    const rowB = b.rows[r];
    const rowPlace = `${place}.rows[${r}]`;
    if (!compareValue(push, rowPlace, `${rowA.length}칸`, `${rowB.length}칸`)) return;
    rowA.forEach((cellA, c) => {
      const cellB = rowB[c];
      const cellPlace = `${rowPlace}[${c}]`;
      compareText(push, `${cellPlace}.text`, cellA.text, cellB.text);
      compareValue(push, `${cellPlace}.colSpan`, cellA.colSpan ?? 1, cellB.colSpan ?? 1);
      compareValue(push, `${cellPlace}.rowSpan`, cellA.rowSpan ?? 1, cellB.rowSpan ?? 1);
    });
  });
}

/** `항목 3개(글0 표1 글1)`: 종류와 level을 차례로 적는다. 어디서부터 밀렸는지 찾는 데 쓴다. */
function describeItems(items: readonly BoxItem[]): string {
  const shape = items.map((item) => `${item.type === "table" ? "표" : "글"}${item.level}`).join(" ");
  return `항목 ${items.length}개(${shape})`;
}

function describeBlocks(blocks: readonly Block[]): string {
  if (blocks.length === 0) return "블록 0개";
  return `블록 ${blocks.length}개(${blocks.map((block) => block.type).join(" ")})`;
}

function describeBorder(table: TableBlock): string {
  return table.border === false ? "테두리 없음" : "테두리 있음";
}

function compareFigure(push: Push, place: string, a: ChoiceFigure, b: ChoiceFigure): void {
  compareValue(push, `${place}.file`, a.file, b.file);
  compareValue(push, `${place}.sha256`, a.sha256, b.sha256);
  compareText(push, `${place}.alt`, a.alt, b.alt);
}

function compareBlocks(push: Push, a: readonly Block[], b: readonly Block[]): void {
  if (!compareValue(push, "blocks", describeBlocks(a), describeBlocks(b))) return;
  a.forEach((blockA, i) => {
    const blockB = b[i];
    const place = `blocks[${i}]`;
    // 두 블록의 종류가 같은 것은 위에서 보았다. 안쪽의 if는 타입을 좁히려는 것이다.
    switch (blockA.type) {
      case "box":
        if (blockB.type === "box") compareBoxItems(push, `${place}.items`, blockA.items, blockB.items);
        break;
      case "table":
        if (blockB.type === "table") {
          compareValue(push, `${place}.border`, describeBorder(blockA), describeBorder(blockB));
          compareTable(push, place, blockA, blockB);
        }
        break;
      case "footnote":
        if (blockB.type === "footnote") compareText(push, `${place}.text`, blockA.text, blockB.text);
        break;
      case "figure":
        if (blockB.type === "figure") compareFigure(push, place, blockA, blockB);
        break;
      default: {
        // 블록의 종류가 늘었는데 여기서 견주지 않으면 이 줄이 타입 검사에서 걸린다.
        const unknown: never = blockA;
        throw new Error(`견줄 줄 모르는 블록입니다: ${JSON.stringify(unknown)}`);
      }
    }
  });
}

/**
 * 글상자의 항목을 견준다. 개수가 다르면 `items` 한 줄만 낸다.
 * 개수가 같으면 항목마다 종류, `level`, 글·표를 견주어 자리(`items[1].level`)를 짚는다.
 */
function compareBoxItems(push: Push, place: string, a: readonly BoxItem[], b: readonly BoxItem[]): void {
  if (a.length !== b.length) {
    push(place, "구조", describeItems(a), describeItems(b));
    return;
  }
  a.forEach((itemA, i) => {
    const itemB = b[i];
    const itemPlace = `${place}[${i}]`;
    if (!compareValue(push, `${itemPlace}.type`, itemA.type, itemB.type)) return;
    compareValue(push, `${itemPlace}.level`, itemA.level, itemB.level);
    if (itemA.type === "text" && itemB.type === "text") {
      compareText(push, `${itemPlace}.text`, itemA.text, itemB.text);
    } else if (itemA.type === "table" && itemB.type === "table") {
      compareTable(push, itemPlace, itemA, itemB);
    }
  });
}

function describeChoiceHeaders(question: Question): string {
  const headers = question.choiceHeaders;
  return headers === undefined ? "머리글 없음" : `머리글 ${headers.length}개`;
}

/** 보기의 그림. 열 머리글이 있는 문항에는 없는 키다. */
function choiceFiguresOf(question: Question): ChoiceFigure[] | undefined {
  return question.choiceHeaders === undefined ? question.choiceFigures : undefined;
}

/** 보기의 그림을 견준다. 한쪽에만 있거나 개수가 다르면 `choiceFigures` 한 줄만 낸다. */
function compareChoiceFigures(push: Push, a: Question, b: Question): void {
  const [figuresA, figuresB] = [choiceFiguresOf(a), choiceFiguresOf(b)];
  const describe = (figures: ChoiceFigure[] | undefined) =>
    figures === undefined ? "보기의 그림 없음" : `보기의 그림 ${figures.length}개`;
  if (!compareValue(push, "choiceFigures", describe(figuresA), describe(figuresB))) return;
  figuresA?.forEach((figure, i) => {
    if (figuresB !== undefined) compareFigure(push, `choiceFigures[${i}]`, figure, figuresB[i]);
  });
}

/**
 * 보기와 보기의 열 머리글을 견준다. 머리글이 한쪽에만 있거나 개수가 다르면 `choiceHeaders` 한 줄만 낸다
 * (보기의 꼴이나 칸의 짝이 달라 그 안을 견줄 수 없다).
 */
function compareChoices(push: Push, a: Question, b: Question): void {
  if (!compareValue(push, "choiceHeaders", describeChoiceHeaders(a), describeChoiceHeaders(b))) return;
  a.choiceHeaders?.forEach((header, i) => {
    compareText(push, `choiceHeaders[${i}]`, header, b.choiceHeaders?.[i] ?? "");
  });
  if (!compareValue(push, "choices", `보기 ${a.choices.length}개`, `보기 ${b.choices.length}개`)) return;
  a.choices.forEach((choiceA, i) => {
    const choiceB = b.choices[i];
    const place = `choices[${i}]`;
    if (typeof choiceA === "string" && typeof choiceB === "string") {
      compareText(push, place, choiceA, choiceB);
    } else if (typeof choiceA !== "string" && typeof choiceB !== "string") {
      if (!compareValue(push, place, `${choiceA.length}칸`, `${choiceB.length}칸`)) return;
      choiceA.forEach((cell, j) => compareText(push, `${place}[${j}]`, cell, choiceB[j]));
    }
  });
}

function compareQuestion(push: Push, a: Question, b: Question): void {
  compareValue(push, "page", a.page, b.page);
  compareText(push, "stem", a.stem, b.stem);
  compareBlocks(push, a.blocks, b.blocks);
  compareChoices(push, a, b);
  compareChoiceFigures(push, a, b);
}

/**
 * 두 교시 파일의 문항을 번호로 맞춰 견준다. 두 파일은 구조가 형식에 맞아야 한다
 * (`validateSessionFile(data, { textRules: false })`를 통과한 것. 글 규칙에 어긋난 글은 견줄 수 있다).
 */
export function diffSessionFiles(a: SessionFile, b: SessionFile, options: DiffOptions = {}): SessionDiff {
  const entries: DiffEntry[] = [];
  const byNumberA = new Map(a.questions.map((question) => [question.number, question]));
  const byNumberB = new Map(b.questions.map((question) => [question.number, question]));
  const inScope = (question: Question | undefined) =>
    question !== undefined && (options.pages === undefined || options.pages.has(question.page));

  const numbers = Array.from(new Set([...byNumberA.keys(), ...byNumberB.keys()]))
    .filter((number) => inScope(byNumberA.get(number)) || inScope(byNumberB.get(number)))
    .sort((x, y) => x - y);

  let compared = 0;
  for (const number of numbers) {
    const questionA = byNumberA.get(number);
    const questionB = byNumberB.get(number);
    const push: Push = (place, kind, valueA, valueB, position) => {
      entries.push({ number, place, kind, a: valueA, b: valueB, position: position ?? null });
    };
    if (questionA === undefined || questionB === undefined) {
      push(
        WHOLE_QUESTION,
        "구조",
        questionA === undefined ? "없음" : "있음",
        questionB === undefined ? "없음" : "있음",
      );
      continue;
    }
    compared += 1;
    compareQuestion(push, questionA, questionB);
  }

  const counts: Record<DiffKind, number> = { 글자: 0, 띄어쓰기: 0, 구조: 0 };
  for (const entry of entries) counts[entry.kind] += 1;
  return { entries, counts, compared };
}

// ── 찍기 ──────────────────────────────────────────────────────────────

const BEFORE = 6;
const AFTER = 10;

/** 처음 달라지는 자리 둘레의 토막. 잘린 쪽에 `…`를 붙인다. */
function excerpt(text: string, position: number): string {
  const chars = Array.from(text);
  const start = Math.max(0, position - 1 - BEFORE);
  const end = Math.min(chars.length, position - 1 + AFTER);
  return `${start > 0 ? "…" : ""}${chars.slice(start, end).join("")}${end < chars.length ? "…" : ""}`;
}

/**
 * 불일치 하나를 찍을 줄들. 첫 줄은 `<번호>번 <자리> <종류>: …` 꼴이다.
 * 글이면 첫 줄에 처음 달라지는 글자 자리와 그 둘레의 토막을 적고, 이어지는 두 줄에 두 글을 통째로 적는다.
 */
export function formatDiffEntry(entry: DiffEntry): string[] {
  const head = `${entry.number}번 ${entry.place} ${entry.kind}`;
  if (entry.place === WHOLE_QUESTION) {
    return [`${head}: 한쪽에만 있는 문항입니다(A ${entry.a} / B ${entry.b})`];
  }
  if (entry.position === null) return [`${head}: A ${entry.a} / B ${entry.b}`];
  return [
    `${head}: ${entry.position}번째 글자부터 다릅니다(A "${excerpt(entry.a, entry.position)}" / B "${excerpt(entry.b, entry.position)}")`,
    `    A: ${entry.a}`,
    `    B: ${entry.b}`,
  ];
}

/** 마지막 줄: `불일치 N건(글자 a, 띄어쓰기 b, 구조 c), 문항 M개`. M은 번호를 맞춰 견준 문항 수다. */
export function formatDiffSummary(diff: SessionDiff): string {
  const { counts } = diff;
  return `불일치 ${diff.entries.length}건(글자 ${counts.글자}, 띄어쓰기 ${counts.띄어쓰기}, 구조 ${counts.구조}), 문항 ${diff.compared}개`;
}

/**
 * 번호를 맞춰 견준 문항이 하나도 없을 때(`compared`가 0) 찍을 한 줄. 마지막 줄(`formatDiffSummary`) 대신 찍는다.
 * 견줄 범위에 문항이 아예 없었는지, 있었지만 모두 한쪽에만 있었는지를 가려 적는다.
 */
export function formatNothingCompared(diff: SessionDiff, options: DiffOptions = {}): string {
  const head = "견주지 못했습니다: 견준 문항이 없습니다.";
  const scope =
    options.pages === undefined
      ? null
      : `--pages로 준 ${formatNumberList(
          Array.from(options.pages).sort((x, y) => x - y),
          "·",
        )}쪽`;
  const onlyIn = (side: "a" | "b") => {
    const numbers = diff.entries
      .filter((entry) => entry.place === WHOLE_QUESTION && entry[side] === "있음")
      .map((entry) => entry.number);
    return numbers.length === 0 ? "없음" : `${formatNumberList(numbers)}번`;
  };
  if (diff.entries.length === 0) {
    return scope === null
      ? `${head} 두 파일에 문항이 없습니다`
      : `${head} ${scope}에 드는 문항이 A에도 B에도 없습니다`;
  }
  return `${head} ${scope === null ? "" : `${scope}에서 `}두 파일에 번호가 같은 문항이 없습니다(A에만 있는 문항 ${onlyIn("a")}, B에만 있는 문항 ${onlyIn("b")})`;
}
