// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import { getAt, ROOT, sampleDraft, setAt } from "./helpers";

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
