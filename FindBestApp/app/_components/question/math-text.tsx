import { createElement, type ReactNode } from "react";
import { type FenceShape, isTall, type MathNode, parseMath, roughWidth } from "./math-parser";
import { ScrollArea } from "./scroll-area";

// 수식 하나를 MathML 요소로 그린다. 수식을 그리는 곳은 모두 이 조각만 부른다
// (다른 렌더러로 바꿀 때 고칠 곳이 여기 하나다. 까닭은 docs/facts.md "문항을 그리기 전에 확인한 것 (W-2a 분석)").
// `<math>`들은 JSX 타입이 없어 `createElement`로 만든다.

/** 이보다 넓을 수 있는 수식은 밀리는 칸에 넣는다(글자 크기의 배수). 가장 좁은 칸(여러 단 들여쓴 글상자)보다 작게 잡았다. */
const WIDE = 12;

/** 밀리는 칸에 넣어야 할 만큼 넓을 수 있는 수식인가. */
export function isWideMath(tex: string): boolean {
  return roughWidth(parseMath(tex)) > WIDE;
}

function elements(nodes: readonly MathNode[]): ReactNode[] {
  return nodes.map((node, index) => element(node, index));
}

function element(node: MathNode, key: number): ReactNode {
  switch (node.type) {
    case "number":
      return createElement("mn", { key }, node.text);
    case "variable":
      // 수식용 기울임 글자(U+1D44E 무리)가 든 글꼴이 없는 기기에서 네모로 나오지 않게, 보통 글자를 CSS로 기울인다.
      return createElement("mi", { key, mathvariant: "normal", className: "italic" }, node.text);
    case "operator":
      return createElement("mo", { key, ...OPERATOR_PROPS[node.role] }, node.text);
    case "row":
      return createElement("mrow", { key }, elements(node.children));
    case "fence": {
      const [open, close] = FENCE_TEXT[node.shape];
      if (!node.children.some(isTall)) {
        const plain = (text: string, side: string) =>
          createElement("mo", { key: side, ...OPERATOR_PROPS.paren }, text);
        return createElement("mrow", { key }, plain(open, "open"), elements(node.children), plain(close, "close"));
      }
      // 수식 글꼴이 없는 기기에서는 브라우저가 괄호를 늘이지 못한다. 글자는 자리만 두고 모양은 CSS가 그린다(app/globals.css).
      const drawn = (text: string, side: "open" | "close") =>
        createElement("mo", { key: side, stretchy: "false", ...NO_SPACE, className: `fence-${node.shape}-${side}` }, text);
      return createElement(
        "mrow",
        { key, className: "fence" },
        drawn(open, "open"),
        elements(node.children),
        drawn(close, "close"),
      );
    }
    case "fraction":
      return createElement("mfrac", { key }, elements([node.numerator, node.denominator]));
    case "script": {
      const { base, sub, sup } = node;
      if (sub !== null && sup !== null) return createElement("msubsup", { key }, elements([base, sub, sup]));
      if (sub !== null) return createElement("msub", { key }, elements([base, sub]));
      return createElement("msup", { key }, elements(sup === null ? [base] : [base, sup]));
    }
  }
}

const NO_SPACE = { lspace: "0", rspace: "0" };
const OPERATOR_PROPS: Record<Extract<MathNode, { type: "operator" }>["role"], Record<string, string>> = {
  infix: { form: "infix" },
  prefix: { form: "prefix" },
  paren: { stretchy: "false" },
  slash: NO_SPACE,
  comma: { separator: "true" },
  "digit-comma": NO_SPACE,
};

const FENCE_TEXT: Record<FenceShape, [open: string, close: string]> = { paren: ["(", ")"], brace: ["{", "}"] };

/** `scrollLabel`을 주면 가로로 밀리는 칸에 넣는다. 받지 않는 명령이 있으면 던진다. */
export function MathText({ tex, scrollLabel }: { tex: string; scrollLabel?: string }) {
  const math = createElement("math", null, elements(parseMath(tex)));
  if (scrollLabel === undefined) return math;
  return (
    <ScrollArea inline label={scrollLabel}>
      {math}
    </ScrollArea>
  );
}
