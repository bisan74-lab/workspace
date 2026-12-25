// @vitest-environment node
import { describe, expect, test } from "vitest";
import { gradeAnswers, judgeStage, numberLabel, numbersWith, parseAnswerKey, scoreSubjects } from "@/lib/cbt/grade";

// 채점의 셈(W-3a 수용 기준 5). 과목과 정답은 모두 지어낸 것이다.

const PASSING = { subjectFullScore: 100, subjectMin: 40, averageMin: 60 };
const subjects = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ name: `과목 ${i + 1}`, from: i * 40 + 1, to: (i + 1) * 40 }));
/** 과목마다 맞은 수로 만든 점수. */
const scores = (...correct: number[]) => {
  const found = scoreSubjects(subjects(correct.length), { correct, voidUnanswered: 0 }, PASSING);
  if (found === null) throw new Error("점수가 없다");
  return found;
};
const judge = (...correct: number[]) => judgeStage(scores(...correct), PASSING);

describe("맞고 틀림", () => {
  /** 한 문항짜리 과목 하나. */
  const one = (accepted: number[], choice?: number) =>
    gradeAnswers([{ name: "과목", from: 1, to: 1 }], choice === undefined ? {} : { 1: choice }, [accepted]);

  test("정답이 하나면 그것만 맞다", () => {
    expect([1, 2, 3, 4, 5].map((choice) => one([3], choice).correct[0])).toEqual([0, 0, 1, 0, 0]);
    expect(one([3])).toEqual({ correct: [0], voidUnanswered: 0 });
  });

  test("복수 정답은 그 가운데 하나면 맞다", () => {
    expect([2, 4, 3].map((choice) => one([2, 4], choice).correct[0])).toEqual([1, 1, 0]);
    expect(one([2, 4])).toEqual({ correct: [0], voidUnanswered: 0 });
  });

  test("전항 정답은 아무거나 골라도 맞고, 답하지 않으면 틀린 것으로 세고 몇 개인지 알린다", () => {
    const all = [1, 2, 3, 4, 5];
    expect(all.map((choice) => one(all, choice))).toEqual(all.map(() => ({ correct: [1], voidUnanswered: 0 })));
    expect(one(all)).toEqual({ correct: [0], voidUnanswered: 1 });
  });
});

test("문항마다 맞음·틀림·답 없음을 가른다", () => {
  const key = [[1], [1], [1], [2, 4], [1, 2, 3, 4, 5]];
  const answers = { 1: 1, 2: 5, 4: 4 };
  expect(numbersWith(key, answers, ["correct"])).toEqual([1, 4]);
  expect(numbersWith(key, answers, ["wrong"])).toEqual([2]);
  expect(numbersWith(key, answers, ["unanswered"])).toEqual([3, 5]);
  expect(numbersWith(key, answers, ["wrong", "unanswered"])).toEqual([2, 3, 5]);
});

describe("과목의 점수", () => {
  const key = Array.from({ length: 80 }, (_, i) => [(i % 5) + 1]);
  const pick = (numbers: number[]) => Object.fromEntries(numbers.map((number) => [number, key[number - 1][0]]));
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const grade = (numbers: number[]) => scoreSubjects(subjects(2), gradeAnswers(subjects(2), pick(numbers), key), PASSING);

  test("모두 맞으면 100점, 모두 비우면 0점이다", () => {
    expect(grade(range(1, 80))?.map(({ correct, score, failed }) => [correct, score, failed])).toEqual([
      [40, 100, false],
      [40, 100, false],
    ]);
    expect(grade([])?.map(({ correct, score, failed }) => [correct, score, failed])).toEqual([
      [0, 0, true],
      [0, 0, true],
    ]);
  });

  test("맞은 문항은 번호가 든 과목에만 들어간다", () => {
    expect(grade([1, 40, 41])?.map(({ correct }) => correct)).toEqual([2, 1]);
  });

  test("40문항 가운데 16개는 40점으로 과락이 아니고, 15개는 37.5점으로 과락이다", () => {
    expect(scores(16, 15)).toEqual([
      { name: "과목 1", correct: 16, count: 40, score: 40, failed: false },
      { name: "과목 2", correct: 15, count: 40, score: 37.5, failed: true },
    ]);
  });

  test("저장된 결과가 이 과목들의 것이 아니면 점수를 내지 않는다", () => {
    expect(scoreSubjects(subjects(2), { correct: [40], voidUnanswered: 0 }, PASSING)).toBeNull();
    expect(scoreSubjects(subjects(2), { correct: [41, 0], voidUnanswered: 0 }, PASSING)).toBeNull();
  });
});

describe("합격 기준", () => {
  test.each([
    ["2차 합 180점", [24, 24, 24], true],
    ["2차 합 180점(평균이 꼭 60점, 과목은 다름)", [16, 16, 40], true],
    ["2차 합 177.5점", [24, 24, 23], false],
    ["1차 합 120점", [24, 24], true],
    ["1차 합 117.5점", [24, 23], false],
    ["합은 넘지만 한 과목이 37.5점", [15, 40, 40], false],
  ])("%s", (_, correct, passed) => {
    expect(judge(...correct).passed).toBe(passed);
  });

  test("평균은 모든 과목의 것이다", () => {
    expect(judge(24, 24, 24).average).toBe(60);
    expect(numberLabel(judge(24, 24, 23).average)).toBe("59.17");
  });

  test("기준값은 받은 것을 쓴다", () => {
    const strict = { subjectFullScore: 200, subjectMin: 90, averageMin: 100 };
    const found = scoreSubjects(subjects(2), { correct: [17, 24], voidUnanswered: 0 }, strict) ?? [];
    expect(found.map(({ score, failed }) => [score, failed])).toEqual([[85, true], [120, false]]);
    expect(judgeStage(found, strict).passed).toBe(false);
    expect(judgeStage(found, { ...strict, subjectMin: 85 }).passed).toBe(false);
    expect(judgeStage(found, { ...strict, averageMin: 102 }).passed).toBe(false);
    const loose = { ...strict, subjectMin: 80 };
    expect(judgeStage(scoreSubjects(subjects(2), { correct: [17, 24], voidUnanswered: 0 }, loose) ?? [], loose).passed).toBe(true);
  });
});

describe("받은 정답 파일", () => {
  test("그 교시의 정답이면 그대로 읽는다", () => {
    expect(parseAnswerKey({ answers: [[1], [2, 4], [1, 2, 3, 4, 5]] }, 3)).toEqual([[1], [2, 4], [1, 2, 3, 4, 5]]);
  });

  test.each([
    ["null", null],
    ["배열", [[1], [2]]],
    ["answers가 없음", {}],
    ["수가 모자람", { answers: [[1]] }],
    ["수가 많음", { answers: [[1], [2], [3]] }],
    ["빈 정답", { answers: [[1], []] }],
    ["배열이 아닌 정답", { answers: [[1], 2] }],
    ["6번", { answers: [[1], [6]] }],
    ["글자", { answers: [[1], ["2"]] }],
  ])("%s: 받지 않는다", (_, value) => {
    expect(parseAnswerKey(value, 2)).toBeNull();
  });
});
