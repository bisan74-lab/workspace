// @vitest-environment node
import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { findExam, groupSubjects, type PublicRound } from "@/lib/exams";
import { EXAM_ID, REAL_EXAMS_DIR, setExamsDir } from "./helpers";

// 과목 묶기(W-5b 수용 기준 4). 앞의 둘은 저장소의 실제 회차로, 나머지는 지어낸 이름으로 본다.
// 공개 묶음에는 무료 회차만 있으므로 있는 회차로 센다.

afterEach(() => setExamsDir(null));

const realGroups = () => {
  const rounds = findExam(EXAM_ID)?.rounds ?? [];
  return { rounds, groups: groupSubjects(rounds) };
};

test("모든 공개 회차의 과목이 다섯 묶음이고, 묶음마다 회차마다 하나씩이다. 이름은 가장 최근 회차의 것이다", () => {
  const { rounds, groups } = realGroups();
  const years = rounds.map(({ year }) => year);
  expect(years.length).toBeGreaterThan(0);
  expect(groups.map(({ stage }) => stage)).toEqual([1, 1, 2, 2, 2]);
  for (const { members } of groups) expect(members.map(({ year }) => year)).toEqual(years);
  expect(groups.map(({ name }) => name)).toEqual(rounds[0].sessions.flatMap(({ subjects }) => subjects.map(({ name }) => name)));
});

test.runIf(existsSync(path.join(REAL_EXAMS_DIR, EXAM_ID, "2016")))(
  "2016년 2차: 41번은 공시·세법으로, 81번은 공법으로 묶인다. 다른 해와 순서가 반대다",
  () => {
    const { groups } = realGroups();
    const at = (from: number) =>
      groups.find(({ stage, members }) => stage === 2 && members.some(({ year, subject }) => year === 2016 && subject.from === from));
    expect(at(41)?.name).toBe("부동산공시에 관한 법령 및 부동산 관련 세법");
    expect(at(81)?.name).toBe("부동산공법 중 부동산 중개에 관련되는 규정");
  },
);

/** 과목 이름만 다른 지어낸 회차. 교시마다 `[차수, 과목들]`이다. */
const round = (year: number, ...sessions: [number, string[]][]) =>
  ({
    year,
    sessions: sessions.map(([stage, names], i) => ({
      stage,
      period: i + 1,
      subjects: names.map((name, n) => ({ name, from: n * 40 + 1, to: (n + 1) * 40 })),
    })),
  }) as unknown as PublicRound;
const grouped = (...rounds: PublicRound[]) =>
  groupSubjects(rounds).map(({ stage, name, members }) => [stage, name, ...members.map(({ year, subject }) => `${year} ${subject.name}`)]);

test("순서가 달라도, 띄어쓰기가 달라도, 한쪽이 짧아도 이름으로 묶인다. 교시가 합쳐진 해도 같다", () => {
  expect(grouped(round(2, [1, ["가 나"]], [2, ["다 규정"]], [2, ["라 관련 법"]]), round(1, [1, ["가나 총론"]], [2, ["라관련 법", "다"]]))).toEqual([
    [1, "가 나", "2 가 나", "1 가나 총론"],
    [2, "다 규정", "2 다 규정", "1 다"],
    [2, "라 관련 법", "2 라 관련 법", "1 라관련 법"],
  ]);
});

test("차수가 다르거나 앞부분이 아니면 묶지 않는다. 옛 회차에만 있는 과목도 제 차수에 놓인다", () => {
  expect(grouped(round(2, [1, ["가"]], [2, ["나"]]), round(1, [1, ["옛 가"]], [2, ["가"]]))).toEqual([
    [1, "가", "2 가"],
    [1, "옛 가", "1 옛 가"],
    [2, "나", "2 나"],
    [2, "가", "1 가"],
  ]);
});

test("한 해의 두 과목은 이름이 겹쳐도 따로이고, 이름이 같은 묶음이 먼저다", () => {
  expect(grouped(round(2, [1, ["세법", "세법 개론"]]), round(1, [1, ["세법 개론", "세법"]]))).toEqual([
    [1, "세법", "2 세법", "1 세법"],
    [1, "세법 개론", "2 세법 개론", "1 세법 개론"],
  ]);
});
