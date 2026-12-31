// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Question, validateSessionFile } from "@/lib/content";
import { diffSessionFiles, formatDiffEntry } from "@/lib/content/diff";
import { countTranscribedPages } from "@/lib/content/structure";
import type { ContentError, SessionFile } from "@/lib/content/types";
import { type Draft, questionIndex, ROOT, runScript, sampleDraft } from "./helpers";

// 보기의 열 머리글 choiceHeaders(C-2e 수용 기준 2~6). 보기와 머리글은 모두 지어낸 것이다.
// 표본 9번(지문에 <u>가 하나 있는 1쪽 문항)의 지문·보기를 지어낸 것으로 바꿔 쓴다.
// 지문의 밑줄 하나를 머리글로 옮기므로 1쪽의 밑줄 수는 커밋된 구조 요약과 그대로 같다.

const Q = 9;
const CELLS = [
  ["상승", "증가"],
  ["상승", "감소"],
  ["하락", "증가"],
  ["하락", "감소"],
  ["불변", "불변"],
];

function questionOf(draft: Draft): Draft {
  return draft.questions[questionIndex(draft, Q)];
}

/** 1쪽 문항만 남기고 9번을 열 머리글이 있는 지어낸 문항으로 바꾼 부분 파일. */
function columnDraft(change: (question: Draft) => void = () => {}): Draft {
  const draft = sampleDraft();
  delete draft.note;
  draft.questions = draft.questions.filter((question: Draft) => question.page === 1);
  const question = questionOf(draft);
  question.stem = "지어낸 지문이다. 두 값의 변화로 옳은 것은?";
  question.choiceHeaders = ["<u>가격</u>", "수량"];
  question.choices = CELLS.map((cells) => [...cells]);
  change(question);
  return draft;
}

function errorsOf(draft: Draft): ContentError[] {
  const result = validateSessionFile(draft);
  return result.ok ? [] : result.errors;
}

function asSession(draft: Draft): SessionFile {
  const result = validateSessionFile(draft, { textRules: false });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

describe("검증기(기준 2)", () => {
  const at = `questions[${questionIndex(columnDraft(), Q)}]`;

  test("머리글 2개와 3개가 통과한다", () => {
    expect(errorsOf(columnDraft())).toEqual([]);
    expect(errorsOf(columnDraft((q) => (q.choiceHeaders = ["<u>가격</u>", "<u>수량</u>"])))).toEqual([]);
    expect(
      errorsOf(
        columnDraft((q) => {
          q.choiceHeaders.push("비용");
          for (const cells of q.choices) cells.push("불변");
        }),
      ),
    ).toEqual([]);
  });

  const cases: { what: string; change: (q: Draft) => void; paths: string[]; message: string }[] = [
    { what: "머리글이 1개", change: (q) => q.choiceHeaders.pop(), paths: [".choiceHeaders"], message: "2개 이상이어야 합니다(지금 1개)" },
    { what: "머리글이 0개", change: (q) => (q.choiceHeaders = []), paths: [".choiceHeaders"], message: "2개 이상이어야 합니다(지금 0개)" },
    { what: "머리글이 배열이 아님", change: (q) => (q.choiceHeaders = "가격 수량"), paths: [".choiceHeaders"], message: "배열이어야 합니다" },
    { what: "머리글이 null", change: (q) => (q.choiceHeaders = null), paths: [".choiceHeaders"], message: "배열이어야 합니다" },
    { what: "빈 머리글", change: (q) => (q.choiceHeaders[1] = ""), paths: [".choiceHeaders[1]"], message: "비어 있으면 안 됩니다" },
    { what: "글이 아닌 머리글", change: (q) => (q.choiceHeaders[1] = 3), paths: [".choiceHeaders[1]"], message: "글(문자열)이어야 합니다" },
    { what: "머리글이 있는데 보기 하나가 글", change: (q) => (q.choices[2] = "하락 증가"), paths: [".choices[2]"], message: "칸의 배열이어야 합니다" },
    {
      what: "머리글이 없는데 보기가 배열",
      change: (q) => delete q.choiceHeaders,
      paths: [0, 1, 2, 3, 4].map((i) => `.choices[${i}]`),
      message: "choiceHeaders가 있을 때만",
    },
    { what: "칸이 더 많음", change: (q) => q.choices[1].push("감소"), paths: [".choices[1]"], message: "2개여야 합니다(지금 3개)" },
    { what: "칸이 더 적음", change: (q) => q.choices[4].pop(), paths: [".choices[4]"], message: "2개여야 합니다(지금 1개)" },
    { what: "빈 칸", change: (q) => (q.choices[3][1] = ""), paths: [".choices[3][1]"], message: "비어 있으면 안 됩니다" },
    { what: "글이 아닌 칸", change: (q) => (q.choices[3][1] = ["감소"]), paths: [".choices[3][1]"], message: "글(문자열)이어야 합니다" },
    { what: "보기가 4개", change: (q) => q.choices.pop(), paths: [".choices"], message: "보기는 5개여야 합니다(지금 4개)" },
    { what: "보기가 6개", change: (q) => q.choices.push(["불변", "증가"]), paths: [".choices"], message: "보기는 5개여야 합니다(지금 6개)" },
    { what: "칸의 60 %", change: (q) => (q.choices[0][1] = "60 %"), paths: [".choices[0][1]"], message: "글 규칙에 어긋납니다: %" },
    { what: "머리글의 60 %", change: (q) => (q.choiceHeaders[1] = "60 %"), paths: [".choiceHeaders[1]"], message: "글 규칙에 어긋납니다: %" },
    { what: "칸의 글 문법", change: (q) => (q.choices[0][1] = "<b>증가</b>"), paths: [".choices[0][1]"], message: "글 문법에 어긋납니다" },
    { what: "머리글의 글 문법", change: (q) => (q.choiceHeaders[0] = "<u>가격"), paths: [".choiceHeaders[0]"], message: "글 문법에 어긋납니다" },
    { what: "첫 칸 머리의 보기 표식", change: (q) => (q.choices[1][0] = "② 상승"), paths: [".choices[1][0]"], message: "보기 표식(①~⑤)" },
  ];

  test.each(cases)("$what: 그 자리의 path로 걸린다", ({ change, paths, message }) => {
    const errors = errorsOf(columnDraft(change));
    expect(errors.map((error) => error.path)).toEqual(paths.map((place) => at + place));
    for (const error of errors) {
      expect(error.message).toContain(message);
      expect(error.message.startsWith(`${Q}번: `)).toBe(true);
    }
  });
});

describe("견주기와 세기(기준 3)", () => {
  const diffWith = (change: (q: Draft) => void) =>
    diffSessionFiles(asSession(columnDraft()), asSession(columnDraft(change))).entries.map(
      (entry) => formatDiffEntry(entry)[0],
    );

  test("같으면 불일치가 없다", () => {
    expect(diffWith(() => {})).toEqual([]);
  });

  test("머리글의 글", () => {
    expect(diffWith((q) => (q.choiceHeaders[1] = "수요"))).toEqual([
      `${Q}번 choiceHeaders[1] 글자: 2번째 글자부터 다릅니다(A "수량" / B "수요")`,
    ]);
  });

  test("칸의 글: 글자와 띄어쓰기", () => {
    expect(diffWith((q) => (q.choices[3][1] = "감 소"))).toEqual([
      `${Q}번 choices[3][1] 띄어쓰기: 2번째 글자부터 다릅니다(A "감소" / B "감 소")`,
    ]);
    expect(diffWith((q) => (q.choices[3][0] = "상승"))).toHaveLength(1);
  });

  test("한쪽에만 있는 머리글: 어느 쪽에 있든 한 줄이다", () => {
    const flat = columnDraft((q) => {
      delete q.choiceHeaders;
      q.choices = CELLS.map((cells) => cells.join(" "));
    });
    const lines = (a: Draft, b: Draft) =>
      diffSessionFiles(asSession(a), asSession(b)).entries.map((entry) => formatDiffEntry(entry)[0]);
    expect(lines(columnDraft(), flat)).toEqual([`${Q}번 choiceHeaders 구조: A 머리글 2개 / B 머리글 없음`]);
    expect(lines(flat, columnDraft())).toEqual([`${Q}번 choiceHeaders 구조: A 머리글 없음 / B 머리글 2개`]);
  });

  test("칸 수의 다름", () => {
    // 형식에 맞는 파일에서는 칸 수가 머리글 수와 같으므로 머리글 수의 다름으로 나온다.
    const wider = (q: Draft) => {
      q.choiceHeaders.push("비용");
      for (const cells of q.choices) cells.push("불변");
    };
    expect(diffWith(wider)).toEqual([`${Q}번 choiceHeaders 구조: A 머리글 2개 / B 머리글 3개`]);
    // 검증을 거치지 않고 견주어도 칸 하나가 모자란 보기를 놓치지 않는다.
    const short = columnDraft((q) => q.choices[4].pop()) as SessionFile;
    const [entry, ...rest] = diffSessionFiles(asSession(columnDraft()), short).entries;
    expect(formatDiffEntry(entry)).toEqual([`${Q}번 choices[4] 구조: A 2칸 / B 1칸`]);
    expect(rest).toEqual([]);
  });

  test("머리글과 칸의 <u>를 센다", () => {
    const underlines = (change?: (q: Draft) => void) =>
      countTranscribedPages(asSession(columnDraft(change))).get(1)?.underlines;
    expect(underlines((q) => (q.choiceHeaders[0] = "가격"))).toBe(0);
    expect(underlines()).toBe(1);
    expect(underlines((q) => (q.choiceHeaders[1] = "<u>수량</u>"))).toBe(2);
    expect(underlines((q) => (q.choices[2][1] = "<u>증가</u>"))).toBe(2);
  });
});

describe("명령(기준 3·4)", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "choice-headers-"));
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function write(folder: string, part: Draft, recheck: Draft): string {
    const target = path.join(dir, folder);
    mkdirSync(target);
    writeFileSync(path.join(target, "part-p01-01.json"), JSON.stringify(part));
    writeFileSync(path.join(target, "recheck-p01-01.json"), JSON.stringify(recheck));
    return target;
  }

  test("content:merge … --out으로 합친 파일에 choiceHeaders와 칸이 그대로 있다", () => {
    const target = write("same", columnDraft(), columnDraft());
    const part = path.join(target, "part-p01-01.json");
    for (const name of ["content:check", "content:structure"] as const) {
      expect(runScript(name, [part]).status, name).toBe(0);
    }
    const out = path.join(target, "out.json");
    const result = runScript("content:merge", [part, "--out", out]);
    expect(result.stdout + result.stderr).toContain("p01-01: 통과(문항 9개: 1~9번. part와 recheck 불일치 0건)");
    expect(result.status).toBe(0);

    const written = JSON.parse(readFileSync(out, "utf8"));
    const question = questionOf(written);
    expect(question).toEqual({ ...questionOf(columnDraft()), verification: "independent" });
    // 머리글이 보기 바로 앞에 적히고, 머리글이 없는 문항에는 키가 생기지 않는다.
    expect(Object.keys(question).slice(-3)).toEqual(["blocks", "choiceHeaders", "choices"]);
    const others = written.questions.filter((other: Draft) => other.number !== Q);
    expect(others.some((other: Draft) => "choiceHeaders" in other)).toBe(false);
    expect(runScript("content:check", [out]).status).toBe(0);
  });

  test("머리글의 글이 다르면 content:diff와 content:merge가 1로 끝나고 자리를 낸다", () => {
    const target = write("other", columnDraft(), columnDraft((q) => (q.choiceHeaders[1] = "수요")));
    const part = path.join(target, "part-p01-01.json");
    const diff = runScript("content:diff", [part, path.join(target, "recheck-p01-01.json")]);
    expect(diff.status).toBe(1);
    expect(diff.stdout).toContain(`${Q}번 choiceHeaders[1] 글자`);
    const merge = runScript("content:merge", [part]);
    expect(merge.status).toBe(1);
    expect(merge.stdout + merge.stderr).toContain(`${Q}번 choiceHeaders[1] 글자`);
  });
});

test("타입: 보기를 모두 글로 여기고 쓰면 타입 검사에서 걸리고, choiceHeaders로 좁히면 쓸 수 있다(기준 5)", () => {
  // 아래 @ts-expect-error가 지키는 것: 그 줄이 오류가 아니게 되면 npm run typecheck가 실패한다.
  const trimmed = (question: Question): string =>
    // @ts-expect-error 보기는 글이거나 칸의 배열이다.
    question.choices[0].trim();
  const texts = (question: Question): string[] =>
    question.choiceHeaders === undefined
      ? question.choices.map((choice) => choice.trim())
      : question.choices.flatMap((cells) => cells.map((cell) => cell.trim()));

  const [plain] = asSession(columnDraft()).questions;
  const column = questionOf(asSession(columnDraft()));
  expect(texts(plain)).toHaveLength(5);
  expect(texts(column)).toEqual(CELLS.flat());
  expect(() => trimmed(column)).toThrow(TypeError);
});

describe("문서(기준 6)", () => {
  const format = readFileSync(path.join(ROOT, "docs", "content-format.md"), "utf8");
  const start = format.indexOf("- **보기의 열 머리글**");
  const text = format.slice(start, format.indexOf("\n- `blocks`는", start));

  test("형식 문서에 키의 뜻이 있고, 예는 검증기를 통과한다", () => {
    expect(start).toBeGreaterThan(-1);
    expect(text).toContain("`choiceHeaders`와 길이가 같은, 비어 있지 않은 글(칸)의 배열");
    expect(format).toContain("생략할 수 있는 키는 `note`, 과목의 `notice`, 문항의 `choiceHeaders`와 `choiceFigures`, 글상자 밖의 표의 `border`, 칸의 `colSpan`·`rowSpan`뿐이다");
    const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(text)?.[1] ?? "null");
    expect(example.choiceHeaders).toEqual(["<u>가격</u>", "<u>수량</u>"]);
    const draft = sampleDraft();
    draft.questions[questionIndex(draft, example.number)] = example;
    expect(errorsOf(draft)).toEqual([]);

    // 적힌 오류 줄이 검증기가 실제로 내는 줄이다.
    example.choices[1].push("감소");
    expect(errorsOf(draft).map((error) => `\`${error.path}: ${error.message}\``)).toHaveLength(1);
    const [error] = errorsOf(draft);
    expect(text).toContain(`\`${error.path}: ${error.message}\``);
  });
});
