// @vitest-environment node
import { describe, expect, test } from "vitest";
import { type MathNode, parseMath } from "@/app/_components/question/math-parser";
import { choiceName, spokenMath } from "@/app/_components/question/spoken-text";

// 라디오의 이름(W-2b-1 수용 기준 4). 식은 모두 지어낸 것이다. 실제 33번의 이름은 tests/cbt-page.test.tsx가 본다.

const PLACE = { number: 7, label: "지어낸 7번" };
const spoken = (tex: string) => spokenMath(parseMath(tex));

describe("수식을 말로", () => {
  test.each([
    ["a", "a"],
    ["100{,}000", "100,000"],
    ["a{,}b", "a,b"],
    ["f(x, y)=1", "f 괄호 열고 x, y 괄호 닫고 같다 1"],
    ["a\\times b\\div c", "a 곱하기 b 나누기 c"],
    ["a+b-c", "a 더하기 b 빼기 c"],
    ["0.05/12", "0.05 나누기 12"],
    ["-1", "빼기 1"],
    ["\\frac{1}{x}", "분수 시작 분자 1 분모 x 분수 끝"],
    ["\\frac{\\frac{a}{b}}{c}", "분수 시작 분자 분수 시작 분자 a 분모 b 분수 끝 분모 c 분수 끝"],
    ["Q_{D}", "Q 아래첨자 시작 D 아래첨자 끝"],
    ["x_{1}^{2}", "x 아래첨자 시작 1 아래첨자 끝 지수 시작 2 지수 끝"],
    ["x^{2}_{1}", "x 아래첨자 시작 1 아래첨자 끝 지수 시작 2 지수 끝"],
    ["(1+r)^{n-1}", "괄호 열고 1 더하기 r 괄호 닫고 지수 시작 n 빼기 1 지수 끝"],
    ["(1+r)^{n}-1", "괄호 열고 1 더하기 r 괄호 닫고 지수 시작 n 지수 끝 빼기 1"],
    ["\\left(\\frac{1}{x}\\right)^{n}", "괄호 열고 분수 시작 분자 1 분모 x 분수 끝 괄호 닫고 지수 시작 n 지수 끝"],
    [
      "2\\left \\{\\left(\\frac{1}{x}\\right)-1\\right \\}",
      "2 중괄호 열고 괄호 열고 분수 시작 분자 1 분모 x 분수 끝 괄호 닫고 빼기 1 중괄호 닫고",
    ],
    ["10^{-1}", "10 지수 시작 빼기 1 지수 끝"],
  ])("%s", (tex, expected) => {
    expect(spoken(tex)).toBe(expected);
  });

  test("모르는 마디와 모르는 기호는 던진다", () => {
    expect(() => spokenMath([{ type: "root", text: "2" } as unknown as MathNode])).toThrow("모르는 수식의 마디");
    expect(() => spokenMath([{ type: "operator", text: "≤", role: "infix" }])).toThrow("모르는 기호 ≤");
  });
});

describe("보기의 이름", () => {
  test("번호 뒤에 글을 그대로 잇고, 밑줄과 첨자는 글자만 남긴다", () => {
    expect(choiceName(0, ["<u>넓이</u>가 3m<sup>2</sup>, 단 $P$는 a < b"], PLACE)).toBe("① 넓이가 3m2, 단 P는 a < b");
  });

  test("글자 $는 역슬래시 없이 그대로 읽는다(S-7a-4)", () => {
    expect(choiceName(0, ["\\$70에서 \\$90, 단 $P$는 \\$7"], PLACE)).toBe("① $70에서 $90, 단 P는 $7");
    expect(choiceName(1, ["값", "\\$70"], PLACE)).toBe("② 값 $70");
  });

  test("표로 된 보기는 머리글과 칸을 차례로 잇는다", () => {
    expect(choiceName(4, ["첫째", "가1", "둘째", "$\\frac{1}{2}$"], PLACE)).toBe(
      "⑤ 첫째 가1 둘째 분수 시작 분자 1 분모 2 분수 끝",
    );
  });

  test("빈 글은 건너뛰어 빈칸이 겹치지 않는다", () => {
    expect(choiceName(1, ["나무 문패", "원 안에 글자 Z."], PLACE)).toBe("② 나무 문패 원 안에 글자 Z.");
    expect(choiceName(1, ["", "원 안에 글자 Z."], PLACE)).toBe("② 원 안에 글자 Z.");
  });

  test("읽지 못하면 문항의 자리를 붙여 던진다", () => {
    expect(() => choiceName(0, ["$a\\timesb$"], PLACE)).toThrow("지어낸 7번: 수식 a\\timesb");
    expect(() => choiceName(0, ["<b>굵게</b>"], PLACE)).toThrow("지어낸 7번: 글을 읽지 못했습니다. ");
  });
});
