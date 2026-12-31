import { parseRichText } from "./rich-text.ts";
import { checkNameRules, checkRichTextRules } from "./text-rules.ts";
import type { ContentError, SessionFile, SessionFileResult } from "./types.ts";

// 교시 파일의 검증기. 구조(docs/content-format.md "형식")와 글 규칙("글 규칙")을 본다.
// 어긋난 곳을 모두 모아 돌려준다(첫 오류에서 멈추지 않는다).
// 글 규칙(같은 모양 글자, 공백, 좁은 틈)의 낱낱은 ./text-rules.ts에 있고, 여기서는 글 자리마다 그것을 부른다.

type Rec = Record<string, unknown>;

interface Ctx {
  errors: ContentError[];
  /** 메시지 머리에 붙는 말. 문항 안에서는 `40번: `. */
  label: string;
  /** 글 규칙(./text-rules.ts)을 볼지. 끄면 구조와 글 문법만 본다. */
  textRules: boolean;
}

/** 파일의 맨 위 값 자체가 어긋났을 때의 path. */
const ROOT_PATH = "(맨 위)";

const MISSING = "필요한 키가 없습니다";
const UNKNOWN = "모르는 키입니다";

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function has(obj: Rec, name: string): boolean {
  return Object.hasOwn(obj, name);
}

function key(path: string, name: string): string {
  return path === "" ? name : `${path}.${name}`;
}

function at(path: string, index: number): string {
  return `${path}[${index}]`;
}

/** 메시지에 넣을 값의 짧은 모습. */
function show(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) return String(value);
  const chars = Array.from(json);
  return chars.length > 40 ? `${chars.slice(0, 40).join("")}…` : json;
}

function report(ctx: Ctx, path: string, message: string): void {
  ctx.errors.push({ path: path === "" ? ROOT_PATH : path, message: `${ctx.label}${message}` });
}

/** 객체인지, 필요한 키가 다 있는지, 모르는 키가 없는지 본다. 객체가 아니면 null. */
function expectObject(
  ctx: Ctx,
  value: unknown,
  path: string,
  required: readonly string[],
  optional: readonly string[] = [],
): Rec | null {
  if (!isRecord(value)) {
    report(ctx, path, `객체여야 합니다(지금 ${show(value)})`);
    return null;
  }
  for (const name of required) {
    if (!has(value, name)) report(ctx, key(path, name), MISSING);
  }
  for (const name of Object.keys(value)) {
    if (!required.includes(name) && !optional.includes(name)) {
      report(ctx, key(path, name), UNKNOWN);
    }
  }
  return value;
}

// 아래 read…/check… 함수는 키가 없으면 아무것도 하지 않는다(없다는 오류는 expectObject가 이미 냈다).

function readInt(ctx: Ctx, obj: Rec, path: string, name: string, min: number): number | undefined {
  if (!has(obj, name)) return undefined;
  const value = obj[name];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
    report(ctx, key(path, name), `${min} 이상 정수여야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  return value;
}

function readName(ctx: Ctx, obj: Rec, path: string, name: string): string | undefined {
  if (!has(obj, name)) return undefined;
  const value = obj[name];
  if (typeof value !== "string" || value === "") {
    report(ctx, key(path, name), `비어 있지 않은 문자열이어야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  return value;
}

function checkOneOf(
  ctx: Ctx,
  obj: Rec,
  path: string,
  name: string,
  allowed: readonly (string | number | null)[],
): void {
  if (!has(obj, name)) return;
  const value = obj[name];
  if (!allowed.some((candidate) => candidate === value)) {
    const list = allowed.map((candidate) => JSON.stringify(candidate)).join(", ");
    const tail = allowed.length > 1 ? " 가운데 하나여야 합니다" : "이어야 합니다";
    report(ctx, key(path, name), `${list}${tail}(지금 ${show(value)})`);
  }
}

const SHA256 = /^[0-9a-f]{64}$/;

function checkSha256(ctx: Ctx, obj: Rec, path: string): void {
  if (has(obj, "sha256") && (typeof obj.sha256 !== "string" || !SHA256.test(obj.sha256))) {
    report(ctx, key(path, "sha256"), `소문자 16진수 64자여야 합니다(지금 ${show(obj.sha256)})`);
  }
}

/**
 * 글 자리 하나를 본다: 글(문자열)인지, 글 문법에 맞는지, 글 규칙에 맞는지.
 * 글 문법에 맞으면 그 문자열을 돌려준다(글 규칙에 어긋나도 돌려준다. 부른 쪽의 검사가 이어진다).
 */
function checkRichText(
  ctx: Ctx,
  value: unknown,
  path: string,
  allowEmpty: boolean,
  boxItem = false,
): string | undefined {
  if (typeof value !== "string") {
    report(ctx, path, `글(문자열)이어야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  if (value === "") {
    if (!allowEmpty) report(ctx, path, "비어 있으면 안 됩니다");
    return allowEmpty ? value : undefined;
  }
  const parsed = parseRichText(value);
  if (!parsed.ok) report(ctx, path, `글 문법에 어긋납니다: ${parsed.message}`);
  if (ctx.textRules) {
    for (const message of checkRichTextRules(value, { grammarOk: parsed.ok, boxItem })) {
      report(ctx, path, `글 규칙에 어긋납니다: ${message}`);
    }
  }
  return parsed.ok ? value : undefined;
}

// ── 표 ────────────────────────────────────────────────────────────────

interface Span {
  colSpan: number;
  rowSpan: number;
}

type Interval = [start: number, end: number];

/**
 * 병합을 펼쳐 행마다 채워진 칸 수를 센다. 칸은 그 행에서 비어 있는 가장 왼쪽 자리에 놓인다(HTML 표와 같다).
 * 칸을 하나씩 칠하지 않고 구간으로 셈하므로 colSpan이 아무리 커도 멈추지 않는다.
 */
function layoutTable(
  ctx: Ctx,
  rows: Span[][],
  rowsPath: string,
): { widths: number[]; overlapped: boolean } {
  const occupied: Interval[][] = rows.map(() => []);
  let overlapped = false;

  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      const cellPath = at(at(rowsPath, r), c);
      let start = 0;
      for (const [s, e] of occupied[r]) {
        if (s > start) break;
        start = e;
      }
      const end = start + cell.colSpan;
      if (r + cell.rowSpan > rows.length) {
        report(
          ctx,
          key(cellPath, "rowSpan"),
          `표의 마지막 행을 넘습니다(${r + 1}행에서 ${cell.rowSpan}행을 합쳤는데 표는 ${rows.length}행)`,
        );
      }
      const lastRow = Math.min(r + cell.rowSpan, rows.length);
      for (let rr = r; rr < lastRow; rr += 1) {
        if (occupied[rr].some(([s, e]) => s < end && e > start)) {
          report(ctx, cellPath, "병합한 칸이 다른 칸과 겹칩니다");
          overlapped = true;
          return;
        }
      }
      for (let rr = r; rr < lastRow; rr += 1) {
        occupied[rr].push([start, end]);
        occupied[rr].sort((a, b) => a[0] - b[0]);
      }
    });
  });

  const widths = occupied.map((intervals) => intervals.reduce((sum, [s, e]) => sum + (e - s), 0));
  return { widths, overlapped };
}

/** 표의 몸(headerRows, headerCols, rows)을 본다. 키 검사는 부른 쪽이 이미 했다. */
function checkTableBody(ctx: Ctx, obj: Rec, path: string): void {
  let rowCount: number | undefined;
  let colCount: number | undefined;

  if (has(obj, "rows")) {
    const rowsPath = key(path, "rows");
    const rows = obj.rows;
    if (!Array.isArray(rows) || rows.length === 0) {
      report(ctx, rowsPath, `1행 이상의 배열이어야 합니다(지금 ${show(rows)})`);
    } else {
      rowCount = rows.length;
      let shapeKnown = true;
      const spans: Span[][] = [];
      rows.forEach((row: unknown, r) => {
        const rowPath = at(rowsPath, r);
        if (!Array.isArray(row) || row.length === 0) {
          report(ctx, rowPath, `1칸 이상의 배열이어야 합니다(지금 ${show(row)})`);
          shapeKnown = false;
          return;
        }
        const rowSpans: Span[] = [];
        row.forEach((cell: unknown, c) => {
          const cellPath = at(rowPath, c);
          const cellObj = expectObject(ctx, cell, cellPath, ["text"], ["colSpan", "rowSpan"]);
          if (cellObj === null) {
            shapeKnown = false;
            return;
          }
          if (has(cellObj, "text")) checkRichText(ctx, cellObj.text, key(cellPath, "text"), true);
          // 병합하지 않은 칸에는 colSpan·rowSpan을 적지 않는다. 적었다면 2 이상이다.
          const colSpan = readInt(ctx, cellObj, cellPath, "colSpan", 2);
          const rowSpan = readInt(ctx, cellObj, cellPath, "rowSpan", 2);
          if (
            (has(cellObj, "colSpan") && colSpan === undefined) ||
            (has(cellObj, "rowSpan") && rowSpan === undefined)
          ) {
            shapeKnown = false;
          }
          rowSpans.push({ colSpan: colSpan ?? 1, rowSpan: rowSpan ?? 1 });
        });
        spans.push(rowSpans);
      });

      if (shapeKnown) {
        const { widths, overlapped } = layoutTable(ctx, spans, rowsPath);
        if (!overlapped) {
          if (widths.every((width) => width === widths[0])) {
            colCount = widths[0];
          } else {
            report(
              ctx,
              rowsPath,
              `병합을 펼친 행의 너비가 같지 않습니다(행별 칸 수: ${widths.join(", ")})`,
            );
          }
        }
      }
    }
  }

  const headerRows = readInt(ctx, obj, path, "headerRows", 0);
  if (headerRows !== undefined && rowCount !== undefined && headerRows > rowCount) {
    report(
      ctx,
      key(path, "headerRows"),
      `0 ~ 행 수(${rowCount}) 안이어야 합니다(지금 ${headerRows})`,
    );
  }
  const headerCols = readInt(ctx, obj, path, "headerCols", 0);
  if (headerCols !== undefined && colCount !== undefined && headerCols > colCount) {
    report(
      ctx,
      key(path, "headerCols"),
      `0 ~ 열 수(${colCount}) 안이어야 합니다(지금 ${headerCols})`,
    );
  }
}

// ── 글상자와 블록 ─────────────────────────────────────────────────────

const TABLE_KEYS = ["headerRows", "headerCols", "rows"] as const;

function checkBoxItems(ctx: Ctx, obj: Rec, path: string): void {
  if (!has(obj, "items")) return;
  const itemsPath = key(path, "items");
  const items = obj.items;
  if (!Array.isArray(items) || items.length === 0) {
    report(ctx, itemsPath, `항목이 1개 이상인 배열이어야 합니다(지금 ${show(items)})`);
    return;
  }

  // 바로 앞 항목의 level. 앞 항목의 level을 알 수 없으면 null(견주지 않는다).
  let previous: number | null = null;
  items.forEach((item: unknown, i) => {
    const itemPath = at(itemsPath, i);
    if (!isRecord(item)) {
      report(ctx, itemPath, `객체여야 합니다(지금 ${show(item)})`);
      previous = null;
      return;
    }
    if (item.type === "text") {
      expectObject(ctx, item, itemPath, ["type", "level", "text"]);
      if (has(item, "text")) checkRichText(ctx, item.text, key(itemPath, "text"), false, true);
    } else if (item.type === "table") {
      expectObject(ctx, item, itemPath, ["type", "level", ...TABLE_KEYS]);
      checkTableBody(ctx, item, itemPath);
    } else {
      report(
        ctx,
        key(itemPath, "type"),
        has(item, "type")
          ? `글상자 항목의 type은 "text", "table" 가운데 하나여야 합니다(지금 ${show(item.type)})`
          : MISSING,
      );
      previous = null;
      return;
    }

    const level = readInt(ctx, item, itemPath, "level", 0);
    if (level !== undefined) {
      if (i === 0) {
        if (level !== 0) {
          report(ctx, key(itemPath, "level"), `글상자 첫 항목의 level은 0이어야 합니다(지금 ${level})`);
        }
      } else if (previous !== null && level > previous + 1) {
        report(
          ctx,
          key(itemPath, "level"),
          `바로 앞 항목의 level(${previous}) + 1을 넘을 수 없습니다(지금 ${level})`,
        );
      }
    }
    previous = level ?? null;
  });
}

// 이름은 자료에서 온다. 폴더를 나누는 글자와 점으로 시작하는 이름이 없어 교시 파일의 폴더 밖을 가리킬 수 없다.
const FIGURE_FILE = /^[a-z0-9][a-z0-9-]*\.png$/;

/** 그림 하나(그림 블록, 보기의 그림)의 값을 본다. 파일이 있는지와 해시가 맞는지는 폴더 검사(./figures.ts)가 본다. */
function checkFigure(ctx: Ctx, figure: Rec, path: string): void {
  if (has(figure, "file") && (typeof figure.file !== "string" || !FIGURE_FILE.test(figure.file))) {
    report(
      ctx,
      key(path, "file"),
      `같은 폴더의 PNG 파일 이름이어야 합니다(소문자·숫자·붙임표와 .png. 폴더는 적지 않습니다. 지금 ${show(figure.file)})`,
    );
  }
  checkSha256(ctx, figure, path);
  if (!has(figure, "alt")) return;
  const altPath = key(path, "alt");
  const alt = checkRichText(ctx, figure.alt, altPath, false);
  if (alt === undefined) return;
  const parsed = parseRichText(alt);
  if (alt.trim() === "") report(ctx, altPath, "비어 있으면 안 됩니다");
  else if (parsed.ok && parsed.nodes.some((node) => node.type !== "text")) {
    report(ctx, altPath, "그림을 말로 푼 글에는 태그와 수식을 쓰지 않습니다(m<sup>2</sup>는 제곱미터로 적습니다)");
  } else if (alt.includes("\\$")) {
    // `alt`는 글 문법을 거치지 않고 그대로 화면에 나가 역슬래시까지 읽힌다.
    report(ctx, altPath, "그림을 말로 푼 글에는 \\$를 쓰지 않습니다(\\$70은 70달러로 적습니다)");
  }
}

function checkBlocks(ctx: Ctx, blocks: unknown, path: string): void {
  if (!Array.isArray(blocks)) {
    report(ctx, path, `배열이어야 합니다(없으면 []. 지금 ${show(blocks)})`);
    return;
  }
  blocks.forEach((block: unknown, i) => {
    const blockPath = at(path, i);
    if (!isRecord(block)) {
      report(ctx, blockPath, `객체여야 합니다(지금 ${show(block)})`);
      return;
    }
    if (block.type === "box") {
      expectObject(ctx, block, blockPath, ["type", "items"]);
      checkBoxItems(ctx, block, blockPath);
    } else if (block.type === "table") {
      expectObject(ctx, block, blockPath, ["type", ...TABLE_KEYS], ["border"]);
      if (has(block, "border") && block.border !== false) {
        report(
          ctx,
          key(blockPath, "border"),
          `테두리 없는 표에만 false로 적습니다. 테두리가 있으면 키를 적지 않습니다(지금 ${show(block.border)})`,
        );
      }
      checkTableBody(ctx, block, blockPath);
    } else if (block.type === "footnote") {
      expectObject(ctx, block, blockPath, ["type", "text"]);
      if (has(block, "text")) checkRichText(ctx, block.text, key(blockPath, "text"), false);
      // 자리를 풀어 두면 지문이나 형식에 없는 글을 여기에 적어도 알 수 없다.
      const before: unknown = i === 0 ? undefined : blocks[i - 1];
      const after = isRecord(before) ? before.type : undefined;
      if (after !== "table" && after !== "box" && after !== "footnote") {
        report(ctx, blockPath, '각주("footnote")는 "table"이나 "box", 다른 "footnote" 블록 바로 뒤에만 옵니다');
      }
    } else if (block.type === "figure") {
      expectObject(ctx, block, blockPath, ["type", "file", "sha256", "alt"]);
      checkFigure(ctx, block, blockPath);
    } else {
      report(
        ctx,
        key(blockPath, "type"),
        has(block, "type")
          ? `블록의 type은 "box", "table", "footnote", "figure" 가운데 하나여야 합니다(지금 ${show(block.type)})`
          : MISSING,
      );
    }
  });
}

// ── 문항 ──────────────────────────────────────────────────────────────

const CHOICE_COUNT = 5;
// 보기 머리에 남은 표식 ①~⑤(U+2460~U+2464). 글 가운데의 원문자(조문의 항 번호 등)는 글자 그대로 둔다.
const CHOICE_MARKER_AT_HEAD = /^\s*[\u2460-\u2464]/;

function validQuestionNumber(value: unknown): number | undefined {
  if (!isRecord(value)) return undefined;
  const number = value.number;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 1
    ? number
    : undefined;
}

/** 보기 표식은 보기의 맨 앞에만 온다. 칸으로 나뉜 보기에서는 첫 칸의 머리를 본다. */
function checkChoiceHead(ctx: Ctx, text: string | undefined, path: string): void {
  if (text !== undefined && CHOICE_MARKER_AT_HEAD.test(text)) {
    report(ctx, path, "보기 머리에 보기 표식(①~⑤)을 넣지 않습니다");
  }
}

/** 보기의 열 머리글을 보고 열 수를 돌려준다. 열 수를 알 수 없으면(배열이 아니거나 2개가 안 되면) undefined. */
function checkChoiceHeaders(ctx: Ctx, headers: unknown, path: string): number | undefined {
  if (!Array.isArray(headers)) {
    report(ctx, path, `보기의 열 머리글 2개 이상의 배열이어야 합니다(지금 ${show(headers)})`);
    return undefined;
  }
  headers.forEach((header: unknown, i) => checkRichText(ctx, header, at(path, i), false));
  if (headers.length < 2) {
    report(ctx, path, `보기의 열 머리글은 2개 이상이어야 합니다(지금 ${headers.length}개)`);
    return undefined;
  }
  return headers.length;
}

/** 칸으로 나뉜 보기 하나를 본다. 열 수(`columns`)를 모르면 칸 수는 견주지 않는다. */
function checkChoiceCells(ctx: Ctx, choice: unknown, path: string, columns: number | undefined): void {
  if (!Array.isArray(choice)) {
    report(ctx, path, `choiceHeaders가 있으면 보기는 칸의 배열이어야 합니다(지금 ${show(choice)})`);
    return;
  }
  if (columns !== undefined && choice.length !== columns) {
    report(ctx, path, `칸 수는 choiceHeaders와 같은 ${columns}개여야 합니다(지금 ${choice.length}개)`);
  }
  choice.forEach((cell: unknown, i) => {
    const text = checkRichText(ctx, cell, at(path, i), false);
    if (i === 0) checkChoiceHead(ctx, text, at(path, i));
  });
}

/** 글을 귀로 들을 때 남는 것: 태그를 떼고 글자만 잇는다. 글이 아니거나 글 문법에 어긋나면 null. */
function heardText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const parsed = parseRichText(text);
  if (!parsed.ok) return null;
  return parsed.nodes.map((node) => (node.type === "math" ? node.tex : node.text)).join("");
}

/** 보기의 그림 다섯을 본다. 다섯은 파일이 서로 다르고, 글과 `alt`를 이은 것도 서로 다르다(같으면 귀로 듣는 사람이 가릴 수 없다). */
function checkChoiceFigures(ctx: Ctx, question: Rec, path: string): void {
  const figuresPath = key(path, "choiceFigures");
  const { choiceFigures: figures, choices } = question;
  if (has(question, "choiceHeaders")) {
    report(ctx, figuresPath, "choiceHeaders가 있는 문항에는 보기의 그림을 적지 않습니다");
  }
  if (!Array.isArray(figures)) {
    report(ctx, figuresPath, `보기의 그림 ${CHOICE_COUNT}개의 배열이어야 합니다(지금 ${show(figures)})`);
    return;
  }
  if (figures.length !== CHOICE_COUNT) {
    report(ctx, figuresPath, `보기의 그림은 ${CHOICE_COUNT}개여야 합니다(지금 ${figures.length}개)`);
  }
  const files = new Set<string>();
  const names = new Set<string>();
  figures.forEach((value: unknown, i) => {
    const figurePath = at(figuresPath, i);
    const figure = expectObject(ctx, value, figurePath, ["file", "sha256", "alt"]);
    if (figure === null) return;
    checkFigure(ctx, figure, figurePath);
    if (typeof figure.file === "string") {
      if (files.has(figure.file)) {
        report(ctx, key(figurePath, "file"), `앞 보기와 같은 그림 파일입니다(지금 ${show(figure.file)})`);
      }
      files.add(figure.file);
    }
    const text = heardText(Array.isArray(choices) ? choices[i] : undefined);
    const alt = heardText(figure.alt);
    if (text === null || alt === null) return;
    const name = `${text} ${alt}`.trim();
    if (names.has(name)) report(ctx, key(figurePath, "alt"), "글과 alt가 모두 앞 보기와 같습니다. 그림이 어떻게 다른지 적습니다");
    names.add(name);
  });
}

/**
 * 보기와 보기의 열 머리글을 본다. `choiceHeaders`가 있으면 보기는 칸의 배열이고, 없으면 글이다.
 * 글은 `choiceFigures`가 있을 때만 비어도 되고, 그때도 다섯이 모두 비었거나 모두 있어야 한다(하나만 빠뜨린 것을 잡는다).
 */
function checkChoices(ctx: Ctx, question: Rec, path: string): void {
  const hasHeaders = has(question, "choiceHeaders");
  const hasFigures = has(question, "choiceFigures");
  const columns = hasHeaders
    ? checkChoiceHeaders(ctx, question.choiceHeaders, key(path, "choiceHeaders"))
    : undefined;

  if (!has(question, "choices")) return;
  const choicesPath = key(path, "choices");
  const choices = question.choices;
  if (!Array.isArray(choices)) {
    report(ctx, choicesPath, `보기 ${CHOICE_COUNT}개의 배열이어야 합니다(지금 ${show(choices)})`);
    return;
  }
  if (choices.length !== CHOICE_COUNT) {
    report(ctx, choicesPath, `보기는 ${CHOICE_COUNT}개여야 합니다(지금 ${choices.length}개)`);
  }
  const allEmpty = choices.every((choice: unknown) => choice === "");
  choices.forEach((choice: unknown, i) => {
    const choicePath = at(choicesPath, i);
    if (hasHeaders) {
      checkChoiceCells(ctx, choice, choicePath, columns);
    } else if (Array.isArray(choice)) {
      report(
        ctx,
        choicePath,
        `글(문자열)이어야 합니다. 칸으로 나눈 보기는 choiceHeaders가 있을 때만 적습니다(지금 ${show(choice)})`,
      );
    } else if (hasFigures && choice === "") {
      if (!allEmpty) report(ctx, choicePath, "보기의 글이 일부만 비었습니다. 다섯이 모두 비었거나 모두 있어야 합니다");
    } else {
      checkChoiceHead(ctx, checkRichText(ctx, choice, choicePath, false), choicePath);
    }
  });
}

/** 문항 하나를 본다. 번호끼리의 관계(순서, 중복, 범위)는 부른 쪽이 본다. */
function checkQuestion(
  ctx: Ctx,
  value: unknown,
  path: string,
  pageCount: number | undefined,
): void {
  const question = expectObject(
    ctx,
    value,
    path,
    ["number", "page", "verification", "stem", "blocks", "choices"],
    ["choiceHeaders", "choiceFigures"],
  );
  if (question === null) return;

  const number = readInt(ctx, question, path, "number", 1);

  const page = readInt(ctx, question, path, "page", 1);
  if (page !== undefined && pageCount !== undefined && page > pageCount) {
    report(
      ctx,
      key(path, "page"),
      `1 ~ ${pageCount}(source.pageCount) 안이어야 합니다(지금 ${page})`,
    );
  }

  checkOneOf(ctx, question, path, "verification", ["none", "independent"]);

  if (has(question, "stem")) {
    const stemPath = key(path, "stem");
    const stem = checkRichText(ctx, question.stem, stemPath, false);
    if (
      stem !== undefined &&
      number !== undefined &&
      new RegExp(`^\\s*${number}\\s*\\.(?!\\d)`).test(stem)
    ) {
      report(ctx, stemPath, `지문에 문항 번호(${number}.)를 넣지 않습니다`);
    }
  }

  if (has(question, "blocks")) checkBlocks(ctx, question.blocks, key(path, "blocks"));

  checkChoices(ctx, question, path);
  if (has(question, "choiceFigures")) checkChoiceFigures(ctx, question, path);
}

// ── 파일 ──────────────────────────────────────────────────────────────

const EXAM_ID = /^[a-z][a-z0-9-]*$/;

function checkExam(ctx: Ctx, value: unknown): void {
  const exam = expectObject(ctx, value, "exam", ["id", "name", "year", "round", "publisher"]);
  if (exam === null) return;
  if (has(exam, "id") && (typeof exam.id !== "string" || !EXAM_ID.test(exam.id))) {
    report(
      ctx,
      "exam.id",
      `영문 소문자로 시작하는 소문자·숫자·붙임표여야 합니다(지금 ${show(exam.id)})`,
    );
  }
  readName(ctx, exam, "exam", "name");
  readInt(ctx, exam, "exam", "year", 1);
  readInt(ctx, exam, "exam", "round", 1);
  readName(ctx, exam, "exam", "publisher");
}

function checkSession(ctx: Ctx, value: unknown): void {
  const session = expectObject(ctx, value, "session", ["stage", "period", "form"]);
  if (session === null) return;
  readInt(ctx, session, "session", "stage", 1);
  readInt(ctx, session, "session", "period", 1);
  checkOneOf(ctx, session, "session", "form", ["A", "B", null]);
}

/** source를 보고, 알 수 있으면 쪽수를 돌려준다. */
function checkSource(ctx: Ctx, value: unknown): number | undefined {
  const source = expectObject(ctx, value, "source", [
    "artlSeq",
    "download",
    "sha256",
    "pdf",
    "pageCount",
  ]);
  if (source === null) return undefined;
  readInt(ctx, source, "source", "artlSeq", 1);
  readName(ctx, source, "source", "download");
  checkSha256(ctx, source, "source");
  readName(ctx, source, "source", "pdf");
  return readInt(ctx, source, "source", "pageCount", 1);
}

/** subjects를 보고, 알 수 있으면 마지막 과목의 to(교시의 마지막 문항 번호)를 돌려준다. */
function checkSubjects(ctx: Ctx, value: unknown): number | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    report(ctx, "subjects", `과목이 1개 이상인 배열이어야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  // 바로 앞 과목의 to. 알 수 없으면 null(견주지 않는다).
  let previousTo: number | null = null;
  let lastTo: number | undefined;
  value.forEach((item: unknown, i) => {
    const path = at("subjects", i);
    lastTo = undefined;
    const subject = expectObject(ctx, item, path, ["name", "from", "to"], ["notice"]);
    if (subject === null) {
      previousTo = null;
      return;
    }
    // 과목 이름도 그림에서 옮긴 글이다. 글 문법은 없고 글 규칙만 본다.
    const name = readName(ctx, subject, path, "name");
    if (name !== undefined && ctx.textRules) {
      for (const message of checkNameRules(name)) {
        report(ctx, key(path, "name"), `글 규칙에 어긋납니다: ${message}`);
      }
    }
    if (has(subject, "notice")) checkRichText(ctx, subject.notice, key(path, "notice"), false);
    const from = readInt(ctx, subject, path, "from", 1);
    const to = readInt(ctx, subject, path, "to", 1);
    if (from !== undefined) {
      if (i === 0) {
        if (from !== 1) report(ctx, key(path, "from"), `첫 과목의 from은 1이어야 합니다(지금 ${from})`);
      } else if (previousTo !== null && from !== previousTo + 1) {
        report(
          ctx,
          key(path, "from"),
          `앞 과목의 to(${previousTo}) + 1인 ${previousTo + 1}이어야 합니다(지금 ${from})`,
        );
      }
    }
    if (from !== undefined && to !== undefined && from > to) {
      report(ctx, key(path, "to"), `from(${from}) 이상이어야 합니다(지금 ${to})`);
    }
    previousTo = to ?? null;
    lastTo = to;
  });
  return lastTo;
}

function checkQuestions(
  ctx: Ctx,
  value: unknown,
  pageCount: number | undefined,
  lastNumber: number | undefined,
  complete: unknown,
): void {
  if (!Array.isArray(value)) {
    report(ctx, "questions", `배열이어야 합니다(지금 ${show(value)})`);
    return;
  }

  const seen = new Set<number>();
  let previous: number | undefined;
  value.forEach((item: unknown, i) => {
    const path = at("questions", i);
    const number = validQuestionNumber(item);
    const inQuestion: Ctx = {
      ...ctx,
      label: number === undefined ? "번호를 알 수 없는 문항: " : `${number}번: `,
    };
    checkQuestion(inQuestion, item, path, pageCount);
    if (number === undefined) return;

    const numberPath = key(path, "number");
    if (seen.has(number)) {
      report(inQuestion, numberPath, "같은 번호의 문항이 앞에 있습니다(중복)");
    } else if (previous !== undefined && number < previous) {
      report(inQuestion, numberPath, `번호가 오름차순이 아닙니다(앞 문항이 ${previous}번)`);
    }
    if (lastNumber !== undefined && number > lastNumber) {
      report(
        inQuestion,
        numberPath,
        `1 ~ ${lastNumber}(마지막 과목의 to) 안이어야 합니다(지금 ${number})`,
      );
    }
    seen.add(number);
    previous = number;
  });

  if (complete === true && lastNumber !== undefined) {
    let present = 0;
    for (const number of seen) {
      if (number <= lastNumber) present += 1;
    }
    const missingCount = lastNumber - present;
    if (missingCount > 0) {
      const SHOWN = 10;
      const firstMissing: number[] = [];
      for (let n = 1; n <= lastNumber && firstMissing.length < SHOWN; n += 1) {
        if (!seen.has(n)) firstMissing.push(n);
      }
      const list = `${firstMissing.join(", ")}${missingCount > SHOWN ? ", …" : ""}`;
      report(
        ctx,
        "questions",
        `complete가 true인데 빠진 번호가 ${missingCount}개 있습니다(${list}). 1 ~ ${lastNumber}번이 모두 있어야 합니다`,
      );
    }
  }
}

export interface ValidateOptions {
  /**
   * 글 규칙(같은 모양 글자, 공백, 좁은 틈)을 볼지. 기본은 본다.
   * 두 옮김을 견줄 때(./diff.ts)만 끈다: 글 규칙에 어긋난 옮김도 구조가 맞으면 견줄 수 있어야 한다.
   */
  textRules?: boolean;
}

/**
 * 교시 파일을 검증한다. 맞으면 `SessionFile`로 좁혀 돌려주고, 어긋나면 어긋난 곳을 모두 돌려준다.
 * path는 `questions[18].blocks[0].items[7].headerRows`처럼 키는 점, 배열 자리는 대괄호로 잇는다.
 * 문항 안에서 난 오류의 메시지는 `40번: `으로 시작한다.
 */
export function validateSessionFile(data: unknown, options: ValidateOptions = {}): SessionFileResult {
  const errors: ContentError[] = [];
  const ctx: Ctx = { errors, label: "", textRules: options.textRules ?? true };

  const root = expectObject(
    ctx,
    data,
    "",
    [
      "kind",
      "schemaVersion",
      "exam",
      "session",
      "source",
      "method",
      "complete",
      "subjects",
      "questions",
    ],
    ["note"],
  );
  if (root === null) return { ok: false, errors };

  checkOneOf(ctx, root, "", "kind", ["session"]);
  checkOneOf(ctx, root, "", "schemaVersion", [1]);
  if (has(root, "exam")) checkExam(ctx, root.exam);
  if (has(root, "session")) checkSession(ctx, root.session);
  const pageCount = has(root, "source") ? checkSource(ctx, root.source) : undefined;
  checkOneOf(ctx, root, "", "method", ["image", "text"]);
  if (has(root, "complete") && typeof root.complete !== "boolean") {
    report(ctx, "complete", `true 또는 false여야 합니다(지금 ${show(root.complete)})`);
  }
  if (has(root, "note") && typeof root.note !== "string") {
    report(ctx, "note", `문자열이어야 합니다(지금 ${show(root.note)})`);
  }
  const lastNumber = has(root, "subjects") ? checkSubjects(ctx, root.subjects) : undefined;
  if (has(root, "questions")) {
    checkQuestions(ctx, root.questions, pageCount, lastNumber, root.complete);
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: data as SessionFile };
}
