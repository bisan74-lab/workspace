import { mathRanges, positionOf } from "./rich-text.ts";

// 글 규칙 검사(C-2b). 규칙을 풀어 쓴 글은 docs/content-format.md "글 규칙"에 있고,
// 고른 까닭은 docs/backlog.md "결정"의 사이클 4·5·6 줄들에 있다.
//
// 보는 것은 둘이다.
//   1. 같은 모양 글자: 모양이 같은 글자는 한 가지 코드로 적는다. "잡는 코드"가 글에 있으면 오류다.
//   2. 공백과 좁은 틈: 글 머리·끝의 공백, 이어진 공백, 숫자·닫는 괄호 뒤의 `%` 앞·숫자와 단위(도 포함) 사이·
//      원화 기호와 글자 `$`(`\$`) 뒤·물결표 양옆의 공백, 숫자 사이의 곱셈표로 적은 영문자 x, 사이가 없는 빈 괄호, 수식 안의 맨 쉼표, 수식 안 공백(C-2d), NFC가 아닌 글.
//
// 수식(`$…$`) 안은 LaTeX 문법을 따르므로 따옴표·붙임표와 좁은 틈·빈 괄호는 수식 밖에서만 본다.
// 수식 쉼표와 수식 안 공백은 수식 안에서만 본다. 나머지는 글 전체에서 본다.
//
// 검사가 일부러 보지 않는 것(진짜 띄어쓰기와 기계로 가를 수 없다): `</sup>` 뒤 한글 앞의 공백,
// `기호 1` 같은 "낱말 + 숫자" 사이의 공백. 이것은 옮기는 사람이 지킨다.

/** `U+318D` 꼴(대문자 16진수, 4자리 이상). */
function codeOf(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function oneOf(...codes: number[]): (cp: number) => boolean {
  const set = new Set(codes);
  return (cp) => set.has(cp);
}

function between(from: number, to: number): (cp: number) => boolean {
  return (cp) => cp >= from && cp <= to;
}

function nfkc(ch: string): string {
  return ch.normalize("NFKC");
}

// 유니코드 분류가 공백(Z: 낱말·줄·문단 구분), 제어(Cc), 서식(Cf: 너비 없는 공백 U+200B, BOM U+FEFF 등)인 글자.
// U+0020도 여기에 걸리므로 쓰는 쪽에서 뺀다.
const SPACE_OR_CONTROL = /^[\p{Z}\p{Cc}\p{Cf}]$/u;

interface CharRule {
  /** all: 글 전체(수식 안 포함). outsideMath: 수식 밖에서만. */
  scope: "all" | "outsideMath";
  matches: (cp: number) => boolean;
  /** 메시지 머리. 대표 글자를 담는다. */
  rule: string;
  /** 글자마다 대신 적을 꼴이 다를 때(전각, 로마 숫자). */
  instead?: (ch: string) => string;
  /** 메시지에 글자 모양을 보일지. 공백·제어 문자와 찍히지 않는 글자는 코드만 적는다. */
  glyph: boolean;
}

// 위에서부터 보고 처음 맞는 줄로 잡는다. 그래서 두 줄에 걸친 코드는 위 줄이 가져간다:
// U+119E(가운뎃점 줄, 조합용 자모 범위), U+FF0D(붙임표 줄, 전각 범위), U+FF5E(물결표 줄, 전각 범위).
// 수식 안의 U+FF0D는 붙임표 줄을 건너뛰고 전각 줄에 걸린다.
const CHAR_RULES: readonly CharRule[] = [
  {
    scope: "all",
    matches: oneOf(0x318d, 0x119e, 0x2027, 0x30fb, 0xff65, 0x2022, 0x2219, 0x22c5),
    rule: "가운뎃점은 ·(U+00B7)로 적습니다",
    glyph: true,
  },
  {
    scope: "outsideMath",
    matches: (cp) =>
      (cp >= 0x2010 && cp <= 0x2015) || cp === 0x2212 || cp === 0xfe63 || cp === 0xff0d,
    rule: "붙임표·줄표·빼기는 -(U+002D)로 적습니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: oneOf(0x223c, 0x301c, 0xff5e),
    rule: "물결표는 ~(U+007E)로 적습니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: oneOf(0x25ef, 0x3007, 0x25e6, 0x26aa),
    rule: "동그라미 머리 기호는 ○(U+25CB)로 적습니다",
    glyph: true,
  },
  {
    scope: "outsideMath",
    matches: oneOf(0x0027, 0x0060, 0x00b4, 0x201b),
    rule: "작은따옴표는 여는 ‘(U+2018)와 닫는 ’(U+2019)로 적습니다",
    glyph: true,
  },
  {
    scope: "outsideMath",
    matches: oneOf(0x0022, 0x201f),
    rule: "큰따옴표는 여는 “(U+201C)와 닫는 ”(U+201D)로 적습니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: oneOf(0xff62, 0xff63),
    rule: "낫표는 「 」(U+300C·U+300D)와 『 』(U+300E·U+300F)로 적습니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: (cp) =>
      cp === 0x00b2 ||
      cp === 0x00b3 ||
      cp === 0x00b9 ||
      (cp >= 0x2070 && cp <= 0x209f) ||
      (cp >= 0x3300 && cp <= 0x33ff),
    rule: "위첨자·아래첨자·단위 기호를 한 글자로 적지 않습니다. 낱글자와 <sup>·<sub>로 적습니다(예: m<sup>2</sup>)",
    glyph: true,
  },
  {
    scope: "all",
    matches: oneOf(0xffe6),
    rule: "원화 기호는 ₩(U+20A9)로 적습니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: oneOf(0x2103, 0x00ba, 0x02da),
    rule: "도는 °(U+00B0)로 적습니다. 섭씨는 °C 두 글자입니다",
    glyph: true,
  },
  {
    scope: "all",
    matches: between(0xff01, 0xff5e),
    rule: "전각 영숫자·부호를 쓰지 않습니다. ASCII로 적습니다",
    instead: nfkc,
    glyph: true,
  },
  {
    scope: "all",
    matches: between(0x2160, 0x217f),
    rule: "로마 숫자를 한 글자로 적지 않습니다. 영문자 I·V·X로 적습니다(예: [IV])",
    instead: nfkc,
    glyph: true,
  },
  {
    scope: "all",
    matches: (cp) => cp !== 0x20 && SPACE_OR_CONTROL.test(String.fromCodePoint(cp)),
    rule: "공백은 U+0020만 씁니다. 탭·줄바꿈·다른 공백·제어 문자를 쓰지 않습니다",
    glyph: false,
  },
  {
    scope: "all",
    matches: between(0xe000, 0xf8ff),
    rule: "사용자 정의 영역(U+E000~U+F8FF)의 글자를 쓰지 않습니다",
    glyph: false,
  },
  {
    scope: "all",
    matches: oneOf(0xfffd),
    rule: "깨진 글자의 흔적인 대체 문자를 쓰지 않습니다",
    glyph: false,
  },
  {
    scope: "all",
    matches: between(0x1100, 0x11ff),
    rule: "조합용 한글 자모(U+1100~U+11FF)를 쓰지 않습니다. 완성된 글자나 호환 자모(ㄱ~ㅎ, ㅏ~ㅣ)로 적습니다",
    glyph: false,
  },
];

type Range = readonly [start: number, end: number];

function where(count: number, firstPosition: number): string {
  return `${count}곳(첫 자리: ${firstPosition}번째 글자)`;
}

/**
 * 같은 모양 글자 검사. 한 글에서 (규칙, 코드)마다 한 줄을 낸다.
 * math가 null이면 수식 안팎을 알 수 없는 글이라 수식 밖에서만 보는 줄을 건너뛴다.
 */
function charProblems(text: string, math: readonly Range[] | null): string[] {
  interface Tally {
    rule: CharRule;
    ch: string;
    count: number;
    first: number;
  }
  const found = new Map<string, Tally>();

  let index = 0;
  let position = 0;
  let next = 0; // 아직 지나지 않은 첫 수식 구간
  for (const ch of text) {
    position += 1;
    const cp = ch.codePointAt(0) ?? 0;
    let inMath = false;
    if (math !== null) {
      while (next < math.length && math[next][1] <= index) next += 1;
      inMath = next < math.length && math[next][0] <= index;
    }
    index += ch.length;
    // 글의 대부분인 한글 음절과, 표에 없는 ASCII 글자(공백 U+0020 포함)는 표를 훑지 않는다.
    // ASCII에서 표에 있는 것은 제어 문자(U+0000~U+001F, U+007F)와 U+0022, U+0027, U+0060뿐이다.
    if (cp >= 0xac00 && cp <= 0xd7a3) continue;
    if (cp >= 0x20 && cp < 0x7f && cp !== 0x22 && cp !== 0x27 && cp !== 0x60) continue;

    const ruleIndex = CHAR_RULES.findIndex(
      (rule) => (rule.scope === "all" || (math !== null && !inMath)) && rule.matches(cp),
    );
    if (ruleIndex === -1) continue;
    const id = `${ruleIndex}:${cp}`;
    const tally = found.get(id);
    if (tally === undefined) {
      found.set(id, { rule: CHAR_RULES[ruleIndex], ch, count: 1, first: position });
    } else {
      tally.count += 1;
    }
  }

  return Array.from(found.values(), ({ rule, ch, count, first }) => {
    const cp = ch.codePointAt(0) ?? 0;
    const shown = rule.glyph ? `${codeOf(cp)}(${ch})` : codeOf(cp);
    const instead = rule.instead ? ` → ${rule.instead(ch)}` : "";
    return `${rule.rule}: ${shown}${instead}, ${where(count, first)}`;
  });
}

/** 공백 검사(글 전체). 여기서 공백은 U+0020이다. 다른 공백 글자는 같은 모양 글자 검사가 잡는다. */
function spaceProblems(text: string): string[] {
  if (text.trim() === "") return ["공백뿐인 글입니다"];
  const problems: string[] = [];
  if (text !== text.trimStart()) problems.push("글 머리에 공백이 있습니다");
  if (text !== text.trimEnd()) problems.push("글 끝에 공백이 있습니다");
  const doubled = Array.from(text.matchAll(/ {2,}/g));
  if (doubled.length > 0) {
    problems.push(
      `공백이 둘 이상 이어져 있습니다. 한 칸만 띕니다: ${where(doubled.length, positionOf(text, doubled[0].index))}`,
    );
  }
  return problems;
}

function nfcProblems(text: string): string[] {
  const normalized = text.normalize("NFC");
  if (normalized === text) return [];
  const before = Array.from(text);
  const after = Array.from(normalized);
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i += 1;
  const now = i < before.length ? codeOf(before[i].codePointAt(0) ?? 0) : "글의 끝";
  const want = i < after.length ? codeOf(after[i].codePointAt(0) ?? 0) : "글의 끝";
  return [
    `NFC로 정규화한 글이 아닙니다(${i + 1}번째 글자부터 다릅니다. 지금 ${now}, NFC로는 ${want})`,
  ];
}

interface PatternRule {
  pattern: RegExp;
  rule: string;
}

// 수식 밖에서만 보는 좁은 틈과 빈 괄호. 태그는 글자 그대로 둔 채 본다(`660 m<sup>2</sup>`의 `0 m`).
const OUTSIDE_MATH_PATTERNS: readonly PatternRule[] = [
  {
    // 공백 앞 글자가 숫자이거나 닫는 괄호일 때만 잡는다(`60 %를`, `( ㄱ ) %`).
    // `(단위: %)`, `비율 %`처럼 글 뒤에 낱말 사이만큼 띄고 오는 `%`는 좁은 틈이 아니라 원문 간격대로 적는다.
    pattern: /(?<=[0-9)]) %/g,
    rule: "% 앞을 띄지 않습니다(예: 60%를)",
  },
  {
    // 단위 뒤에 영문자가 이어지면 낱말로 보고 잡지 않는다(`5 major`).
    pattern: /\d (?:km|cm|mm|kg|ha|MPa|kV|m)(?![A-Za-z])/g,
    rule: "숫자와 단위 기호 사이를 띄지 않습니다(예: 660m<sup>2</sup>, 5km)",
  },
  { pattern: /\d °/g, rule: "숫자와 도(°) 사이를 띄지 않습니다(예: 45°, 25°C)" },
  { pattern: /₩ (?=\d)/g, rule: "원화 기호(₩)와 숫자 사이를 띄지 않습니다(예: ₩1,000)" },
  { pattern: /\\\$ (?=\d)/g, rule: "글자 $(\\$)와 숫자 사이를 띄지 않습니다(예: \\$70)" },
  {
    // 숫자 사이에 낀 것만 본다. `x축`처럼 낱말에 든 영문자는 곱셈표가 아니다. `3x4x5`의 둘째도 세도록 숫자는 먹지 않는다.
    pattern: /(?<=\d) ?[xX] ?(?=\d)/g,
    rule: "곱셈표는 ×(U+00D7)로 적습니다. 영문자 x로 적지 않습니다(예: 20×1년)",
  },
  { pattern: / ~ ?|~ /g, rule: "물결표(~) 양옆을 띄지 않습니다(예: 2026.06.01.~2026.10.31.)" },
  { pattern: /\(\)/g, rule: "빈 괄호는 사이를 한 칸 띄어 ( )로 적습니다" },
];

// 수식 안에서 숫자 사이에 낀 맨 쉼표. `1,2,3`의 둘째 쉼표도 세도록 뒤 숫자는 먹지 않는다.
const MATH_COMMA = /\d,(?=\d)/g;
const MATH_COMMA_RULE =
  "수식 안의 자릿수 쉼표는 {,}로 적습니다(예: 100{,}000{,}000). 나열하는 쉼표이면 뒤를 띕니다(예: f(1, 2))";

/** 수식 구간을 같은 길이의 `$`로 덮는다(자리가 밀리지 않는다). */
function maskMath(text: string, math: readonly Range[]): string {
  let out = "";
  let cursor = 0;
  for (const [start, end] of math) {
    out += text.slice(cursor, start) + "$".repeat(end - start);
    cursor = end;
  }
  return out + text.slice(cursor);
}

function outsideMathProblems(text: string, math: readonly Range[]): string[] {
  const outside = maskMath(text, math);
  const problems: string[] = [];
  for (const { pattern, rule } of OUTSIDE_MATH_PATTERNS) {
    const matches = Array.from(outside.matchAll(pattern));
    if (matches.length > 0) {
      problems.push(`${rule}: ${where(matches.length, positionOf(text, matches[0].index))}`);
    }
  }
  return problems;
}

function mathCommaProblems(text: string, math: readonly Range[]): string[] {
  let count = 0;
  let first = -1;
  for (const [start, end] of math) {
    for (const match of text.slice(start, end).matchAll(MATH_COMMA)) {
      count += 1;
      if (first === -1) first = start + match.index + 1; // 쉼표의 자리
    }
  }
  return count === 0 ? [] : [`${MATH_COMMA_RULE}: ${where(count, positionOf(text, first))}`];
}

// ── 수식 안 공백(C-2d) ─────────────────────────────────────────────────
// 수식 모드의 공백은 화면에 차이를 내지 않아 그림으로 가릴 수 없다. 그래서 한 가지 꼴로만 적는다
// (docs/backlog.md "결정"의 사이클 7 첫 물결 뒤 줄). 수식 안에는 공백을 넣지 않고, 아래 두 자리에만 한 칸씩 넣는다.
//   ① 영문자 명령(`\` 뒤에 영문자가 1자 이상 이어진 것) 바로 뒤에 영문자·숫자·`\`가 오는 자리: `\times 10`, `\pi r`
//   ② `{,}` 꼴이 아닌 쉼표 뒤에 글자가 이어지는 자리: `f(1, 2)`
// 그 두 자리에 공백이 없어도, 다른 자리에 공백이 있어도, 한 자리에 공백이 둘 이상이어도 어긋난 것이다.
// 숫자 사이의 맨 쉼표(`1,000`)는 자릿수 쉼표인지 나열인지 알 수 없어 "수식 쉼표" 줄에 맡기고 여기서는 세지 않는다.
// 잡지 못하는 것: `\timesb`(명령 이름이 `\timesb`로 읽힌다). `\ `(역슬래시 + 공백)는 화면에 틈을 내는
// 띄우기 명령이라 그 공백은 세지 않는다(띄어 쓴 식은 옮기지 말고 보고하는 것이 규칙이다).

const MATH_SPACE_RULE =
  "수식 안 공백은 영문자 명령 뒤(영문자·숫자·\\ 앞)와 나열하는 쉼표 뒤에만 한 칸 넣습니다. 그 밖에는 붙입니다(예: \\times 10, f(1, 2))";

/** 수식 안에서 공백이 아닌 토막 하나. 영문자 명령(`\times`), 역슬래시 + 글자 하나(`\{`, `\ `), 그 밖의 글자 하나. */
interface MathToken {
  start: number;
  end: number;
  text: string;
  /** 영문자 명령인지. */
  word: boolean;
}

const LETTERS_AT = /[A-Za-z]+/y;

function mathTokens(tex: string): MathToken[] {
  const tokens: MathToken[] = [];
  let i = 0;
  while (i < tex.length) {
    if (tex[i] === " ") {
      i += 1;
      continue;
    }
    let end = i + String.fromCodePoint(tex.codePointAt(i) ?? 0).length;
    let word = false;
    if (tex[i] === "\\" && i + 1 < tex.length) {
      LETTERS_AT.lastIndex = i + 1;
      const letters = LETTERS_AT.exec(tex);
      if (letters !== null) {
        end = i + 1 + letters[0].length;
        word = true;
      } else {
        // `\{`, `\%`, `\\`, `\ `: 역슬래시 뒤의 글자 하나까지가 한 토막이다.
        end = i + 1 + String.fromCodePoint(tex.codePointAt(i + 1) ?? 0).length;
      }
    }
    tokens.push({ start: i, end, text: tex.slice(i, end), word });
    i = end;
  }
  return tokens;
}

const LETTER_DIGIT_OR_BACKSLASH = /^[A-Za-z0-9\\]/;
const DIGIT = /^[0-9]$/;

interface MathSpaceScan {
  /** 어긋난 자리의 수(있으면 안 되는 공백 + 빠진 공백). */
  count: number;
  /** 첫 어긋난 자리(tex 안의 UTF-16 자리). 없으면 -1. 빠진 공백은 공백이 들어갈 자리(뒤 글자의 자리)다. */
  first: number;
  /** 규칙대로 고쳐 적은 꼴. 공백만 빼거나 넣는다. */
  fixed: string;
}

function scanMathSpaces(tex: string): MathSpaceScan {
  const tokens = mathTokens(tex);
  let count = 0;
  let first = -1;
  let fixed = "";
  const found = (howMany: number, at: number) => {
    count += howMany;
    if (first === -1) first = at;
  };

  // k번째 틈: tokens[k - 1]과 tokens[k] 사이. k가 0이면 수식 머리, tokens.length이면 수식 끝이다.
  for (let k = 0; k <= tokens.length; k += 1) {
    const before = k > 0 ? tokens[k - 1] : null;
    const after = k < tokens.length ? tokens[k] : null;
    const gapStart = before === null ? 0 : before.end;
    const spaces = (after === null ? tex.length : after.start) - gapStart;

    let wanted = false; // 이 틈에 공백 한 칸이 있어야 하는지
    let leave = false; // 숫자 사이의 맨 쉼표: 세지도 고치지도 않는다
    if (before !== null && after !== null) {
      if (before.word) {
        wanted = LETTER_DIGIT_OR_BACKSLASH.test(after.text);
      } else if (before.text === ",") {
        const twoBefore = k > 1 ? tokens[k - 2] : null;
        const digitGroup = twoBefore?.text === "{" && after.text === "}"; // `{,}`
        wanted = !digitGroup;
        leave = wanted && spaces === 0 && twoBefore !== null && DIGIT.test(twoBefore.text) && DIGIT.test(after.text);
      }
    }

    if (leave) {
      // 그대로 둔다.
    } else if (wanted) {
      if (spaces === 0 && after !== null) found(1, after.start);
      if (spaces > 1) found(spaces - 1, gapStart + 1);
      fixed += " ";
    } else if (spaces > 0) {
      found(spaces, gapStart);
    }
    if (after !== null) fixed += after.text;
  }
  return { count, first, fixed };
}

/** 수식 안 공백 검사. 한 글에서 한 줄로 모으고, 처음 어긋난 수식의 바른 꼴을 적는다. */
function mathSpaceProblems(text: string, math: readonly Range[]): string[] {
  let count = 0;
  let first = -1;
  let fixed = "";
  for (const [start, end] of math) {
    const scan = scanMathSpaces(text.slice(start + 1, end - 1));
    if (scan.count === 0) continue;
    if (first === -1) {
      first = start + 1 + scan.first;
      fixed = scan.fixed;
    }
    count += scan.count;
  }
  if (count === 0) return [];
  // 공백뿐인 수식(`$ $`)은 공백을 빼면 남는 것이 없어 바른 꼴을 적을 수 없다.
  const instead = fixed === "" ? "공백뿐인 수식입니다" : `바른 꼴: $${fixed}$`;
  return [`${MATH_SPACE_RULE}: ${where(count, positionOf(text, first))}, ${instead}`];
}

// 글상자 항목 머리의 동그라미를 한글 ㅇ(U+3147)으로 적은 것. `ㅇ.`은 여덟째 항목 이름일 수 있어 막지 않는다.
const IEUNG_BULLET_AT_HEAD = /^ㅇ /;

export interface RichTextRuleOptions {
  /** 글 문법에 맞는 글인지. 어긋난 글은 수식 안팎을 가를 수 없어 그 검사를 건너뛴다. */
  grammarOk: boolean;
  /** 글상자의 글 항목인지. 항목 머리의 `ㅇ` + 공백을 본다. */
  boxItem: boolean;
}

/**
 * 글 자리(지문, 보기, 글상자 글 항목, 표 칸)의 글 규칙을 본다. 어긋난 곳마다 메시지를 하나씩 돌려준다.
 * 빈 문자열은 볼 것이 없다(비어도 되는 자리인지는 부른 쪽이 본다).
 */
export function checkRichTextRules(text: string, options: RichTextRuleOptions): string[] {
  if (text === "") return [];
  const math = options.grammarOk ? mathRanges(text) : null;
  const problems = [...spaceProblems(text), ...charProblems(text, math)];
  if (options.boxItem && IEUNG_BULLET_AT_HEAD.test(text)) {
    problems.push(
      "글상자 항목 머리의 동그라미는 ○(U+25CB)로 적습니다. 한글 ㅇ(U+3147)을 쓰지 않습니다",
    );
  }
  if (math !== null) {
    problems.push(
      ...outsideMathProblems(text, math),
      ...mathCommaProblems(text, math),
      ...mathSpaceProblems(text, math),
    );
  }
  problems.push(...nfcProblems(text));
  return problems;
}

/**
 * 글 문법이 없는 글(과목 이름)의 글 규칙을 본다. 같은 모양 글자 전부와 공백·NFC를 본다.
 * 수식이 없으므로 글 전체를 수식 밖으로 본다. 좁은 틈·빈 괄호는 보지 않는다.
 */
export function checkNameRules(text: string): string[] {
  if (text === "") return [];
  return [...spaceProblems(text), ...charProblems(text, []), ...nfcProblems(text)];
}
