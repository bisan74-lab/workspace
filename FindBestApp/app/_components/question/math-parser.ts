// 글 문법의 `$…$` 안에 든 수식을 읽어 마디로 나눈다(W-2a).
//
// 받는 것은 옮긴 문항에 나온 것과 그 둘레뿐이다: `\frac`, `\times`, `\div`, `^`, `_`, `{…}`, `{,}`(자릿수 쉼표),
// 숫자(소수점 포함), 영문 낱글자, `+ - = / ( ) ,`. 그 밖의 명령과 글자는 `MathSyntaxError`를 던진다.
// 모르는 것을 비슷하게 그리고 넘어가면 틀린 식이 문제로 나간다. 새 명령이 필요해지면 여기에 더하고 그림으로 본다.
// 띄어쓰기는 뜻이 없다. 중괄호 없는 인자는 TeX처럼 글자 하나다(`x^10`은 x¹ 뒤에 0).

export type MathNode =
  | { type: "number"; text: string }
  | { type: "variable"; text: string }
  | { type: "operator"; text: string; role: "infix" | "prefix" | "paren" | "slash" | "comma" | "digit-comma" }
  | { type: "row"; children: MathNode[] }
  | { type: "fraction"; numerator: MathNode; denominator: MathNode }
  | { type: "script"; base: MathNode; sub: MathNode | null; sup: MathNode | null };

export class MathSyntaxError extends Error {
  constructor(tex: string, index: number, problem: string) {
    super(`수식 ${tex} 의 ${index + 1}번째 글자: ${problem}`);
    this.name = "MathSyntaxError";
  }
}

const COMMANDS: Record<string, string | undefined> = { times: "×", div: "÷" };
const NUMBER = /\d+(?:\{,\}\d+)*(?:\.\d+)?/y;
const COMMAND = /\\(?:[A-Za-z]+|[^]|$)/y;

export function parseMath(tex: string): MathNode[] {
  let at = 0;

  const fail = (problem: string, index = at): never => {
    throw new MathSyntaxError(tex, index, problem);
  };
  const match = (pattern: RegExp): string | null => {
    pattern.lastIndex = at;
    return pattern.exec(tex)?.[0] ?? null;
  };
  const skipSpaces = () => {
    while (tex[at] === " ") at += 1;
  };

  function group(): MathNode {
    const start = at;
    at += 1;
    const children = row(true);
    if (tex[at] !== "}") fail("닫히지 않은 {가 있습니다", start);
    at += 1;
    if (children.length === 0) fail("{} 안이 비어 있습니다", start);
    return children.length === 1 ? children[0] : { type: "row", children };
  }

  /** `\frac`, `^`, `_` 뒤의 인자. */
  function argument(): MathNode {
    skipSpaces();
    const ch = tex[at] ?? "";
    if (ch === "{") return group();
    if (/^[0-9]$/.test(ch)) {
      at += 1;
      return { type: "number", text: ch };
    }
    if (/^[A-Za-z]$/.test(ch)) {
      at += 1;
      return { type: "variable", text: ch };
    }
    return fail("인자가 없습니다({…}나 글자 하나가 와야 합니다)");
  }

  function atom(previous: MathNode | undefined): MathNode {
    const number = match(NUMBER);
    if (number !== null) {
      at += number.length;
      return { type: "number", text: number.replaceAll("{,}", ",") };
    }
    if (tex.startsWith("{,}", at)) {
      at += 3;
      return { type: "operator", text: ",", role: "digit-comma" };
    }
    const ch = tex[at];
    if (ch === "{") return group();
    if (ch === "\\") {
      const command = match(COMMAND) ?? ch;
      const symbol = COMMANDS[command.slice(1)];
      if (command !== "\\frac" && symbol === undefined) fail(`모르는 명령 ${command}`);
      at += command.length;
      if (symbol !== undefined) return { type: "operator", text: symbol, role: "infix" };
      return { type: "fraction", numerator: argument(), denominator: argument() };
    }
    at += 1;
    if (/^[A-Za-z]$/.test(ch)) return { type: "variable", text: ch };
    if (ch === "(" || ch === ")") return { type: "operator", text: ch, role: "paren" };
    if (ch === "/") return { type: "operator", text: ch, role: "slash" };
    if (ch === ",") return { type: "operator", text: ch, role: "comma" };
    if (ch === "=") return { type: "operator", text: ch, role: "infix" };
    if (ch === "+" || ch === "-") {
      // 앞에 셈할 것이 없으면 부호다(`-1`, `(-1`, `=-1`).
      const sign = previous === undefined || (previous.type === "operator" && previous.text !== ")");
      return { type: "operator", text: ch === "-" ? "−" : ch, role: sign ? "prefix" : "infix" };
    }
    return fail(`모르는 글자 ${ch}`, at - 1);
  }

  function row(inGroup: boolean): MathNode[] {
    const nodes: MathNode[] = [];
    for (;;) {
      skipSpaces();
      if (at >= tex.length || (inGroup && tex[at] === "}")) return nodes;
      const base = atom(nodes.at(-1));
      let sub: MathNode | null = null;
      let sup: MathNode | null = null;
      for (;;) {
        skipSpaces();
        const mark = tex[at];
        if (mark !== "^" && mark !== "_") break;
        if ((mark === "^" ? sup : sub) !== null) fail(`${mark}가 거듭 나옵니다`);
        at += 1;
        if (mark === "^") sup = argument();
        else sub = argument();
      }
      nodes.push(sub === null && sup === null ? base : { type: "script", base, sub, sup });
    }
  }

  const nodes = row(false);
  if (nodes.length === 0) fail("수식이 비어 있습니다", 0);
  return nodes;
}

/** 수식의 폭을 넉넉하게 어림한 값(글자 크기의 배수). 밀리는 칸에 넣을지만 가른다. */
export function roughWidth(nodes: readonly MathNode[]): number {
  return nodes.reduce((sum, node) => sum + nodeWidth(node), 0);
}

function nodeWidth(node: MathNode): number {
  switch (node.type) {
    case "number":
      return node.text.length * 0.65;
    case "variable":
      return 0.9;
    case "operator":
      return node.role === "infix" ? 1.6 : 0.8;
    case "row":
      return roughWidth(node.children);
    case "fraction":
      return Math.max(nodeWidth(node.numerator), nodeWidth(node.denominator)) + 0.3;
    case "script":
      return (
        nodeWidth(node.base) +
        Math.max(node.sub === null ? 0 : nodeWidth(node.sub), node.sup === null ? 0 : nodeWidth(node.sup)) * 0.85
      );
  }
}
