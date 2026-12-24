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
  // `| 종류 | 대표 | 잡는 코드 | 보는 곳 |` 표의 몸 12줄.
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
    // 낫표 2, 위첨자·단위 5, 전각 1, 로마 숫자 1, 공백 8, 그 밖 3.
    expect(caught).toHaveLength(45);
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
    expect(rows).toHaveLength(7);
    const heads = rows.map((cells) => cells[0]).join("\n");
    for (const word of ["공백", "`%`", "단위", "물결표", "빈 괄호", "수식 쉼표", "NFC"]) {
      expect(heads).toContain(word);
    }
    expect(rows.map((cells) => cells[3])).toEqual([
      "글 전체",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 밖",
      "수식 안",
      "글 전체",
    ]);
  });

  test("'오류인 꼴'에 적은 예는 모두 걸리고 '바른 꼴'에 적은 예는 모두 통과한다", () => {
    // NFC 줄의 예는 코드로 적혀 있어(코드 글이 `e` 하나뿐) 여기서 빼고 text-rules.test.ts에서 본다.
    const checked = rows.slice(0, 6);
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

test('"글 문법" 문구가 구현과 같다: 공백이 낀 태그 꼴은 오류이고 $ 글자를 적는 방법은 없다', () => {
  const grammar = doc.split("\n").find((line) => line.startsWith("- **글 문법**"));
  expect(grammar).toBeDefined();
  expect(grammar).toContain("`<u >`·`<br />`처럼 이름 뒤에 공백이 낀 꼴도 태그로 보고 오류다");
  expect(grammar).toContain("`$` 글자 자체를 적는 방법은 없다");
  for (const text of ["<u >틀린</u>", "첫 줄<br />둘째 줄", "US$100"]) {
    expect({ text, caught: stemMessages(text).length }).toEqual({ text, caught: 1 });
  }
  expect(stemMessages("A < B > C & D")).toEqual([]);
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
    ];
    expect(produced).toHaveLength(3);
    for (const line of produced) expect(examSection, line).toContain(`\`${line}\``);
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
