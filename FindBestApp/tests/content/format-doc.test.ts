// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateAnswersFile, validateExamDefinition, validateSessionFile } from "@/lib/content";
import {
  answersDraft,
  type Draft,
  examDefinitionDraft,
  getAt,
  ROOT,
  sampleDraft,
  setAt,
} from "./helpers";
import { readJson, STRUCTURE_PATHS } from "./helpers";

// docs/content-format.md의 "글 규칙" 절이 검증기와 어긋나지 않는지 본다(C-2b 수용 기준 9).
// 옮기는 사람은 이 절만 읽고 옮기므로, 절에 적힌 코드와 예가 실제 검사와 같아야 한다.

const doc = readFileSync(path.join(ROOT, "docs", "content-format.md"), "utf8");

/** `## 글 규칙`부터 다음 `## ` 제목 앞(없으면 글 끝)까지. */
function ruleSection(): string {
  const start = doc.indexOf("\n## 글 규칙\n");
  if (start === -1) throw new Error('"## 글 규칙" 절이 없다');
  const next = doc.indexOf("\n## ", start + 1);
  return doc.slice(start, next === -1 ? undefined : next);
}
const section = ruleSection();

/** "### 3."의 번호 붙은 항목 하나(아래에 딸린 줄까지). */
function manualItem(number: number): string {
  const found = section
    .slice(section.indexOf("### 3."))
    .split(/\n(?=\d+\. \*\*|\n)/)
    .filter((text) => text.startsWith(`${number}. **`));
  if (found.length !== 1) throw new Error(`3의 ${number}번 항목이 ${found.length}개다`);
  return found[0];
}

const STEM = "questions[0].stem";

function stemMessages(stem: string): string[] {
  const draft = sampleDraft();
  setAt(draft, STEM, stem);
  const result = validateSessionFile(draft);
  return result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);
}

test("예 글자열이 절에 글자 그대로 있다", () => {
  for (const piece of [
    "`1,200m<sup>2</sup>의 매장`",
    "`기호1에`",
    "`C동 320번지`",
    "`얼마인가?(단,`",
    "`양도당시(2026.10.18.)`",
    "`( ㄱ )`",
    "`1/2지분`",
    "`100{,}000{,}000`",
    "`[IV]`",
    "`60%를`",
    "`2026.06.01.~2026.10.31.`",
    "U+00B7",
    "`$…$`",
    "`+`·`×`",
    "원문자는 글자 그대로",
    "옮기지 말고 보고한다",
  ]) {
    expect(section, piece).toContain(piece);
  }
});

describe("대표 글자 표", () => {
  // `| 종류 | 대표 | 잡는 코드 | 보는 곳 |` 표의 몸 15줄.
  const rows = section
    .slice(section.indexOf("| 종류 | 대표"), section.indexOf("### 2."))
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| 종류 "))
    .map((line) => line.split(" | ").map((cell) => cell.replace(/^\| | \|$/g, "")));

  test("표 A의 모든 줄이 있다(로마 숫자 포함)", () => {
    expect(rows.map((cells) => cells[0])).toEqual([
      "가운뎃점",
      "붙임표·줄표·빼기",
      "물결표",
      "동그라미 머리 기호",
      "작은따옴표",
      "큰따옴표",
      "낫표",
      "위첨자·단위",
      "원화 기호",
      "도·섭씨",
      "곱셈표",
      "전각 영숫자·부호",
      "로마 숫자",
      "공백",
      "그 밖",
    ]);
    for (const cells of rows) expect(cells).toHaveLength(4);
  });

  const caught = rows.flatMap(([kind, , codes]) =>
    Array.from(codes.matchAll(/U\+([0-9A-F]{4})(?:~U\+([0-9A-F]{4}))?/g), (match) => ({
      kind,
      written: match[0],
      from: Number.parseInt(match[1], 16),
      to: Number.parseInt(match[2] ?? match[1], 16),
    })),
  );

  test("잡는 코드가 수용 기준의 표 A만큼 적혀 있다", () => {
    // 낱개 코드와 범위를 합친 개수: 가운뎃점 8, 붙임표 4, 물결표 3, 동그라미 4, 작은따옴표 4, 큰따옴표 2,
    // 낫표 2, 위첨자·단위 5, 원화 1, 도·섭씨 3, 전각 1, 로마 숫자 1, 공백 8, 그 밖 3.
    expect(caught).toHaveLength(49);
  });

  test.each(caught)("$kind: 표에 적힌 $written(범위면 양 끝)을 검증기가 잡는다", ({ from, to }) => {
    for (const cp of new Set([from, to])) {
      const name = `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
      const [first, ...rest] = Array.from(getAt(sampleDraft(), STEM) as string);
      const messages = stemMessages(first + String.fromCodePoint(cp) + rest.join(""));
      expect(messages.filter((message) => message.includes(name)), name).toHaveLength(1);
    }
  });

  test("대표 칸에 적힌 글자는 걸리지 않는다", () => {
    // `<sup>`·`<sub>`는 태그 이름만 적은 것이라 뺀다(쓰는 꼴은 `m<sup>2</sup>`로 따로 적혀 있다).
    const representatives = rows
      .flatMap(([, representative]) =>
        Array.from(representative.matchAll(/`([^`]+)`/g), (match) => match[1]),
      )
      .filter((piece) => piece !== "<sup>" && piece !== "<sub>");
    expect(representatives).toContain("·");
    expect(representatives).toContain("「");
    expect(representatives).toContain("m<sup>2</sup>");
    // 공백으로 이으면 물결표 옆 공백에 걸리므로 한글 한 글자로 잇는다.
    expect(stemMessages(representatives.join("와"))).toEqual([]);
  });
});

describe("공백과 좁은 틈 표", () => {
  // `| 규칙 | 오류인 꼴 | 바른 꼴 | 보는 곳 |` 표에서 코드 글(`…`)로 적은 예를 꺼낸다.
  const rows = section
    .slice(section.indexOf("| 규칙 | 오류인 꼴"), section.indexOf("### 3."))
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| 규칙 "))
    .map((line) => line.split(" | ").map((cell) => cell.replace(/^\| | \|$/g, "")));
  const examples = (cell: string) => Array.from(cell.matchAll(/`([^`]+)`/g), (match) => match[1]);

  test("공백, %, 단위, 물결표, 빈 괄호, 수식 쉼표, NFC 줄이 있다", () => {
    expect(rows).toHaveLength(12);
    const heads = rows.map((cells) => cells[0]).join("\n");
    for (const word of ["공백", "`%`", "단위", "도(`°`)", "원화 기호", "글자 `$`", "곱셈표", "물결표", "빈 괄호", "수식 쉼표", "NFC"]) {
      expect(heads).toContain(word);
    }
    expect(rows.map((cells) => cells[3])).toEqual([
      "글 전체",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 안",
      "수식 안",
      "글 전체",
    ]);
  });

  test("'오류인 꼴'에 적은 예는 모두 걸리고 '바른 꼴'에 적은 예는 모두 통과한다", () => {
    // NFC 줄의 예는 코드로 적혀 있어(코드 글이 `e` 하나뿐) 여기서 빼고 text-rules.test.ts에서 본다.
    const checked = rows.slice(0, 10);
    const wrong = checked.flatMap((cells) => examples(cells[1]));
    const right = checked.flatMap((cells) => examples(cells[2]));
    expect(wrong.length).toBeGreaterThanOrEqual(12);
    expect(right.length).toBeGreaterThanOrEqual(10);
    for (const text of wrong) {
      expect({ text, caught: stemMessages(text).length > 0 }).toEqual({ text, caught: true });
    }
    for (const text of right.filter((example) => example !== '""')) {
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });
});

// 절에 적힌 예(inDoc)와, 그것을 글 하나로 만든 것(text). 어느 쪽으로 적어도 검증기는 통과시킨다.
test.each([
  { inDoc: "`1,200m<sup>2</sup>의 매장`", text: "임대면적 1,200m<sup>2</sup>의 매장" },
  { inDoc: "`100m<sup>2</sup> 이하`", text: "100m<sup>2</sup> 이하" },
  { inDoc: "`기호1에`", text: "거래사례 기호1에 비해" },
  { inDoc: "`C동 320번지`", text: "C동 320번지" },
  { inDoc: "`얼마인가?(단,`", text: "얼마인가?(단, 주어진 조건에 한함)" },
  { inDoc: "`양도당시(2026.10.18.)`", text: "양도당시(2026.10.18.)" },
  { inDoc: "`( )`, 기호가 든 괄호는 `( ㄱ )`", text: "( )에 들어갈 ( ㄱ )" },
  { inDoc: "`1/2지분`", text: "1/2지분의 60%를" },
  {
    inDoc: "`임대보증금 + 월 단위의 차임액 × ( ㄱ )`",
    text: "임대보증금 + 월 단위의 차임액 × ( ㄱ )",
  },
  { inDoc: "`100{,}000{,}000`", text: "$\\frac{100{,}000{,}000}{1+0.05/12}$" },
  { inDoc: "`제3조 ① 임대인은 ③의 경우`", text: "제3조 ① 임대인은 ③의 경우" },
  { inDoc: "`[IV]`, `[I]`", text: "[IV]에 해당하는 [I]" },
  { inDoc: "`ㄱ. 「주택법」상`", text: "ㄱ. 「주택법」상 조정대상지역" },
])("'검증기가 잡지 못하는 것'의 예 $inDoc: 절에 있고 검증기를 통과한다", ({ inDoc, text }) => {
  const manual = section.slice(section.indexOf("### 3."));
  expect(manual).toContain(inDoc);
  expect(stemMessages(text)).toEqual([]);
});

test('"글 문법" 문구가 구현과 같다: 공백이 낀 태그 꼴과 홀로 선 $는 오류다', () => {
  const grammar = doc.split("\n").find((line) => line.startsWith("- **글 문법**"));
  expect(grammar).toBeDefined();
  expect(grammar).toContain("`<u >`·`<br />`처럼 이름 뒤에 공백이 낀 꼴도 태그로 보고 오류다");
  for (const text of ["<u >틀린</u>", "첫 줄<br />둘째 줄", "US$100"]) {
    expect({ text, caught: stemMessages(text).length }).toEqual({ text, caught: 1 });
  }
  expect(stemMessages("A < B > C & D")).toEqual([]);
});

test("글자 $를 적는 법: 문법이 `\\$`와 JSON의 꼴과 못 쓰는 자리를 말하고, 적힌 예가 검증기와 같다(S-7a-4 수용 기준 8)", () => {
  const start = doc.indexOf("- **글 문법**");
  const grammar = doc.slice(start, doc.indexOf("\n- ", start));
  expect(grammar).toContain("**글자 `$`는 `\\$`로 적는다**");
  expect(grammar).toContain("수식, 태그, 그림의 `alt` 안에는 쓰지 못한다");

  // JSON에 적힌 꼴: 앞의 것은 읽으면 `\$70`이고 뒤의 것은 JSON이 아니다.
  const [right, wrong] = Array.from(grammar.matchAll(/`("[^`]+")`/g), (match) => match[1]);
  expect(JSON.parse(right)).toBe("\\$70");
  expect(() => JSON.parse(wrong)).toThrow(SyntaxError);

  const line = grammar.split("\n").find((text) => text.startsWith("  - 예(지어낸 것): ")) ?? "";
  const examples = Array.from(line.matchAll(/`([^`]+)`/g), (match) => match[1]);
  expect(examples).toHaveLength(4);
  for (const text of examples) {
    expect(text).toContain("\\$");
    expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
  }
  for (const text of ["$a\\$", "<u>\\$70</u>"]) {
    expect(grammar).toContain(`\`${text}\``);
    expect({ text, caught: stemMessages(text).length }).toEqual({ text, caught: 1 });
  }

  const item = manualItem(9);
  expect(item).toContain("**원문의 `$` 글자는 `\\$`로 적는다**");
  expect(stemMessages(/`([^`]+)`\(지어낸 예\)/.exec(item)?.[1] ?? "$")).toEqual([]);
  expect(doc).not.toMatch(/`\$` 글자 자체를 적는 방법/);
});

describe("C-4a에서 고친 두 군데(수용 기준 12)", () => {
  test("% 줄: 표와 정규식 설명이 구현과 같다", () => {
    const narrow = section.slice(section.indexOf("### 2."), section.indexOf("### 3."));
    expect(narrow).toContain("| 숫자나 닫는 괄호 `)` 뒤의 `%` 앞을 띄지 않는다 |");
    expect(narrow).toContain("정규식 `(?<=[0-9)]) %`로 본다");
    expect(narrow).toContain("공백 앞 글자가 숫자이거나 닫는 괄호 `)`일 때만 오류다");
    for (const piece of ["`(단위: %)`", "`비율 %`", "`(단위:%)`", "`60 %를`", "`( ㄱ ) %`"]) {
      expect(narrow, piece).toContain(piece);
    }
    // 문서에 적힌 정규식으로 가른 결과와 검증기가 가른 결과가 같다.
    const written = /정규식 `(\(\?<=[^`]+)`로 본다/.exec(narrow);
    expect(written).not.toBeNull();
    const pattern = new RegExp(written?.[1] ?? "");
    for (const text of ["60 %를", "( ㄱ ) %", "(단위: %)", "비율 %", "(단위:%)", "60%를", "$x$ %"]) {
      expect({ text, caught: stemMessages(text).length > 0 }).toEqual({ text, caught: pattern.test(text) });
    }
    expect(stemMessages("60 %를")).toHaveLength(1);
    expect(stemMessages("( ㄱ ) %")).toHaveLength(1);
    expect(stemMessages("(단위: %)")).toEqual([]);
  });

  test("규칙 10: 머리 기호 뒤는 원문 간격과 관계없이 한 칸 띈다", () => {
    const manual = section.slice(section.indexOf("### 3."));
    expect(manual).toContain(
      "10. **머리 기호(`○`, `-`, `ㄱ.`, `1.`, `가.`) 뒤는 원문 간격과 관계없이 한 칸 띈다.**",
    );
    expect(manual).not.toContain("보통 띄어쓰기");
  });

  test("문서 머리가 절차 문서(docs/transcription.md)를 가리킨다", () => {
    const head = doc.slice(0, doc.indexOf("\n## 형식\n"));
    expect(head).toContain("`docs/transcription.md`");
  });
});

describe("표 아래의 각주(C-2g 수용 기준 10)", () => {
  const start = doc.indexOf("\n- `blocks`는 지문과 보기 사이에");
  const text = doc.slice(start, doc.indexOf("\n- `box.items`는", start));

  test("blocks 줄이 세 종류와 각주의 자리, 적는 법, 글상자 안의 각주를 말한다", () => {
    expect(start).toBeGreaterThan(-1);
    for (const piece of [
      "종류는 넷이다: `box`",
      "`table`(글상자 밖의 표",
      "`footnote`(그 표나 글상자 바로 뒤에 테두리 없이 이어지는 글",
      "**`table`이나 `box`, 다른 `footnote` 블록 바로 뒤에만 온다.**",
      "번호나 머리 기호마다 블록 하나씩, 위에서부터 적는다",
      "떼지 않고 그 뒤는 한 칸 띈다",
      "`값<sup>1)</sup>`",
      "글상자 안의 표 아래에 있는 각주는 이 블록이 아니다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("예는 검증기를 통과하고, 적힌 오류 줄은 검증기가 내는 줄이다", () => {
    const example: Draft = JSON.parse(/```json\n([\s\S]*?)```/.exec(text)?.[1] ?? "null");
    expect(example.blocks.map((block: Draft) => block.type)).toEqual(["table", "footnote"]);
    const draft = sampleDraft();
    const index = draft.questions.findIndex((question: Draft) => question.number === example.number);
    expect(index).toBeGreaterThan(-1);
    draft.questions[index] = example;
    expect(validateSessionFile(draft)).toMatchObject({ ok: true });

    example.blocks.shift();
    const result = validateSessionFile(draft);
    const lines = result.ok ? [] : result.errors.map((error) => `\`${error.path}: ${error.message}\``);
    expect(lines).toHaveLength(1);
    expect(text).toContain(lines[0]);
  });
});

test("그림(C-2l): 문서의 예가 검증기를 통과하고, 절차 문서의 alt 예와 같은 글이다", () => {
  const start = doc.indexOf("\n- **그림**: `figure`는");
  expect(start).toBeGreaterThan(-1);
  const example: Draft = JSON.parse(/```json\n([\s\S]*?)```/.exec(doc.slice(start))?.[1] ?? "null");
  expect(Object.keys(example)).toEqual(["type", "file", "sha256", "alt"]);
  const draft = sampleDraft();
  draft.questions[0].blocks = [example];
  expect(validateSessionFile(draft)).toMatchObject({ ok: true });
  expect(readFileSync(path.join(ROOT, "docs", "transcription.md"), "utf8")).toContain(`지어낸 예: \`${example.alt}\``);
  expect(doc.split("\n").find((line) => line.startsWith("- **글 자리**"))).toContain("그림 블록(`figure`)의 `alt`");
});

test("보기의 그림(S-7a-3): 두 꼴의 예가 검증기를 통과하고, 적힌 오류 줄은 검증기가 내는 줄이다", () => {
  const start = doc.indexOf("\n- **보기의 그림**: `choiceFigures`는");
  expect(start).toBeGreaterThan(-1);
  const text = doc.slice(start, doc.indexOf("\n- `blocks`는 지문과 보기 사이에", start));
  const examples: Draft[] = Array.from(text.matchAll(/```json\n([\s\S]*?)```/g), ([, json]) => JSON.parse(json));
  expect(examples.map(({ choices }) => choices.filter((choice: string) => choice === "").length)).toEqual([0, 5]);
  const draft = sampleDraft();
  delete draft.note;
  draft.questions = examples;
  expect(validateSessionFile(draft)).toMatchObject({ ok: true });
  for (const { number, choiceFigures } of examples) {
    expect(choiceFigures.map(({ file }: Draft) => file)).toEqual([1, 2, 3, 4, 5].map((i) => `1-1-${number}-${i}.png`));
  }

  draft.questions = Array.from({ length: 2 }, (_, i) => ({ ...sampleDraft().questions[0], number: i + 1, page: 1 }));
  draft.questions.push(examples[0]);
  examples[0].choices[3] = "";
  const result = validateSessionFile(draft);
  const lines = result.ok ? [] : result.errors.map((error) => `\`${error.path}: ${error.message}\``);
  expect(lines).toHaveLength(1);
  expect(text).toContain(lines[0]);

  const optional = doc.split("\n").find((line) => line.includes("생략할 수 있는 키는 `note`"));
  expect(optional).toContain("`choiceFigures`");
  expect(doc.split("\n").find((line) => line.startsWith("- **글 자리**"))).toContain("`choiceFigures[i]`");
  expect(doc.split("\n").find((line) => line.startsWith("- **(마) 그림.**"))).toContain("`choiceFigures`");
});

describe("정답 파일, 종목 정의, 폴더 교차 검사(C-2c 수용 기준 8)", () => {
  /** `## <제목>`부터 다음 `## ` 제목 앞까지. */
  function sectionOf(title: string): string {
    const start = doc.indexOf(`\n## ${title}\n`);
    if (start === -1) throw new Error(`"## ${title}" 절이 없다`);
    const next = doc.indexOf("\n## ", start + 1);
    return doc.slice(start, next === -1 ? undefined : next);
  }
  const jsonBlock = (text: string): unknown => {
    const block = /```json\n([\s\S]*?)```/.exec(text)?.[1];
    if (block === undefined) throw new Error("json 코드 블록이 없다");
    return JSON.parse(block);
  };
  const answersSection = sectionOf("정답 파일");
  const examSection = sectionOf("종목 정의");
  const folderSection = sectionOf("폴더 교차 검사");
  const errorLines = (result: { ok: true } | { ok: false; errors: { path: string; message: string }[] }) =>
    result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);

  test("세 절이 형식 절 뒤, 글 규칙 절 앞에 있고 머리의 표가 세 파일의 kind와 자리를 말한다", () => {
    const order = ["형식", "정답 파일", "종목 정의", "폴더 교차 검사", "글 규칙"].map((title) =>
      doc.indexOf(`\n## ${title}\n`),
    );
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const head = doc.slice(0, doc.indexOf("\n## 형식\n"));
    for (const row of [
      '| 교시 파일 | `"session"` | `content/exams/<종목>/<연도>/<차수>-<교시>.json` |',
      '| 정답 파일 | `"answers"` | `content/exams/<종목>/<연도>/answers.json` |',
      '| 종목 정의 | `"exam"` | `content/exams/<종목>/exam.json` |',
    ]) {
      expect(head, row).toContain(row);
    }
  });

  test("정답 파일 절의 예는 검증기를 통과하고, 머리가 지어낸 표본과 같다", () => {
    const example = jsonBlock(answersSection) as Draft;
    expect(errorLines(validateAnswersFile(example))).toEqual([]);
    const sample = answersDraft();
    expect(example.exam).toEqual(sample.exam);
    expect(example.source).toEqual(sample.source);
    expect(Object.keys(example)).toEqual(Object.keys(sample));
    expect(Object.keys(example.sessions[0])).toEqual(Object.keys(sample.sessions[0]));
    expect(answersSection).toContain("`tests/fixtures/content/answers.sample.json`");
    expect(answersSection).toContain("실제 시험의 정답이 아니다");
  });

  test("절에 적힌 '통과하는 정답'은 모두 통과하고 '걸리는 정답'은 모두 걸린다", () => {
    const line = answersSection.split("\n").find((candidate) => candidate.startsWith("- 통과하는 정답: "));
    if (line === undefined) throw new Error("'통과하는 정답' 줄이 없다");
    const [passing, rest] = line.split(" 걸리는 정답: ");
    const failing = rest.slice(0, rest.indexOf(". 오류 줄은"));
    const values = (text: string) => Array.from(text.matchAll(/`([^`]+)`/g), (match) => JSON.parse(match[1]));
    expect(values(passing)).toEqual([[3], [2, 4], [1, 2, 3, 4, 5]]);
    expect(values(failing)).toEqual([[], [0], [6], [4, 2], [2, 2], 3]);
    const check = (value: unknown) => {
      const draft = answersDraft();
      draft.sessions[0].answers[21] = value;
      return errorLines(validateAnswersFile(draft));
    };
    for (const value of values(passing)) expect({ value, lines: check(value) }).toEqual({ value, lines: [] });
    for (const value of values(failing)) {
      const lines = check(value);
      expect(lines).toHaveLength(1);
      expect(lines[0].startsWith("sessions[0].answers[21]: 22번: ")).toBe(true);
    }
    // 절에 적힌 오류 줄의 예가 검증기가 내는 줄과 글자까지 같다.
    expect(answersSection).toContain(`\`${check([4, 2])[0]}\``);
  });

  test("정답 파일 절이 견주기·합치기의 줄 꼴과 견주지 않는 것을 말한다", () => {
    for (const piece of [
      "`1차 1교시 22번 정답: A [2, 4] / B [2]`",
      "`불일치 N건, 정답 M개`",
      "`verification`·`note`·`source`·`method`는 견주지 않는다",
      "`answers-recheck.json`",
      '`verification: "independent"`로, `note` 없이 쓴다',
      "`(stage, period)`가 겹치지 않는다",
      "1~5의 정수 1개 이상, 오름차순, 중복 없는 배열",
    ]) {
      expect(answersSection, piece).toContain(piece);
    }
  });

  test("종목 정의 절의 예는 content/exams/gongin/exam.json과 같고 검증기를 통과한다", () => {
    const example = jsonBlock(examSection);
    expect(example).toEqual(examDefinitionDraft());
    expect(errorLines(validateExamDefinition(example))).toEqual([]);
    expect(examSection).toContain("합격 판정을 차수별로 묶는 방법(1차 2과목 / 2차 3과목)은 담지 않는다");
  });

  test("종목 정의 절에 적힌 오류 줄의 예가 검증기가 내는 줄과 글자까지 같다", () => {
    const after = (change: (draft: Draft) => void) => {
      const draft = examDefinitionDraft();
      change(draft);
      return errorLines(validateExamDefinition(draft));
    };
    const produced = [
      ...after((d) => (d.sessions[0].minutes = 0)),
      ...after((d) => (d.passing.subjectMin = 101)),
      ...after((d) => (d.sessions[2].period = 1)),
      ...after((d) => (d.byYear[1].from = 2014)),
      ...after((d) => d.byYear[0].sessions.push({ stage: 2, period: 2, minutes: 50, questionCount: 40 })),
      ...after((d) => (d.attribution.stageNotes = { "2차": "가" })),
      ...after((d) => {
        d.onlyStage = 1;
        delete d.byYear;
        d.sessions.pop();
      }),
    ];
    expect(produced).toHaveLength(7);
    for (const line of produced) expect(examSection, line).toContain(`\`${line}\``);
  });

  test("종목 정의 절이 연도별 교시 구성(byYear)과 periodNames를 말한다(C-2j 수용 기준 9)", () => {
    expect(examSection).not.toContain("생략할 수 있는 키는 없다");
    for (const piece of [
      "생략할 수 있는 키는 `attribution.stageNotes`, `onlyStage`, `byYear`와 그 항목의 `periodNames`뿐이다",
      "회차의 연도가 `from`~`to`(두 끝 포함)에 들면 그 항목의 `sessions`를, 어느 항목에도 들지 않으면 맨 위의 `sessions`를 쓴다",
      "`from`이 `to`보다 크지 않으며, 항목끼리 연도가 겹치지 않는다",
      "`periodNames`는 `false`만 된다",
      "화면과 문항의 출처 줄이 `2차 1교시` 대신 `2차`로 적는다",
      "한 차수에 교시가 둘 이상이면 `false`로 적지 못한다",
      "합격 기준(`passing`)은 연도별로 두지 않는다",
    ]) {
      expect(examSection, piece).toContain(piece);
    }
    expect(folderSection).toContain("`(stage, period)`가 그 해 교시 구성에 있고");
    expect(folderSection).toContain("집합이 그 해 교시 구성과 같고");
  });

  test("폴더 교차 검사 절이 (가)~(라), 언제 하는지, 줄의 꼴을 말한다", () => {
    for (const piece of [
      "**(가) 종목 정의.**",
      "**(나) 교시 파일.**",
      "**(다) 정답 파일.**",
      "**(라) 옮기는 중인 회차는 오류가 아니다.**",
      "`npm run content:check`를 **인자 없이** 돌릴 때",
      "`tests/content/exams.test.ts`",
      "파일을 인자로 주면 그 파일의 형식만 보고 이 검사는 하지 않는다",
      "`npm run content:check -- --dir <폴더>`",
      "`<파일 경로>: <path>: <메시지>`",
      "`(자리)`",
      "`(파일)`",
    ]) {
      expect(folderSection, piece).toContain(piece);
    }
  });

  test("부분 파일 방식 전의 말 두 군데를 맞췄다(교시 파일은 content:merge만 쓰고, independent도 content:merge만 적는다)", () => {
    const format = sectionOf("형식");
    expect(format).not.toContain("C-4b가 만든다");
    expect(format).toContain("그 자리의 파일은 `npm run content:merge`만 쓴다");
    expect(format).not.toContain("다른 담당이 원본과 독립 대조해 불일치를 모두 고침");
    expect(format).toContain("이 값은 `content:merge`만 적고 누구도 손으로 바꾸지 않는다");
  });
});

describe("수식 안 공백과 첫 물결 뒤에 더한 잣대(C-2d 수용 기준 5)", () => {
  const MATH_SPACE = "수식 안 공백";
  const narrow = section.slice(section.indexOf("### 2."), section.indexOf("### 3."));
  const codeSpans = (text: string) => Array.from(text.matchAll(/`([^`]+)`/g), (match) => match[1]);
  const item = manualItem;
  const mathSpaceLines = (text: string) => stemMessages(text).filter((message) => message.includes(MATH_SPACE));

  describe("2의 표: 수식 안 공백 행", () => {
    const rows = narrow
      .split("\n")
      .filter((line) => line.startsWith(`| ${MATH_SPACE}`))
      .map((line) => line.split(" | ").map((cell) => cell.replace(/^\| | \|$/g, "")));

    test("행이 하나 있고 보는 곳은 '수식 안'이다. 수식 쉼표 행 바로 아래다", () => {
      expect(rows).toHaveLength(1);
      expect(rows[0]).toHaveLength(4);
      expect(rows[0][3]).toBe("수식 안");
      const heads = narrow
        .split("\n")
        .filter((line) => line.startsWith("| ") && !line.startsWith("| 규칙 "))
        .map((line) => line.slice(2, line.indexOf(":")));
      expect(heads.indexOf(MATH_SPACE)).toBe(heads.indexOf("수식 쉼표") + 1);
    });

    test("'오류인 꼴'은 모두 이 규칙 한 줄로 걸리고 '바른 꼴'은 모두 통과한다", () => {
      const wrong = codeSpans(rows[0][1]);
      const right = codeSpans(rows[0][2]);
      expect(wrong.length).toBeGreaterThanOrEqual(6);
      expect(right.length).toBeGreaterThanOrEqual(6);
      // 예는 backlog의 잣대 (ㄱ)과 수용 기준 1에서 골랐다.
      for (const piece of [String.raw`$Q_D = 120 - \frac{5}{2}P$`, String.raw`$a\times10$`, "$f(x,y)$"]) {
        expect(wrong, piece).toContain(piece);
      }
      for (const piece of [String.raw`$Q_D=120-\frac{5}{2}P$`, String.raw`$(1+0.05/12)^{12\times 10}-1$`, "$f(x, y)$"]) {
        expect(right, piece).toContain(piece);
      }
      for (const text of wrong) {
        const messages = stemMessages(text);
        expect({ text, count: messages.length }).toEqual({ text, count: 1 });
        expect(messages[0]).toContain(MATH_SPACE);
      }
      for (const text of right) {
        expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
      }
    });

    test("'오류인 꼴'을 검증기가 알려 준 바른 꼴로 고치면 표의 '바른 꼴'에 있다", () => {
      const right = codeSpans(rows[0][2]);
      for (const text of codeSpans(rows[0][1])) {
        const fixed = /바른 꼴: (\$[^$]+\$)$/.exec(stemMessages(text)[0])?.[1];
        expect(right, `${text} → ${fixed}`).toContain(fixed);
      }
    });
  });

  describe("표 아래의 풀이", () => {
    test("①·②, 잡지 못하는 것, 보고할 것이 적혀 있다", () => {
      for (const piece of [
        "- **수식 안 공백** 줄(C-2d).",
        "① **영문자 명령 바로 뒤에 영문자·숫자·`\\`가 오는 자리.**",
        "② **`{,}` 꼴이 아닌 쉼표 뒤에 글자가 이어지는 자리**",
        "`\\{`·`\\%`·`\\\\`처럼 역슬래시 뒤에 영문자가 아닌 글자 하나가 오는 것은 영문자 명령이 아니다",
        "**검증기가 잡지 못하는 것**: 명령 뒤 영문자 앞의 공백을 빠뜨린 `$a\\timesb$`",
        "명령 이름이 `\\timesb`로 읽혀서 통과한다",
        "**수식 안에 띄어 쓴 글이 있어야 하는 식을 만나면 옮기지 말고 보고한다**",
        "숫자 사이의 맨 쉼표(`$1,000$`, `$(1,2)$`)",
        '위의 "수식 쉼표" 줄 하나만 나온다',
      ]) {
        expect(narrow, piece).toContain(piece);
      }
    });

    test("①·②에 적은 토막은 수식에 넣으면 통과하고, 붙여야 할 자리를 띄거나 띄어야 할 자리를 붙이면 걸린다", () => {
      const pieces = [
        String.raw`\times 10`,
        String.raw`\times \frac{1}{2}`,
        String.raw`\pi r`,
        String.raw`\frac{5}{2}`,
        String.raw`\pi^{2}`,
        String.raw`\times(1+r)`,
        String.raw`\left(\frac{1}{2}\right)^{2}`,
        "f(1, 2)",
        "f(x, y)",
        String.raw`\{1, 2\}`,
        "100{,}000{,}000",
      ];
      for (const piece of pieces) {
        expect(narrow, piece).toContain(`\`${piece}\``);
        expect({ piece, messages: stemMessages(`$${piece}$`) }).toEqual({ piece, messages: [] });
      }
      // 공백이 있는 토막에서 공백을 빼면 걸린다(숫자 사이의 맨 쉼표가 되는 `f(1,2)`는 수식 쉼표 줄로 걸린다).
      // 하나만 예외다: `\pi r`에서 공백을 빼면 명령 이름이 `\pir`로 읽혀 잡지 못한다(절이 밝힌 한계).
      for (const piece of pieces.filter((candidate) => candidate.includes(" "))) {
        const text = `$${piece.replaceAll(" ", "")}$`;
        const caught = piece === String.raw`\pi r` ? 0 : 1;
        expect({ text, caught: stemMessages(text).length }).toEqual({ text, caught });
      }
      // 붙여 적은 토막의 명령 뒤를 띄면 걸린다.
      for (const text of [String.raw`$\frac {5}{2}$`, String.raw`$\pi ^{2}$`, String.raw`$\times (1+r)$`]) {
        expect({ text, lines: mathSpaceLines(text).length }).toEqual({ text, lines: 1 });
      }
    });

    test("잡지 못한다고 적은 것은 실제로 통과하고, 숫자 사이의 맨 쉼표는 수식 쉼표 줄 하나만 낸다", () => {
      expect(stemMessages(String.raw`$a\timesb$`)).toEqual([]);
      expect(stemMessages(String.raw`$a\times b$`)).toEqual([]);
      for (const text of ["$1,000$", "$(1,2)$"]) {
        const messages = stemMessages(text);
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain("{,}");
        expect(messages[0]).not.toContain(MATH_SPACE);
      }
    });

    test("오류 줄의 예가 고치기 전 구조 예의 19번에 검증기가 내는 줄과 글자까지 같다", () => {
      const draft = readJson(STRUCTURE_PATHS[0]) as Draft;
      const index = draft.questions.findIndex((question: Draft) => question.number === 19);
      const before = String.raw`(생략) $Q_D = 120 - \frac{5}{2}P$ (생략) $P$ (생략) $Q_D$ (생략)`;
      expect(draft.questions[index].stem.replaceAll(" ", "")).toBe(before.replaceAll(" ", ""));
      draft.questions[index].stem = before;
      const result = validateSessionFile(draft);
      const lines = result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain("19번");
      expect(lines[0]).toContain(MATH_SPACE);
      expect(lines[0]).toContain("4곳(첫 자리: 10번째 글자)");
      expect(lines[0]).toContain(String.raw`바른 꼴: $Q_D=120-\frac{5}{2}P$`);
      expect(narrow).toContain(`  - \`${lines[0]}\`(지문이 \`${before}\`일 때)`);
    });
  });

  test("2의 머리글: 좁은 틈의 목록은 예이고, 한글과 한글 사이는 금액의 원 앞만 든다(C-2h)", () => {
    const head = narrow.slice(0, narrow.indexOf("| 규칙 | 오류인 꼴"));
    expect(head).toContain(
      "목록(숫자·단위 기호·위첨자 둘레, 물결표 양옆)은 예이고 전부가 아니다",
    );
    expect(head).toContain(
      "틈의 한쪽이 숫자·단위 기호·위첨자·수식·물결표·영문자·한자·문장 부호인 자리와 금액의 `원` 앞(아래 3의 12)뿐이다",
    );
    expect(head).toContain("그 밖의 한글과 한글 사이에는 좁은 틈이라는 갈래가 없고, 아래 3의 25로 정한다");
    expect(section).not.toContain("한글과 한글 사이여도 붙인다");
  });

  test("3의 1: 수식 뒤의 한글까지 넓혔다(문구, 예 셋, 잰 값)", () => {
    const line = item(1);
    for (const piece of [
      "**`</sup>` 뒤와 수식(`$…$`) 뒤 한글 앞의 좁은 틈은 붙이고, 낱말 사이는 띈다.**",
      "좁은 틈이면 붙이고 낱말 사이만큼 벌어졌으면 띈다. 조사라고 해서 붙이지 않는다",
      "`$P$는 분양가격`",
      "`$Q_D$는`",
      "`$Q_D=120-\\frac{5}{2}P$ 로 주어져`",
      "17~20px",
      "65~70px",
      "40~50px",
    ]) {
      expect(line, piece).toContain(piece);
    }
    for (const text of ["$P$는 분양가격", "$Q_D$는", String.raw`$Q_D=120-\frac{5}{2}P$ 로 주어져`]) {
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
    // 수식 뒤를 붙이든 띄든 검증기는 통과시킨다(옮기는 사람이 지킨다).
    expect(stemMessages("$P$ 는 분양가격")).toEqual([]);
    expect(stemMessages(String.raw`$Q_D=120-\frac{5}{2}P$로 주어져`)).toEqual([]);
  });

  test("3의 3: 줄 끝을 그림으로 가릴 수 없을 때의 순서", () => {
    const line = item(3);
    const order = [
      "위에서부터 보고 처음 맞는 줄 하나만 쓴다",
      "(가) 글 규칙 2가 정하는 자리(숫자와 단위 기호, `%` 앞, 물결표 양옆)이면 글 규칙 2대로 적는다",
      "여는 괄호·여는 낫표 바로 뒤와 가운뎃점의 앞뒤에서 줄이 바뀐 자리도 여기에 든다. 모두 붙인다",
      "(나) 다음 줄이 여는 낫표나 **여는 따옴표**로 시작하면 띈다(3의 18).",
      "(다) 다음 줄이 글이 든 괄호나 빈칸 괄호로 시작하면 3의 4다",
      "(라) 앞줄이 빈칸 괄호로 끝났으면 3의 17이다",
      "(마) 그 밖에는",
      "`같은 쪽`은 **그 쪽의 다른 문항**이다",
      "**한 단계의 용례에 붙인 꼴과 띈 꼴이 같이 있으면, 그 단계는 정하지 못한 것으로 보고 다음 단계로 간다.** 많은 쪽을 세어 따르지 않는다",
      "뒷말에 붙은 조사·어미만 다른 것은 같은 말로 본다",
      "더 긴 합성어 안에만 있는 말과 다른 쪽에만 있는 말은 용례로 보지 않는다",
      "① `같은 문항`에서 앞말과 뒷말이 다 같은 말이 적힌 꼴을 따른다",
      "② `같은 쪽`에서 앞말과 뒷말이 다 같은 말이 적힌 꼴을 따른다",
      "③ 뒷말이 의존명사나 보조용언이면, **앞말만 다르고 뒷말이 같은 자리**를 `같은 문항`, 그다음 `같은 쪽`에서 찾아 따른다",
      "④ **대표값**으로 적는다. 앞조각은 앞줄의 마지막 공백·부호 뒤부터 줄 끝까지, 뒷조각은 다음 줄 처음부터 첫 공백·부호 앞까지다",
      "1. 뒷조각이 조사·어미로 시작하거나",
      "2. 숫자와 그 뒤의 한글 단위",
      "3. 두 조각 가운데 하나라도 홀로는 뜻이 없는 토막이면 붙인다",
      "4. 앞조각이 용언의 관형형",
      "5. 뒷조각이 조사를 떼고 한 글자인 명사나 접미사이면 붙인다",
      "6. **그 밖에는 모두 띈다.** 두 명사가 이어진 합성어·법률 용어·제도 이름도, 앞조각이 영문자나 한자 이름인 자리도 띈다",
      "④의 3과 6 사이에서 망설여지면 띈다",
      "④로 정한 자리는 번호·자리·적은 값을 보고에 적는다",
      "④의 대표값은 다음 회차부터 쓴다. 2025·2026년에서 줄 끝을 가릴 수 없어 읽은 대로 적은 값은 그대로 둔다",
    ].map((piece) => line.indexOf(piece));
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test.each([
    {
      number: 11,
      head: "**마침표로 끊은 날짜(`연. 월. 일.`)는 마침표 뒤가 낱말 사이만큼 벌어져 있으면 한 칸 띄고, 붙어 있거나 좁은 틈이면 붙인다.**",
      examples: ["2000. 5.", "2025. 10.", "2026. 1.", "2001.1.13.", "2026.06.01.~2026.10.31."],
      measured: ["41~48px", "40~53px", "22px", "43~45px"],
    },
    {
      number: 12,
      head: "**금액의 `원` 앞도 좁은 틈이면 붙이고, 낱말 사이만큼 벌어졌으면 띈다. 맞춤법으로 고쳐 적지 않는다.**",
      examples: ["甲: 300만원, 乙: 0원", "3천만원이", "100만 원 이하의", "5억 원에", "2,517만원"],
      measured: ["22~27px", "35~48px", "43~61px", "10~12px", "좁은 틈(19~28px)과 낱말 사이(35px 이상)"],
    },
    {
      number: 13,
      head: "**닫는 괄호 `)`와 닫는 낫표 `」` 뒤도 틈대로 적는다. 같은 쪽·같은 글꼴에서 그 부호에 조사가 붙은 자리와 견준다.**",
      examples: ["( )에", "( ㄱ ) 이내에", "구(舊) 장사"],
      measured: ["46~49px", "40~52px", '`docs/transcription.md` "6. 독립 대조의 규칙"'],
    },
  ])("3의 $number: 문구, 예, 잰 값이 있고 예는 검증기에 걸리지 않는다", ({ number, head, examples, measured }) => {
    const line = item(number);
    expect(line.startsWith(`${number}. ${head}`)).toBe(true);
    for (const piece of measured) expect(line, piece).toContain(piece);
    for (const text of examples) {
      expect(line, text).toContain(`\`${text}\``);
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
    // 그 줄에 코드 글로 적은 것은 모두 검증기를 통과한다(예가 아닌 낱글자도 걸리지 않는다).
    for (const text of codeSpans(line)) {
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });

  test("3의 11·12·13의 꼴에는 검사를 더하지 않았다: 띈 꼴과 붙인 꼴이 둘 다 통과한다", () => {
    for (const text of [
      "2000. 5.",
      "2000.5.",
      "300만원",
      "300만 원",
      "100만 원 이하의",
      "100만원 이하의",
      "( ㄱ ) 이내에",
      "( ㄱ )이내에",
      "「은행법」에",
      "「은행법」 제2조",
      "구(舊) 장사",
      "구(舊)장사",
    ]) {
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });

  test("글 규칙 끝: 낱말 사이의 아래쪽 값이 35px까지 내려간다는 것이 적혀 있다", () => {
    const last = section.trimEnd().split("\n").at(-1) ?? "";
    expect(last).toContain("좁은 틈 19~28px, 낱말 사이 38~68px");
    expect(last).toContain("낱말 사이의 아래쪽 값은 35px까지 내려간다(2차 1교시 23번 글상자 줄)");
  });
});

describe("2025년 문제지에 필요한 잣대(C-4f-1 수용 기준 9)", () => {
  const item = manualItem;

  test.each([
    {
      number: 4,
      pieces: [
        "글이 든 괄호의 말이다.** 앞줄이 빈칸 괄호로 끝났어도 붙인다",
        "빈칸 괄호 앞을 띄었는지 붙였는지가 용례다(앞말은 달라도 된다). 정하지 못하면 읽은 대로 적고",
        "빈칸 괄호 뒤에 빈칸 괄호가 온 꼴이 용례다. 정하지 못하면 띈다",
      ],
      examples: ["날부터 ( ㄴ )일", "일간신문에 ( ㄱ )회", "( ㄱ ) ( ㄴ )"],
    },
    {
      number: 6,
      pieces: ["기울인 수식 글꼴로 찍힌 낱글자 변수는 `$…$`에 적는다", "곧게 선 본문 글꼴의 영문자는 글로 적는다", "홀로 선 숫자는 수식 글꼴이어도 글로 적는다", "뒤의 틈은 3의 1대로다", "식 밖에 홀로 나오는 두 글자 이상의 기울인 변수도 낱글자 변수와 같이 `$…$`로 감싼다", "같은 문항의 식에 적은 꼴과 같게 적는다"],
      examples: ["$R$은", "$T$까지", "$GH=100-K$", "$GH$는", "T구역", "창고 D", "7이면"],
    },
    {
      number: 14,
      // 보이는 꼴(벌린 것)과 적는 꼴(붙인 것)의 자리까지 본다. 낱말만 보면 뜻이 뒤집힌 글도 통과한다.
      pieces: [
        "한 낱말의 글자 사이를 고르게 벌려 쓴 것은 붙인다",
        "`구 분`으로 보이는 칸은 `구분`으로 적는다",
        '`headerCols`의 모서리 칸 잣대(`docs/transcription.md` "4. 옮길 때의 잣대")도 `구분`으로 본다',
      ],
      examples: ["구분"],
    },
    {
      number: 15,
      pieces: ["열을 맞추려고 벌린 보기의 공백은 한 칸이다", "두 값의 경계가 사라지면 보고한다"],
      examples: ["ㄱ: 11, ㄴ: 17"],
    },
    {
      number: 16,
      pieces: ["밑줄은 선이 덮은 글자까지 `<u>`에 넣는다", "따옴표를 덮었으면 따옴표도", "두 줄에 걸친 한 밑줄은 `<u>` 하나다"],
      examples: ["<u>‘가나 다라’</u>", "‘<u>가나 다라</u>’"],
    },
  ])("3의 $number: 문구와 예가 있고 예는 검증기에 걸리지 않는다", ({ number, pieces, examples }) => {
    const line = item(number);
    for (const piece of pieces) expect(line, piece).toContain(piece);
    for (const text of examples) {
      expect(line, text).toContain(`\`${text}\``);
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });

  test("3의 4의 예는 2026년 2차 1교시 63번에 적힌 글이다", () => {
    const session = readJson(path.join(ROOT, "content", "exams", "gongin", "2026", "2-1.json")) as Draft;
    const question = session.questions.find((candidate: Draft) => candidate.number === 63);
    const text = JSON.stringify(question.blocks);
    expect(text).toContain("날부터 ( ㄴ )일");
    expect(text).toContain("일간신문에 ( ㄱ )회");
  });
});

describe("빈칸 괄호로 끝나는 줄, 여는 낫표 앞, 표의 칸 안(C-2f 수용 기준 1)", () => {
  test.each([
    {
      number: 17,
      pieces: [
        "빈칸 괄호 뒤에 다음 줄의 첫말과 같은 말이 온 꼴을 용례로 따른다",
        "다음 줄이 여는 낫표, 글이 든 괄호, 빈칸 괄호로 시작하면 이 규칙이 아니라 3의 18·4다",
        "`같은 문항`, 그다음 `같은 쪽`. 용례가 갈리면 다음 단계",
        "단위와 조사는 붙인다",
        "`이내`·`이전`·`이후`는 띈다",
        "그 밖의 말은 읽은 대로 적고 번호·자리·적은 값을 보고에 적는다",
      ],
      examples: ["( ㄴ )일", "( ㄱ )제곱미터", "( )에", "( ㄱ ) 이내에", "( ㄷ ) 이전이어야"],
    },
    {
      number: 18,
      pieces: ["앞도 틈대로 적는다", "여는 괄호 바로 뒤는 붙는다", "200dpi에서 좁아 보이는 것만으로 붙이지 않는다", "800dpi로 다시 본다", "줄이 바뀐 뒤 여는 낫표나 여는 따옴표로 시작하면 띈다(앞줄이 빈칸 괄호로 끝났어도 띈다. 여는 괄호로 끝났을 때만 붙인다)"],
      examples: ["개수(「건축법」", "甲은 「전기통신사업법」"],
    },
    {
      number: 19,
      pieces: ["같은 표의 낱말 사이와 견준다", "그 절반쯤이면 좁은 틈이라 붙이고", "지어낸 예", "칸 안이라고 다른 잣대를 쓰지 않는다"],
      examples: ["건물D", "건물 D"],
    },
  ])("3의 $number: 문구와 예가 있고 예는 검증기에 걸리지 않는다", ({ number, pieces, examples }) => {
    const written = manualItem(number);
    for (const piece of pieces) expect(written, piece).toContain(piece);
    for (const text of examples) {
      expect(written, text).toContain(`\`${text}\``);
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });

  test.each([
    { session: "2-1", number: 63, texts: ["( ㄴ )일", "( )에"] },
    { session: "2-1", number: 70, texts: ["( ㄱ )제곱미터"] },
    { session: "2-1", number: 27, texts: ["( ㄱ ) 이내에"] },
    { session: "2-1", number: 80, texts: ["( ㄷ ) 이전이어야"] },
    { session: "2-2", number: 27, texts: ["개수(「건축법」"] },
    { session: "2-1", number: 3, texts: ["甲은 「전기통신사업법」"] },
  ])("문항 번호를 댄 예는 2026년 $session 의 $number번에 적힌 글이다", ({ session, number, texts }) => {
    const file = readJson(path.join(ROOT, "content", "exams", "gongin", "2026", `${session}.json`)) as Draft;
    const question = JSON.stringify(file.questions.find((candidate: Draft) => candidate.number === number));
    for (const text of texts) expect(question, text).toContain(text);
  });
});

describe("2024~2022년에서 더 쓰는 잣대(C-4g 수용 기준 8)", () => {
  test.each([
    {
      number: 3,
      pieces: [
        "줄이 가운뎃점 `·`으로 끝나거나 다음 줄이 `·`으로 시작하면 앞뒤를 붙인다",
        "3의 20·21대로 한 칸 띈다",
      ],
      examples: ["사과·배"],
    },
    {
      number: 4,
      pieces: [
        "같은 쪽의 줄 안(자기 문항도 든다)에서 `?`와 `(단,` 사이를 본다. 띄어 썼으면 이 자리도 띈다",
        "붙여 썼거나, 용례가 없거나, 붙인 꼴과 띈 꼴이 같이 있으면 위대로 붙인다",
        "이미 합친 회차의 글은 고치지 않는다",
      ],
      examples: ["얼마인가?(단,", "얼마인가? (단,"],
    },
    {
      number: 20,
      pieces: [
        "표의 칸 하나에 머리 기호(`*`, `○`, `-`, `※`)로 시작하는 줄이 여럿이면 원문 순서대로 한 칸 띄어 한 글로 잇는다",
        "`colSpan`으로 적고 표의 한 행이다",
        "`headerCols`는 그 행을 보지 않고 모서리 칸의 잣대",
        "지어낸 예",
      ],
      examples: ["* 가격은 같음 * 세금은 없음"],
    },
    {
      number: 21,
      pieces: ["일부러 여러 줄로 나뉘어 있으면", "한 칸 띄어 한 글로 잇는다", "3의 3의 차례를 쓰지 않는다", "지어낸 예"],
      examples: ["ㄱ: 늘어난다, ㄴ: 줄어든다"],
    },
    {
      number: 22,
      pieces: [
        "다섯 보기 모두 같은 자리에 찍힌 부호(붙임표 등)는 열의 경계로 보고 옮기지 않는다",
        "어느 자리에 어떤 부호가 있었는지 보고에 적는다",
        "한 보기에만 있거나 칸의 글 안에 있는 부호는 글이므로 옮긴다",
        "머리글에 밑줄이 없으면 `<u>` 없이 적는다",
        "지어낸 예",
      ],
      examples: [],
    },
    { number: 23, pieces: ["체크 표시 꼴의 글자는 `√`(U+221A)로 적는다", "옆의 틈은 틈대로 적는다", "지어낸 예"], examples: ["가나 √ 다라"] },
    {
      number: 24,
      pieces: [
        "따로 항목으로 두지 않고 그 항목의 글 끝에 한 칸 띄어 잇는다",
        "`<`·`>` 안쪽의 틈은 틈대로 적는다",
        "지어낸 예",
      ],
      examples: ["가나 다라이다. <뒤 줄임>"],
    },
  ])("3의 $number: 문구와 예가 있고 예는 검증기에 걸리지 않는다", ({ number, pieces, examples }) => {
    const written = manualItem(number);
    for (const piece of pieces) expect(written, piece).toContain(piece);
    for (const text of examples) {
      expect(written, text).toContain(`\`${text}\``);
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });
});

describe("줄 끝에서 끊긴 합성어와 낱말 사이가 고르지 않은 줄(C-2h)", () => {
  test.each([
    {
      number: 3,
      pieces: [
        // (ㄱ)의 6
        "**그 밖에는 모두 띈다.** 두 명사가 이어진 합성어·법률 용어·제도 이름도, 앞조각이 영문자나 한자 이름인 자리도 띈다",
        "사전에 있는지, 붙여 쓰는 것이 익숙한지는 보지 않는다",
        "두 담당이 3과 6으로 갈린 자리도 띈 쪽이 맞다",
        "④에서는 `가릴 수 없음`이 나오지 않는다",
        "위에서부터 보고 처음 맞는 줄 하나만 쓴다(여섯 줄의 예는 모두 지어낸 예다)",
        // 4의 뒷조각 목록(더 나온 빈틈 ⑪의 여섯 낱말까지)
        "뒷조각이 조사를 떼고 `등`, `중`, `시`(때), `간`(사이), `내`, `외`, `전`, `후`, `및`, `안`, `밖`, `앞`, `뒤`, `위`, `때`여도 띈다",
        // 더 나온 빈틈 ⑨
        "앞조각이 조사나 어미로 끝나지 않을 때만이다. 앞조각이 조사·어미로 끝나면 다른 어절이므로 띄고, 아래 줄은 보지 않는다",
        "앞조각이 조사·어미로 끝났거나, 뒷조각이 홀로 선 말(`그`·`이`·`각`, 수를 세는 `한`·`두`·`세`·`네`)이거나 한자·영문자 이름이면 딸린 말이 아니므로 띈다",
        // (ㄴ)~(ㄹ)
        "줄 안의 `L토지는`은 용례가 아니다(지어낸 예)",
        "**접미사가 더 붙은 꼴은 같은 말이 아니므로 용례가 아니다.** 줄 끝이 `특별` / `할인은`일 때 `특별할인율`은 용례가 아니다(지어낸 예)",
        "**용례는 `같은 쪽`까지만 본다.** 다른 쪽의 표기와 맞추는 일은 합친 뒤에도 하지 않는다",
        // 더 나온 빈틈 ①·③·④·⑥·⑧
        "**다음 줄이 쌍점으로 시작하면 쌍점을 앞줄 끝에 붙인다.**",
        "앞조각이 접두사가 든 말이고 그 접두사가 뒷조각까지 걸리면 토막으로 본다",
        "앞조각이 접두사로 쓰인 한 글자(`본-`, `총-`, `순-` 등)뿐이어도 토막이다",
        "관형사 `그`·`이`·`각`은 접두사가 아니므로 4로 띈다",
        // 4의 목록에 있는 글자가 낱말의 토막일 때(`이내에`)와 홀로 선 낱말일 때(`계약 시`)
        "**아래 4에 적은 글자도 여기서 먼저 본다.** 두 조각을 이은 것이 한 낱말이고 그 글자가 그 낱말의 토막이면 붙인다: `이` / `내에`는 `이내에`",
        "그 글자가 홀로 낱말로 쓰였을 때만 토막이 아니므로 4로 띈다: `계약` / `시`는 `계약 시`",
        // 문장 부호로 끝난 줄
        "앞줄이 쉼표·마침표·물음표로 끝났으면 앞조각이 없다. 여섯 줄을 보지 않고 한 칸 띈다",
        "숫자 안의 자릿수 쉼표나 소수점에서 줄이 바뀌었으면 붙이고, `?` 뒤에 여는 괄호가 오면 3의 4대로 적는다",
        // 1의 첫 문장
        "1. 뒷조각이 조사·어미로 시작하거나 `하다`·`되다`·`시키다`의 꼴이면 붙인다: `매수인` / `에게`는 `매수인에게`, `신고` / `하는`은 `신고하는`. `하다`·`되다`·`시키다`의 꼴을 붙이는 것은",
        // 5의 예외
        "세금을 뜻하는 `세`는 홀로 선 말이 아니므로 붙인다",
        "앞조각이 `-아`·`-어`로 끝나도 뒷조각과 이어 한 동사가 되면 붙인다: `들어` / `갈`은 `들어갈`",
        "`것`, `양`(兩), 수를 세는 `한`·`두`·`세`·`네`, `몇`)이면 띈다: `두` / `명이`는 `두 명이`, `몇` / `개인가`는 `몇 개인가`",
        "5. 뒷조각이 조사를 떼고 한 글자인 명사나 접미사이면 붙인다",
        "뒷조각이 용언(`없다`, `있다`, `높다`, `크다`, `주다` 등)이면 어간이 한 글자여도 이 줄이 아니라 6으로 띈다",
        "`없이`와, 한글로 적은 수 뒤의 세는 말(`개`, `명` 등)과 `몇`도 띈다",
        "앞조각이 `-아`·`-어`로 끝나고 `하다`와 이어 한 동사가 되는 꼴만은 붙인다: `좋아` / `하는`은 `좋아하는`",
        "다른 자리에서도 줄이 갈린 말은, 그 일부가 한 줄 안에서 붙어 보여도 용례가 아니다",
        "3의 4의 `?`로 끝난 줄 하나만 예외다",
      ],
      examples: [
        "매수인에게", "신고하는", "30일", "5천만원", "공인중개사", "총판매금액은", "본매장은", "계약 시",
        "당사자 간에", "창고 안에서", "보증금을", "거래액이", "규모별", "매도인 甲은", "매각 대금", "K 토지는", "가격: 상승",
        "신고를 하려는", "제출하여야 하는", "매수인은 돈을",
        "이내에", "각각의", "안전을", "수수료를", "총금액은", "임차인 두 명이", "보유세를", "들어갈", "좋아하는", "권한 없는", "가장 큰", "까닭 없이", "다섯 개의", "모두 몇",
      ],
    },
    {
      number: 4,
      pieces: [
        "**앞줄이 `?`로 끝나고** 다음 줄이 글이 든 여는 괄호로 시작하면",
        "`같은 문항`을 먼저 보지 않고 자기 문항까지 그 쪽을 한꺼번에 본다",
        "앞줄이 `?`로 끝나지 않았으면 이 줄을 쓰지 않고 붙인다",
        "(지어낸 예)",
      ],
      examples: ["낱말(漢字)은"],
    },
    {
      number: 5,
      pieces: ["**앞말에 바로 붙은 이름표 괄호는 빈칸 괄호가 아니다.**", "괄호의 안팎을 붙인다", "(지어낸 예)"],
      examples: ["가격의 상승(ㄱ)과"],
    },
    {
      number: 12,
      pieces: ["한글과 한글 사이에서 좁은 틈을 붙이는 자리는 금액의 `원` 앞 하나뿐이다"],
      examples: [],
    },
    {
      // 더 나온 빈틈 ⑩
      number: 21,
      pieces: [
        "한 항목 안에서 줄 끝까지 차지 않았는데 머리 기호 없이 줄이 바뀌면, 새 항목으로 두지 않고 앞 항목에 한 칸 띄어 잇는다",
        "글상자의 제목 줄은 이 줄이 아니라",
      ],
      examples: ["○ 가격: 상승 수량: 감소"],
    },
    {
      number: 25,
      pieces: [
        "이 자리에는 좁은 틈이라는 갈래가 없다",
        "**같은 줄의 낱말 안 글자 사이 가운데 가장 넓은 것보다 넓으면 띄고, 같거나 좁으면 붙인다**",
        "다른 낱말 사이의 너비나 그 절반과는 견주지 않는다",
        "두 담당이 갈렸거나 눈으로 가릴 수 없을 때만 800dpi로 잰다",
        "한글 글자와 한글 글자 사이만 본다. 한 글자 안의 획 사이와 부호·숫자 옆은 빼고, 다투는 자리도 뺀다",
        "한 낱말을 고르게 벌려 쓴 것(3의 14)이 이 규칙보다 앞선다",
        // 더 나온 빈틈 ②
        '**쉼표·쌍점 뒤는 이 규칙이 아니다.** 좁게 눌린 줄에서도 2의 머리글의 "눌린 줄"로 정한다',
        "지어낸 예",
      ],
      examples: [],
    },
  ])("3의 $number: 문구와 예가 있고 예는 검증기에 걸리지 않는다", ({ number, pieces, examples }) => {
    const written = manualItem(number);
    for (const piece of pieces) expect(written, piece).toContain(piece);
    for (const text of examples) {
      expect(written, text).toContain(`\`${text}\``);
      expect({ text, messages: stemMessages(text) }).toEqual({ text, messages: [] });
    }
  });

  test("옛 잣대(한 낱말의 가운데에서 끊겼으면)가 남아 있지 않다", () => {
    expect(doc).not.toContain("한 낱말의 가운데에서 끊겼으면");
    // `이` / `내에`를 `이 내에`로 띄게 하던 문장
    expect(doc).not.toContain("바로 아래 4에 적은 말은 토막이 아니다");
  });
});

describe("쌓인 글 규칙(C-2i)", () => {
  const between = (from: string, to: string) => {
    const start = section.indexOf(from);
    const end = section.indexOf(to, start);
    if (start === -1 || end === -1) throw new Error(`자리를 찾지 못했다: ${from} ~ ${to}`);
    return section.slice(start, end);
  };
  /** 문장이 있어야 하는 자리. 다른 자리에만 적혀 있으면 걸린다. */
  const PLACES = {
    "1의 목록": between("| 그 밖 | NFC로", "### 2."),
    "2의 머리글": between("### 2.", "| 규칙 | 오류인 꼴"),
    "3의 3의 (가)": between("     - (가) 글 규칙 2가", "     - (나) "),
    "3의 3의 (나)": between("     - (나) ", "     - (다) "),
    "3의 3의 용례": between("   - **용례를 찾는 법**", "   - **(마)의 차례.**"),
    "3의 3의 ③": between("     - ③ 뒷말이", "     - ④ **대표값**"),
    "3의 3의 ④ 머리": between("     - ④ **대표값**", "       1. 뒷조각이"),
    "3의 3의 ④의 1": between("       1. 뒷조각이", "       2. 숫자와"),
    "3의 3의 ④의 2": between("       2. 숫자와", "       3. 두 조각"),
    "3의 3의 ④의 3": between("       3. 두 조각", "       4. 앞조각이"),
    "3의 3의 ④의 4": between("       4. 앞조각이", "       5. 뒷조각이"),
    "3의 5": manualItem(5),
    "3의 6": manualItem(6),
    "3의 7": manualItem(7),
    "3의 8": manualItem(8),
    "3의 13": manualItem(13),
    "3의 15": manualItem(15),
    "3의 18": manualItem(18),
    "3의 21": manualItem(21),
    "3의 25": manualItem(25),
    "3의 26": manualItem(26),
  };

  // row는 docs/backlog.md C-2i의 "넣을 자리와 문장" 표의 번호다. 여기 없는 번호(12·16·17·19·25·26·27·31)는
  // 아래의 test와 transcription-doc.test.ts에 있다.
  test.each<{ row: number; place: keyof typeof PLACES; pieces: string[]; examples?: string[] }>([
    {
      row: 1,
      place: "1의 목록",
      pieces: ["점 셋으로 찍힌 줄임표는 점의 높이와 관계없이 `…`(U+2026) 한 글자로 적는다", "가운뎃점 셋이나 마침표 셋으로 적지 않는다"],
      examples: ["가나…다라"],
    },
    {
      row: 2,
      place: "2의 머리글",
      pieces: [
        "**좁은 틈인지 낱말 사이인지 눈으로 가리기 어려우면 대조에서 재어 정한다**",
        "같은 줄(표는 같은 표) 낱말 사이 평균의 4분의 3보다 좁으면 붙이고 그 이상이면 띈다",
        "물결표 양옆과 다투는 자리는 낱말 사이로 치지 않는다",
        "열을 맞추려고 벌린 틈도 치지 않는다",
        "같은 줄에 보통 낱말 사이가 없으면 같은 쪽·같은 글꼴의 가까운 줄과 견준다",
        "같은 줄의 보통 낱말 사이가 둘 이상이고 가장 넓은 것이 가장 좁은 것의 1.25배를 넘으면, 평균 대신 가장 좁은 것과 견준다",
        "그것의 5분의 4 이상이면 띄고 그보다 좁으면 붙인다",
        "좁은 낱말 사이가 하나뿐이어도 같고, 쉼표·쌍점 뒤도 같다",
      ],
    },
    {
      row: 3,
      place: "3의 3의 (나)",
      pieces: ["다음 줄이 여는 낫표나 **여는 따옴표**로 시작하면 띈다", "앞줄이 여는 괄호로 끝났을 때만 붙인다", "`(이하` / `“가나`는"],
      examples: ["(이하 “가나", "(“가나"],
    },
    { row: 3, place: "3의 18", pieces: ["여는 낫표나 여는 따옴표로 시작하면 띈다"] },
    {
      row: 4,
      place: "3의 3의 ④ 머리",
      pieces: [
        "**앞줄이 닫는 괄호 `)`나 닫는 낫표 `」`로 끝났으면 여섯 줄을 보지 않는다.**",
        "다음 줄이 조사나 `하다`·`되다`·`시키다`의 꼴로 시작하면 붙이고 다른 낱말이면 띈다",
        "①~③의 용례가 이 줄보다 먼저이고, 빈칸 괄호로 끝난 줄은 (라)가 먼저다",
        "**앞줄이 쌍점으로 끝났어도 여섯 줄을 보지 않고 띈다**",
      ],
      examples: ["가나(假名)는", "가나(假名) 다라도", "사항: 가나"],
    },
    {
      row: 5,
      place: "3의 3의 ④ 머리",
      pieces: [
        '**날짜의 마침표 뒤에서 줄이 바뀐 자리는 위의 "마침표로 끝났으면"보다 이 줄이 먼저다.**',
        "`같은 문항`, 그다음 `같은 쪽`의 날짜에서 마침표 뒤를 띄었는지 보고 따른다",
        "그런 날짜가 없거나 끝까지 갈리면 띈다: `2001.` / `3. 4.`는",
      ],
      examples: ["2001. 3. 4."],
    },
    {
      row: 6,
      place: "3의 3의 ③",
      pieces: [
        "`원`은 의존명사로 본다. 같은 문항의 줄 안이 `4억 원`이면 줄 끝의 `7억` / `원`도 띈다",
        "용례가 없으면 ④의 2로 붙인다",
        "앞말이 합성어로 바뀌어도 용례다. `공장건물` / `등을`에는 줄 안의 `창고 등을`을 쓴다",
      ],
    },
    {
      row: 7,
      place: "3의 3의 ④의 1",
      pieces: ["`받다`는 `하다`·`되다`·`시키다`에 들지 않는다", "뒷조각이 `받다`의 꼴이면 **5도 보지 않고** 6으로 띈다: `허가` / `받은`은"],
      examples: ["허가 받은"],
    },
    {
      row: 8,
      place: "3의 3의 ④의 3",
      pieces: ["`동안`이라는 뜻의 `간`은 토막이다: `3개월` / `간`은", "4의 `간`은 `사이`라는 뜻일 때만이다"],
      examples: ["3개월간"],
    },
    {
      row: 9,
      place: "3의 3의 ④의 3",
      pieces: [
        "가운뎃점으로 묶인 한 글자 말들의 마지막 글자가 뒷조각까지 걸려 있으면 토막이다",
        "뒷조각이 온전한 낱말이어도 같다: `가·나·다마` / `을의`는",
        "앞의 말이 한 글자가 아니어도 마지막 말이 한 글자이고 뒷조각까지 걸리면 같다: `나라·읍기본` / `방침에`",
      ],
      examples: ["가·나·다마을의", "나라·읍기본방침에"],
    },
    {
      row: 10,
      place: "3의 5",
      pieces: [
        "앞말에 붙은 이름표는 그림에서 괄호 안이 벌어져 있어도 안을 붙인다",
        "앞은 띄어져 있고 뒷말에 붙은 이름표는 안을 띄고 뒤를 붙인다",
        "글상자의 기호를 묶어 보이는 괄호는 빈칸이 아니다",
        "안을 붙이고 앞뒤는 틈대로 적는다",
      ],
      examples: ["가나(ㄱ)", "( ㄱ )가나를", "가나 (ㄱ, ㄷ)에 다라"],
    },
    {
      row: 11,
      place: "3의 26",
      pieces: [
        "**글 안의 붙임표는 양옆을 함께 정한다.** 왼쪽과 오른쪽 틈이 다르면 두 틈의 평균으로 정해 둘 다 띄거나 둘 다 붙인다",
        "재는 잣대는 2의 머리글이다",
        "한 문항의 보기 다섯 개는 같은 꼴로 적는다",
        "보기마다 갈리면 다섯 보기의 틈을 모두 모은 평균으로 정한다",
        "머리 기호 `-`(3의 10)와 열 사이의 부호(3의 22)는 이 규칙이 아니다",
      ],
    },
    {
      row: 13,
      place: "3의 3의 (가)",
      pieces: [
        "**두 말 사이의 가운뎃점(`·`) 양옆은 줄 안에서도 재지 않고 언제나 붙인다.**",
        "가운뎃점이 한 글자 칸을 차지해 벌어져 보일 뿐이다",
        "2의 머리글의 잣대보다 이것이 먼저다",
      ],
    },
    {
      row: 14,
      place: "3의 3의 용례",
      pieces: ["**막는 것은 그 갈린 자리의 일부뿐이다.** 같은 말이 줄 안에 온전히 적힌 다른 자리는 용례다"],
    },
    {
      row: 15,
      place: "3의 3의 ④의 3",
      pieces: [
        "부처 이름(`…부`·`…처`·`…청`)이 줄에서 갈려 끝 글자가 뒷조각으로 넘어갔으면 토막이다: `가나` / `다라부`는",
        "뒷조각이 홀로도 쓰이는 말이어도 같다: `가나다라` / `부령으로`",
        "`가나다라` / `부장관이`는",
      ],
      examples: ["가나다라부", "가나다라부령으로", "가나다라부장관이"],
    },
    {
      row: 18,
      place: "3의 15",
      pieces: [
        "**글상자의 한 항목에서 이름은 왼쪽에, 값은 오른쪽 끝에 떨어져 찍혔으면 한 칸 띄어 한 글로 잇는다.** 표가 아니다",
      ],
      examples: ["○ 가나 비용 3,000원"],
    },
    {
      row: 20,
      place: "3의 6",
      pieces: [
        "**식 안에 분수·지수·아래첨자 변수가 하나라도 있으면 곧게 선 글꼴이어도 그 식 전체를 `$…$`에 적는다**",
        "식 밖에 홀로 선 곧은 낱글자는 글이다",
        "곧은 글자가 둘 이상 이어진 이름도 아래첨자가 없으면 글이다",
        "아래첨자는 내려 찍힌 글자에만 쓴다",
        "둘째 글자가 앞 글자와 같은 줄에 있고 셋째만 내려 찍혔으면",
        "식 뒤의 괄호 설명은 식 밖의 글이다",
        "분수를 둘러싼 큰 괄호는 `\\left`·`\\right`로, 분수가 들지 않은 괄호는 맨 괄호로 적는다",
      ],
      examples: ["$K_a=20+3M$", "M은", "KM은", "$Kb_1$", "$K_a=20+3M$ (가나는 다라)", String.raw`$\left(\frac{1}{2}\right)$`, "$(1+r)$"],
    },
    {
      row: 21,
      place: "3의 7",
      pieces: [
        "**글상자 안에서 줄 처음에 찍힌 항 번호 원문자는 거기서 새 항목을 시작한다.**",
        "줄 가운데 있으면 앞 글에 이어 적는다",
        "원문자 뒤의 틈은 보이는 대로다",
      ],
      examples: ["①가나"],
    },
    { row: 22, place: "1의 목록", pieces: ["화살표는 `→`(U+2192)로 적고 양옆은 틈대로 적는다"], examples: ["가나 → 다라"] },
    {
      row: 23,
      place: "3의 3의 ④의 4",
      pieces: ["`해마다`라는 뜻의 `연`도 홀로 선 말이다: `연` / `이자를`은"],
      examples: ["연 이자를"],
    },
    { row: 23, place: "3의 3의 ④의 3", pieces: ["`해마다`라는 뜻의 `연`도 접두사가 아니다"] },
    {
      row: 24,
      place: "3의 3의 ④의 2",
      pieces: ["`분의` 뒤의 숫자에서 줄이 바뀌면 띈다: `5분의` / `2`는"],
      examples: ["5분의 2"],
    },
    { row: 28, place: "3의 3의 ④ 머리", pieces: ["접미사 `상`으로 시작해도 붙인다: `「가나법」` / `상`은"], examples: ["「가나법」상"] },
    {
      row: 29,
      place: "3의 13",
      pieces: [
        "**빈 자리를 품은 낫표.** 붙어 있어도 낱말 사이만큼 벌어져 보이는 낫표가 있다",
        "획의 굵기로 가르지 않고 **조사가 바로 붙은 `」` 뒤의 틈**으로 가른다(같은 쪽의 같은 모양 낫표에서 본다. 그 쪽에 없으면 같은 교시의 가까운 쪽에서 본다)",
        "그 틈이 낱말 사이와 비슷하면(같은 줄 낱말 사이 평균의 4분의 3 이상이면) 빈 자리를 품은 낫표이고, 그보다 좁으면 보통 낫표라 2의 머리글대로 한다",
        "`」` 뒤와 `「` 앞 모두, 같은 줄 낱말 사이 평균의 1.25배까지는 붙인 것이고 그것을 넘으면 띈 것이다",
        "평균에 낫표 옆의 틈을 넣지 않는다",
        "여는 낫표 앞이 쉼표나 쌍점이어도 같다",
        "**같은 줄에 보통 낱말 사이가 둘이 안 되면** 평균 대신 같은 줄(없으면 같은 문항)의 조사가 붙은 `」` 뒤의 틈과 견준다",
        "잣대는 같은 1.25배다",
      ],
    },
    { row: 29, place: "3의 18", pieces: ["이것은 보통 낫표의 말이다. 빈 자리를 품은 낫표는 3의 13의 잣대로 정한다"] },
    {
      row: 30,
      place: "3의 3의 용례",
      pieces: [
        "`하다` 꼴과 `되다` 꼴은 어미만 다른 같은 말로 본다",
        "접미사 `서`·`인`처럼 뜻이 달라지는 글자가 더 붙은 말은 용례가 아니다",
        "접미사가 줄 끝의 뒷조각 쪽에 더 붙어도 같다. 줄 안의 `가나다라`는 `가나` / `다라권의`(뜻이 `가나다라의 권리`)의 용례가 아니다",
      ],
    },
    {
      row: 32,
      place: "3의 3의 ③",
      pieces: ["이름의 일부로 굳은 `…등`은 `등`의 용례가 아니다", "그것은 빼고, 이름이 아닌 `등`의 용례만 본다"],
    },
    {
      row: 33,
      place: "3의 3의 ④의 3",
      pieces: [
        "부처 이름이 앞줄에 온전히 있고 뒷조각이 `장관이`처럼 다른 말이면 부처 이름의 토막이 아니다",
        "6으로 띈다: `가나다라부` / `장관이`는",
      ],
      examples: ["가나다라부 장관이"],
    },
    { row: 34, place: "3의 26", pieces: ["두 말 사이의 부등호도 붙임표처럼 왼쪽과 오른쪽 틈의 평균으로 함께 정한다"] },
    { row: 34, place: "3의 5", pieces: ["이름표 괄호의 규칙은 `(ㄱ)`뿐 아니라 `(가)`·`(나)`에도 쓴다"] },
    {
      row: 35,
      place: "3의 3의 용례",
      pieces: [
        "줄 끝의 앞조각이 용례의 앞말보다 앞으로 더 긴 합성어여도 용례가 아니다",
        "줄 안의 `다라마바`는 `가나다라` / `마바`의 용례가 아니다",
      ],
    },
    {
      row: 36,
      place: "3의 3의 ④의 3",
      pieces: [
        "한 낱말인 법 이름이 가운데서 갈려 그 끝부분이 뒷조각으로 넘어갔으면, 뒷조각이 홀로 쓰이는 말이어도 토막이다: `가나다` / `라법`",
        "여러 낱말인 이름이라도(낫표 안의 줄 안에 띄어쓰기가 있으면 여러 낱말이다) 그 가운데 한 낱말의 안에서 갈렸으면 같다: `가나 다라` / `마바법`은",
        "낱말 사이에서 갈렸으면 다른 줄 끝과 같다",
        "한 낱말인지 망설여지면 6으로 띈다",
        "정식 이름을 찾아보지 않는다",
      ],
      examples: ["가나다라법", "가나 다라마바법"],
    },
    { row: 37, place: "3의 8", pieces: ["대괄호 안의 로마 숫자는 양옆의 틈이 넓어도 괄호에 붙인다"], examples: ["[I]"] },
    {
      row: 38,
      place: "3의 3의 ③",
      pieces: [
        "의존명사 `중`의 용례는 뜻(`동안`, `가운데`)을 가리지 않는다",
        "뒤에 `이다`의 꼴이 붙은 `중인`도 용례다. 같은 문항의 줄 안이 `가나중인`이면 `다라` / `중`은",
      ],
      examples: ["다라중"],
    },
    {
      row: 39,
      place: "3의 21",
      pieces: [
        "**저마다 이름은 왼쪽에 값은 오른쪽 끝에 떨어져 찍힌 줄이 둘 이상 이어지면 머리 기호가 없어도 줄마다 항목 하나다**(머리 기호가 있는 첫 줄도 센다)",
        "`level`은 모두 첫 줄의 항목과 같고, 줄 안에서는 3의 15대로 이름과 값을 한 칸 띄어 잇는다",
        "`- 가나 대금` … `9,000원` / `계약금` … `1,000원` / `잔금` … `8,000원`은 `level`이 같은 항목 셋이다",
        "값이 이름 바로 뒤에 붙어 이어지거나, 여러 줄에 걸친 이름의 끝에 값이 하나뿐이면 새 항목이 아니라 한 항목이다",
      ],
    },
    {
      row: 40,
      place: "3의 21",
      pieces: [
        "글상자의 한 항목이 화살표나 부호로 끝나고 다음 줄이 머리 기호 없이 이어지는 것도 새 항목이 아니다",
        "앞 항목에 한 칸 띄어 잇는다: `○ 가나 →` / `다라`는",
      ],
      examples: ["○ 가나 → 다라"],
    },
    {
      row: 41,
      place: "1의 목록",
      pieces: ["제목이나 이름을 둘러싼 꺾쇠는 폭과 관계없이 ASCII `<`, `>`로 적는다"],
      examples: ["<자료>"],
    },
    {
      row: 42,
      place: "3의 25",
      pieces: [
        "**조판 때문에 벌어진 낱말.** 붙여야만 한 낱말이 되고, 띄면 틈의 앞이나 뒤에 홀로 쓰이지 않는 토막이 남는 자리는 틈이 넓어도 붙인다",
        "띄어도 양쪽이 온전한 말이면 이 줄이 아니다",
        "틈이 그 줄의 가장 넓은 글자 사이보다 넓어도 차이가 800dpi에서 2px 안이면 붙인다",
      ],
      examples: ["가나다라마"],
    },
  ])("표의 $row 번($place): 문장이 그 자리에 있고 예는 검증기에 걸리지 않는다", ({ place, pieces, examples = [] }) => {
    const text = PLACES[place];
    for (const piece of pieces) expect(text, piece).toContain(piece);
    for (const example of examples) {
      expect(text, example).toContain(`\`${example}\``);
      expect({ example, messages: stemMessages(example) }).toEqual({ example, messages: [] });
    }
  });

  test("표의 17번: footnote는 글상자 밖의 표나 글상자 바로 뒤에 테두리 없이 이어지는 글이고, 글 자리에 든다. 16번은 절차 문서를 가리킨다", () => {
    const format = doc.slice(doc.indexOf("\n## 형식\n"), doc.indexOf("\n## 정답 파일\n"));
    for (const piece of [
      "`footnote`는 글상자 밖의 표나 글상자 바로 뒤에 테두리 없이 이어지는 글이다. 각주도, 번호를 달고 이어지는 자료 항목도, 묻는 문장도 여기에 적는다",
      "번호 없이 이어진 줄은 앞 블록에 잇는다",
      "`(2) 가나 다라`(지어낸 예)",
      '지문과 글상자 밖의 표 사이에 떨어져 찍힌 줄(`(단위: …)` 등)은 블록이 아니라 지문 끝에 잇는다(`docs/transcription.md` 4절 "글상자 밖의 표 앞뒤의 글")',
    ]) {
      expect(format, piece).toContain(piece);
    }
    const slots = section.split("\n").find((line) => line.startsWith("- **글 자리**"));
    expect(slots).toContain("각주 블록(`footnote`)의 `text`");
  });

  test("부딪친 것을 하나로 정했다: 재는 잣대는 4분의 3이고, 형별이 둘인 회차는 A형만 옮긴다", () => {
    for (const old of ["새 금을 긋지 않는다", "이 형식에 담지 못한다", "그런 회차를 옮기기 전에 형식을 넓힌다", "줄 전체가 좁게 눌린 줄"]) {
      expect(doc, old).not.toContain(old);
    }
    expect(manualItem(12)).toContain("눈으로 가리기 어려우면 2의 머리글대로 재어 정한다");
    const answers = doc.slice(doc.indexOf("\n## 정답 파일\n"), doc.indexOf("\n## 종목 정의\n"));
    for (const piece of [
      '**A형 문제지와 A형 정답표만** 옮기고 `form`은 `"A"`로 적는다',
      "두 형은 문항 순서가 달라 섞으면 정답이 틀린다",
      "두 형을 다 담는 일은 지금 형식으로 하지 않는다",
    ]) {
      expect(answers, piece).toContain(piece);
    }
  });
});

test("수식 밖의 등호와 덧셈표도 양옆을 함께 정한다(C-2m 수용 기준 1)", () => {
  const item = manualItem(26);
  for (const piece of [
    "수식(`$…$`) 밖의 등호 `=`와 덧셈표 `+`도 붙임표처럼 왼쪽과 오른쪽 틈의 평균으로 함께 정해, 둘 다 띄거나 둘 다 붙인다",
    "`가나= 다라`처럼 한쪽만 띄지 않는다",
  ]) {
    expect(item, piece).toContain(piece);
  }
  for (const example of ["가나 + 다라 = 마바", "가나+다라=마바"]) {
    expect(item).toContain(`\`${example}\``);
    expect(stemMessages(example)).toEqual([]);
  }
  expect(section).toContain("글 안의 붙임표·부등호·등호·덧셈표·곱셈표는 양옆을 함께 정한다(3의 26)");
});

describe("1단 쪽과 글상자 뒤의 글을 옮기는 데 더한 잣대(S-7a-1 수용 기준 7)", () => {
  const format = doc.slice(doc.indexOf("\n## 형식\n"), doc.indexOf("\n## 정답 파일\n"));
  const answers = doc.slice(doc.indexOf("\n## 정답 파일\n"), doc.indexOf("\n## 종목 정의\n"));
  const FORM =
    "교시 파일과 정답 파일의 `form`은 같은 값이다. 문제지에는 형별이 없고 정답표에만 있으면, 표본 문항을 풀어 순서가 같음을 확인한 회차에서만 두 파일에 정답표의 형을 적는다.";

  test("형별이 정답표에만 있을 때의 문장이 형식 절과 정답 파일 절에 있다", () => {
    expect(format).toContain(FORM);
    expect(answers).toContain(FORM);
  });

  test("과목 안내: 생략할 수 있는 키이고 글 자리이며, 지어낸 예가 검증기를 통과한다", () => {
    expect(format).toContain("생략할 수 있는 키는 `note`, 과목의 `notice`, 문항의 `choiceHeaders`");
    expect(section).toContain("과목 안내(`subjects[i].notice`)");
    const written = /^ {2}(\{ "name": .*"notice": .*\})$/m.exec(format)?.[1] ?? "예가 없다";
    const draft = sampleDraft();
    draft.subjects[0].notice = JSON.parse(written).notice;
    expect(draft.subjects[0].notice).toMatch(/^※ /);
    expect(validateSessionFile(draft)).toMatchObject({ ok: true });
  });

  test("되풀이된 열 머리글은 한 번만 적고, 번호 없는 글은 묻는 문장이어도 블록 하나다", () => {
    expect(format).toContain("같은 머리글 줄이 두세 번 찍혔으면 한 번만 적는다");
    expect(format).toContain("번호 없는 글은 묻는 문장이어도 블록 하나다");
    expect(format).not.toContain("글상자 뒤의 글은 `footnote`로 적지 않고");
  });

  test("단위 줄과 곱셈표 줄에 적은 정규식이 검증기와 같게 가른다", () => {
    const written = (line: string) => {
      const found = section.split("\n").find((candidate) => candidate.startsWith(`- ${line} 줄은 정규식 `));
      return new RegExp(/정규식 `([^`]+)`로 본다/.exec(found ?? "")?.[1] ?? "정규식이 없다");
    };
    const cases: [string, string[]][] = [
      ["단위", ["5 km", "5km", "30 MPa", "30MPa", "22 kV", "22 kVA", "5 major", "2.0 B", "3 m"]],
      ["곱셈표", ["20x1년", "20 X 1", "20×1년", "8m × 3m", "x축", "3 x축", "2x 3", "ax1"]],
    ];
    for (const [line, texts] of cases) {
      for (const text of texts) {
        expect({ text, caught: stemMessages(text).length > 0 }).toEqual({ text, caught: written(line).test(text) });
      }
    }
  });

  test.each([
    { number: 3, pieces: ["아래를 뜻하는 `하`(下)도 한 글자 접미사로 본다"], examples: ["가정하에"] },
    { number: 3, pieces: ["끝을 뜻하는 `말`(末)도 `중`·`후`처럼 띈다"], examples: ["분기 말"] },
    { number: 4, pieces: ["`(단,`이 아닌 글 괄호에도 똑같이 쓴다"], examples: ["얼마인가? (가나는"] },
    {
      number: 4,
      pieces: ["앞줄이 마침표로 끝나고 다음 줄이 `(주)`로 시작하면 한 칸 띈다"],
      examples: ["가격은 ₩10이다. (주)가나는"],
    },
    { number: 11, pieces: ["`월`과 날 사이를 벌리거나 좁혀 찍은 것은 틈을 재지 않고 한 칸 띈다"], examples: ["11월 30일"] },
    {
      number: 15,
      pieces: ["이름을 끝까지 적고 값을 맨 뒤에 한 칸 띄어 적는다"],
      examples: ["○ 가나 비용(다라 포함) ₩3,000"],
    },
    {
      number: 26,
      pieces: ["한 식에 이어진 곱셈표는 틈을 모두 모은 평균으로 정해 모두 띄거나 모두 붙인다", "연도 표기의 곱셈표는 재지 않고 붙인다"],
      examples: ["가로 8m × 세로 3m", "300×150×6", "20×1년"],
    },
  ])("3의 $number: $pieces.0", ({ number, pieces, examples }) => {
    const item = manualItem(number);
    for (const piece of pieces) expect(item).toContain(piece);
    for (const example of examples) {
      expect(item).toContain(`\`${example}\``);
      expect(stemMessages(example)).toEqual([]);
    }
  });
});
