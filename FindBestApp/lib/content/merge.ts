import {
  diffSessionFiles,
  formatDiffEntry,
  formatDiffSummary,
  formatNothingCompared,
  sessionLabel,
} from "./diff.ts";
import { compareStructure, formatNumberList, type StructurePdf } from "./structure.ts";
import type {
  Block,
  BoxItem,
  ChoiceFigure,
  Question,
  SessionFile,
  Subject,
  TableBody,
  TableCell,
} from "./types.ts";
import { validateSessionFile } from "./validate.ts";

// 쪽 묶음으로 따로 옮긴 부분 파일을 교시 파일 하나로 합치는 일(C-4e).
// 묶음 하나는 옮김(`part-p<AA>-<BB>.json`)과 그것을 보지 않고 따로 옮긴 재옮김(`recheck-p<AA>-<BB>.json`)의 짝이다.
// 준 묶음이 모두 아래를 채울 때만 합친다. 검사는 이미 있는 검증기·구조 견주기·두 옮김 견주기를 그대로 부른다.
//   (가) part와 recheck가 둘 다 교시 파일 형식과 글 규칙에 맞는다(`validateSessionFile`. content:check와 같은 판정).
//   (나) 두 파일의 모든 문항의 `page`가 AA ~ BB 안이다.
//   (다) 두 파일 각각 원본의 구조 요약과 견주어 어긋난 곳이 0이다(`compareStructure`에 AA ~ BB를 더 견줄 쪽으로 준다.
//        content:structure --pages <AA>-<BB>와 같은 판정).
//   (라) 두 파일을 견주어 불일치 0건이고 견준 문항이 1개 이상이다(`diffSessionFiles`. content:diff --pages <AA>-<BB>와 같은 판정).
//   (마) 준 part들의 머리(`exam`, `session`, `source`, `method`, `subjects`)가 모두 같고, 쪽 범위와 문항 번호가 겹치지 않는다.
// 합친 파일의 `verification`은 모두 `"independent"`다. 이 값은 누가 손으로 바꾸지 않고 여기서만 적는다
// (docs/backlog.md "결정"의 사이클 7: 불일치 0건을 기계가 직접 확인한 문항에만 적힌다). part에 적힌 값은 보지 않는다.
//
// 이 모듈은 파일을 읽지도 쓰지도 않는다. 명령은 scripts/content-merge.ts다.

/** 묶음의 쪽 범위(1부터, 양 끝 포함). */
export interface PageRange {
  first: number;
  last: number;
}

const PART_NAME = /^part-p(\d{2})-(\d{2})\.json$/;

/** 사람에게 보일 부분 파일 이름의 꼴. */
export const PART_NAME_SHAPE = "part-p<AA>-<BB>.json";

/** `part-p01-03.json` → `{ first: 1, last: 3 }`. 이 꼴이 아니거나 AA가 0이거나 AA > BB이면 null. */
export function parsePartName(fileName: string): PageRange | null {
  const match = PART_NAME.exec(fileName);
  if (match === null) return null;
  const first = Number(match[1]);
  const last = Number(match[2]);
  return first >= 1 && first <= last ? { first, last } : null;
}

function twoDigits(page: number): string {
  return String(page).padStart(2, "0");
}

/** 묶음 이름: `p01-03`. 어긋난 곳을 알리는 줄의 머리에 쓴다. */
export function bundleId(range: PageRange): string {
  return `p${twoDigits(range.first)}-${twoDigits(range.last)}`;
}

/** 그 묶음의 옮김 파일 이름: `part-p01-03.json`. */
export function partFileName(range: PageRange): string {
  return `part-${bundleId(range)}.json`;
}

/** 그 묶음의 재옮김 파일 이름: `recheck-p01-03.json`. part와 같은 폴더에 있다. */
export function recheckFileName(range: PageRange): string {
  return `recheck-${bundleId(range)}.json`;
}

/** 마지막 줄에 적는 쪽 범위: 한 쪽이면 `1`, 여러 쪽이면 `5-6`. */
function rangeLabel(range: PageRange): string {
  return range.first === range.last ? String(range.first) : `${range.first}-${range.last}`;
}

function pagesOf(range: PageRange): number[] {
  const pages: number[] = [];
  for (let page = range.first; page <= range.last; page += 1) pages.push(page);
  return pages;
}

/** 묶음 하나의 입력. `part`와 `recheck`는 파일을 JSON으로 푼 값이다(형식은 여기서 본다). */
export interface MergeBundle {
  range: PageRange;
  part: unknown;
  recheck: unknown;
}

/** 원본의 구조 요약을 `source.sha256`과 `source.pdf`로 찾는 일. 명령은 scripts/content-files.ts의 `findStructure`를 준다. */
export type StructureFinder = (
  sha256: string,
  pdfName: string,
) => { ok: true; pdf: StructurePdf } | { ok: false; reason: string };

/** 합치지 못한 까닭 하나. `where`는 묶음 이름(`p05-06`)이거나 `합친 결과`다. */
export interface MergeProblem {
  where: string;
  reason: string;
}

/** 합친 결과에서 난 어긋남의 `where`. */
export const MERGED_RESULT = "합친 결과";

/** 통과한 묶음 하나. */
export interface MergedBundle {
  range: PageRange;
  /** 그 묶음의 문항 번호(오름차순). */
  numbers: number[];
}

export type MergeResult =
  | {
      ok: true;
      /** 합친 교시 파일. */
      file: SessionFile;
      /** 파일에 쓸 글(2칸 들여쓰기, 끝 줄바꿈 하나). 같은 입력이면 바이트까지 같다. */
      text: string;
      /** 합친 묶음(첫 쪽 오름차순). */
      bundles: MergedBundle[];
      /** 1 ~ 마지막 과목의 `to` 가운데 없는 번호의 수. */
      missing: number;
    }
  | { ok: false; problems: MergeProblem[] };

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 두 JSON 값이 같은지(객체의 키 순서는 보지 않는다). */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameJson(item, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keysA = Object.keys(a);
    if (keysA.length !== Object.keys(b).length) return false;
    return keysA.every((name) => Object.hasOwn(b, name) && sameJson(a[name], b[name]));
  }
  return a === b;
}

/** 형식을 통과하지 못한 파일에서도 읽을 수 있는 만큼 문항 번호를 읽는다(번호 겹침과 덮어쓰기 보호에 쓴다). */
function looseNumbers(data: unknown): number[] | null {
  if (!isRecord(data) || !Array.isArray(data.questions)) return null;
  const numbers: number[] = [];
  for (const question of data.questions as unknown[]) {
    if (!isRecord(question) || typeof question.number !== "number") return null;
    if (!Number.isSafeInteger(question.number)) return null;
    numbers.push(question.number);
  }
  return numbers;
}

function sortedUnique(numbers: readonly number[]): number[] {
  return Array.from(new Set(numbers)).sort((a, b) => a - b);
}

// ── 묶음 하나의 검사: (가) ~ (라) ─────────────────────────────────────

type Side = "part" | "recheck";

/**
 * 묶음의 한쪽 파일을 본다: (가) 형식과 글 규칙, (나) 쪽 범위, (다) 원본의 구조.
 * 형식에 맞으면 그 파일을 돌려준다((나)·(다)에 어긋나도 돌려준다. 두 파일 견주기가 이어진다).
 */
function checkSide(
  side: Side,
  data: unknown,
  range: PageRange,
  findStructure: StructureFinder,
  report: (reason: string) => void,
): SessionFile | null {
  const result = validateSessionFile(data);
  if (!result.ok) {
    const first = result.errors[0];
    report(
      `${side}가 교시 파일 형식이나 글 규칙에 어긋납니다(${result.errors.length}건. 첫 오류: ${first.path}: ${first.message}). npm run content:check로 봅니다`,
    );
    return null;
  }
  const file = result.value;

  const outside = file.questions.filter(
    (question) => question.page < range.first || question.page > range.last,
  );
  if (outside.length > 0) {
    const list = outside.map((question) => `${question.number}번 ${question.page}쪽`).join(", ");
    report(`${side}에 쪽 범위(${rangeLabel(range)}쪽) 밖의 문항이 있습니다(${list})`);
  }

  const pageCount = file.source.pageCount;
  if (range.last > pageCount) {
    report(
      `${side}의 구조를 견주지 못했습니다: 쪽 범위(${rangeLabel(range)}쪽)가 1 ~ ${pageCount}(source.pageCount) 밖입니다`,
    );
    return file;
  }
  const found = findStructure(file.source.sha256, file.source.pdf);
  if (!found.ok) {
    report(`${side}의 구조를 견주지 못했습니다: ${found.reason}`);
    return file;
  }
  const comparison = compareStructure(file, found.pdf, { extraPages: pagesOf(range) });
  for (const mismatch of comparison.mismatches) report(`${side} 구조: ${mismatch.line}`);
  return file;
}

/** 묶음 하나의 (가) ~ (라)를 본다. 형식에 맞은 part를 돌려준다(없으면 null). */
function checkBundle(
  bundle: MergeBundle,
  findStructure: StructureFinder,
  report: (reason: string) => void,
): SessionFile | null {
  const part = checkSide("part", bundle.part, bundle.range, findStructure, report);
  const recheck = checkSide("recheck", bundle.recheck, bundle.range, findStructure, report);
  if (part === null || recheck === null) return part;

  if (sessionLabel(part) !== sessionLabel(recheck)) {
    report(
      `part와 recheck가 서로 다른 교시의 파일입니다(part ${sessionLabel(part)} / recheck ${sessionLabel(recheck)})`,
    );
    return part;
  }
  const options = { pages: new Set(pagesOf(bundle.range)) };
  const diff = diffSessionFiles(part, recheck, options);
  if (diff.compared === 0) {
    report(`part(A)와 recheck(B)를 ${formatNothingCompared(diff, options)}`);
  } else if (diff.entries.length > 0) {
    // 불일치마다 첫 줄(번호·자리·종류)만 적는다. 두 글 전체는 content:diff가 보여 준다.
    for (const entry of diff.entries) report(`part(A)와 recheck(B): ${formatDiffEntry(entry)[0]}`);
    report(`part와 recheck가 같지 않습니다: ${formatDiffSummary(diff)}. npm run content:diff로 봅니다`);
  }
  return part;
}

// ── 묶음끼리의 검사: (마) ─────────────────────────────────────────────

const HEAD_KEYS = ["exam", "session", "source", "method", "subjects"] as const;

/** 묶음끼리 머리, 쪽 범위, 문항 번호를 견준다. `bundles`는 첫 쪽 오름차순이다. */
function checkAcross(
  bundles: readonly MergeBundle[],
  report: (bundle: MergeBundle, reason: string) => void,
): void {
  const reference = bundles.find((bundle) => isRecord(bundle.part));
  for (const bundle of bundles) {
    if (bundle === reference || reference === undefined) continue;
    const head = bundle.part;
    const referenceHead = reference.part;
    if (!isRecord(head) || !isRecord(referenceHead)) continue;
    const different = HEAD_KEYS.filter((name) => !sameJson(head[name], referenceHead[name]));
    if (different.length > 0) {
      report(
        bundle,
        `part의 머리가 ${bundleId(reference.range)}의 part와 다릅니다(${different.join(", ")})`,
      );
    }
  }

  bundles.forEach((bundle, j) => {
    for (const earlier of bundles.slice(0, j)) {
      if (bundle.range.first <= earlier.range.last && earlier.range.first <= bundle.range.last) {
        report(bundle, `쪽 범위가 ${bundleId(earlier.range)}의 쪽 범위와 겹칩니다`);
      }
      const mine = new Set(looseNumbers(bundle.part) ?? []);
      const shared = sortedUnique((looseNumbers(earlier.part) ?? []).filter((n) => mine.has(n)));
      if (shared.length > 0) {
        report(
          bundle,
          `문항 번호가 ${bundleId(earlier.range)}의 part와 겹칩니다(${formatNumberList(shared)}번)`,
        );
      }
    }
  });
}

// ── 합친 파일 만들기 ──────────────────────────────────────────────────

// 키를 정해진 순서(docs/content-format.md "형식"의 예, 표본과 같다)로 다시 적는다.
// part에 키가 어떤 순서로 적혀 있든 같은 내용이면 같은 바이트가 나온다.

function canonicalCell(cell: TableCell): TableCell {
  const out: TableCell = { text: cell.text };
  if (cell.colSpan !== undefined) out.colSpan = cell.colSpan;
  if (cell.rowSpan !== undefined) out.rowSpan = cell.rowSpan;
  return out;
}

function canonicalTable(table: TableBody): TableBody {
  return {
    headerRows: table.headerRows,
    headerCols: table.headerCols,
    rows: table.rows.map((row) => row.map(canonicalCell)),
  };
}

function canonicalItem(item: BoxItem): BoxItem {
  if (item.type === "table") return { type: "table", level: item.level, ...canonicalTable(item) };
  return { type: "text", level: item.level, text: item.text };
}

function canonicalFigure(figure: ChoiceFigure): ChoiceFigure {
  return { file: figure.file, sha256: figure.sha256, alt: figure.alt };
}

function canonicalBlock(block: Block): Block {
  if (block.type === "table") {
    const border = block.border === undefined ? {} : { border: block.border };
    return { type: "table", ...border, ...canonicalTable(block) };
  }
  if (block.type === "footnote") return { type: "footnote", text: block.text };
  if (block.type === "figure") return { type: "figure", ...canonicalFigure(block) };
  return { type: "box", items: block.items.map(canonicalItem) };
}

function mergedQuestion(question: Question): Question {
  const head = {
    number: question.number,
    page: question.page,
    verification: "independent" as const,
    stem: question.stem,
    blocks: question.blocks.map(canonicalBlock),
  };
  if (question.choiceHeaders === undefined) {
    const { choices, choiceFigures } = question;
    return {
      ...head,
      choices: [...choices],
      ...(choiceFigures === undefined ? {} : { choiceFigures: choiceFigures.map(canonicalFigure) }),
    };
  }
  return {
    ...head,
    choiceHeaders: [...question.choiceHeaders],
    choices: question.choices.map((cells) => [...cells]),
  };
}

function canonicalSubject(subject: Subject): Subject {
  const out: Subject = { name: subject.name, from: subject.from, to: subject.to };
  if (subject.notice !== undefined) out.notice = subject.notice;
  return out;
}

/** 머리는 `head`의 것(`note`는 뺀다), 문항은 `questions`를 번호 순으로 놓은 교시 파일. */
function buildMerged(head: SessionFile, questions: readonly Question[]): SessionFile {
  const sorted = [...questions].sort((a, b) => a.number - b.number).map(mergedQuestion);
  const lastNumber = head.subjects[head.subjects.length - 1].to;
  const present = new Set(sorted.map((question) => question.number));
  let complete = true;
  for (let number = 1; number <= lastNumber; number += 1) {
    if (!present.has(number)) complete = false;
  }
  const { exam, session, source } = head;
  return {
    kind: "session",
    schemaVersion: 1,
    exam: {
      id: exam.id,
      name: exam.name,
      year: exam.year,
      round: exam.round,
      publisher: exam.publisher,
    },
    session: { stage: session.stage, period: session.period, form: session.form },
    source: {
      artlSeq: source.artlSeq,
      download: source.download,
      sha256: source.sha256,
      pdf: source.pdf,
      pageCount: source.pageCount,
    },
    method: head.method,
    complete,
    subjects: head.subjects.map(canonicalSubject),
    questions: sorted,
  };
}

/** 교시 파일을 파일에 쓸 글로 바꾼다: 2칸 들여쓰기, 끝 줄바꿈 하나. */
export function serializeSessionFile(file: SessionFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * 묶음들을 검사하고 합친다. 하나라도 어긋나면 합치지 않고 어긋난 것을 모두 돌려준다.
 * 묶음을 준 순서는 결과에 영향을 주지 않는다(첫 쪽 순으로 놓고 본다).
 */
export function mergeParts(
  given: readonly MergeBundle[],
  findStructure: StructureFinder,
): MergeResult {
  const bundles = [...given].sort(
    (a, b) => a.range.first - b.range.first || a.range.last - b.range.last,
  );
  if (bundles.length === 0) {
    return { ok: false, problems: [{ where: "묶음", reason: "합칠 묶음이 없습니다" }] };
  }

  const problems: MergeProblem[] = [];
  const parts: SessionFile[] = [];
  for (const bundle of bundles) {
    const where = bundleId(bundle.range);
    const part = checkBundle(bundle, findStructure, (reason) => problems.push({ where, reason }));
    if (part !== null) parts.push(part);
  }
  checkAcross(bundles, (bundle, reason) => problems.push({ where: bundleId(bundle.range), reason }));
  if (problems.length > 0) {
    // 묶음 순서대로 모아 보인다(묶음 안에서는 찾은 순서).
    const order = bundles.map((bundle) => bundleId(bundle.range));
    problems.sort((a, b) => order.indexOf(a.where) - order.indexOf(b.where));
    return { ok: false, problems };
  }

  // 여기까지 왔으면 모든 part가 형식에 맞고 머리가 같고 번호가 겹치지 않는다.
  const file = buildMerged(
    parts[0],
    parts.flatMap((part) => part.questions),
  );
  const text = serializeSessionFile(file);

  // 쓰기 전에 쓸 글을 다시 읽어 형식과 구조를 한 번 더 본다.
  const report = (reason: string) => problems.push({ where: MERGED_RESULT, reason });
  const again = validateSessionFile(JSON.parse(text));
  if (!again.ok) {
    for (const error of again.errors) report(`${error.path}: ${error.message}`);
    return { ok: false, problems };
  }
  const found = findStructure(file.source.sha256, file.source.pdf);
  if (!found.ok) {
    report(`구조를 견주지 못했습니다: ${found.reason}`);
    return { ok: false, problems };
  }
  // complete가 true이면 compareStructure가 1 ~ source.pageCount 모든 쪽을 견준다.
  // false이면 준 묶음의 쪽을 모두 견준다(묶음을 이어 놓았을 때 page가 번호 순서에서 줄어드는 곳도 여기서 잡힌다).
  const comparison = compareStructure(again.value, found.pdf, {
    extraPages: bundles.flatMap((bundle) => pagesOf(bundle.range)),
  });
  for (const mismatch of comparison.mismatches) report(`구조: ${mismatch.line}`);
  if (problems.length > 0) return { ok: false, problems };

  const lastNumber = file.subjects[file.subjects.length - 1].to;
  return {
    ok: true,
    file,
    text,
    bundles: bundles.map((bundle, i) => ({
      range: bundle.range,
      numbers: parts[i].questions.map((question) => question.number),
    })),
    missing: lastNumber - file.questions.length,
  };
}

// ── 덮어쓰기 보호 ─────────────────────────────────────────────────────

/**
 * 이미 있는 파일(`existing`: JSON으로 푼 값)을 합친 결과로 덮어써도 되는지 본다. 되면 null, 안 되면 까닭.
 * 이미 있는 파일의 문항 번호 가운데 합친 결과에 없는 것이 있으면 안 된다(앞 묶음을 빼먹고 합친 것이다).
 * 어떤 문항이 들었는지 알 수 없는 파일과 다른 교시의 파일도 덮어쓰지 않는다.
 */
export function overwriteProblem(existing: unknown, merged: SessionFile): string | null {
  const numbers = looseNumbers(existing);
  if (numbers === null || !isRecord(existing)) {
    return "이미 있는 파일이 교시 파일 꼴이 아니어서 어떤 문항이 들었는지 알 수 없습니다";
  }
  if (!sameJson(existing.exam, merged.exam) || !sameJson(existing.session, merged.session)) {
    return `이미 있는 파일의 exam·session이 합친 결과(${sessionLabel(merged)})와 다릅니다. 다른 교시의 파일입니다`;
  }
  const present = new Set(merged.questions.map((question) => question.number));
  const lost = sortedUnique(numbers.filter((number) => !present.has(number)));
  if (lost.length > 0) {
    return `이미 있는 파일의 문항 가운데 합친 결과에 없는 번호가 있습니다(${formatNumberList(lost)}번, ${lost.length}개). 앞 묶음의 part를 빼먹지 않았는지 봅니다`;
  }
  return null;
}

// ── 찍기 ──────────────────────────────────────────────────────────────

/** 어긋난 것 하나를 찍을 줄: `p05-06: <까닭>`. */
export function formatMergeProblem(problem: MergeProblem): string {
  return `${problem.where}: ${problem.reason}`;
}

/** 통과한 묶음 하나를 찍을 줄: `p05-06: 통과(문항 10개: 31~40번. part와 recheck 불일치 0건)`. */
export function formatMergedBundle(bundle: MergedBundle): string {
  return `${bundleId(bundle.range)}: 통과(문항 ${bundle.numbers.length}개: ${formatNumberList(bundle.numbers)}번. part와 recheck 불일치 0건)`;
}

/** 마지막 줄: `합친 묶음 2개(1, 5-6쪽), 문항 19개, 빠진 번호 61개, complete: false`. */
export function formatMergeSummary(result: Extract<MergeResult, { ok: true }>): string {
  const ranges = result.bundles.map((bundle) => rangeLabel(bundle.range)).join(", ");
  return `합친 묶음 ${result.bundles.length}개(${ranges}쪽), 문항 ${result.file.questions.length}개, 빠진 번호 ${result.missing}개, complete: ${result.file.complete}`;
}
