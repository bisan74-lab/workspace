// @vitest-environment node
import { expect, test } from "vitest";
import { parseMath } from "@/app/_components/question/math-parser";
import { spokenMath } from "@/app/_components/question/spoken-text";
import { parseRichText, type Question } from "@/lib/content";
import { realSessionFiles } from "./exams/helpers";

// 저장소의 모든 교시 파일의 모든 수식을 파서에 넣어 본다(C-2n 수용 기준 3·5).
// 잠긴 회차는 빌드가 그리지 않으므로 여기서 잡는다. 그 글이 실패 메시지로 나가지 않게 자리만 모은다.

/** 문항의 글 전부(키의 이름을 가리지 않고 모은다). */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value !== null && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

/** 읽지 못하거나, 말로 푼 글에 빠진 괄호가 있으면 그 까닭. 까닭에 글을 넣지 않는다. */
function problemOf(tex: string): string | null {
  let spoken: string;
  try {
    spoken = spokenMath(parseMath(tex));
  } catch {
    return "수식을 읽지 못한다";
  }
  const same =
    count(spoken, /괄호 열고/g) === count(tex, /\(|\\\{/g) && count(spoken, /괄호 닫고/g) === count(tex, /\)|\\\}/g);
  return same ? null : "말로 푼 글의 괄호 수가 다르다";
}

test("모든 교시 파일의 모든 수식을 읽고, 말로 푼 글이 괄호를 빠뜨리지 않는다", () => {
  const problems: string[] = [];
  const maths: Record<string, number> = {};
  const check = (name: string, question: Question) => {
    for (const text of strings({ ...question, note: undefined })) {
      const parsed = parseRichText(text);
      if (!parsed.ok) problems.push(`${name} ${question.number}번: 글을 읽지 못한다`);
      else {
        for (const node of parsed.nodes) {
          if (node.type !== "math") continue;
          maths[name] = (maths[name] ?? 0) + 1;
          const problem = problemOf(node.tex);
          if (problem !== null) problems.push(`${name} ${question.number}번: ${problem}`);
        }
      }
    }
  };
  for (const { name, file } of realSessionFiles()) for (const question of file.questions) check(name, question);
  expect(problems).toEqual([]);
  // 수식을 정말 찾아 넣었다.
  expect(maths["gongin/2026/1-1"]).toBe(8);
});
