// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseRichText, type RichTextNode } from "@/lib/content";
import { mathRanges } from "@/lib/content/rich-text";
import { getAt, sampleDraft, STRUCTURE_PATHS, readJson, textSlotPaths } from "./helpers";

describe("parseRichText: 뜻을 가지는 네 가지", () => {
  test("밑줄", () => {
    expect(parseRichText("해당하지 <u>않는</u> 것은?")).toEqual({
      ok: true,
      nodes: [
        { type: "text", text: "해당하지 " },
        { type: "u", text: "않는" },
        { type: "text", text: " 것은?" },
      ],
    });
  });

  test("위첨자", () => {
    expect(parseRichText("660 m<sup>2</sup> 임")).toEqual({
      ok: true,
      nodes: [
        { type: "text", text: "660 m" },
        { type: "sup", text: "2" },
        { type: "text", text: " 임" },
      ],
    });
  });

  test("수식", () => {
    expect(parseRichText("$\\frac{1}{2}$")).toEqual({
      ok: true,
      nodes: [{ type: "math", tex: "\\frac{1}{2}" }],
    });
  });

  test("그 밖의 <, >, &는 글자 그대로다", () => {
    expect(parseRichText("5 < 10 & 3 > 2")).toEqual({
      ok: true,
      nodes: [{ type: "text", text: "5 < 10 & 3 > 2" }],
    });
  });

  test("아래첨자(2026년에는 실제 예가 없어 지어낸 글)", () => {
    expect(parseRichText("H<sub>2</sub>O")).toEqual({
      ok: true,
      nodes: [
        { type: "text", text: "H" },
        { type: "sub", text: "2" },
        { type: "text", text: "O" },
      ],
    });
  });

  test("한 글에 여러 가지가 섞여도 순서대로 나온다", () => {
    expect(parseRichText("<u>틀린</u> 것은 $P$와 m<sup>2</sup>")).toEqual({
      ok: true,
      nodes: [
        { type: "u", text: "틀린" },
        { type: "text", text: " 것은 " },
        { type: "math", tex: "P" },
        { type: "text", text: "와 m" },
        { type: "sup", text: "2" },
      ],
    });
  });

  test("빈 문자열은 마디 0개다", () => {
    expect(parseRichText("")).toEqual({ ok: true, nodes: [] });
  });
});

describe("parseRichText: 글자 그대로 두는 것", () => {
  test.each([
    ["HTML 엔티티를 풀지 않는다", "A &lt; B &amp; C"],
    ["꺾쇠 안이 영문자로 시작하지 않으면 태그가 아니다", "<1> <가> < u > <>"],
    ["닫히지 않은 꺾쇠", "a<b 그리고 c>d"],
    ["속성이 붙은 꼴은 태그 꼴이 아니다", '<a href="x">'],
    ["글 가운데의 원문자", "(생략) ① (생략)"],
  ])("%s: %s", (_name, source) => {
    expect(parseRichText(source)).toEqual({ ok: true, nodes: [{ type: "text", text: source }] });
  });

  test("수식 안의 <, >는 수식의 글자다", () => {
    expect(parseRichText("$a<b>c$")).toEqual({ ok: true, nodes: [{ type: "math", tex: "a<b>c" }] });
  });

  test("수식 안의 \\{, \\}는 중괄호 짝으로 세지 않는다", () => {
    expect(parseRichText("$\\{1, 2\\}$")).toEqual({
      ok: true,
      nodes: [{ type: "math", tex: "\\{1, 2\\}" }],
    });
    expect(parseRichText("$\\{$")).toEqual({ ok: true, nodes: [{ type: "math", tex: "\\{" }] });
  });

  test("\\\\ 뒤의 중괄호는 센다", () => {
    expect(parseRichText("$a \\\\{b}$").ok).toBe(true);
    expect(parseRichText("$a \\\\{b$").ok).toBe(false);
  });
});

describe("parseRichText: 어긋난 글", () => {
  test.each([
    ["짝이 없는 $", "값은 $x 이다", "$"],
    ["$가 세 개", "$a$ 와 $b", "$"],
    ["빈 수식", "값은 $$ 이다", "빈 수식"],
    ["수식 안 닫히지 않은 {", "$\\frac{1}{2$", "{"],
    ["수식 안 여는 { 없는 }", "$a}$", "}"],
    ["닫는 태그 없음", "해당하지 <u>않는 것은?", "</u>"],
    ["여는 태그 없는 닫는 태그", "해당하지 않는</u> 것은?", "</u>"],
    ["짝이 다른 닫는 태그", "<u>않는</sup>", "</u>"],
    ["쓸 수 없는 태그 <b>", "해당하지 <b>않는</b> 것은?", "<b>"],
    ["쓸 수 없는 태그 <br/>", "첫 줄<br/>둘째 줄", "<br/>"],
    ["쓸 수 없는 태그 <br />", "첫 줄<br />둘째 줄", "<br />"],
    ["대문자 태그", "<U>않는</U>", "<U>"],
    ["스스로 닫는 <u/>", "않는<u/>", "<u/>"],
    ["공백이 낀 <u >", "<u >않는</u>", "<u >"],
    ["빈 태그", "<u></u>", "비어"],
    ["태그 안의 태그", "<u>m<sup>2</sup></u>", "다른 태그"],
    ["태그 안의 같은 태그", "<u>a<u>b</u></u>", "다른 태그"],
    ["태그 안의 $", "<sup>$x$</sup>", "$"],
  ])("%s: %s", (_name, source, expected) => {
    const result = parseRichText(source);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain(expected);
      expect(result.message).toMatch(/[가-힣]/);
    }
  });
});

/** 글자 `$`가 든 지어낸 글과 그 마디(S-7a-4 수용 기준 1). */
const DOLLARS: [source: string, nodes: RichTextNode[]][] = [
  ["사과 한 상자는 \\$70이고 배는 \\$90이다", [{ type: "text", text: "사과 한 상자는 $70이고 배는 $90이다" }]],
  ["배(\\$7)", [{ type: "text", text: "배($7)" }]],
  ["US\\$70", [{ type: "text", text: "US$70" }]],
  ["\\$", [{ type: "text", text: "$" }]],
  [
    "값 $x^2$는 \\$70, $y$는 \\$90",
    [
      { type: "text", text: "값 " },
      { type: "math", tex: "x^2" },
      { type: "text", text: "는 $70, " },
      { type: "math", tex: "y" },
      { type: "text", text: "는 $90" },
    ],
  ],
  [
    "\\$$x$\\$<u>밑줄</u>\\$",
    [
      { type: "text", text: "$" },
      { type: "math", tex: "x" },
      { type: "text", text: "$" },
      { type: "u", text: "밑줄" },
      { type: "text", text: "$" },
    ],
  ],
  // 왼쪽부터 읽는다: 뒤가 `$`가 아닌 `\`는 글자 그대로이고, 짝수 개의 `\`로 끝나는 수식은 거기서 닫힌다.
  ["가\\나 \\\\$7 \\", [{ type: "text", text: "가\\나 \\$7 \\" }]],
  [
    "$a\\\\$는 \\$7",
    [
      { type: "math", tex: "a\\\\" },
      { type: "text", text: "는 $7" },
    ],
  ],
];

describe("글자 $(S-7a-4)", () => {
  test.each(DOLLARS)("%s: 글 마디의 $로 읽는다", (source, nodes) => {
    expect(parseRichText(source)).toEqual({ ok: true, nodes });
  });

  test.each(DOLLARS)("%s: mathRanges가 잘라 낸 것이 수식 마디와 같다", (source, nodes) => {
    const math = nodes.flatMap((node) => (node.type === "math" ? [`$${node.tex}$`] : []));
    expect(mathRanges(source).map(([start, end]) => source.slice(start, end))).toEqual(math);
  });

  test("붙은 두 수식은 여전히 수식 둘이다", () => {
    expect(parseRichText("$a$$b$")).toEqual({
      ok: true,
      nodes: [
        { type: "math", tex: "a" },
        { type: "math", tex: "b" },
      ],
    });
  });

  test.each([
    ["값은 $70이다", "짝이 없는 $가 있습니다(4번째 글자)"],
    ["배는 \\$70, 감은 $90", "짝이 없는 $가 있습니다(13번째 글자)"],
    ["값은 $$ 이다", "빈 수식($$)이 있습니다(4번째 글자)"],
    ["값 <u>\\$70</u>", "<u> 태그 안에 $를 넣을 수 없습니다(3번째 글자)"],
    ["값<sup>\\$</sup>", "<sup> 태그 안에 $를 넣을 수 없습니다(2번째 글자)"],
  ])("%s: 전과 같은 오류다", (source, message) => {
    expect(parseRichText(source)).toEqual({ ok: false, message });
  });

  test.each([
    ["값 $a\\$", 3],
    ["$a\\\\\\$", 1],
    ["배 $7과 감 \\$9", 3],
    ["$\\frac{\\$7}{b}$", 1],
  ])("%s: 홀수 개의 \\로 끝나는 수식은 자리와 함께 오류다", (source, at) => {
    const result = parseRichText(source);
    if (result.ok) throw new Error("통과하면 안 된다");
    expect(result.message).toContain("수식이 \\로 끝납니다");
    expect(result.message).toContain(`(${at}번째 글자에서 시작한 수식)`);
  });
});

describe("mathRanges: 글 문법에 맞는 글의 수식 구간", () => {
  test("여닫는 $까지 든 [시작, 끝)을 차례로 돌려준다", () => {
    expect(mathRanges("값은 $x^2$이고 $y$다")).toEqual([
      [3, 8],
      [11, 14],
    ]);
    expect(mathRanges("수식이 없는 글")).toEqual([]);
    expect(mathRanges("")).toEqual([]);
  });

  test("수식 안의 <u>는 수식의 글자이고, 태그 뒤의 수식도 찾는다", () => {
    const source = "<u>밑줄</u> $a<u>b$ m<sup>2</sup>";
    expect(mathRanges(source).map(([start, end]) => source.slice(start, end))).toEqual(["$a<u>b$"]);
  });

  // 실제 글로 견준다: 표본과 구조 예의 모든 글 자리에서, 구간을 잘라 낸 것이 parseRichText의 수식 마디와 같다.
  test("표본과 구조 예의 모든 글에서 parseRichText의 수식 마디와 같다", () => {
    let mathCount = 0;
    for (const draft of [sampleDraft(), ...STRUCTURE_PATHS.map(readJson)]) {
      for (const path of textSlotPaths(draft)) {
        const source = getAt(draft, path) as string;
        const parsed = parseRichText(source);
        if (!parsed.ok) throw new Error(`${path}: ${parsed.message}`);
        const fromNodes = parsed.nodes.flatMap((node) => (node.type === "math" ? [`$${node.tex}$`] : []));
        expect(mathRanges(source).map(([start, end]) => source.slice(start, end))).toEqual(fromNodes);
        mathCount += fromNodes.length;
      }
    }
    // 표본 33번의 보기 5개와 구조 예 19번 지문의 3곳.
    expect(mathCount).toBe(8);
  });
});
