// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { checkExamsDir, EXAMS_DIR, listJsonFiles } from "@/scripts/content-files";
import {
  type Draft,
  examDefinitionDraft,
  readJson,
  ROOT,
  runCheck,
  runNpmCheck,
  sampleDraft,
} from "./helpers";

// 회차 폴더의 교차 검사(C-2c 수용 기준 4). 운영체제의 임시 폴더에 지어낸 회차를 두고 하나씩 어긴다.
// content/exams/는 읽기만 하고(맨 아래의 한 시험) 고치지 않는다. content/raw/, .venv/, content/work/는 읽지 않는다.
//
// 지어낸 회차 `E`:
//   E/gongin/exam.json           실제 종목 정의의 사본(1차 1교시 80, 2차 1교시 80, 2차 2교시 40)
//   E/gongin/2026/1-1.json       표본 S(19문항, complete: false)
//   E/gongin/2026/2-1.json       S의 session만 2차 1교시로 바꾼 것
//   E/gongin/2026/answers.json   지어낸 정답 80·80·40개(형별 없음)
// 2차 2교시의 교시 파일은 없다(옮기는 중인 회차).

vi.setConfig({ testTimeout: 30_000 });

let root = "";
let count = 0;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "content-folder-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const DEFINITION = "gongin/exam.json";
const S11 = "gongin/2026/1-1.json";
const S21 = "gongin/2026/2-1.json";
const ANSWERS = "gongin/2026/answers.json";

function write(file: string, content: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
}

function fabricatedAnswers(): Draft {
  const answers = (n: number) => Array.from({ length: n }, (_, i) => [(i % 5) + 1]);
  return {
    kind: "answers",
    schemaVersion: 1,
    exam: sampleDraft().exam,
    source: { artlSeq: 1, download: "지어낸 정답.pdf", sha256: "0".repeat(64), pageCount: 2 },
    method: "image",
    verification: "none",
    note: "폴더 교차 검사 시험용으로 지어낸 정답이다.",
    sessions: [
      { stage: 1, period: 1, form: null, answers: answers(80) },
      { stage: 2, period: 1, form: null, answers: answers(80) },
      { stage: 2, period: 2, form: null, answers: answers(40) },
    ],
  };
}

/** 새 `E`를 만들어 그 경로를 돌려준다. */
function makeE(): string {
  count += 1;
  const dir = path.join(root, `E${count}`);
  write(path.join(dir, DEFINITION), examDefinitionDraft());
  write(path.join(dir, S11), sampleDraft());
  const second = sampleDraft();
  second.session = { stage: 2, period: 1, form: null };
  write(path.join(dir, S21), second);
  write(path.join(dir, ANSWERS), fabricatedAnswers());
  return dir;
}

function edit(dir: string, name: string, change: (draft: Draft) => void): void {
  const file = path.join(dir, name);
  const draft = readJson(file) as Draft;
  change(draft);
  write(file, draft);
}

function move(dir: string, from: string, to: string): void {
  mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  renameSync(path.join(dir, from), path.join(dir, to));
}

/** `E`를 검사한 오류 줄. 파일 경로는 `E/…`로 적힌다. */
function linesOf(dir: string): string[] {
  return checkExamsDir(dir, "E").problems.map((problem) => problem.line);
}

/** `E`를 하나만 어기고 검사한 오류 줄. */
function linesAfter(change: (dir: string) => void): string[] {
  const dir = makeE();
  change(dir);
  return linesOf(dir);
}

const NOTICE =
  "알림: E/gongin/2026: 옮기는 중인 회차입니다(교시 파일이 없는 교시 2차 2교시. complete가 false인 교시 파일 1-1.json, 2-1.json)";

describe("지어낸 회차 E", () => {
  test("그대로이면 오류가 없고, 파일 4개를 검사하며, 옮기는 중이라고 알린다", () => {
    const check = checkExamsDir(makeE(), "E");
    expect(check.problems).toEqual([]);
    expect(check.files).toEqual([
      "E/gongin/2026/1-1.json",
      "E/gongin/2026/2-1.json",
      "E/gongin/2026/answers.json",
      "E/gongin/exam.json",
    ]);
    expect(check.notices).toEqual([NOTICE]);
  });
});

describe("(가) 종목 정의", () => {
  test("교시 파일이나 정답 파일이 있는데 exam.json이 없다", () => {
    expect(linesAfter((dir) => rmSync(path.join(dir, DEFINITION)))).toEqual([
      "E/gongin/exam.json: (파일): 종목 정의가 없습니다. 이 종목 폴더에 교시 파일이나 정답 파일이 있으면(지금 3개) exam.json이 있어야 합니다",
    ]);
  });

  test("exam.json의 id가 폴더 이름과 다르다", () => {
    expect(linesAfter((dir) => edit(dir, DEFINITION, (d) => (d.id = "gongin2")))).toEqual([
      'E/gongin/exam.json: id: 종목 폴더 이름(gongin)과 같아야 합니다(지금 "gongin2")',
    ]);
  });

  test("종목 폴더에 exam.json만 있는 것은 오류가 아니다. 교시 파일도 정답 파일도 없는 폴더는 exam.json이 없어도 된다", () => {
    expect(linesAfter((dir) => rmSync(path.join(dir, "gongin", "2026"), { recursive: true }))).toEqual([]);
    const empty = path.join(root, "empty");
    mkdirSync(path.join(empty, "gongin", "2026"), { recursive: true });
    expect(checkExamsDir(empty, "E")).toEqual({ files: [], problems: [], notices: [] });
  });

  test("exam.json이 형식에 어긋나면 그 오류만 나오고 종목 정의와 견주는 검사는 건너뛴다(예외로 죽지 않는다)", () => {
    expect(linesAfter((dir) => edit(dir, DEFINITION, (d) => (d.sessions[0].minutes = 0)))).toEqual([
      "E/gongin/exam.json: sessions[0].minutes: 1 이상 정수여야 합니다(지금 0)",
    ]);
  });

  test("종목 정의가 엉뚱한 자리에 있다", () => {
    expect(linesAfter((dir) => write(path.join(dir, "gongin", "2026", "exam.json"), examDefinitionDraft()))).toEqual([
      "E/gongin/2026/exam.json: (자리): 종목 정의의 자리는 <종목>/exam.json입니다(지금 gongin/2026/exam.json)",
    ]);
  });
});

describe("(나) 교시 파일", () => {
  test.each([
    { to: "gongin/1-1.json", what: "연도 폴더가 없다" },
    { to: "gongin/2026/first.json", what: "이름이 <차수>-<교시>.json이 아니다" },
    { to: "gongin/26/1-1.json", what: "연도 폴더가 네 자리 수가 아니다" },
    { to: "gongin/2026/extra/1-1.json", what: "폴더가 한 겹 더 있다" },
    { to: "gongin/2026/01-1.json", what: "차수 앞에 0이 붙었다" },
  ])("자리가 꼴에 어긋난다: $to($what)", ({ to }) => {
    const lines = linesAfter((dir) => move(dir, S11, to));
    expect(lines).toEqual([
      `E/${to}: (자리): 교시 파일의 자리는 <종목>/<연도>/<차수>-<교시>.json입니다(지금 ${to})`,
    ]);
  });

  test("회차 폴더 바로 아래의 파일", () => {
    expect(linesAfter((dir) => move(dir, S11, "1-1.json"))).toEqual([
      "E/1-1.json: (자리): 회차 폴더 바로 아래에는 파일을 두지 않습니다. 종목 폴더(<종목>/) 아래에 둡니다(지금 1-1.json)",
    ]);
  });

  test("exam.id가 종목 폴더와 다르다", () => {
    expect(linesAfter((dir) => edit(dir, S11, (d) => (d.exam.id = "gongin2")))).toEqual([
      'E/gongin/2026/1-1.json: exam.id: 종목 폴더 이름(gongin)과 같아야 합니다(지금 "gongin2")',
      "E/gongin/2026/answers.json: exam: 같은 폴더의 교시 파일 1-1.json의 exam과 같아야 합니다(다른 키: id)",
    ]);
  });

  test("exam.year가 연도 폴더와 다르다", () => {
    expect(linesAfter((dir) => move(dir, S11, "gongin/2025/1-1.json"))).toEqual([
      "E/gongin/2025/1-1.json: exam.year: 연도 폴더 이름(2025)과 같아야 합니다(지금 2026)",
    ]);
  });

  test("session.stage·session.period가 파일 이름과 다르다", () => {
    expect(linesAfter((dir) => move(dir, S21, "gongin/2026/2-2.json"))).toEqual([
      "E/gongin/2026/2-2.json: session.period: 파일 이름(2-2.json)의 교시(2)와 같아야 합니다(지금 1)",
    ]);
    expect(linesAfter((dir) => move(dir, S21, "gongin/2026/1-2.json"))).toEqual([
      "E/gongin/2026/1-2.json: session.stage: 파일 이름(1-2.json)의 차수(1)와 같아야 합니다(지금 2)",
      "E/gongin/2026/1-2.json: session.period: 파일 이름(1-2.json)의 교시(2)와 같아야 합니다(지금 1)",
    ]);
  });

  test("exam.name·exam.publisher가 종목 정의와 다르다", () => {
    const lines = linesAfter((dir) =>
      edit(dir, S21, (d) => {
        d.exam.name = "공인 중개사";
        d.exam.publisher = "공단";
      }),
    );
    expect(lines).toEqual([
      'E/gongin/2026/2-1.json: exam.name: 종목 정의(exam.json)에 적힌 값("공인중개사")과 같아야 합니다(지금 "공인 중개사")',
      'E/gongin/2026/2-1.json: exam.publisher: 종목 정의(exam.json)에 적힌 값("한국산업인력공단")과 같아야 합니다(지금 "공단")',
      "E/gongin/2026/answers.json: exam: 같은 폴더의 교시 파일 2-1.json의 exam과 같아야 합니다(다른 키: name, publisher)",
    ]);
  });

  test("(stage, period)가 종목 정의의 sessions에 없다", () => {
    const lines = linesAfter((dir) => {
      const third = sampleDraft();
      third.session = { stage: 3, period: 1, form: null };
      write(path.join(dir, "gongin", "2026", "3-1.json"), third);
    });
    expect(lines).toEqual([
      "E/gongin/2026/3-1.json: session: 종목 정의(exam.json)의 sessions에 없는 교시입니다(3차 1교시)",
    ]);
  });

  test("마지막 과목의 to가 종목 정의의 questionCount와 다르다", () => {
    expect(linesAfter((dir) => edit(dir, S11, (d) => (d.subjects[1].to = 79)))).toEqual([
      "E/gongin/2026/1-1.json: subjects[1].to: 마지막 과목의 to는 종목 정의(exam.json)에 적힌 1차 1교시의 questionCount(80)와 같아야 합니다(지금 79)",
    ]);
    // 종목 정의 쪽을 바꿔도 같은 자리에서 걸린다(정답 수도 함께 어긋난다).
    expect(linesAfter((dir) => edit(dir, DEFINITION, (d) => (d.sessions[1].questionCount = 100)))).toEqual([
      "E/gongin/2026/2-1.json: subjects[1].to: 마지막 과목의 to는 종목 정의(exam.json)에 적힌 2차 1교시의 questionCount(100)와 같아야 합니다(지금 80)",
      "E/gongin/2026/answers.json: sessions[1].answers: 2차 1교시: 정답 수는 종목 정의(exam.json)의 questionCount와 같은 100개여야 합니다(지금 80개)",
    ]);
  });

  test("형식에 어긋난 교시 파일은 형식 오류만 나오고 교차 검사에서 빠진다", () => {
    const lines = linesAfter((dir) =>
      edit(dir, S11, (d) => {
        d.session.form = "C";
        d.exam.id = "gongin2";
      }),
    );
    expect(lines).toEqual([
      'E/gongin/2026/1-1.json: session.form: "A", "B", null 가운데 하나여야 합니다(지금 "C")',
    ]);
  });
});

describe("(다) 정답 파일", () => {
  test.each([
    { to: "gongin/answers.json", what: "연도 폴더가 없다" },
    { to: "gongin/2026/정답.json", what: "이름이 answers.json이 아니다" },
    { to: "gongin/2026/sub/answers.json", what: "폴더가 한 겹 더 있다" },
  ])("자리가 꼴에 어긋난다: $to($what)", ({ to }) => {
    expect(linesAfter((dir) => move(dir, ANSWERS, to))).toEqual([
      `E/${to}: (자리): 정답 파일의 자리는 <종목>/<연도>/answers.json입니다(지금 ${to})`,
    ]);
  });

  test("answers.json이라는 이름에 교시 파일이 들어 있다", () => {
    expect(linesAfter((dir) => write(path.join(dir, ANSWERS), sampleDraft()))).toEqual([
      "E/gongin/2026/answers.json: (자리): 교시 파일의 자리는 <종목>/<연도>/<차수>-<교시>.json입니다(지금 gongin/2026/answers.json)",
    ]);
  });

  test("exam이 같은 폴더 교시 파일들의 exam과 다르다(교시 파일마다 한 줄)", () => {
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => (d.exam.round = 36)))).toEqual([
      "E/gongin/2026/answers.json: exam: 같은 폴더의 교시 파일 1-1.json의 exam과 같아야 합니다(다른 키: round)",
      "E/gongin/2026/answers.json: exam: 같은 폴더의 교시 파일 2-1.json의 exam과 같아야 합니다(다른 키: round)",
    ]);
  });

  test("교시 파일이 없는 연도 폴더의 정답 파일도 exam.id·exam.year는 자리와, name·publisher는 종목 정의와 같아야 한다", () => {
    const lines = linesAfter((dir) => {
      rmSync(path.join(dir, S11));
      rmSync(path.join(dir, S21));
      edit(dir, ANSWERS, (d) => {
        d.exam.year = 2025;
        d.exam.publisher = "공단";
      });
    });
    expect(lines).toEqual([
      "E/gongin/2026/answers.json: exam.year: 연도 폴더 이름(2026)과 같아야 합니다(지금 2025)",
      'E/gongin/2026/answers.json: exam.publisher: 종목 정의(exam.json)에 적힌 값("한국산업인력공단")과 같아야 합니다(지금 "공단")',
    ]);
  });

  test("sessions에 종목 정의의 교시가 빠졌다", () => {
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => d.sessions.pop()))).toEqual([
      "E/gongin/2026/answers.json: sessions: 종목 정의(exam.json)의 교시 가운데 정답이 없는 것이 있습니다(2차 2교시)",
    ]);
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => d.sessions.splice(0, 2)))).toEqual([
      "E/gongin/2026/answers.json: sessions: 종목 정의(exam.json)의 교시 가운데 정답이 없는 것이 있습니다(1차 1교시, 2차 1교시)",
    ]);
  });

  test("sessions에 종목 정의에 없는 교시가 있다", () => {
    const lines = linesAfter((dir) =>
      edit(dir, ANSWERS, (d) => d.sessions.push({ stage: 3, period: 1, form: null, answers: [[1]] })),
    );
    expect(lines).toEqual([
      "E/gongin/2026/answers.json: sessions[3]: 종목 정의(exam.json)의 sessions에 없는 교시입니다(3차 1교시)",
    ]);
  });

  test("교시의 정답 수가 questionCount와 다르다(모자라도, 넘쳐도)", () => {
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => d.sessions[0].answers.pop()))).toEqual([
      "E/gongin/2026/answers.json: sessions[0].answers: 1차 1교시: 정답 수는 종목 정의(exam.json)의 questionCount와 같은 80개여야 합니다(지금 79개)",
    ]);
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => d.sessions[2].answers.push([1])))).toEqual([
      "E/gongin/2026/answers.json: sessions[2].answers: 2차 2교시: 정답 수는 종목 정의(exam.json)의 questionCount와 같은 40개여야 합니다(지금 41개)",
    ]);
  });

  test("같은 폴더에 그 교시의 파일이 있으면 form이 같아야 한다. 파일이 없는 교시의 form은 견주지 않는다", () => {
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => (d.sessions[0].form = "A")))).toEqual([
      'E/gongin/2026/answers.json: sessions[0].form: 1차 1교시: 같은 폴더의 교시 파일 1-1.json의 session.form(null)과 같아야 합니다(지금 "A")',
    ]);
    expect(linesAfter((dir) => edit(dir, S21, (d) => (d.session.form = "B")))).toEqual([
      'E/gongin/2026/answers.json: sessions[1].form: 2차 1교시: 같은 폴더의 교시 파일 2-1.json의 session.form("B")과 같아야 합니다(지금 null)',
    ]);
    expect(linesAfter((dir) => edit(dir, ANSWERS, (d) => (d.sessions[2].form = "A")))).toEqual([]);
  });

  test("형식에 어긋난 정답 파일은 형식 오류만 나온다", () => {
    const lines = linesAfter((dir) =>
      edit(dir, ANSWERS, (d) => {
        d.sessions[0].answers[21] = [4, 2];
        d.sessions.pop();
      }),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith("E/gongin/2026/answers.json: sessions[0].answers[21]: 22번: ")).toBe(true);
  });
});

describe("(라) 옮기는 중인 회차는 오류가 아니다", () => {
  test("정답 파일이 없는 연도 폴더", () => {
    const dir = makeE();
    rmSync(path.join(dir, ANSWERS));
    const check = checkExamsDir(dir, "E");
    expect(check.problems).toEqual([]);
    expect(check.notices).toEqual([`${NOTICE.slice(0, -1)}. 정답 파일(answers.json) 없음)`]);
  });

  test("교시 파일이 하나뿐인 연도 폴더, 정답 파일만 있는 연도 폴더", () => {
    const one = makeE();
    rmSync(path.join(one, S21));
    rmSync(path.join(one, ANSWERS));
    const check = checkExamsDir(one, "E");
    expect(check.problems).toEqual([]);
    expect(check.notices).toEqual([
      "알림: E/gongin/2026: 옮기는 중인 회차입니다(교시 파일이 없는 교시 2차 1교시, 2차 2교시. complete가 false인 교시 파일 1-1.json. 정답 파일(answers.json) 없음)",
    ]);
    const onlyAnswers = makeE();
    rmSync(path.join(onlyAnswers, S11));
    rmSync(path.join(onlyAnswers, S21));
    expect(linesOf(onlyAnswers)).toEqual([]);
  });

  test("교시가 다 차고 정답 파일까지 있으면 알림이 없다", () => {
    const dir = makeE();
    // 지어낸 것이라 문항은 19개뿐이다. complete를 true로 적으면 형식 검사에 걸리므로 과목 범위를 문항에 맞춘 종목을 따로 짓는다.
    rmSync(path.join(dir, "gongin"), { recursive: true });
    const definition = examDefinitionDraft();
    definition.id = "tiny";
    definition.sessions = [{ stage: 1, period: 1, minutes: 10, questionCount: 9 }];
    write(path.join(dir, "tiny", "exam.json"), definition);
    const session = sampleDraft();
    session.exam.id = "tiny";
    session.questions = session.questions.filter((question: Draft) => question.number <= 9);
    session.subjects = [{ name: "부동산학개론", from: 1, to: 9 }];
    session.complete = true;
    write(path.join(dir, "tiny", "2026", "1-1.json"), session);
    const answers = fabricatedAnswers();
    answers.exam.id = "tiny";
    answers.sessions = [{ stage: 1, period: 1, form: null, answers: answers.sessions[0].answers.slice(0, 9) }];
    write(path.join(dir, "tiny", "2026", "answers.json"), answers);
    expect(checkExamsDir(dir, "E")).toEqual({
      files: ["E/tiny/2026/1-1.json", "E/tiny/2026/answers.json", "E/tiny/exam.json"],
      problems: [],
      notices: [],
    });
  });
});

describe("여러 종목과 그 밖의 파일", () => {
  test("종목 폴더마다 따로 본다", () => {
    const dir = makeE();
    write(path.join(dir, "other", "2026", "1-1.json"), sampleDraft());
    expect(linesOf(dir)).toEqual([
      "E/other/exam.json: (파일): 종목 정의가 없습니다. 이 종목 폴더에 교시 파일이나 정답 파일이 있으면(지금 1개) exam.json이 있어야 합니다",
      'E/other/2026/1-1.json: exam.id: 종목 폴더 이름(other)과 같아야 합니다(지금 "gongin")',
    ]);
  });

  test("kind가 없는 파일, JSON이 아닌 파일은 파일마다 한 줄이고 교차 검사는 나머지 파일로 계속한다", () => {
    const dir = makeE();
    write(path.join(dir, "gongin", "2026", "memo.json"), { memo: "가" });
    write(path.join(dir, "gongin", "2026", "broken.json"), "{");
    const lines = linesOf(dir);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("E/gongin/2026/broken.json: (파일): JSON으로 읽을 수 없습니다(");
    expect(lines[1]).toBe(
      'E/gongin/2026/memo.json: kind: 필요한 키가 없습니다("session", "answers", "exam" 가운데 하나를 적습니다)',
    );
  });

  test(".json이 아닌 파일은 보지 않는다", () => {
    const dir = makeE();
    write(path.join(dir, "gongin", "2026", "README.md"), "메모");
    expect(checkExamsDir(dir, "E").files).toHaveLength(4);
  });
});

describe("명령: npm run content:check를 인자 없이 돌릴 때와 --dir <폴더>", () => {
  const STACK_LINE = /^ {4}at /m;

  test("--dir <지어낸 회차>: 오류 0건, 알림 한 줄, 종료 코드 0", () => {
    const dir = makeE();
    const result = runCheck(["--dir", dir]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.trimEnd().split("\n")).toEqual([
      NOTICE.replace("E/", `${dir}/`),
      `검사한 파일 4개 (${dir}/ 아래의 .json), 오류 0건`,
    ]);
  });

  test("--dir=<폴더> 꼴과 npm을 거치는 길: 어긴 것마다 <파일 경로>: <path>: <메시지> 줄, 종료 코드 1", () => {
    const dir = makeE();
    rmSync(path.join(dir, DEFINITION));
    edit(dir, ANSWERS, (d) => d.sessions[0].answers.pop());
    edit(dir, S11, (d) => (d.session.form = "C"));
    const result = runNpmCheck([`--dir=${dir}/`]);
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(STACK_LINE);
    const lines = result.stdout.trimEnd().split("\n").filter((line) => line.startsWith(dir));
    expect(lines).toEqual([
      `${dir}/gongin/2026/1-1.json: session.form: "A", "B", null 가운데 하나여야 합니다(지금 "C")`,
      `${dir}/gongin/exam.json: (파일): 종목 정의가 없습니다. 이 종목 폴더에 교시 파일이나 정답 파일이 있으면(지금 3개) exam.json이 있어야 합니다`,
    ]);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe(
      `검사한 파일 3개 (${dir}/ 아래의 .json), 어긋난 파일 2개, 오류 2건`,
    );
  });

  test("파일을 인자로 주면 폴더 교차 검사를 하지 않는다", () => {
    const dir = makeE();
    rmSync(path.join(dir, DEFINITION));
    edit(dir, ANSWERS, (d) => d.sessions.pop());
    // 폴더로 보면 어긋난 회차다.
    expect(runCheck(["--dir", dir]).status).toBe(1);
    // 파일로 주면 파일마다의 형식만 본다.
    const files = [S11, S21, ANSWERS].map((name) => path.join(dir, name));
    const result = runCheck(files);
    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd().split("\n")).toEqual(["검사한 파일 3개, 오류 0건"]);
  });

  test("--dir의 폴더가 없거나, 값이 없거나, 파일과 같이 주면 종료 코드 1이고 까닭을 말한다", () => {
    const dir = makeE();
    const missing = runCheck(["--dir", path.join(dir, "없는-폴더")]);
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain("(폴더): 폴더가 없습니다");
    expect(missing.stdout).not.toContain("오류 0건");
    const noValue = runCheck(["--dir"]);
    expect(noValue.status).toBe(1);
    expect(noValue.stdout).toContain("--dir 뒤에 회차 폴더를 적습니다");
    const both = runCheck(["--dir", dir, path.join(dir, S11)]);
    expect(both.status).toBe(1);
    expect(both.stdout).toContain("--dir과 파일을 같이 주지 않습니다");
    for (const result of [missing, noValue, both]) expect(result.output).not.toMatch(STACK_LINE);
  });

  test("인자 없이: content/exams/를 폴더 검사한다(오류 줄과 마지막 줄이 checkExamsDir()와 같다)", () => {
    const expected = checkExamsDir();
    const result = runCheck([]);
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines.slice(0, -1)).toEqual([...expected.problems.map((problem) => problem.line), ...expected.notices]);
    expect(expected.files).toHaveLength(listJsonFiles(EXAMS_DIR).length);
    expect(lines.at(-1)).toContain(`검사한 파일 ${expected.files.length}개 (content/exams/ 아래의 .json)`);
    expect(result.status).toBe(expected.problems.length === 0 ? 0 : 1);
    expect(result.output).not.toMatch(STACK_LINE);
  });

  test("시험이 content/exams/를 고치지 않았다(임시 폴더만 썼다)", () => {
    // 지어낸 회차의 파일 이름이 실제 자리에 새로 생기지 않았는지 본다.
    for (const name of readdirSync(root)) expect(existsSync(path.join(EXAMS_DIR, name))).toBe(false);
    expect(root.startsWith(os.tmpdir())).toBe(true);
  });
});

describe("문서(docs/content-format.md \"폴더 교차 검사\")에 적힌 예", () => {
  const doc = readFileSync(path.join(ROOT, "docs", "content-format.md"), "utf8");
  const start = doc.indexOf("\n## 폴더 교차 검사\n");
  const section = doc.slice(start, doc.indexOf("\n## ", start + 1));
  /** 절에서 `content/exams/…: …`로 시작하는 코드 글. */
  const examples = Array.from(section.matchAll(/`((?:알림: )?content\/exams\/[^`]*: [^`]+)`/g), (m) => m[1]);

  test("오류 줄의 예 6개와 알림 줄의 예 1개는 실제로 그렇게 어겼을 때 나오는 줄과 글자까지 같다", () => {
    const produced: string[] = [];
    const run = (change: (dir: string) => void) => {
      const dir = makeE();
      change(dir);
      const check = checkExamsDir(dir, "content/exams");
      produced.push(...check.problems.map((problem) => problem.line), ...check.notices);
    };
    run((dir) => rmSync(path.join(dir, DEFINITION)));
    run((dir) => move(dir, S21, "gongin/2026/2-2.json"));
    run((dir) => edit(dir, S11, (d) => (d.subjects[1].to = 79)));
    run((dir) => edit(dir, ANSWERS, (d) => d.sessions[0].answers.pop()));
    run((dir) => edit(dir, ANSWERS, (d) => (d.sessions[0].form = "A")));
    run((dir) => edit(dir, ANSWERS, (d) => (d.exam.round = 36)));
    // 알림의 예: 1차 1교시와 2차 2교시가 다 찬 교시 파일로 있고 2차 1교시와 정답 파일이 없는 회차.
    run((dir) => {
      rmSync(path.join(dir, ANSWERS));
      rmSync(path.join(dir, S21));
      edit(dir, DEFINITION, (d) => {
        d.sessions[0].questionCount = 9;
        d.sessions[2].questionCount = 9;
      });
      for (const [name, period] of [
        [S11, 1],
        ["gongin/2026/2-2.json", 2],
      ] as const) {
        const session = sampleDraft();
        session.session = { stage: period === 1 ? 1 : 2, period, form: null };
        session.questions = session.questions.filter((question: Draft) => question.number <= 9);
        session.subjects = [{ name: "부동산학개론", from: 1, to: 9 }];
        session.complete = true;
        write(path.join(dir, name), session);
      }
    });
    expect(examples.filter((line) => !line.startsWith("알림: "))).toHaveLength(6);
    expect(examples.filter((line) => line.startsWith("알림: "))).toHaveLength(1);
    for (const example of examples) expect(produced, example).toContain(example);
  });
});
