// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { checkContentFileAt, checkSessionFileAt } from "@/scripts/content-files";
import {
  ANSWERS_SAMPLE_PATH,
  answersDraft,
  type Draft,
  EXAM_DEFINITION_PATH,
  examDefinitionDraft,
  parseErrorLines,
  readJson,
  runCheck,
  runNpmScript,
  runScript,
  SAMPLE_PATH,
  sampleDraft,
  STRUCTURE_PATHS,
} from "./helpers";

// 정답 파일과 종목 정의를 명령으로 다루는 길을 실제로 돌려 본다(C-2c 수용 기준 1·2·3·5·6):
// content:check가 kind로 갈라 검사하는지, content:diff와 content:merge가 정답 파일을 받는지.
// 입력은 지어낸 표본과 그 사본이고 운영체제의 임시 폴더에 둔다. content/raw/, .venv/, content/work/는 읽지 않는다.

// 시험마다 명령(node 프로세스)을 한 번 넘게 띄운다. 기기가 바쁘면 한 번에 1초 넘게 걸리므로 넉넉히 둔다.
vi.setConfig({ testTimeout: 60_000 });

let root = "";
let count = 0;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "content-answers-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(file: string, content: unknown): string {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  return file;
}

/** 임시 폴더에 새 파일을 쓴다. */
function temp(name: string, content: unknown): string {
  count += 1;
  return write(path.join(root, `f${count}`, name), content);
}

function answersWith(change: (draft: Draft) => void): Draft {
  const draft = answersDraft();
  change(draft);
  return draft;
}

function linesOf(stdout: string): string[] {
  return stdout.trimEnd().split("\n");
}

const STACK_LINE = /^ {4}at /m;
const KIND_LIST = '"session", "answers", "exam"';

describe("content:check는 파일을 kind로 갈라 검사한다(수용 기준 3)", () => {
  test("npm run content:check -- content/exams/gongin/exam.json: 종료 코드 0(수용 기준 1)", () => {
    const result = runNpmScript("content:check", ["content/exams/gongin/exam.json"]);
    expect(result.status).toBe(0);
    expect(linesOf(result.stdout).at(-1)).toBe("검사한 파일 1개, 오류 0건");
  });

  test("정답 표본, 종목 정의, 교시 표본을 한 번에 주면 저마다의 형식으로 보고 오류 0건이다", () => {
    const result = runCheck([ANSWERS_SAMPLE_PATH, EXAM_DEFINITION_PATH, SAMPLE_PATH, ...STRUCTURE_PATHS]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(linesOf(result.stdout)).toEqual(["검사한 파일 6개, 오류 0건"]);
  });

  test.each([
    { value: [], says: "정답이 1개 이상 있어야 합니다" },
    { value: [0], says: "1 ~ 5의 정수여야 합니다" },
    { value: [6], says: "1 ~ 5의 정수여야 합니다" },
    { value: [4, 2], says: "오름차순으로 적습니다" },
    { value: [2, 2], says: "같은 정답을 두 번 적지 않습니다" },
    { value: 3, says: "정답은 배열이어야 합니다" },
  ])("정답 파일의 22번을 $value 로: sessions[0].answers[21]: 22번: … 한 줄, 종료 코드 1(수용 기준 2)", ({ value, says }) => {
    const file = temp("answers.json", answersWith((d) => (d.sessions[0].answers[21] = value)));
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(STACK_LINE);
    const errors = parseErrorLines(result.stdout, file);
    expect(errors.map((error) => error.path)).toEqual(["sessions[0].answers[21]"]);
    expect(errors[0].message.startsWith("22번: ")).toBe(true);
    expect(errors[0].message).toContain(says);
    expect(linesOf(result.stdout).at(-1)).toBe("검사한 파일 1개, 어긋난 파일 1개, 오류 1건");
  });

  test("[2, 4]와 [1, 2, 3, 4, 5]는 통과한다", () => {
    const file = temp(
      "answers.json",
      answersWith((d) => {
        d.sessions[0].answers[0] = [2, 4];
        d.sessions[0].answers[1] = [1, 2, 3, 4, 5];
      }),
    );
    expect(runCheck([file]).status).toBe(0);
  });

  test("(stage, period)가 겹치는 교시는 오류다", () => {
    // 표본의 둘째 교시(2차 1교시)를 1차 1교시로 바꾼다.
    const file = temp("answers.json", answersWith((d) => (d.sessions[1].stage = 1)));
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(parseErrorLines(result.stdout, file).map((error) => error.path)).toEqual(["sessions[1]"]);
  });

  test("종목 정의의 어긋난 사본: path와 함께 한 줄씩", () => {
    const draft = examDefinitionDraft();
    draft.sessions[2].stage = 2;
    draft.sessions[2].period = 1;
    draft.sessions[0].minutes = 0;
    draft.passing.subjectMin = 101;
    draft.memo = "가";
    delete draft.publisher;
    const file = temp("exam.json", draft);
    const result = runCheck([file]);
    expect(result.status).toBe(1);
    expect(parseErrorLines(result.stdout, file).map((error) => error.path).sort()).toEqual([
      "memo",
      "passing.subjectMin",
      "publisher",
      "sessions[0].minutes",
      "sessions[2]",
    ]);
  });

  test("kind가 없으면 오류 한 줄이다(다른 곳이 어긋나 있어도 더 보지 않는다)", () => {
    for (const make of [sampleDraft, answersDraft, examDefinitionDraft]) {
      const draft = make();
      delete draft.kind;
      draft.schemaVersion = 2;
      const file = temp("no-kind.json", draft);
      const result = runCheck([file]);
      expect(result.status).toBe(1);
      expect(linesOf(result.stdout)).toEqual([
        `${file}: kind: 필요한 키가 없습니다(${KIND_LIST} 가운데 하나를 적습니다)`,
        "검사한 파일 1개, 어긋난 파일 1개, 오류 1건",
      ]);
    }
  });

  test.each([{ kind: "sesion" }, { kind: "answer" }, { kind: "structure" }, { kind: 1 }, { kind: null }])(
    "kind가 다른 값($kind)이면 오류 한 줄이다",
    ({ kind }) => {
      const draft = answersDraft();
      draft.kind = kind;
      draft.sessions[0].answers[0] = [];
      const file = temp("other-kind.json", draft);
      const result = runCheck([file]);
      expect(result.status).toBe(1);
      expect(linesOf(result.stdout)).toEqual([
        `${file}: kind: ${KIND_LIST} 가운데 하나여야 합니다(지금 ${JSON.stringify(kind)})`,
        "검사한 파일 1개, 어긋난 파일 1개, 오류 1건",
      ]);
    },
  );

  test("kind는 맞는데 그 형식에 어긋난 파일은 그 형식의 오류가 나온다(교시 파일에 answers 키 등)", () => {
    const asSession = answersDraft();
    asSession.kind = "session";
    const file = temp("wrong-kind.json", asSession);
    const paths = parseErrorLines(runCheck([file]).stdout, file).map((error) => error.path);
    for (const wanted of ["session", "complete", "subjects", "questions", "sessions", "verification"]) {
      expect(paths, wanted).toContain(wanted);
    }
  });

  test("교시 파일에 대한 줄은 지금까지의 검사(checkSessionFileAt)와 글자까지 같다", () => {
    const broken = sampleDraft();
    broken.questions[0].choices.pop();
    broken.session.form = "C";
    broken.questions[0].stem = "토지에  관한";
    const file = temp("session.json", broken);
    expect(checkContentFileAt(file)).toEqual(checkSessionFileAt(file));
    expect(checkContentFileAt(file).length).toBeGreaterThanOrEqual(3);
    for (const good of [SAMPLE_PATH, ...STRUCTURE_PATHS]) {
      expect(checkContentFileAt(good, "보일 경로")).toEqual(checkSessionFileAt(good, "보일 경로"));
    }
    // 객체가 아닌 값과 읽지 못한 파일도 그대로다.
    for (const text of ["[]", "3", "null", '"session"', "{"]) {
      const odd = temp("odd.json", text);
      expect(checkContentFileAt(odd)).toEqual(checkSessionFileAt(odd));
      expect(checkContentFileAt(odd)).toHaveLength(1);
    }
    const missing = path.join(root, "없는-파일.json");
    expect(checkContentFileAt(missing)).toEqual(checkSessionFileAt(missing));
  });
});

describe("content:diff가 정답 파일 둘을 견준다(수용 기준 5)", () => {
  test("같은 두 파일: A·B 줄과 불일치 0건, 정답 50개. 종료 코드 0, 경고 없음", () => {
    const result = runScript("content:diff", [ANSWERS_SAMPLE_PATH, ANSWERS_SAMPLE_PATH]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(linesOf(result.stdout)).toEqual([
      `A: ${ANSWERS_SAMPLE_PATH}`,
      `B: ${ANSWERS_SAMPLE_PATH}`,
      "불일치 0건, 정답 50개",
    ]);
  });

  test("B의 22번을 [2]로: 1차 1교시 22번 정답: A [2, 4] / B [2], 종료 코드 1", () => {
    const b = temp("answers-recheck.json", answersWith((d) => (d.sessions[0].answers[21] = [2])));
    const result = runNpmScript("content:diff", [ANSWERS_SAMPLE_PATH, b]);
    expect(result.status).toBe(1);
    expect(linesOf(result.stdout).slice(-2)).toEqual([
      "1차 1교시 22번 정답: A [2, 4] / B [2]",
      "불일치 1건, 정답 50개",
    ]);
  });

  test("다른 곳이 여럿이면 교시와 번호로 한 줄씩 찍고 마지막 줄에 건수를 적는다", () => {
    const b = temp(
      "b.json",
      answersWith((d) => {
        d.sessions[0].answers[0] = [1];
        d.sessions[1].answers[4] = [1, 2, 3, 4];
        d.sessions[1].form = "B";
      }),
    );
    const result = runScript("content:diff", [ANSWERS_SAMPLE_PATH, b]);
    expect(result.status).toBe(1);
    expect(linesOf(result.stdout).slice(2)).toEqual([
      "1차 1교시 1번 정답: A [4] / B [1]",
      '2차 1교시 형별: A "A" / B "B"',
      "2차 1교시 5번 정답: A [1, 2, 3, 4, 5] / B [1, 2, 3, 4]",
      "불일치 3건, 정답 50개",
    ]);
  });

  test("verification, note, source가 달라도 불일치가 아니다", () => {
    const b = temp(
      "b.json",
      answersWith((d) => {
        d.verification = "independent";
        delete d.note;
        d.source.sha256 = "a".repeat(64);
        d.source.download = "다른 이름.pdf";
      }),
    );
    const result = runScript("content:diff", [ANSWERS_SAMPLE_PATH, b]);
    expect(result.status).toBe(0);
    expect(linesOf(result.stdout).at(-1)).toBe("불일치 0건, 정답 50개");
  });

  test("견주지 못하는 경우는 종료 코드 2이고 까닭을 말한다(스택 추적 없음)", () => {
    const otherExam = temp("exam-differs.json", answersWith((d) => (d.exam.year = 1999)));
    const broken = temp("broken.json", answersWith((d) => (d.sessions[0].answers[21] = [4, 2])));
    const empty = temp(
      "empty.json",
      answersWith((d) => d.sessions.forEach((session: Draft) => (session.answers = []))),
    );
    const cases: { args: string[]; includes: string }[] = [
      // 두 파일의 kind가 다르다(어느 쪽이 정답 파일이든).
      { args: [ANSWERS_SAMPLE_PATH, SAMPLE_PATH], includes: '두 파일의 kind가 다릅니다(A "answers" / B "session")' },
      { args: [SAMPLE_PATH, ANSWERS_SAMPLE_PATH], includes: '두 파일의 kind가 다릅니다(A "session" / B "answers")' },
      { args: [ANSWERS_SAMPLE_PATH, EXAM_DEFINITION_PATH], includes: '두 파일의 kind가 다릅니다(A "answers" / B "exam")' },
      // exam이 다르다.
      { args: [ANSWERS_SAMPLE_PATH, otherExam], includes: "두 파일의 exam이 다릅니다(다른 키: year." },
      // 형식에 어긋난 파일.
      { args: [ANSWERS_SAMPLE_PATH, broken], includes: "가 정답 파일 형식에 어긋납니다(1건)" },
      { args: [ANSWERS_SAMPLE_PATH, path.join(root, "없는-파일.json")], includes: "파일이 없습니다" },
      { args: [ANSWERS_SAMPLE_PATH, temp("brace.json", "{")], includes: "JSON으로 읽을 수 없습니다" },
      // 쪽으로 좁히는 옵션은 정답 파일에 맞지 않는다.
      { args: [ANSWERS_SAMPLE_PATH, ANSWERS_SAMPLE_PATH, "--pages", "1"], includes: "--pages를 주지 않습니다" },
      // 견준 정답이 0개이면 불일치 0건으로 끝내지 않는다.
      { args: [empty, empty], includes: "견준 정답이 없습니다" },
    ];
    for (const { args, includes } of cases) {
      const result = runScript("content:diff", args);
      expect({ args, status: result.status }).toEqual({ args, status: 2 });
      expect(result.stdout).toContain(includes);
      expect(result.stdout).not.toMatch(/^불일치 \d+건/m);
      expect(result.output).not.toMatch(STACK_LINE);
    }
  });

  test("형식에 어긋난 정답 파일은 오류 줄(<파일>: <path>: <메시지>)도 찍는다", () => {
    const broken = temp("broken.json", answersWith((d) => (d.sessions[0].answers[21] = [4, 2])));
    const result = runScript("content:diff", [broken, ANSWERS_SAMPLE_PATH]);
    expect(result.status).toBe(2);
    expect(parseErrorLines(result.stdout, broken).map((error) => error.path)).toEqual([
      "sessions[0].answers[21]",
    ]);
  });
});

describe("content:merge가 정답 파일을 합친다(수용 기준 6)", () => {
  const PART = "answers-part.json";
  const RECHECK = "answers-recheck.json";
  const PASSED = "answers: 통과(정답 50개: 1차 1교시 40개, 2차 1교시 10개. part와 recheck 불일치 0건)";
  const SUMMARY = "합친 정답 파일: 교시 2개, 정답 50개, verification: independent";

  /** 새 작업 폴더 `…/work/sample/2000/answers/`에 옮김과 재옮김을 둔다. */
  function makeW(part: Draft = answersDraft(), recheck: Draft = answersDraft()): string {
    count += 1;
    const dir = path.join(root, `w${count}`, "work", "sample", "2000", "answers");
    write(path.join(dir, PART), part);
    write(path.join(dir, RECHECK), recheck);
    return dir;
  }

  test("npm run content:merge -- <answers-part.json> --out <파일>: independent로, note 없이 쓴다", () => {
    const dir = makeW();
    const out = path.join(dir, "..", "..", "..", "..", "exams", "sample", "2000", "answers.json");
    const result = runNpmScript("content:merge", [path.join(dir, PART), "--out", out]);
    expect(result.status).toBe(0);
    expect(linesOf(result.stdout).slice(-3)).toEqual([PASSED, `쓴 파일: ${out}`, SUMMARY]);

    const written = readJson(out) as Draft;
    expect(written.verification).toBe("independent");
    expect("note" in written).toBe(false);
    expect(written.kind).toBe("answers");
    expect(written.sessions).toEqual(answersDraft().sessions);
    expect(written.exam).toEqual(answersDraft().exam);
    expect(written.source).toEqual(answersDraft().source);
    // 쓴 파일은 검사를 통과하고, 옮김과 견주어 불일치가 없다.
    expect(checkContentFileAt(out)).toEqual([]);
    const diff = runScript("content:diff", [path.join(dir, PART), out]);
    expect(diff.status).toBe(0);
    expect(linesOf(diff.stdout).at(-1)).toBe("불일치 0건, 정답 50개");
    // 입력은 그대로다(verification은 누구도 손으로 바꾸지 않는다).
    expect((readJson(path.join(dir, PART)) as Draft).verification).toBe("none");
    expect((readJson(path.join(dir, RECHECK)) as Draft).verification).toBe("none");
  });

  test("--out이 없으면 판정과 마지막 줄만 내고 아무 파일도 쓰지 않는다", () => {
    const dir = makeW();
    const result = runScript("content:merge", [path.join(dir, PART)]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(linesOf(result.stdout)).toEqual([PASSED, SUMMARY]);
    expect(existsSync(path.join(dir, "answers.json"))).toBe(false);
  });

  test("같은 입력을 다시 합치면 바이트까지 같다. part에 적힌 verification과 교시의 순서는 결과를 바꾸지 않는다", () => {
    const dir = makeW();
    const out = path.join(dir, "out", "answers.json");
    expect(runScript("content:merge", [path.join(dir, PART), `--out=${out}`]).status).toBe(0);
    const first = readFileSync(out);
    expect(runScript("content:merge", [path.join(dir, PART), "--out", out]).status).toBe(0);
    expect(readFileSync(out).equals(first)).toBe(true);

    const other = makeW(
      answersWith((d) => {
        d.verification = "independent";
        d.sessions.reverse();
      }),
    );
    const otherOut = path.join(other, "out", "answers.json");
    expect(runScript("content:merge", [path.join(other, PART), "--out", otherOut]).status).toBe(0);
    expect(readFileSync(otherOut).equals(first)).toBe(true);
    expect(first.toString("utf8").endsWith("}\n")).toBe(true);
  });

  /** 종료 코드 1, 스택 추적 없음, --out 파일이 생기지 않음을 보고 출력의 줄들을 돌려준다. */
  function declined(dir: string): string[] {
    const out = path.join(dir, "out", "answers.json");
    const result = runScript("content:merge", [path.join(dir, PART), "--out", out]);
    expect(result.output).not.toMatch(STACK_LINE);
    expect(result.status).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(result.stdout).not.toContain("쓴 파일");
    return linesOf(result.stdout);
  }

  test("불일치가 있으면 쓰지 않고 종료 코드 1이다", () => {
    const dir = makeW(answersDraft(), answersWith((d) => (d.sessions[0].answers[21] = [2])));
    expect(declined(dir)).toEqual([
      "answers: part(A)와 recheck(B): 1차 1교시 22번 정답: A [2, 4] / B [2]",
      "answers: part와 recheck가 같지 않습니다: 불일치 1건, 정답 50개. npm run content:diff로 봅니다",
      "합치지 않았습니다: 어긋난 곳 2건(answers). 아무 파일도 쓰지 않았습니다",
    ]);
  });

  test("part나 recheck가 형식에 어긋나면 쓰지 않고 종료 코드 1이다", () => {
    const badPart = declined(makeW(answersWith((d) => (d.sessions[0].answers[21] = [2, 2]))));
    expect(badPart).toHaveLength(2);
    expect(badPart[0]).toContain("answers: part가 정답 파일 형식에 어긋납니다(1건. 첫 오류: sessions[0].answers[21]: 22번: ");
    const badRecheck = declined(makeW(answersDraft(), answersWith((d) => delete d.verification)));
    expect(badRecheck[0]).toContain("answers: recheck가 정답 파일 형식에 어긋납니다(1건. 첫 오류: verification: ");
    // 교시 파일을 재옮김 자리에 둔 것도 형식 오류다.
    expect(declined(makeW(answersDraft(), sampleDraft()))[0]).toContain("recheck가 정답 파일 형식에 어긋납니다");
  });

  test("정답이 하나도 없으면(0개) 쓰지 않고 종료 코드 1이다", () => {
    const empty = () => answersWith((d) => d.sessions.forEach((session: Draft) => (session.answers = [])));
    expect(declined(makeW(empty(), empty()))).toEqual([
      "answers: part(A)와 recheck(B)를 견주지 못했습니다: 견준 정답이 없습니다. 두 파일에 같은 교시의 같은 번호가 하나도 없습니다",
      "합치지 않았습니다: 어긋난 곳 1건(answers). 아무 파일도 쓰지 않았습니다",
    ]);
  });

  test("exam이 다르면 쓰지 않고 종료 코드 1이다", () => {
    const lines = declined(makeW(answersDraft(), answersWith((d) => (d.exam.round = 2))));
    expect(lines[0]).toContain("answers: part와 recheck의 exam이 다릅니다(다른 키: round.");
  });

  test("어긋난 것이 있으면 --out이 없어도 종료 코드 1이다", () => {
    const dir = makeW(answersDraft(), answersWith((d) => (d.sessions[1].answers[0] = [1])));
    expect(runScript("content:merge", [path.join(dir, PART)]).status).toBe(1);
  });

  test("읽지 못하는 입력은 종료 코드 2이고 까닭을 한 줄로 찍는다", () => {
    const noRecheck = makeW();
    rmSync(path.join(noRecheck, RECHECK));
    const out = path.join(noRecheck, "out.json");
    const missing = runScript("content:merge", [path.join(noRecheck, PART), "--out", out]);
    expect(missing.status).toBe(2);
    expect(linesOf(missing.stdout)).toEqual([
      `합치지 못했습니다: ${path.join(noRecheck, RECHECK)}: 재옮김 파일을 읽지 못했습니다. 파일이 없습니다`,
    ]);
    expect(existsSync(out)).toBe(false);

    const notJson = makeW();
    write(path.join(notJson, PART), "옮기는 중");
    const broken = runScript("content:merge", [path.join(notJson, PART)]);
    expect(broken.status).toBe(2);
    expect(linesOf(broken.stdout)).toHaveLength(1);
    expect(broken.stdout).toContain(`합치지 못했습니다: ${path.join(notJson, PART)}: JSON으로 읽을 수 없습니다(`);

    const absent = runScript("content:merge", [path.join(root, "없는-폴더", PART)]);
    expect(absent.status).toBe(2);
    expect(absent.stdout).toContain("파일이 없습니다");
    for (const result of [missing, broken, absent]) expect(result.output).not.toMatch(STACK_LINE);
  });

  test("--out이 입력 파일과 같거나, 정답 파일을 교시 묶음과 같이 주면 받지 않는다(종료 코드 2)", () => {
    const dir = makeW();
    const before = readFileSync(path.join(dir, RECHECK));
    const same = runScript("content:merge", [path.join(dir, PART), "--out", path.join(dir, RECHECK)]);
    expect(same.status).toBe(2);
    expect(linesOf(same.stdout)).toEqual([
      `합치지 못했습니다: ${path.join(dir, RECHECK)}: --out이 합칠 입력 파일과 같습니다`,
    ]);
    expect(readFileSync(path.join(dir, RECHECK)).equals(before)).toBe(true);

    const mixed = runScript("content:merge", [path.join(dir, PART), path.join(dir, "part-p01-01.json")]);
    expect(mixed.status).toBe(2);
    expect(mixed.stdout).toContain("정답 파일(answers-part.json)은 하나만 따로 줍니다");
  });

  test("덮어쓰기 보호: 교시 파일, 다른 회차의 정답 파일, 정답이 더 많은 파일은 덮어쓰지 않는다", () => {
    const dir = makeW();
    const part = path.join(dir, PART);
    const more = answersWith((d) => d.sessions[1].answers.push([3]));
    const cases: { existing: unknown; includes: string }[] = [
      { existing: sampleDraft(), includes: '이미 있는 파일이 정답 파일이 아닙니다(kind: "session")' },
      { existing: answersWith((d) => (d.exam.year = 1999)), includes: "다른 회차의 파일입니다" },
      { existing: more, includes: "합친 결과에 없는 것이 있습니다(2차 1교시 11개 → 10개)" },
      { existing: "{", includes: "이미 있는 파일을 읽지 못해" },
    ];
    for (const { existing, includes } of cases) {
      const out = temp("answers.json", existing);
      const before = readFileSync(out);
      const result = runScript("content:merge", [part, "--out", out]);
      expect({ includes, status: result.status }).toEqual({ includes, status: 1 });
      expect(result.stdout).toContain(`덮어쓰지 않았습니다: ${out}: `);
      expect(result.stdout).toContain(includes);
      expect(readFileSync(out).equals(before)).toBe(true);
    }
    // 같은 회차의 정답 파일(앞서 합친 것)은 덮어쓴다.
    const out = temp("answers.json", answersDraft());
    expect(runScript("content:merge", [part, "--out", out]).status).toBe(0);
    expect((readJson(out) as Draft).verification).toBe("independent");
  });

  test("교시 묶음을 합치는 길은 정답 파일을 --out으로 덮어쓰지 않는다(이미 있던 보호가 그대로 막는다)", () => {
    const dir = makeW();
    const part = sampleDraft();
    delete part.note;
    part.questions = part.questions.filter((question: Draft) => question.page === 1);
    write(path.join(dir, "part-p01-01.json"), part);
    write(path.join(dir, "recheck-p01-01.json"), part);
    const out = temp("answers.json", answersDraft());
    const before = readFileSync(out);
    const result = runScript("content:merge", [path.join(dir, "part-p01-01.json"), "--out", out]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("덮어쓰지 않았습니다");
    expect(readFileSync(out).equals(before)).toBe(true);
  });
});
