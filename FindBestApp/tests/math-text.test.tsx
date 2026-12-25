import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { MathSyntaxError, parseMath } from "@/app/_components/question/math-parser";
import { isWideMath, MathText } from "@/app/_components/question/math-text";

// 수식 변환기(W-2a 수용 기준 6): 받는 명령만 MathML로 그리고, 그 밖은 던진다.

const html = (tex: string) =>
  renderToStaticMarkup(<MathText tex={tex} />)
    .replaceAll(' mathvariant="normal" class="italic"', "")
    .replaceAll(/ (form|stretchy|lspace|rspace|separator)="[^"]*"/g, "");

describe("받는 것", () => {
  test.each([
    ["Q_D", "<math><msub><mi>Q</mi><mi>D</mi></msub></math>"],
    ["\\frac{1}{x}", "<math><mfrac><mn>1</mn><mi>x</mi></mfrac></math>"],
    ["100{,}000{,}000", "<math><mn>100,000,000</mn></math>"],
    ["0.05/12", "<math><mn>0.05</mn><mo>/</mo><mn>12</mn></math>"],
    ["a\\times b\\div c", "<math><mi>a</mi><mo>×</mo><mi>b</mi><mo>÷</mo><mi>c</mi></math>"],
    ["x_{1}^{2}", "<math><msubsup><mi>x</mi><mn>1</mn><mn>2</mn></msubsup></math>"],
    ["x^{2}_{1}", "<math><msubsup><mi>x</mi><mn>1</mn><mn>2</mn></msubsup></math>"],
    ["f(x, y)=1", "<math><mi>f</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>)</mo><mo>=</mo><mn>1</mn></math>"],
    ["a-b", "<math><mi>a</mi><mo>−</mo><mi>b</mi></math>"],
    ["AB", "<math><mi>A</mi><mi>B</mi></math>"],
  ])("%s", (tex, expected) => {
    expect(html(tex)).toBe(expected);
  });

  test("지수 안의 -1과 지수 밖의 -1을 가른다", () => {
    expect(html("(1+r)^{n-1}")).toContain("<msup><mo>)</mo><mrow><mi>n</mi><mo>−</mo><mn>1</mn></mrow></msup>");
    expect(html("(1+r)^{n}-1")).toContain("<msup><mo>)</mo><mi>n</mi></msup><mo>−</mo><mn>1</mn>");
  });

  test("중괄호 없는 인자는 TeX처럼 글자 하나다", () => {
    expect(html("x^10")).toBe("<math><msup><mi>x</mi><mn>1</mn></msup><mn>0</mn></math>");
    expect(html("\\frac12")).toBe("<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>");
  });

  test("부호와 빼기를 가른다", () => {
    const roles = (tex: string) =>
      parseMath(tex).flatMap((node) => (node.type === "operator" && node.text === "−" ? [node.role] : []));
    expect(roles("-1")).toEqual(["prefix"]);
    expect(roles("a=-1")).toEqual(["prefix"]);
    expect(roles("(-1)-1")).toEqual(["prefix", "infix"]);
    expect(roles("(a)^{2}-1")).toEqual(["infix"]);
  });

  test("MathML 요소로 만들어지고 TeX 원문이 남지 않는다", () => {
    const { container } = render(<MathText tex={"\\frac{0.05}{12}\\times 10{,}000"} />);
    expect(container.querySelector("math")?.namespaceURI).toBe("http://www.w3.org/1998/Math/MathML");
    expect(container.textContent).toBe("0.0512×10,000");
  });
});

describe("받지 않는 것은 던진다", () => {
  test.each([
    ["a\\timesb", "모르는 명령 \\timesb"],
    ["\\sqrt{2}", "모르는 명령 \\sqrt"],
    ["\\left(a\\right)", "모르는 명령 \\left"],
    ["10\\%", "모르는 명령 \\%"],
    ["a\\", "모르는 명령 \\"],
    ["a<b", "모르는 글자 <"],
    ["[a]", "모르는 글자 ["],
    ["가", "모르는 글자 가"],
    ["12.", "모르는 글자 ."],
    ["a}", "모르는 글자 }"],
    ["^2", "모르는 글자 ^"],
    ["\\frac{1}", "인자가 없습니다"],
    ["x^", "인자가 없습니다"],
    ["x^\\times", "인자가 없습니다"],
    ["x^1^2", "^가 거듭"],
    ["x_1_2", "_가 거듭"],
    ["x^{}", "비어 있습니다"],
    ["{a", "닫히지 않은 {"],
    [" ", "비어 있습니다"],
  ])("%s", (tex, message) => {
    expect(() => parseMath(tex)).toThrow(MathSyntaxError);
    expect(() => parseMath(tex)).toThrow(message);
    expect(() => parseMath(tex)).toThrow(`수식 ${tex} 의 `);
  });
});

test("넓은 수식만 이름 있는 밀리는 칸에 들어간다", () => {
  expect(isWideMath("Q_D")).toBe(false);
  expect(isWideMath("\\frac{a}{b}")).toBe(false);
  expect(isWideMath("\\frac{0.05/12}{(1+0.05/12)^{12\\times 10}-1}\\times 100{,}000{,}000")).toBe(true);
  const { container } = render(<MathText tex="a" scrollLabel="3번 수식" />);
  const area = container.querySelector('[role="group"][tabindex="0"]');
  expect(area?.getAttribute("aria-label")).toBe("3번 수식");
  expect(area?.querySelector("math")).not.toBeNull();
});
