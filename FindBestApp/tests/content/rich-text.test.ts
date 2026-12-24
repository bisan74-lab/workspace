// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseRichText } from "@/lib/content";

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
