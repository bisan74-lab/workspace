// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Grant } from "@/lib/entitlement";
import * as exams from "@/lib/exams";
import {
  DIVIDED_SESSIONS,
  editJson,
  EXAM_ID,
  LOCKED_MARK,
  makeInventedRound,
  makeLockedRound,
  makeTempRoot,
  removeDir,
  setExamsDir,
  UNPUBLISHED_SHAPES,
} from "./helpers";

// 잠긴 회차의 문항과 정답을 내는 함수(M-1c-2). 함수가 스스로 판정한다: 열 수 없으면 문항도 정답도 없이 null이다.
// 잠긴 회차는 글마다 표식을 붙인 지어낸 2025년이다.

const { findLockedAnswers, findLockedQuestion, findLockedSession } = exams;

const NOW = 1_800_000_000_000;
const PASS: readonly Grant[] = [{ examId: EXAM_ID, expiresAt: NOW + 1 }];
/** 통하면 안 되는 이용권. */
const REFUSED: [string, readonly Grant[]][] = [
  ["이용권 없음", []],
  ["기한이 된 순간", [{ examId: EXAM_ID, expiresAt: NOW }]],
  ["1분 지남", [{ examId: EXAM_ID, expiresAt: NOW - 60_000 }]],
  ["다른 종목", [{ examId: "nope", expiresAt: NOW + 1 }]],
];
const SEGMENTS = [["1-1", 80], ["2-1", 80], ["2-2", 40]] as const;

let root = "";
let locked = "";

beforeAll(() => {
  root = makeTempRoot("locked-session");
  locked = makeLockedRound(path.join(root, "locked"));
  // 여는 목록에 없는 회차(2018)와 옛 꼴의 회차(2016)도 지어내 더한다.
  makeInventedRound(locked, 2018, DIVIDED_SESSIONS);
  makeInventedRound(locked, 2016);
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(locked);
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

/** 세 함수가 낸 것. */
const all = (year: string, segment: string, grants: readonly Grant[], number = "1", examId = EXAM_ID) => [
  findLockedSession(examId, year, segment, grants, NOW),
  findLockedQuestion(examId, year, segment, number, grants, NOW),
  findLockedAnswers(examId, year, segment, grants, NOW),
];
const NOTHING = [null, null, null];

describe("이용권이 있으면", () => {
  test.each(SEGMENTS)("2025/%s의 문항과 정답이 파일과 같다", (segment, count) => {
    const read = (name: string) => JSON.parse(readFileSync(path.join(locked, EXAM_ID, "2025", name), "utf8"));
    const file = read(`${segment}.json`);
    const found = findLockedSession(EXAM_ID, "2025", segment, PASS, NOW);
    expect(found?.round).toMatchObject({ year: 2025, free: false });
    expect(found?.questions).toHaveLength(count);
    expect(found?.questions).toEqual(file.questions);
    const { stage, period } = found?.session ?? {};
    expect(findLockedAnswers(EXAM_ID, "2025", segment, PASS, NOW)).toEqual(
      read("answers.json").sessions.find((one: { stage: number; period: number }) => one.stage === stage && one.period === period).answers,
    );
    const last = findLockedQuestion(EXAM_ID, "2025", segment, String(count), PASS, NOW);
    expect(last?.question).toEqual(file.questions[count - 1]);
    expect(last?.subjectName).toBe(file.subjects.at(-1).name);
  });

  test("없는 교시와 번호는 null이고, 0을 붙인 번호도 null이다", () => {
    for (const segment of ["1-2", "9-9", "01-1", "11", ""]) expect(all("2025", segment, PASS)).toEqual(NOTHING);
    for (const number of ["0", "81", "01", "1.0", "abc", ""]) {
      expect(findLockedQuestion(EXAM_ID, "2025", "1-1", number, PASS, NOW)).toBeNull();
    }
  });

  test("무료 회차, 여는 목록에 없는 회차, 자료에 없는 회차는 이용권이 있어도 null이다", () => {
    for (const year of ["2026", "2018", "2024", "1999", "02025"]) expect(all(year, "1-1", PASS)).toEqual(NOTHING);
    expect(all("2025", "1-1", [{ examId: "constructor", expiresAt: NOW + 1 }], "1", "constructor")).toEqual(NOTHING);
  });

  test("옛 꼴의 2차는 한 교시 120문항이고 둘째 교시가 없다", () => {
    expect(findLockedSession(EXAM_ID, "2016", "2-1", PASS, NOW)?.questions).toHaveLength(120);
    expect(findLockedQuestion(EXAM_ID, "2016", "2-1", "120", PASS, NOW)?.session.periodNames).toBe(false);
    expect(all("2016", "2-2", PASS)).toEqual(NOTHING);
  });
});

describe("이용권이 통하지 않으면", () => {
  test.each(REFUSED)("%s: 어느 교시도 문항과 정답을 주지 않는다", (_name, grants) => {
    for (const [segment] of SEGMENTS) expect(all("2025", segment, grants)).toEqual(NOTHING);
    expect(all("2016", "2-1", grants)).toEqual(NOTHING);
  });

  test("이용권이 있어도 무료 회차만 내는 함수는 잠긴 회차를 내지 않고, 목록에 표식이 없다", () => {
    expect(exams.findFreeSession(EXAM_ID, "2025", "1-1")).toBeNull();
    expect(exams.findFreeAnswers(EXAM_ID, "2025", "1-1")).toBeNull();
    expect(JSON.stringify(exams.loadCatalog())).not.toContain(LOCKED_MARK);
  });
});

test.each(UNPUBLISHED_SHAPES)("($name) 공개되지 않은 회차($what)는 이용권이 있어도 주지 않는다", ({ name, apply }) => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const dir = makeLockedRound(path.join(root, `shape-${name}`));
  apply(dir);
  setExamsDir(dir);
  for (const [segment] of SEGMENTS) expect(all("2025", segment, PASS)).toEqual(NOTHING);
});

test("더 최근 회차가 공개되면 앞의 무료 회차는 잠기고, 여는 목록에 없으면 이용권으로도 열리지 않는다", () => {
  const dir = makeLockedRound(path.join(root, "next"));
  makeInventedRound(dir, 2027, DIVIDED_SESSIONS);
  setExamsDir(dir);
  expect(exams.findRound(EXAM_ID, "2027")?.free).toBe(true);
  expect(all("2026", "1-1", PASS)).toEqual(NOTHING);
  expect(exams.findFreeSession(EXAM_ID, "2026", "1-1")).toBeNull();
  expect(findLockedSession(EXAM_ID, "2025", "1-1", PASS, NOW)?.questions).toHaveLength(80);
});

test("깨진 폴더에서는 내지 않고 던진다", () => {
  const dir = makeLockedRound(path.join(root, "broken"));
  editJson(dir, `${EXAM_ID}/2025/1-1.json`, (draft) => {
    draft.questions.pop();
  });
  setExamsDir(dir);
  for (const grants of [PASS, []]) {
    expect(() => findLockedSession(EXAM_ID, "2025", "2-1", grants, NOW)).toThrow(exams.ExamsFolderError);
  }
});
