// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { validateSessionFile } from "@/lib/content";
import * as exams from "@/lib/exams";
import {
  editJson,
  EXAM_ID,
  LOCKED_MARK,
  makeLockedRound,
  makeTempRoot,
  removeDir,
  setExamsDir,
  UNPUBLISHED_SHAPES,
} from "./helpers";

// 문항을 내는 함수(W-2a 수용 기준 8·9)와 정답을 내는 함수(W-3a 수용 기준 1·2): 무료 회차의 것만 낸다. 문항에 정답을 섞지 않는다.
// 잠긴 회차는 글마다 표식을 붙인 지어낸 2025년(`L`)이다. 두 회차의 글이 달라야 새는 것을 가릴 수 있다.

const { findFreeAnswers, findFreeQuestion, findFreeSession } = exams;

let root = "";
let locked = "";

beforeAll(() => {
  root = makeTempRoot("free-session");
  locked = makeLockedRound(path.join(root, "locked"));
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

/** 값 안에 있는 모든 키. */
function allKeys(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => allKeys(item, found));
  else if (typeof value === "object" && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      found.add(key);
      allKeys(item, found);
    }
  }
  return found;
}

describe("무료 회차", () => {
  test.each([
    ["1-1", 1, 1, 80],
    ["2-1", 2, 1, 80],
    ["2-2", 2, 2, 40],
  ])("2026/%s의 문항이 번호 순으로 모두 나온다", (segment, stage, period, count) => {
    setExamsDir(locked);
    const found = findFreeSession(EXAM_ID, "2026", segment);
    expect(found?.round).toMatchObject({ year: 2026, free: true });
    expect(found?.session).toMatchObject({ stage, period, questionCount: count });
    expect(found?.questions.map((question) => question.number)).toEqual(
      Array.from({ length: count }, (_, i) => i + 1),
    );
    expect(JSON.stringify(found)).not.toContain(LOCKED_MARK);
  });

  test("돌려주는 값에 정답이 없다(키가 정한 것뿐이다)", () => {
    setExamsDir(locked);
    const keys = allKeys(["1-1", "2-1", "2-2"].map((segment) => findFreeSession(EXAM_ID, "2026", segment)));
    const known = [
      ...["round", "session", "questions"],
      ...["examId", "examName", "publisher", "year", "free", "questionCount", "sessions"],
      // 종목 정의의 출처 값(S-6). `2`는 `stageNotes`의 차수다.
      ...["attribution", "author", "archive", "stageNotes", "2"],
      ...["stage", "period", "minutes", "subjects", "name", "from", "to"],
      ...["number", "page", "verification", "stem", "blocks", "choices", "choiceHeaders"],
      ...["type", "items", "level", "text", "headerRows", "headerCols", "rows", "colSpan", "rowSpan"],
    ];
    expect(Array.from(keys).filter((key) => !known.includes(key))).toEqual([]);
    expect(Array.from(keys).filter((key) => /answer|정답/i.test(key))).toEqual([]);
  });
});

test("문항 하나: 번호로 찾고 과목의 이름을 함께 준다. 0을 붙인 번호와 없는 번호는 null이다", () => {
  setExamsDir(locked);
  const session = findFreeSession(EXAM_ID, "2026", "1-1");
  const [first, second] = session?.session.subjects ?? [];
  for (const [number, subject] of [[1, first], [40, first], [41, second], [80, second]] as const) {
    const found = findFreeQuestion(EXAM_ID, "2026", "1-1", String(number));
    expect(found).toEqual({
      round: session?.round,
      session: session?.session,
      subjectName: subject.name,
      question: session?.questions[number - 1],
    });
  }
  for (const number of ["0", "01", "81", "abc", "", "1.0"]) {
    expect(findFreeQuestion(EXAM_ID, "2026", "1-1", number)).toBeNull();
  }
});

describe("정답", () => {
  test.each([
    ["1-1", 0, 80],
    ["2-1", 1, 80],
    ["2-2", 2, 40],
  ])("2026/%s의 정답이 정답 파일의 그 교시와 같다", (segment, index, count) => {
    setExamsDir(locked);
    const file = JSON.parse(readFileSync(path.join(locked, EXAM_ID, "2026", "answers.json"), "utf8"));
    const answers = findFreeAnswers(EXAM_ID, "2026", segment);
    expect(answers).toHaveLength(count);
    expect(answers).toEqual(file.sessions[index].answers);
  });

  test.each(["1-1", "2-1", "2-2"])("잠긴 회차 2025/%s의 정답은 주지 않는다", (segment) => {
    setExamsDir(locked);
    expect(exams.findRound(EXAM_ID, "2025")?.free).toBe(false);
    expect(findFreeAnswers(EXAM_ID, "2025", segment)).toBeNull();
  });
});

describe("잠긴 회차", () => {
  test.each(["1-1", "2-1", "2-2"])("2025/%s는 회차 쪽이 있어도 문항을 주지 않는다", (segment) => {
    setExamsDir(locked);
    const round = exams.findRound(EXAM_ID, "2025");
    expect(round?.free).toBe(false);
    expect(round?.sessions.map(exams.sessionSegment)).toContain(segment);
    expect(findFreeSession(EXAM_ID, "2025", segment)).toBeNull();
    expect(findFreeQuestion(EXAM_ID, "2025", segment, "1")).toBeNull();
    expect(exams.freeQuestionParams().filter(({ year }) => year !== "2026")).toEqual([]);
  });

  test("이 폴더의 잠긴 회차에는 표식이 붙은 각주가 있다(C-2g)", () => {
    const file = JSON.parse(readFileSync(path.join(locked, EXAM_ID, "2025", "1-1.json"), "utf8"));
    const [table, note] = file.questions[0].blocks;
    expect([table.type, note.type]).toEqual(["table", "footnote"]);
    expect(note.text.endsWith(` ${LOCKED_MARK}`)).toBe(true);
    expect(validateSessionFile(file)).toMatchObject({ ok: true });
  });

  test("목록과 회차 값에도 잠긴 회차의 글이 없다", () => {
    setExamsDir(locked);
    const values = [exams.loadCatalog(), exams.listExams(), exams.findExam(EXAM_ID), exams.findRound(EXAM_ID, "2025")];
    expect(JSON.stringify(values)).not.toContain(LOCKED_MARK);
  });

  test("더 최근 회차가 공개되지 않으면 그때의 무료 회차를 따른다(연도를 코드에 박지 않는다)", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const dir = makeLockedRound(path.join(root, "moved"));
    editJson(dir, `${EXAM_ID}/2026/answers.json`, (draft) => {
      draft.verification = "none";
    });
    setExamsDir(dir);
    expect(findFreeSession(EXAM_ID, "2025", "1-1")?.questions).toHaveLength(80);
    expect(findFreeSession(EXAM_ID, "2026", "1-1")).toBeNull();
  });

  test.each(UNPUBLISHED_SHAPES)("($name) 공개되지 않은 회차($what)의 문항도 주지 않는다", ({ name, apply }) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const dir = makeLockedRound(path.join(root, `shape-${name}`));
    apply(dir);
    setExamsDir(dir);
    for (const segment of ["1-1", "2-1", "2-2"]) {
      expect(findFreeSession(EXAM_ID, "2025", segment)).toBeNull();
      expect(findFreeAnswers(EXAM_ID, "2025", segment)).toBeNull();
    }
  });
});

test.each([
  ["nope", "2026", "1-1"],
  [EXAM_ID, "1999", "1-1"],
  [EXAM_ID, "2026", "1-2"],
  [EXAM_ID, "2026", "3-1"],
  [EXAM_ID, "2026", "11"],
  [EXAM_ID, "2026", "01-1"],
  [EXAM_ID, "2026", "answers"],
  [EXAM_ID, "2026", ""],
])("없는 교시 /%s/%s/%s는 null이다", (exam, year, segment) => {
  setExamsDir(locked);
  expect(findFreeSession(exam, year, segment)).toBeNull();
  expect(findFreeAnswers(exam, year, segment)).toBeNull();
});
