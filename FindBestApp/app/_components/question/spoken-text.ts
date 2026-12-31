import { parseRichText } from "@/lib/content";
import { CHOICE_MARKS } from "./marks";
import { type MathNode, parseMath } from "./math-parser";
import type { QuestionPlace } from "./rich-text";

// 보기의 글을 화면 낭독기가 읽을 이름으로 바꾼다(W-2b-1). 서버에서만 돈다.
// 브라우저는 라디오의 이름에 수식(MathML)의 글을 넣지 않아, 그대로 두면 수식 보기 다섯의 이름이 모두 비슷해진다.
// 부호는 낭독기의 설정에 따라 읽히지 않으므로 말로 적고, 분수와 첨자는 끝나는 자리까지 적는다.

const OPERATOR_WORDS: Record<string, string | undefined> = {
  "×": "곱하기",
  "÷": "나누기",
  "/": "나누기",
  "+": "더하기",
  "−": "빼기",
  "=": "같다",
  "(": "괄호 열고",
  ")": "괄호 닫고",
};

function spokenNode(node: MathNode): string {
  switch (node.type) {
    case "number":
    case "variable":
      return node.text;
    case "operator": {
      const word = OPERATOR_WORDS[node.text];
      if (word === undefined) throw new Error(`말로 옮길 줄 모르는 기호 ${node.text}`);
      return word;
    }
    case "row":
      return spokenMath(node.children);
    case "fence": {
      const name = node.shape === "brace" ? "중괄호" : "괄호";
      return `${name} 열고 ${spokenMath(node.children)} ${name} 닫고`;
    }
    case "fraction":
      return `분수 시작 분자 ${spokenNode(node.numerator)} 분모 ${spokenNode(node.denominator)} 분수 끝`;
    case "script": {
      const sub = node.sub === null ? "" : ` 아래첨자 시작 ${spokenNode(node.sub)} 아래첨자 끝`;
      const sup = node.sup === null ? "" : ` 지수 시작 ${spokenNode(node.sup)} 지수 끝`;
      return `${spokenNode(node.base)}${sub}${sup}`;
    }
    default:
      throw new Error(`말로 옮길 줄 모르는 수식의 마디 ${JSON.stringify(node satisfies never)}`);
  }
}

/** 수식을 말로 푼 글. 쉼표는 앞말에 붙여 그대로 둔다. 모르는 마디가 있으면 던진다. */
export function spokenMath(nodes: readonly MathNode[]): string {
  let spoken = "";
  let gap = "";
  for (const node of nodes) {
    if (node.type === "operator" && (node.role === "comma" || node.role === "digit-comma")) {
      spoken += node.text;
      gap = node.role === "comma" ? " " : "";
    } else {
      spoken += gap + spokenNode(node);
      gap = " ";
    }
  }
  return spoken;
}

function spokenText(text: string, place: QuestionPlace): string {
  const parsed = parseRichText(text);
  if (!parsed.ok) throw new Error(`${place.label}: 글을 읽지 못했습니다. ${parsed.message}`);
  try {
    return parsed.nodes.map((node) => (node.type === "math" ? spokenMath(parseMath(node.tex)) : node.text)).join("");
  } catch (error) {
    throw new Error(`${place.label}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/**
 * 보기 하나의 이름: `①` 뒤에 글을 차례로 잇는다. 열 머리글이 있는 보기는 머리글과 칸을 번갈아 주고, 그림이 있는 보기는
 * 글과 그림의 `alt`를 준다. 빈 글(그림만 있는 보기)은 건너뛴다.
 */
export function choiceName(index: number, texts: readonly string[], place: QuestionPlace): string {
  const spoken = texts.filter((text) => text !== "").map((text) => spokenText(text, place));
  return [CHOICE_MARKS[index], ...spoken].join(" ");
}
