// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { gradeAnswers, parseAnswerKey } from "@/lib/cbt/grade";
import type { AnswersFile, SessionFile } from "@/lib/content";
import { OPEN_ROUNDS } from "@/lib/open-rounds";
import { EXAM_ID, REAL_EXAMS_DIR } from "../exams/helpers";

// 저장소의 실제 정답 파일에서, 이용권으로 여는 회차를 답 없이 제출하면 전항 정답이 몇 개로 세어지는가(M-1d).
// 수는 docs/backlog.md M-1의 표를 사람이 옮긴 것이다. 정답과 문항 번호는 견주는 값에도 실패 메시지에도 넣지 않는다.

const VOID_COUNTS: Record<number, Record<string, number>> = {
  2014: { "1-1": 1, "2-1": 0 },
  2015: { "1-1": 0, "2-1": 0 },
  2016: { "1-1": 2, "2-1": 0 },
  2019: { "1-1": 1, "2-1": 0, "2-2": 1 },
  2020: { "1-1": 0, "2-1": 0, "2-2": 1 },
  2021: { "1-1": 1, "2-1": 1, "2-2": 0 },
  2022: { "1-1": 1, "2-1": 0, "2-2": 1 },
  2023: { "1-1": 2, "2-1": 0, "2-2": 0 },
  2024: { "1-1": 1, "2-1": 0, "2-2": 0 },
  2025: { "1-1": 0, "2-1": 0, "2-2": 0 },
};
const YEARS = Object.keys(VOID_COUNTS).map(Number);
const folder = (year: number) => path.join(REAL_EXAMS_DIR, EXAM_ID, String(year));
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

/** 교시마다 답 없이 셈한 전항 정답의 수. 정답을 읽지 못한 교시는 null이다. */
function voidCounts(year: number): Record<string, number | null> {
  const { sessions } = readJson(path.join(folder(year), "answers.json")) as AnswersFile;
  return Object.fromEntries(
    sessions.map(({ stage, period, answers }) => {
      const { subjects, questions } = readJson(path.join(folder(year), `${stage}-${period}.json`)) as SessionFile;
      const key = parseAnswerKey({ answers }, questions.length);
      return [`${stage}-${period}`, key === null ? null : gradeAnswers(subjects, {}, key).voidUnanswered];
    }),
  );
}

test("표에 있는 회차가 이용권으로 여는 회차와 같다(회차를 열면 표에도 더한다)", () => {
  expect(YEARS).toEqual(OPEN_ROUNDS.find(({ examId }) => examId === EXAM_ID)?.years);
});

test("표는 교시 27개이고, 전항 정답이 있는 교시는 11개, 문항은 13개다", () => {
  const counts = Object.values(VOID_COUNTS).flatMap((sessions) => Object.values(sessions));
  expect([counts.length, counts.filter((count) => count > 0).length, counts.reduce((sum, count) => sum + count, 0)]).toEqual([27, 11, 13]);
});

// 공개 묶음에는 이 회차들이 하나도 없다. 하나라도 있으면 모두 있어야 한다.
test.runIf(YEARS.some((year) => existsSync(folder(year))))("연 회차의 교시마다 답 없이 셈한 전항 정답의 수가 표와 같다", () => {
  expect(Object.fromEntries(YEARS.map((year) => [year, voidCounts(year)]))).toEqual(VOID_COUNTS);
});
