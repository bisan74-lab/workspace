// @vitest-environment node
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { ContentError } from "@/lib/content";
import { type Draft, getAt, sampleBeforeTextRules, sampleDraft, setAt } from "./helpers";

// 글 규칙 검사(docs/backlog.md C-2b 수용 기준 3~7의 표 A·B·C·D).
// 모두 고친 표본 S′의 사본을 한 군데만 바꿔 `validateSessionFile`로 본다.
// 글자는 눈으로 가릴 수 없으므로 코드(숫자)로 적는다.

const STEM = "questions[0].stem";
const CHOICE_0 = "questions[0].choices[0]";
const CHOICE_4 = "questions[0].choices[4]";
const BOX_ITEM = "questions[0].blocks[0].items[0].text";
const CELL = "questions[18].blocks[0].items[7].rows[1][1].text";
const SUBJECT_NAME = "subjects[0].name";

function errorsOf(draft: Draft): ContentError[] {
  const result = validateSessionFile(draft);
  return result.ok ? [] : result.errors;
}

/** 바꿔 넣기: S′의 사본에서 그 자리의 값을 통째로 바꾼다. */
function replacedDraft(path: string, value: string): Draft {
  const draft = sampleDraft();
  setAt(draft, path, value);
  return draft;
}

function replaced(path: string, value: string): ContentError[] {
  return errorsOf(replacedDraft(path, value));
}

/** 끼워 넣기: S′의 사본에서 그 자리의 첫 글자 뒤에 글자 하나를 넣는다. */
function inserted(path: string, cp: number): ContentError[] {
  const draft = sampleDraft();
  const [first, ...rest] = Array.from(getAt(draft, path) as string);
  setAt(draft, path, first + String.fromCodePoint(cp) + rest.join(""));
  return errorsOf(draft);
}

function code(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_unused, i) => from + i);
}

function messagesAt(errors: ContentError[], path: string): string[] {
  return errors.filter((error) => error.path === path).map((error) => error.message);
}

test("고친 표본 S′는 통과한다", () => {
  expect(errorsOf(sampleDraft())).toEqual([]);
});

describe("수용 기준 3: 고치기 전 표본(글이 P와 같은 것)", () => {
  const errors = errorsOf(sampleBeforeTextRules());

  test("오류가 난 path를 중복 없이 모으면 정확히 17개다", () => {
    expect(Array.from(new Set(errors.map((error) => error.path)))).toEqual([
      "questions[2].blocks[0].items[1].text",
      "questions[9].stem",
      "questions[9].blocks[0].items[1].text",
      "questions[9].blocks[0].items[2].text",
      "questions[10].stem",
      "questions[11].stem",
      "questions[11].choices[0]",
      "questions[11].choices[1]",
      "questions[11].choices[2]",
      "questions[11].choices[3]",
      "questions[11].choices[4]",
      "questions[17].blocks[0].items[1].text",
      "questions[17].blocks[0].items[2].text",
      "questions[17].blocks[0].items[3].text",
      "questions[18].blocks[0].items[4].text",
      "questions[18].blocks[0].items[11].text",
      "questions[18].blocks[0].items[13].text",
    ]);
  });

  test("메시지는 문항 번호로 시작하고 무엇이 몇 곳인지 적는다", () => {
    expect(messagesAt(errors, "questions[2].blocks[0].items[1].text")).toEqual([
      "3번: 글 규칙에 어긋납니다: 숫자와 단위 기호 사이를 띄지 않습니다(예: 660m<sup>2</sup>, 5km): 1곳(첫 자리: 49번째 글자)",
    ]);
    // 32번 지문: `5 %`와 `1,200 m<sup>`. `</sup> 의`, `</sup> 당`은 검사가 보지 않는다.
    expect(messagesAt(errors, "questions[10].stem")).toHaveLength(2);
    // 40번 지가변동률: ` ~ ` 1곳과 `6 %`·`5 %` 2곳. `기호 1`은 검사가 보지 않는다.
    const rates = messagesAt(errors, "questions[18].blocks[0].items[11].text");
    expect(rates).toHaveLength(2);
    expect(rates.some((message) => message.includes("% 앞") && message.includes("2곳"))).toBe(true);
    expect(rates.some((message) => message.includes("물결표") && message.includes("1곳"))).toBe(true);
    // 33번 보기: 수식 안 `100,000,000`의 쉼표 2곳.
    expect(messagesAt(errors, "questions[11].choices[0]")[0]).toContain("{,}");
    expect(messagesAt(errors, "questions[11].choices[0]")[0]).toContain("2곳");
  });
});

// ── 표 A ──────────────────────────────────────────────────────────────

interface CharLine {
  line: string;
  codes: number[];
  /** 메시지에 모두 들어 있어야 하는 것. */
  all?: string[];
  /** 메시지에 하나는 들어 있어야 하는 것. */
  any?: string[];
}

const TABLE_A: CharLine[] = [
  {
    line: "가운뎃점",
    codes: [0x318d, 0x119e, 0x2027, 0x30fb, 0xff65, 0x2022, 0x2219, 0x22c5],
    all: ["·"],
  },
  {
    line: "붙임표·줄표·빼기",
    codes: [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212, 0xfe63, 0xff0d],
    all: ["-(U+002D)"],
  },
  { line: "물결표", codes: [0x223c, 0x301c, 0xff5e], all: ["~(U+007E)"] },
  { line: "동그라미 머리 기호", codes: [0x25ef, 0x3007, 0x25e6, 0x26aa], all: ["○"] },
  { line: "작은따옴표", codes: [0x0027, 0x0060, 0x00b4, 0x201b], all: ["‘", "’"] },
  { line: "큰따옴표", codes: [0x0022, 0x201f], all: ["“", "”"] },
  { line: "낫표", codes: [0xff62, 0xff63], any: ["「", "」"] },
  {
    line: "위첨자·단위",
    codes: [0x00b2, 0x00b3, 0x00b9, 0x2070, 0x2079, 0x2082, 0x209f, 0x3300, 0x33a1, 0x33ff],
    any: ["<sup>", "<sub>"],
  },
  {
    line: "공백·제어 문자",
    codes: [0x0009, 0x000a, 0x000d, 0x00a0, 0x2003, 0x200b, 0x3000, 0xfeff],
    all: ["U+0020"],
  },
  {
    line: "그 밖(사용자 정의 영역, 대체 문자, 조합용 자모)",
    codes: [0xe000, 0xe034, 0xf8ff, 0xfffd, 0x1100, 0x1161, 0x11ff],
  },
];

describe("표 A: 같은 모양 글자를 지문에 끼워 넣으면 걸린다", () => {
  const cases = TABLE_A.flatMap(({ line, codes, all = [], any }) =>
    codes.map((cp) => ({ line, name: code(cp), cp, all, any })),
  );

  test.each(cases)("$line $name", ({ cp, all, any }) => {
    const hits = messagesAt(inserted(STEM, cp), STEM).filter(
      (message) =>
        message.includes(code(cp)) &&
        all.every((part) => message.includes(part)) &&
        (any === undefined || any.some((part) => message.includes(part))),
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].startsWith("1번: 글 규칙에 어긋납니다: ")).toBe(true);
    expect(hits[0]).toContain("1곳(첫 자리: 2번째 글자)");
  });

  // 대신 적을 꼴(NFKC)을 글자마다 알려 준다. 기대값은 손으로 적었다.
  test.each([
    { line: "전각", cp: 0xff01, instead: "!" },
    { line: "전각", cp: 0xff10, instead: "0" },
    { line: "전각", cp: 0xff21, instead: "A" },
    { line: "전각", cp: 0xff5d, instead: "}" },
    { line: "로마 숫자", cp: 0x2160, instead: "I" },
    { line: "로마 숫자", cp: 0x2163, instead: "IV" },
    { line: "로마 숫자", cp: 0x216b, instead: "XII" },
    { line: "로마 숫자", cp: 0x2170, instead: "i" },
    { line: "로마 숫자", cp: 0x217f, instead: "m" },
  ])("$line $cp → $instead", ({ cp, instead }) => {
    const glyph = String.fromCodePoint(cp);
    const hits = messagesAt(inserted(STEM, cp), STEM).filter((message) =>
      message.includes(`: ${code(cp)}(${glyph}) → ${instead}, 1곳`),
    );
    expect(hits).toHaveLength(1);
  });

  // 범위의 모든 코드를 한 글에 넣고, 코드마다 메시지가 한 줄씩 나오는지 본다.
  test.each([
    { line: "위첨자·단위", from: 0x2070, to: 0x209f },
    { line: "위첨자·단위", from: 0x3300, to: 0x33ff },
    { line: "전각 영숫자·부호", from: 0xff01, to: 0xff5e },
    { line: "로마 숫자", from: 0x2160, to: 0x217f },
    { line: "사용자 정의 영역", from: 0xe000, to: 0xf8ff },
    { line: "조합용 한글 자모", from: 0x1100, to: 0x11ff },
  ])("범위 $line: 처음부터 끝까지 모든 코드를 잡는다", ({ from, to }) => {
    const codes = range(from, to);
    const messages = messagesAt(
      replaced(STEM, `토${String.fromCodePoint(...codes)}지`),
      STEM,
    );
    // 메시지 꼬리의 `: U+E000, 1곳(…)` 또는 `: U+FF21(Ａ) → A, 1곳(…)`에서 코드를 꺼내 센다.
    const seen = new Map<string, number>();
    for (const message of messages) {
      const found = /: (U\+[0-9A-F]{4})(?:\(.\))?(?: → \S+)?, 1곳\(/u.exec(message)?.[1];
      if (found !== undefined) seen.set(found, (seen.get(found) ?? 0) + 1);
    }
    expect(codes.map(code).filter((name) => seen.get(name) !== 1)).toEqual([]);
    expect(messages).toHaveLength(codes.length);
  });

  test("범위 바로 밖의 글자는 잡지 않는다", () => {
    // U+20A0 ₠, U+32FF ㋿, U+3400 㐀, U+FF00(비어 있음), U+FF5F ｟, U+215F ⅟, U+2180 ↀ, U+10FF ჿ, U+1200 ሀ, U+00B7 ·
    for (const cp of [0x20a0, 0x32ff, 0x3400, 0xff00, 0xff5f, 0x215f, 0x2180, 0x10ff, 0x1200, 0xb7]) {
      expect({ cp: code(cp), errors: inserted(STEM, cp) }).toEqual({ cp: code(cp), errors: [] });
    }
  });

  test("한 글에 같은 글자가 여러 번 나오면 한 줄에 개수와 첫 자리를 적는다", () => {
    expect(messagesAt(replaced(STEM, "사용ㆍ수익ㆍ처분"), STEM)).toEqual([
      "1번: 글 규칙에 어긋납니다: 가운뎃점은 ·(U+00B7)로 적습니다: U+318D(ㆍ), 2곳(첫 자리: 3번째 글자)",
    ]);
  });

  test("공백·제어 문자와 찍히지 않는 글자는 코드만 적는다(오류 줄이 여러 줄로 갈라지지 않는다)", () => {
    const [newline] = messagesAt(inserted(STEM, 0x000a), STEM);
    expect(newline).toContain(": U+000A, 1곳");
    expect(newline).not.toContain("\n");
    expect(messagesAt(inserted(STEM, 0xe034), STEM)[0]).toContain(": U+E034, 1곳");
  });
});

describe("수식 안팎", () => {
  test("따옴표와 붙임표·줄표·빼기는 수식 밖에서만 본다", () => {
    // 수식 안의 U+0027(프라임), U+0022, U+0060, U+2212(빼기), U+2013은 LaTeX 문법을 따른다.
    for (const text of ["$f'(x)$", '$a"b$', "$a`b$", "$a − b$", "$a – b$"]) {
      expect({ text, errors: replaced(STEM, text) }).toEqual({ text, errors: [] });
    }
  });

  test("수식 밖의 것은 수식 옆에 있어도 걸리고, 자리는 글 전체에서 센다", () => {
    expect(messagesAt(replaced(STEM, "$f'(x)$의 '값'"), STEM)).toEqual([
      "1번: 글 규칙에 어긋납니다: 작은따옴표는 여는 ‘(U+2018)와 닫는 ’(U+2019)로 적습니다: U+0027('), 2곳(첫 자리: 10번째 글자)",
    ]);
    const minus = messagesAt(replaced(STEM, "$a − b$와 가 − 나"), STEM);
    expect(minus).toHaveLength(1);
    expect(minus[0]).toContain("U+2212(−), 1곳(첫 자리: 12번째 글자)");
  });

  test("나머지 글자 줄은 수식 안에서도 본다", () => {
    for (const cp of [0x318d, 0x223c, 0x25ef, 0xff62, 0x00b2, 0xff21, 0x2163, 0x00a0, 0xe034]) {
      const text = `$a${String.fromCodePoint(cp)}b$`;
      const hits = messagesAt(replaced(STEM, text), STEM).filter((m) => m.includes(code(cp)));
      expect({ text, count: hits.length }).toEqual({ text, count: 1 });
    }
  });

  test("수식 안의 전각 붙임표 U+FF0D는 붙임표 줄이 아니라 전각 줄에 걸린다", () => {
    const messages = messagesAt(replaced(STEM, "$a－b$"), STEM);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("전각");
    expect(messages[0]).toContain("U+FF0D(－) → -, 1곳");
  });

  test("좁은 틈과 빈 괄호는 수식 밖에서만 본다", () => {
    for (const text of ["$g()$", "$a ~ b$", "$f(1, 2)$", "$100{,}000{,}000$", "$x$ 는 $y$"]) {
      expect({ text, errors: replaced(STEM, text) }).toEqual({ text, errors: [] });
    }
    // 수식 바로 뒤는 수식 밖이다: 닫는 `$` 다음의 `) %`와 ` ~`는 잡힌다.
    const after = messagesAt(replaced(STEM, "$x$) %"), STEM);
    expect(after).toHaveLength(1);
    expect(after[0]).toContain("% 앞");
    expect(after[0]).toContain("1곳(첫 자리: 5번째 글자)");
    const tilde = messagesAt(replaced(STEM, "$x$ ~3"), STEM);
    expect(tilde).toHaveLength(1);
    expect(tilde[0]).toContain("1곳(첫 자리: 4번째 글자)");
    // 수식 바로 뒤의 ` %`는 공백 앞이 숫자도 닫는 괄호도 아니므로 잡지 않는다(C-4a 수용 기준 12).
    expect(replaced(STEM, "$x$ %")).toEqual([]);
  });

  test("수식 쉼표는 수식 안에서만 본다", () => {
    expect(replaced(STEM, "18,000만원과 500,000,000원")).toEqual([]);
    const messages = messagesAt(replaced(STEM, "1,000원은 $1,000$이고 $(1,2,3)$"), STEM);
    expect(messages).toEqual([
      "1번: 글 규칙에 어긋납니다: 수식 안의 자릿수 쉼표는 {,}로 적습니다(예: 100{,}000{,}000). 나열하는 쉼표이면 뒤를 띕니다(예: f(1, 2)): 3곳(첫 자리: 11번째 글자)",
    ]);
  });

  test("글 문법에 어긋난 글은 수식 안팎을 가르는 검사를 건너뛰고, 글 전체에서 보는 검사는 한다", () => {
    // 짝이 없는 $ 하나: 따옴표·좁은 틈은 보지 않는다(어디가 수식인지 알 수 없다).
    const skipped = messagesAt(replaced(STEM, "it's 60 %인 US$100"), STEM);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toContain("글 문법에 어긋납니다");
    // 가운뎃점과 글 끝 공백은 그래도 잡는다.
    const kept = messagesAt(replaced(STEM, "사용ㆍ수익 US$100 "), STEM);
    expect(kept).toHaveLength(3);
    expect(kept.some((message) => message.includes("글 문법에 어긋납니다"))).toBe(true);
    expect(kept.some((message) => message.includes("U+318D"))).toBe(true);
    expect(kept.some((message) => message.includes("글 끝에 공백"))).toBe(true);
  });
});

// ── 표 C ──────────────────────────────────────────────────────────────

const E_ACUTE_DECOMPOSED = `e${String.fromCodePoint(0x0301)}`;
const COMPATIBILITY_HANJA = String.fromCodePoint(0xf900);

const TABLE_C: { line: string; text: string; includes: string }[] = [
  { line: "공백", text: " ", includes: "공백" },
  { line: "공백", text: "토지 ", includes: "공백" },
  { line: "공백", text: " 토지", includes: "공백" },
  { line: "공백", text: "토지  에 관한", includes: "공백" },
  { line: "% 앞 공백", text: "60 %를", includes: "%" },
  { line: "% 앞 공백", text: "( ㄱ ) %", includes: "%" },
  { line: "숫자와 단위 사이 공백", text: "660 m<sup>2</sup>임", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "5 km 이내", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "3 kg의", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "10 ha를", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "5 cm", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "2 mm", includes: "단위" },
  { line: "숫자와 단위 사이 공백", text: "5 m", includes: "단위" },
  { line: "물결표 양옆 공백", text: "1 ~3", includes: "~" },
  { line: "물결표 양옆 공백", text: "1~ 3", includes: "~" },
  { line: "빈 괄호", text: "()에 들어갈", includes: "( )" },
  { line: "수식 쉼표", text: "$1,000$", includes: "{,}" },
  { line: "수식 쉼표", text: "$(1,2)$", includes: "{,}" },
  { line: "NFC", text: E_ACUTE_DECOMPOSED, includes: "NFC" },
  { line: "NFC", text: COMPATIBILITY_HANJA, includes: "NFC" },
  { line: "태그 꼴", text: "<u >틀린</u>", includes: "태그" },
  { line: "태그 꼴", text: "<br />", includes: "태그" },
  { line: "달러 글자", text: "US$100", includes: "$" },
];

describe("% 앞 공백은 공백 앞 글자가 숫자이거나 닫는 괄호일 때만 오류다(C-4a 수용 기준 12)", () => {
  test.each(["60 %를", "( ㄱ ) %", "연 5 %", "(6) %의", "0 %"])("오류: [%s]", (text) => {
    const messages = messagesAt(replaced(STEM, text), STEM);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("% 앞을 띄지 않습니다");
  });

  test.each(["(단위: %)", "비율 %", "(단위:%)", "60%를", "( ㄱ )%", "증가율(단위 : %)", "%는 백분율"])(
    "통과: [%s]",
    (text) => {
      expect(replaced(STEM, text)).toEqual([]);
    },
  );

  test("자리는 공백의 자리다. 한 글에 여러 곳이면 한 줄로 모은다", () => {
    const messages = messagesAt(replaced(STEM, "비율 %는 60 %이고 ( ㄱ ) %"), STEM);
    expect(messages).toEqual([
      "1번: 글 규칙에 어긋납니다: % 앞을 띄지 않습니다(예: 60%를): 2곳(첫 자리: 9번째 글자)",
    ]);
  });

  test("보기, 글상자 항목, 표 칸에서도 같다", () => {
    for (const path of [CHOICE_4, BOX_ITEM, CELL]) {
      expect(replaced(path, "(단위: %)")).toEqual([]);
      expect(replaced(path, "( ㄱ ) %").map((error) => error.path)).toEqual([path]);
    }
  });
});

describe("표 C: 공백·좁은 틈·그 밖을 지문에 바꿔 넣으면 걸린다", () => {
  test.each(TABLE_C)("$line: [$text]", ({ text, includes }) => {
    const errors = replaced(STEM, text);
    // 위반이 하나뿐인 글이므로 오류도 그 자리의 한 줄뿐이다(다른 규칙이 덩달아 걸리지 않는다).
    expect(errors.map((error) => error.path)).toEqual([STEM]);
    expect(errors[0].message).toContain(includes);
    expect(errors[0].message.startsWith("1번: ")).toBe(true);
  });

  test("메시지가 어느 규칙인지 말한다", () => {
    const only = (text: string) => messagesAt(replaced(STEM, text), STEM).join("\n");
    expect(only(" ")).toContain("공백뿐인 글");
    expect(only("토지 ")).toContain("글 끝에 공백");
    expect(only(" 토지")).toContain("글 머리에 공백");
    expect(only("토지  에 관한")).toContain("공백이 둘 이상");
    expect(only("60 %를")).toContain("% 앞을 띄지 않습니다");
    expect(only("5 km 이내")).toContain("숫자와 단위 기호 사이를 띄지 않습니다");
    expect(only("1 ~3")).toContain("물결표(~) 양옆을 띄지 않습니다");
    expect(only("1~ 3")).toContain("물결표(~) 양옆을 띄지 않습니다");
    expect(only("()에 들어갈")).toContain("빈 괄호는 사이를 한 칸 띄어 ( )로");
    expect(only("$1,000$")).toContain("수식 안의 자릿수 쉼표는 {,}로");
    expect(only(E_ACUTE_DECOMPOSED)).toContain("지금 U+0065, NFC로는 U+00E9");
    expect(only(COMPATIBILITY_HANJA)).toContain("지금 U+F900, NFC로는 U+8C48");
  });

  test("위반 둘: `60 %를 사용ㆍ수익`은 %의 메시지와 U+318D의 메시지가 둘 다 나온다", () => {
    const messages = messagesAt(replaced(STEM, "60 %를 사용ㆍ수익"), STEM);
    expect(messages).toHaveLength(2);
    expect(messages.some((message) => message.includes("% 앞"))).toBe(true);
    expect(messages.some((message) => message.includes("U+318D"))).toBe(true);
  });

  test("물결표 양옆을 다 띈 것은 한 곳으로 센다", () => {
    const [message] = messagesAt(replaced(STEM, "1 ~ 3과 5 ~ 7"), STEM);
    expect(message).toContain("2곳(첫 자리: 2번째 글자)");
  });

  test("단위 뒤에 영문자가 이어지면 낱말로 보고 잡지 않는다", () => {
    for (const text of ["5 major", "3 kgs", "2 mmHg", "10 hands", "7 cmd", "9 kmph"]) {
      expect({ text, errors: replaced(STEM, text) }).toEqual({ text, errors: [] });
    }
  });
});

// ── 표 B ──────────────────────────────────────────────────────────────

describe("표 B: 걸리면 안 되는 글", () => {
  test.each([
    "제3조 ① 임대인은 ③의 경우",
    "[IV]에 해당하는 [I]",
    "ㄱ, ㄴ, ㄷ",
    "도지사(道知事)",
    "甲·乙",
    "「주택법」상 ‘공사’와 “가”",
    "( )에 들어갈 ( ㄱ )",
    "임대보증금 + 월 단위의 차임액 × ( ㄱ )",
    "1/2지분의 60%를",
    "660m<sup>2</sup>임",
    "2026.06.01.~2026.10.31.",
    "(ㄱ - ㄴ)",
    "A < B > C & D",
    "5 major",
  ])("글: %s", (text) => {
    expect(validateSessionFile(replacedDraft(STEM, text)).ok).toBe(true);
  });

  // 진짜 띄어쓰기와 기계로 가를 수 없어 옮기는 사람이 지키는 규칙이다.
  test.each(["100m<sup>2</sup> 이하", "m<sup>2</sup> 당", "기호 1에 비해"])(
    "검증기가 일부러 보지 않는 것: %s",
    (text) => {
      expect(validateSessionFile(replacedDraft(STEM, text)).ok).toBe(true);
    },
  );

  test.each([
    "$100{,}000{,}000$",
    "$f(1, 2)$",
    `$f${String.fromCodePoint(0x0027)}(x)$`,
    `$a ${String.fromCodePoint(0x2212)} b$`,
    "$g()$",
  ])("수식 안: %s", (text) => {
    expect(validateSessionFile(replacedDraft(STEM, text)).ok).toBe(true);
  });

  test("대표 글자는 어느 자리에서도 걸리지 않는다", () => {
    const text = "가·나 - 다~라 ○ ‘마’ “바” 「사」 『아』 m<sup>2</sup> H<sub>2</sub>O";
    for (const path of [STEM, CHOICE_4, BOX_ITEM, CELL]) {
      expect({ path, errors: replaced(path, text) }).toEqual({ path, errors: [] });
    }
  });
});

// ── 표 D ──────────────────────────────────────────────────────────────

describe("표 D: 자리마다", () => {
  test.each([CHOICE_4, BOX_ITEM, CELL, SUBJECT_NAME])("%s에 U+318D를 끼워 넣으면 걸린다", (path) => {
    const errors = inserted(path, 0x318d);
    expect(errors.map((error) => error.path)).toEqual([path]);
    expect(errors[0].message).toContain("U+318D");
  });

  test("보기를 공백 하나로 바꾸면 걸린다", () => {
    const errors = replaced(CHOICE_0, " ");
    expect(errors.map((error) => error.path)).toEqual([CHOICE_0]);
    expect(errors[0].message).toContain("공백");
  });

  test("과목 이름 앞에 공백을 넣으면 걸린다(메시지에 문항 번호는 없다)", () => {
    const errors = replaced(SUBJECT_NAME, " 부동산학개론");
    expect(errors).toEqual([
      { path: SUBJECT_NAME, message: "글 규칙에 어긋납니다: 글 머리에 공백이 있습니다" },
    ]);
  });

  test("글상자 항목 머리의 `ㅇ` + 공백은 걸린다", () => {
    const errors = replaced(BOX_ITEM, "ㅇ 자연적 조건");
    expect(errors.map((error) => error.path)).toEqual([BOX_ITEM]);
    expect(errors[0].message).toContain("○");
    expect(errors[0].message).toContain("U+3147");
  });

  test("`ㅇ.`으로 시작하는 글상자 항목과, 글상자 항목이 아닌 자리의 `ㅇ` + 공백은 걸리지 않는다", () => {
    expect(replaced(BOX_ITEM, "ㅇ. 여덟째 항목")).toEqual([]);
    expect(replaced(STEM, "ㅇ 자연적 조건")).toEqual([]);
    expect(replaced(CHOICE_0, "ㅇ 자연적 조건")).toEqual([]);
    expect(replaced(CELL, "ㅇ 자연적 조건")).toEqual([]);
    // 머리가 아닌 자리의 ㅇ도 걸리지 않는다.
    expect(replaced(BOX_ITEM, "○ ㅇ 표시")).toEqual([]);
  });

  test("표 칸은 빈 문자열이어도, `-` 하나여도 된다. 공백뿐이면 걸린다", () => {
    expect(replaced(CELL, "")).toEqual([]);
    expect(replaced(CELL, "-")).toEqual([]);
    const errors = replaced(CELL, " ");
    expect(errors.map((error) => error.path)).toEqual([CELL]);
    expect(errors[0].message).toContain("공백");
  });

  test("좁은 틈·수식 쉼표도 보기, 글상자 항목, 표 칸에서 본다", () => {
    for (const path of [CHOICE_4, BOX_ITEM, CELL]) {
      expect(replaced(path, "60 %").map((error) => error.path)).toEqual([path]);
      expect(replaced(path, "$1,000$").map((error) => error.path)).toEqual([path]);
    }
  });
});

describe("과목 이름(subjects[i].name)", () => {
  test("표 A의 글자를 모두 본다. 글 문법이 없으므로 따옴표·붙임표도 글 전체에서 본다", () => {
    for (const cp of [0x0027, 0x0022, 0x2212, 0x223c, 0x25ef, 0xff62, 0x33a1, 0xff21, 0x2163, 0x00a0, 0xfffd]) {
      const errors = inserted(SUBJECT_NAME, cp);
      expect({ cp: code(cp), paths: errors.map((error) => error.path) }).toEqual({
        cp: code(cp),
        paths: [SUBJECT_NAME],
      });
      expect(errors[0].message).toContain(code(cp));
    }
  });

  test("공백과 NFC를 본다", () => {
    for (const [name, includes] of [
      ["부동산학개론 ", "글 끝에 공백"],
      ["부동산학  개론", "공백이 둘 이상"],
      [" ", "공백뿐인 글"],
      [`부동산학개론 ${E_ACUTE_DECOMPOSED}`, "NFC"],
    ]) {
      const errors = replaced(SUBJECT_NAME, name);
      expect(errors.map((error) => error.path)).toEqual([SUBJECT_NAME]);
      expect(errors[0].message).toContain(includes);
    }
  });

  test("좁은 틈·빈 괄호는 보지 않는다(수용 기준의 '검사가 미치는 곳')", () => {
    expect(replaced(SUBJECT_NAME, "부동산학개론 ()")).toEqual([]);
    expect(replaced(SUBJECT_NAME, "민법 1 ~ 3편")).toEqual([]);
  });

  test("둘째 과목도 본다", () => {
    const errors = inserted("subjects[1].name", 0x318d);
    expect(errors.map((error) => error.path)).toEqual(["subjects[1].name"]);
  });
});

describe("검사하지 않는 자리", () => {
  test("파일 이름(source.download, source.pdf)은 받은 그대로여야 하므로 글 규칙을 보지 않는다", () => {
    for (const path of ["source.download", "source.pdf"]) {
      expect(inserted(path, 0x318d)).toEqual([]);
      expect(replaced(path, "2026년  제37회 'A' 60 %.zip")).toEqual([]);
    }
  });
});
