// @vitest-environment node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ExamsFolderError,
  findExam,
  findRound,
  listExams,
  loadCatalog,
  type PublicRound,
} from "@/lib/exams";
import { checkExamsDir } from "@/scripts/content-files";
import {
  editJson,
  EXAM_ID,
  makeOneRound,
  makeTempRoot,
  makeTwoRounds,
  REAL_EXAMS_DIR,
  remove,
  removeDir,
  truncateHalf,
  UNPUBLISHED_SHAPES,
  setExamsDir,
} from "./helpers";

// 읽기 계층(lib/exams): 공개 회차의 조건, 무료 회차, 깨진 자료(W-1 수용 기준 1~4·12).
// 두 회차 폴더 `T`(실제 2026년 + 지어낸 2025년)를 임시 폴더에 만들고 하나씩 어긴다.

let root = "";
let count = 0;
let logged: string[] = [];

beforeAll(() => {
  root = makeTempRoot("exams-catalog");
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  logged = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    logged.push(args.join(" "));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

/** 새 `T`를 만들고 읽기 계층이 그것을 읽게 한다. */
function freshTwoRounds(change?: (dir: string) => void): string {
  count += 1;
  const dir = makeTwoRounds(path.join(root, `t${count}`));
  change?.(dir);
  setExamsDir(dir);
  return dir;
}

function titles(rounds: readonly PublicRound[]): string[] {
  return rounds.map((round) => `${round.year}년 제${round.round}회`);
}

function onlyExam() {
  const exams = listExams();
  expect(exams).toHaveLength(1);
  return exams[0];
}

/** 읽기 계층이 던지는 오류를 받아 온다. 던지지 않으면 실패다. */
function folderError(): ExamsFolderError {
  try {
    loadCatalog();
  } catch (error) {
    if (error instanceof ExamsFolderError) return error;
    throw error;
  }
  throw new Error("읽기 계층이 오류를 던지지 않았다");
}

describe("실제 content/exams/", () => {
  // 다른 회차를 옮기는 동안에도 통과해야 한다: 옮기는 중인 회차(unpublished와 알림 줄)와 뒤따르는 공개 회차가 있어도 된다.
  test("공인중개사: 맨 앞 공개 회차는 2026년 제37회(무료, 교시 3개, 200문항)이고 그 뒤는 모두 무료가 아닌 200문항이다", () => {
    setExamsDir(null);
    const catalog = loadCatalog();
    const exam = catalog.exams.find(({ id }) => id === "gongin");
    if (exam === undefined) throw new Error("공인중개사가 목록에 없다");
    expect(exam.name).toBe("공인중개사");
    expect(exam).not.toHaveProperty("onlyStage");
    expect(exam.publisher).toBe("한국산업인력공단");
    expect(exam.passing).toEqual({ subjectFullScore: 100, subjectMin: 40, averageMin: 60 });

    const [round, ...older] = exam.rounds;
    expect(round).toMatchObject({
      examId: "gongin",
      examName: "공인중개사",
      publisher: "한국산업인력공단",
      year: 2026,
      round: 37,
      free: true,
      questionCount: 200,
    });
    expect(
      round.sessions.map(({ stage, period, minutes, questionCount }) => [stage, period, minutes, questionCount]),
    ).toEqual([
      [1, 1, 100, 80],
      [2, 1, 100, 80],
      [2, 2, 50, 40],
    ]);
    expect(round.sessions.map((session) => session.subjects)).toEqual([
      [
        { name: "부동산학개론", from: 1, to: 40 },
        { name: "민법 및 민사특별법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
      ],
      [
        { name: "공인중개사의 업무 및 부동산 거래신고에 관한 법령 및 중개실무", from: 1, to: 40 },
        { name: "부동산공법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
      ],
      [{ name: "부동산공시에 관한 법령 및 부동산 관련 세법", from: 1, to: 40 }],
    ]);
    expect(findRound("gongin", "2026")).toBe(round);

    expect(older.map(({ year, free, questionCount }) => ({ year, free, questionCount }))).toEqual(
      older.map(({ year }) => ({ year, free: false, questionCount: 200 })),
    );
    // 2026년은 옮기는 중인 회차가 아니다. 알림 줄이 있다면 옮기는 중인 회차의 것뿐이다.
    expect(catalog.unpublished.filter(({ examId }) => examId === "gongin").map(({ year }) => year)).not.toContain(2026);
    expect(logged.filter((line) => !line.includes("화면에 내지 않는 회차입니다("))).toEqual([]);
  });

  test("주택관리사보: 맨 앞 공개 회차는 2026년 제29회(무료, 1차의 교시 2개, 120문항)이고 그 뒤는 모두 무료가 아닌 120문항이다", () => {
    setExamsDir(null);
    const catalog = loadCatalog();
    const exam = catalog.exams.find(({ id }) => id === "jutaek");
    if (exam === undefined) throw new Error("주택관리사보가 목록에 없다");
    expect(exam.name).toBe("주택관리사보");
    expect(exam.onlyStage).toBe(1);
    expect(exam.publisher).toBe("한국산업인력공단");

    const [round, ...older] = exam.rounds;
    expect(round).toMatchObject({
      examId: "jutaek",
      examName: "주택관리사보",
      publisher: "한국산업인력공단",
      onlyStage: 1,
      year: 2026,
      round: 29,
      free: true,
      questionCount: 120,
    });
    expect(
      round.sessions.map(({ stage, period, minutes, questionCount }) => [stage, period, minutes, questionCount]),
    ).toEqual([
      [1, 1, 100, 80],
      [1, 2, 50, 40],
    ]);
    expect(round.sessions.map((session) => session.subjects)).toEqual([
      [
        { name: "회계원리", from: 1, to: 40 },
        { name: "공동주택시설개론", from: 41, to: 80 },
      ],
      [{ name: "민법", from: 1, to: 40 }],
    ]);
    expect(findRound("jutaek", "2026")).toBe(round);

    expect(older.map(({ year, free, questionCount }) => ({ year, free, questionCount }))).toEqual(
      older.map(({ year }) => ({ year, free: false, questionCount: 120 })),
    );
    expect(catalog.unpublished.filter(({ examId }) => examId === "jutaek").map(({ year }) => year)).not.toContain(2026);
  });

  test("환경 변수가 빈 문자열이면 없는 것으로 보고 저장소의 회차 폴더를 읽는다", () => {
    setExamsDir(null);
    const real = loadCatalog();
    setExamsDir("");
    expect(loadCatalog()).toBe(real);
  });

  test("목록에는 문항의 글과 정답이 실려 있지 않다(머리 값만 낸다)", () => {
    setExamsDir(null);
    const text = JSON.stringify(loadCatalog());
    const session = JSON.parse(readFileSync(path.join(REAL_EXAMS_DIR, EXAM_ID, "2026", "1-1.json"), "utf8"));
    expect(session.questions[0].stem.length).toBeGreaterThan(5);
    expect(text).not.toContain(session.questions[0].stem);
    expect(text).not.toContain(session.questions[0].choices[0]);
    expect(text).not.toMatch(/"(stem|choices|blocks|answers|questions)"/);
    // 회차 하나의 머리 값은 1,000자쯤이다(교시 파일 셋은 합쳐 30만 자쯤이다).
    const rounds = loadCatalog().exams.flatMap((exam) => exam.rounds).length;
    expect(text.length).toBeLessThan(2000 * rounds);
  });
});

describe("공개 회차의 조건(수용 기준 2)", () => {
  test("(가) T 그대로: 2026년 제37회와 2025년 제36회가 연도가 큰 것부터 나온다", () => {
    freshTwoRounds();
    const exam = onlyExam();
    expect(titles(exam.rounds)).toEqual(["2026년 제37회", "2025년 제36회"]);
    expect(findRound(EXAM_ID, "2026")?.round).toBe(37);
    expect(findRound(EXAM_ID, "2025")?.round).toBe(36);
    expect(findRound(EXAM_ID, "2025")?.questionCount).toBe(200);
    expect(loadCatalog().unpublished).toEqual([]);
    expect(logged).toEqual([]);
  });

  test.each(UNPUBLISHED_SHAPES)(
    "($name) $what: 2025년은 목록에도 주소에도 없고 2026년은 그대로다. 오류는 아니다",
    ({ apply, reason }) => {
      const dir = freshTwoRounds(apply);
      // 검사 명령도 이 폴더를 오류로 보지 않는다(옮기는 중인 회차는 알림이다).
      expect(checkExamsDir(dir, dir).problems).toEqual([]);

      const exam = onlyExam();
      expect(titles(exam.rounds)).toEqual(["2026년 제37회"]);
      expect(findRound(EXAM_ID, "2025")).toBeNull();
      expect(findRound(EXAM_ID, "2026")).not.toBeNull();

      // 조용히 빼지 않는다: 까닭이 목록과 알림 줄에 남는다.
      const { unpublished } = loadCatalog();
      expect(unpublished).toHaveLength(1);
      expect(unpublished[0]).toMatchObject({ examId: EXAM_ID, year: 2025 });
      expect(unpublished[0].reasons.join(". ")).toMatch(reason);
      expect(logged).toHaveLength(1);
      expect(logged[0]).toMatch(reason);
      expect(logged[0].startsWith(`알림: ${path.join(dir, EXAM_ID, "2025")}: 화면에 내지 않는 회차입니다(`)).toBe(true);
    },
  );

  test("공개 회차가 하나도 없는 종목은 목록에 나오지 않는다", () => {
    freshTwoRounds((dir) => {
      remove(dir, `${EXAM_ID}/2026`);
      remove(dir, `${EXAM_ID}/2025/answers.json`);
    });
    expect(listExams()).toEqual([]);
    expect(findExam(EXAM_ID)).toBeNull();
    expect(findRound(EXAM_ID, "2025")).toBeNull();
    expect(loadCatalog().unpublished.map((round) => round.year)).toEqual([2025]);
  });

  test("종목 정의만 있고 회차가 없는 종목 폴더도 목록에 나오지 않는다", () => {
    freshTwoRounds((dir) => {
      remove(dir, `${EXAM_ID}/2026`);
      remove(dir, `${EXAM_ID}/2025`);
    });
    expect(loadCatalog()).toEqual({ exams: [], unpublished: [] });
  });

  test("목록에 없는 종목·연도는 찾지 못한다(주소의 마디를 글자 그대로 견준다)", () => {
    freshTwoRounds();
    expect(findExam("nope")).toBeNull();
    expect(findExam("GONGIN")).toBeNull();
    expect(findRound("nope", "2026")).toBeNull();
    expect(findRound(EXAM_ID, "1999")).toBeNull();
    expect(findRound(EXAM_ID, "abc")).toBeNull();
    expect(findRound(EXAM_ID, "02026")).toBeNull();
    expect(findRound(EXAM_ID, "2026.0")).toBeNull();
  });
});

describe("무료 회차(수용 기준 4)", () => {
  const access = () => onlyExam().rounds.map((round) => [round.year, round.free]);

  test("공개 회차 가운데 연도가 가장 큰 하나만 무료이고 나머지는 잠긴 회차다", () => {
    freshTwoRounds();
    expect(access()).toEqual([
      [2026, true],
      [2025, false],
    ]);
  });

  test("(나)의 폴더(2025년 정답 파일 없음)에서는 2026년이 그대로 무료다", () => {
    freshTwoRounds(UNPUBLISHED_SHAPES[0].apply);
    expect(access()).toEqual([[2026, true]]);
  });

  test("2026/을 지운 폴더에서는 2025년이 무료다", () => {
    freshTwoRounds((dir) => remove(dir, `${EXAM_ID}/2026`));
    expect(access()).toEqual([[2025, true]]);
  });

  test("공개되지 않은 더 최근 회차는 무료 회차를 차지하지 않는다", () => {
    // 2026년을 옮기는 중으로 만들면 공개 회차는 2025년뿐이고 그것이 무료다.
    freshTwoRounds((dir) =>
      editJson(dir, `${EXAM_ID}/2026/answers.json`, (draft) => {
        draft.verification = "none";
      }),
    );
    expect(access()).toEqual([[2025, true]]);
  });
});

describe("깨진 자료는 조용히 넘기지 않는다(수용 기준 3)", () => {
  test("2025/1-1.json의 exam.round를 35로 바꾸면 던지고, 메시지에 검사 명령의 오류 줄이 그대로 있다", () => {
    const dir = freshTwoRounds((made) =>
      editJson(made, `${EXAM_ID}/2025/1-1.json`, (draft) => {
        draft.exam.round = 35;
      }),
    );
    const error = folderError();
    const answers = path.join(dir, EXAM_ID, "2025", "answers.json");
    expect(error.lines).toEqual([
      `${answers}: exam: 같은 폴더의 교시 파일 1-1.json의 exam과 같아야 합니다(다른 키: round)`,
    ]);
    expect(error.message).toContain(error.lines[0]);
    expect(error.lines).toEqual(checkExamsDir(dir, dir).problems.map((problem) => problem.line));
    // 깨진 폴더에서는 어느 길로 불러도 던진다(일부만 내지 않는다).
    expect(() => listExams()).toThrow(ExamsFolderError);
    expect(() => findExam(EXAM_ID)).toThrow(ExamsFolderError);
    expect(() => findRound(EXAM_ID, "2026")).toThrow(ExamsFolderError);
  });

  test("2026/2-2.json의 뒤 절반을 잘라 JSON이 아니게 하면 던지고, 메시지에 그 파일의 경로가 있다", () => {
    const dir = freshTwoRounds((made) => truncateHalf(made, `${EXAM_ID}/2026/2-2.json`));
    const error = folderError();
    const broken = path.join(dir, EXAM_ID, "2026", "2-2.json");
    expect(error.lines).toHaveLength(1);
    expect(error.lines[0].startsWith(`${broken}: (파일): JSON으로 읽을 수 없습니다(`)).toBe(true);
    expect(error.message).toContain(broken);
    expect(error.lines).toEqual(checkExamsDir(dir, dir).problems.map((problem) => problem.line));
  });

  test("형식에 어긋난 파일이 하나라도 있으면 던진다(공개 회차가 아닌 회차의 파일이어도)", () => {
    freshTwoRounds((made) => {
      remove(made, `${EXAM_ID}/2025/answers.json`);
      editJson(made, `${EXAM_ID}/2025/2-2.json`, (draft) => {
        draft.questions[0].choices.pop();
      });
    });
    const error = folderError();
    expect(error.lines).toHaveLength(1);
    expect(error.lines[0]).toContain("2025/2-2.json: questions[0].choices: ");
  });

  test("환경 변수로 준 폴더가 없으면 던진다(검사 명령도 그 폴더를 오류로 본다)", () => {
    const missing = path.join(root, "no-such-folder");
    setExamsDir(missing);
    const error = folderError();
    expect(error.lines).toEqual([`${missing}: (폴더): 폴더가 없습니다`]);
  });

  test("빈 폴더는 오류가 아니고 종목이 없다", () => {
    const empty = path.join(root, "empty");
    mkdirSync(empty);
    setExamsDir(empty);
    expect(loadCatalog()).toEqual({ exams: [], unpublished: [] });
  });

  test("오류 줄의 경로는 환경 변수에 적은 꼴 그대로다(끝의 빗금만 뗀다)", () => {
    const dir = freshTwoRounds((made) => truncateHalf(made, `${EXAM_ID}/2025/1-1.json`));
    setExamsDir(`${dir}/`);
    expect(folderError().lines[0].startsWith(`${dir}/${EXAM_ID}/2025/1-1.json: (파일): `)).toBe(true);
  });
});

describe("읽은 값을 다시 쓰기", () => {
  test("폴더가 그대로면 다시 읽지 않고, 파일이 바뀌면 다시 읽는다", () => {
    const dir = freshTwoRounds();
    const first = loadCatalog();
    expect(loadCatalog()).toBe(first);
    expect(titles(first.exams[0].rounds)).toEqual(["2026년 제37회", "2025년 제36회"]);

    remove(dir, `${EXAM_ID}/2025/answers.json`);
    const second = loadCatalog();
    expect(second).not.toBe(first);
    expect(titles(second.exams[0].rounds)).toEqual(["2026년 제37회"]);

    // 깨진 뒤에는 앞에서 읽은 값을 내지 않고 던진다.
    writeFileSync(path.join(dir, EXAM_ID, "2026", "1-1.json"), "{");
    expect(() => loadCatalog()).toThrow(ExamsFolderError);
  });

  test("읽을 폴더를 바꾸면 그 폴더의 값이 나온다(앞 폴더의 값이 남지 않는다)", () => {
    const one = makeOneRound(path.join(root, "one"));
    const two = freshTwoRounds();
    expect(titles(onlyExam().rounds)).toEqual(["2026년 제37회", "2025년 제36회"]);
    setExamsDir(one);
    expect(titles(onlyExam().rounds)).toEqual(["2026년 제37회"]);
    setExamsDir(two);
    expect(titles(onlyExam().rounds)).toEqual(["2026년 제37회", "2025년 제36회"]);
  });
});
