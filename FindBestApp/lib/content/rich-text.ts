import type { RichTextNode, RichTextResult } from "./types.ts";

// 글 문법(docs/backlog.md C-2a "글 문법").
// 뜻을 가지는 것은 `<u>…</u>`, `<sup>…</sup>`, `<sub>…</sub>`, `$…$`뿐이다.
// 그 밖의 `<`, `>`, `&`는 글자 그대로다(HTML 엔티티를 쓰지 않는다).

const TAG_NAMES = ["u", "sup", "sub"] as const;
type TagName = (typeof TAG_NAMES)[number];

// `<이름>`, `</이름>`, `<이름/>` 꼴. 이름은 영문자로 시작한다. `<br />`처럼 빗금·꺾쇠 앞에 공백이 낀 것도 같은 꼴로 본다.
const TAG_LIKE_SOURCE = "</?[A-Za-z][A-Za-z0-9]*\\s*/?>";
const TAG_LIKE_AT = new RegExp(TAG_LIKE_SOURCE, "y");
const TAG_LIKE_ANYWHERE = new RegExp(TAG_LIKE_SOURCE);

function openTagName(tag: string): TagName | null {
  for (const name of TAG_NAMES) {
    if (tag === `<${name}>`) return name;
  }
  return null;
}

/** 사람이 세는 자리(1부터, 글자 단위). */
export function positionOf(source: string, index: number): number {
  return Array.from(source.slice(0, index)).length + 1;
}

/** 수식 안 `{`와 `}`의 짝을 본다. `\{`·`\}`는 세지 않는다. 맞으면 null. */
function braceProblem(tex: string): string | null {
  let depth = 0;
  for (let i = 0; i < tex.length; i += 1) {
    const ch = tex[i];
    if (ch === "\\") {
      // 역슬래시 다음 글자는 건너뛴다(`\{`, `\}`, `\\`).
      i += 1;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth < 0) return "수식 안에 여는 { 없이 닫는 }가 있습니다";
    }
  }
  if (depth > 0) return `수식 안에 닫히지 않은 {가 ${depth}개 있습니다`;
  return null;
}

function fail(message: string): RichTextResult {
  return { ok: false, message };
}

/**
 * 글을 마디로 나눈다. 문법에 어긋나면 첫 어긋남의 메시지를 돌려준다.
 * 빈 문자열은 마디 0개로 통과한다(비어 있으면 안 되는 자리는 검증기가 따로 본다).
 */
export function parseRichText(source: string): RichTextResult {
  const nodes: RichTextNode[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") {
      nodes.push({ type: "text", text: plain });
      plain = "";
    }
  };

  let i = 0;
  while (i < source.length) {
    const ch = source[i];

    if (ch === "$") {
      const end = source.indexOf("$", i + 1);
      if (end === -1) {
        return fail(`짝이 없는 $가 있습니다(${positionOf(source, i)}번째 글자)`);
      }
      const tex = source.slice(i + 1, end);
      if (tex === "") {
        return fail(`빈 수식($$)이 있습니다(${positionOf(source, i)}번째 글자)`);
      }
      const problem = braceProblem(tex);
      if (problem !== null) {
        return fail(`${problem}(${positionOf(source, i)}번째 글자에서 시작한 수식)`);
      }
      flush();
      nodes.push({ type: "math", tex });
      i = end + 1;
      continue;
    }

    if (ch === "<") {
      TAG_LIKE_AT.lastIndex = i;
      const match = TAG_LIKE_AT.exec(source);
      if (match !== null) {
        const tag = match[0];
        const at = positionOf(source, i);
        const name = openTagName(tag);
        if (name === null) {
          if (TAG_NAMES.some((known) => tag === `</${known}>`)) {
            return fail(`여는 태그 없이 닫는 태그 ${tag}가 있습니다(${at}번째 글자)`);
          }
          return fail(
            `쓸 수 없는 태그 ${tag}가 있습니다(${at}번째 글자). 쓸 수 있는 태그는 <u>, <sup>, <sub>뿐입니다`,
          );
        }
        const close = `</${name}>`;
        const end = source.indexOf(close, i + tag.length);
        if (end === -1) {
          return fail(`${tag}를 닫는 ${close}가 없습니다(${at}번째 글자)`);
        }
        const inner = source.slice(i + tag.length, end);
        if (inner === "") {
          return fail(`${tag}${close} 안이 비어 있습니다(${at}번째 글자)`);
        }
        if (inner.includes("$")) {
          return fail(`${tag} 태그 안에 $를 넣을 수 없습니다(${at}번째 글자)`);
        }
        if (TAG_LIKE_ANYWHERE.test(inner)) {
          return fail(`${tag} 태그 안에 다른 태그를 넣을 수 없습니다(${at}번째 글자)`);
        }
        flush();
        nodes.push({ type: name, text: inner });
        i = end + close.length;
        continue;
      }
    }

    plain += ch;
    i += 1;
  }

  flush();
  return { ok: true, nodes };
}

/**
 * 글 문법에 맞는 글에서 수식 구간들의 자리를 돌려준다. 구간은 여닫는 `$`까지 든 [시작, 끝)이다(UTF-16 단위).
 * 문법에 맞는 글에서는 `$`가 태그 안에 올 수 없고 수식 안에도 올 수 없으므로,
 * 글에 나온 `$`는 차례로 둘씩 짝을 이룬다. `parseRichText`가 통과시킨 글에만 쓴다.
 */
export function mathRanges(source: string): [start: number, end: number][] {
  const ranges: [number, number][] = [];
  let open = source.indexOf("$");
  while (open !== -1) {
    const close = source.indexOf("$", open + 1);
    if (close === -1) break;
    ranges.push([open, close + 1]);
    open = source.indexOf("$", close + 1);
  }
  return ranges;
}
