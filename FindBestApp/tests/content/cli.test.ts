// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { EXAMS_DIR, listJsonFiles } from "@/scripts/content-files";
import {
  MUTATIONS,
  parseErrorLines,
  runCheck,
  runNpmCheck,
  SAMPLE_PATH,
  sampleBeforeTextRules,
  sampleDraft,
  STRUCTURE_PATHS,
} from "./helpers";

// 검사 명령(npm run content:check)을 실제로 돌려 본다. 어긋난 사본은 저장소 밖의 임시 폴더에 둔다.

let dir = "";

beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "content-check-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, content: unknown): string {
  const file = path.join(dir, name);
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  return file;
}

const STACK_LINE = /^ {4}at /m;

describe("맞는 파일", () => {
  test("표본 S는 종료 코드 0이고 경고도 찍지 않는다", () => {
    const result = runCheck([SAMPLE_PATH]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("검사한 파일 1개");
  });

  test.each(STRUCTURE_PATHS)("구조 예 %s는 종료 코드 0이다", (file) => {
    expect(runCheck([file]).status).toBe(0);
  });

  test("저장소 루트에서 본 상대 경로도 받는다", () => {
    expect(runCheck(["tests/fixtures/content/gongin-2026-1-1.sample.json"]).status).toBe(0);
  });
});

describe("어긋난 사본(수용 기준 19의 표)", () => {
  test.each(MUTATIONS)("$row. $what", (mutation) => {
    const draft = sampleDraft();
    mutation.apply(draft);
    const file = write(`row-${mutation.row}.json`, draft);

    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(STACK_LINE);

    const errors = parseErrorLines(result.stdout, file);
    for (const wanted of mutation.paths) {
      const hits = errors.filter((error) =>
        mutation.prefix ? error.path.startsWith(wanted) : error.path === wanted,
      );
      expect(hits, `${wanted} 줄이 없다:\n${result.stdout}`).not.toHaveLength(0);
      for (const piece of mutation.includes ?? []) {
        expect(hits.some((error) => error.message.includes(piece))).toBe(true);
      }
    }
    if (mutation.row === 26) expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("여러 파일과 읽지 못하는 파일", () => {
  test("npm run content:check -- <맞는 파일> <어긋난 파일>: 준 파일을 모두 검사하고 종료 코드 1", () => {
    const draft = sampleDraft();
    draft.questions[18].blocks[0].items[7].headerRows = 4;
    const bad = write("bad.json", draft);

    const result = runNpmCheck([SAMPLE_PATH, bad]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      `${bad}: questions[18].blocks[0].items[7].headerRows: 40번: `,
    );
    expect(parseErrorLines(result.stdout, SAMPLE_PATH)).toEqual([]);
    expect(result.stdout).toContain("검사한 파일 2개");
  }, 30_000);

  test("npm run content:check -- <맞는 파일>: 종료 코드 0", () => {
    expect(runNpmCheck([SAMPLE_PATH]).status).toBe(0);
  }, 30_000);

  test("내용이 { 한 글자뿐인 파일: 종료 코드 1, 파일 경로가 나오고 스택 추적은 없다", () => {
    const file = write("brace.json", "{");
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(result.output).toContain(file);
    expect(result.output).not.toMatch(STACK_LINE);
  });

  test("없는 경로: 종료 코드가 0이 아니고 스택 추적은 없다", () => {
    const file = path.join(dir, "없는-파일.json");
    const result = runCheck([file]);
    expect(result.status).not.toBe(0);
    expect(result.status).not.toBeNull();
    expect(result.output).toContain(file);
    expect(result.output).not.toMatch(STACK_LINE);
  });

  test("폴더를 줘도 스택 추적 없이 종료 코드 1이다", () => {
    const result = runCheck([dir]);
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(STACK_LINE);
  });

  test("읽지 못한 파일이 있어도 나머지 파일을 검사한다", () => {
    const draft = sampleDraft();
    draft.session.form = "C";
    const bad = write("form.json", draft);
    const result = runCheck([path.join(dir, "없는-파일.json"), bad]);
    expect(result.status).toBe(1);
    expect(parseErrorLines(result.stdout, bad).map((error) => error.path)).toEqual(["session.form"]);
  });
});

describe("글 규칙(C-2b 수용 기준 3)", () => {
  test("표본과 구조 예 4개를 한 번에 검사하면 종료 코드 0이고 오류 0건이다", () => {
    const result = runNpmCheck([SAMPLE_PATH, ...STRUCTURE_PATHS]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("검사한 파일 4개, 오류 0건");
  }, 30_000);

  test("글 규칙대로 고치기 전의 표본은 종료 코드 1이고, 오류 줄의 path는 17가지다", () => {
    const file = write("before-text-rules.json", sampleBeforeTextRules());
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(STACK_LINE);

    const errors = parseErrorLines(result.stdout, file);
    expect(Array.from(new Set(errors.map((error) => error.path)))).toEqual([
      "questions[2].blocks[0].items[1].text",
      "questions[9].stem",
      "questions[9].blocks[0].items[1].text",
      "questions[9].blocks[0].items[2].text",
      "questions[10].stem",
      "questions[11].stem",
      "questions[11].choices[0]",
      "questions[11].choices[1]",
      "questions[11].choices[2]",
      "questions[11].choices[3]",
      "questions[11].choices[4]",
      "questions[17].blocks[0].items[1].text",
      "questions[17].blocks[0].items[2].text",
      "questions[17].blocks[0].items[3].text",
      "questions[18].blocks[0].items[4].text",
      "questions[18].blocks[0].items[11].text",
      "questions[18].blocks[0].items[13].text",
    ]);
    // 오류 줄 수 = 찍힌 줄 수 - 맺음 줄 1. 메시지에 줄바꿈이 섞여 줄이 갈라지지 않았다.
    expect(result.stdout.trimEnd().split("\n")).toHaveLength(errors.length + 1);
    expect(result.stdout).toContain(`어긋난 파일 1개, 오류 ${errors.length}건`);
  });

  test("줄바꿈 글자가 든 글도 오류 한 건이 한 줄로 찍힌다", () => {
    const draft = sampleDraft();
    draft.questions[0].stem = "토지에 관한\n용어이다.";
    const file = write("newline.json", draft);
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    const errors = parseErrorLines(result.stdout, file);
    expect(errors.map((error) => error.path)).toEqual(["questions[0].stem"]);
    expect(errors[0].message).toContain("U+000A");
    expect(errors[0].message).toContain("U+0020");
    expect(result.stdout.trimEnd().split("\n")).toHaveLength(2);
  });
});

describe("문항 blocks의 글 블록", () => {
  // docs/facts.md의 C-2a 분석 절에 `글 블록 필요`로 갈린 줄이 없어 글 블록 종류를 더하지 않았다.
  test('S의 1번 blocks 끝에 { "type": "text", "text": "가" }를 더한 사본은 종료 코드 1이다', () => {
    const draft = sampleDraft();
    draft.questions[0].blocks.push({ type: "text", text: "가" });
    const file = write("text-block.json", draft);
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(parseErrorLines(result.stdout, file).map((error) => error.path)).toEqual([
      "questions[0].blocks[1].type",
    ]);
  });
});

describe("인자 없이", () => {
  test("content/exams/ 아래의 모든 .json을 검사하고 몇 개인지 찍는다(없으면 0개, 종료 코드 0)", () => {
    const count = listJsonFiles(EXAMS_DIR).length;
    const result = runCheck([]);
    expect(result.stdout).toContain(`검사한 파일 ${count}개`);
    if (count === 0) expect(result.status).toBe(0);
    expect(result.output).not.toMatch(STACK_LINE);
  });
});
