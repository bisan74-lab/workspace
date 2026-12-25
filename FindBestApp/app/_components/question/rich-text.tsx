import { Fragment, type ReactNode } from "react";
import { parseRichText, type RichTextNode } from "@/lib/content";
import { isWideMath, MathText } from "./math-text";

/** 이 글이 어느 문항의 것인가. 오류 메시지와 밀리는 칸의 이름에 쓴다. */
export interface QuestionPlace {
  number: number;
  /** `2026년 제37회 공인중개사 1차 1교시 19번`. */
  label: string;
}

/**
 * `( )`와 `( ㄱ )`, 그리고 그 앞뒤에 붙은 글자 하나. 원문의 글자는 그대로 두고 괄호 안에서 줄만 갈리지 않게 한다.
 * 앞뒤 글자를 함께 묶는 까닭: 괄호 옆은 `break-keep`이어도 줄이 갈려 `( ㄱ )과`의 `과`만 다음 줄로 떨어진다.
 */
const BLANK = /([^\s()]?\( (?:[^\s()]{1,4} )?\)[^\s(]?)/;

function plainText(text: string): ReactNode {
  const parts = text.split(BLANK);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

type Segment = RichTextNode | { type: "joined-math"; before: string; tex: string; after: string };

/**
 * 짧은 수식을 바로 앞뒤에 붙은 글자 하나와 묶는다. 브라우저는 수식 앞뒤에서 줄을 바꿀 수 있어서,
 * 묶지 않으면 `P는`의 `는`이나 `(P`의 `(`만 다른 줄로 떨어진다.
 */
function joinMath(nodes: readonly RichTextNode[], isWide: (tex: string) => boolean): Segment[] {
  const segments: Segment[] = [];
  let taken = 0;
  nodes.forEach((node, index) => {
    if (node.type === "text") {
      const rest = node.text.slice(taken);
      taken = 0;
      if (rest !== "") segments.push({ type: "text", text: rest });
      return;
    }
    if (node.type !== "math" || isWide(node.tex)) {
      segments.push(node);
      return;
    }
    let before = "";
    const previous = segments.at(-1);
    if (previous?.type === "text") {
      before = /\S$/u.exec(previous.text)?.[0] ?? "";
      segments.pop();
      const rest = previous.text.slice(0, previous.text.length - before.length);
      if (rest !== "") segments.push({ type: "text", text: rest });
    }
    const next = nodes[index + 1];
    const after = next?.type === "text" ? (/^\S/u.exec(next.text)?.[0] ?? "") : "";
    taken = after.length;
    segments.push({ type: "joined-math", before, tex: node.tex, after });
  });
  return segments;
}

/** 밀리는 칸에 넣어야 할 만큼 긴 수식이 든 글인가. 글이나 수식이 어긋나면 `RichText`가 자리를 붙여 던지므로 여기서는 보지 않는다. */
export function hasWideMath(text: string): boolean {
  const parsed = parseRichText(text);
  return parsed.ok && parsed.nodes.some((node) => node.type === "math" && isWideMath(node.tex));
}

/**
 * 문항의 글 하나를 그린다. 지문·글상자·표·보기의 글은 모두 이 조각을 거친다.
 * 글을 HTML로 넣지 않고 `parseRichText`의 마디로 그린다. 마디로 나누지 못한 글과 그리지 못하는 수식은
 * 문항의 자리를 붙여 던진다(빌드가 실패한다).
 */
export function RichText({
  text,
  place,
  scrollMath = true,
}: {
  text: string;
  place: QuestionPlace;
  /** 긴 수식을 밀리는 칸에 넣을지. 이미 밀리는 칸 안(표)이면 false. */
  scrollMath?: boolean;
}) {
  const parsed = parseRichText(text);
  if (!parsed.ok) throw new Error(`${place.label}: 글을 그리지 못했습니다. ${parsed.message}`);

  let segments: Segment[];
  try {
    segments = joinMath(parsed.nodes, (tex) => isWideMath(tex) && scrollMath);
  } catch (error) {
    throw new Error(`${place.label}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }

  return segments.map((segment, index) => {
    switch (segment.type) {
      case "text":
        return <Fragment key={index}>{plainText(segment.text)}</Fragment>;
      case "u":
        return (
          <u key={index} className="underline-offset-4">
            {plainText(segment.text)}
          </u>
        );
      case "sup":
        return <sup key={index}>{segment.text}</sup>;
      case "sub":
        return <sub key={index}>{segment.text}</sub>;
      case "math":
        return <MathText key={index} tex={segment.tex} scrollLabel={`${place.number}번 수식`} />;
      case "joined-math":
        return (
          <span key={index} className="whitespace-nowrap">
            {segment.before}
            <MathText tex={segment.tex} />
            {segment.after}
          </span>
        );
    }
  });
}
