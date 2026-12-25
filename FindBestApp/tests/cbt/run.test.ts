// @vitest-environment node
import { describe, expect, test } from "vitest";
import {
  clockLabel,
  continueAfterEnd,
  elapsedLabel,
  pauseRun,
  remaining,
  resumeRun,
  type Run,
  startRun,
  submitRun,
} from "@/lib/cbt/run";

// 시계의 셈(W-2b-2 수용 기준 1~4·7). 지금 시각을 주면 값이 정해진다.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LIMIT = 100 * MINUTE;
const T = Date.UTC(2026, 0, 2, 3);
const started = startRun(null, true, T, LIMIT);

describe("남은 시간", () => {
  test.each([
    ["시작 직후", T, LIMIT],
    ["30분 뒤", T + 30 * MINUTE, 70 * MINUTE],
    ["끝나기 1초 전", T + LIMIT - 1000, 1000],
    ["끝난 때", T + LIMIT, 0],
    ["다음 날", T + DAY, 0],
    ["기기의 시계를 뒤로 돌림", T - DAY, LIMIT],
  ])("%s", (_, now, left) => {
    expect(remaining(started, now, LIMIT)).toBe(left);
  });

  test("멈춘 동안은 그대로이고, 계속하면 거기서부터 간다", () => {
    const paused = pauseRun(started, T + 30 * MINUTE, LIMIT);
    expect(remaining(paused, T + DAY, LIMIT)).toBe(70 * MINUTE);
    const resumed = resumeRun(paused, T + DAY);
    expect(remaining(resumed, T + DAY, LIMIT)).toBe(70 * MINUTE);
    expect(remaining(resumed, T + DAY + MINUTE, LIMIT)).toBe(69 * MINUTE);
  });

  test("시간 없이 푸는 풀이에는 남은 시간도 끝도 없다", () => {
    const untimed = startRun(null, false, T, LIMIT);
    expect(remaining(untimed, T + DAY, LIMIT)).toBeNull();
    expect(pauseRun(untimed, T, LIMIT)).toBe(untimed);
    expect(continueAfterEnd(untimed, T + DAY, LIMIT)).toBe(untimed);
    expect(remaining(null, T, LIMIT)).toBeNull();
  });
});

describe("상태 바꾸기", () => {
  test("계속 풀기는 시간이 끝난 뒤에만, 멈추기는 끝나기 전에만 된다", () => {
    expect(continueAfterEnd(started, T + LIMIT - 1, LIMIT)).toBe(started);
    expect(continueAfterEnd(started, T + LIMIT, LIMIT)).toEqual({ state: "over" });
    expect(pauseRun(started, T + LIMIT, LIMIT)).toBe(started);
    expect(resumeRun(started, T + MINUTE)).toBe(started);
  });

  test.each<[string, Run | null, number, number | null, boolean]>([
    ["시간 안에", started, T + 40 * MINUTE, 40 * MINUTE, false],
    ["다음 날", started, T + DAY, LIMIT, true],
    ["시간이 끝난 뒤 이어 풀고", { state: "over" }, T + DAY, LIMIT, true],
    ["시간 없이 풀고", { state: "untimed" }, T + DAY, null, false],
  ])("%s 제출한 때의 걸린 시간", (_, run, now, elapsed, late) => {
    const submitted = submitRun(run, now, LIMIT);
    expect(submitted).toEqual({ state: "submitted", at: now, elapsed, late });
    expect(submitRun(submitted, now + 1, LIMIT)).toBe(submitted);
  });

  test("시작하지 않은 풀이는 제출되지 않는다", () => {
    expect(submitRun(null, T, LIMIT)).toBeNull();
  });
});

test("시계와 걸린 시간의 글", () => {
  const seconds = [6000, 9000, 4200, 61, 9.001, 0.2, 0];
  expect(seconds.map((value) => clockLabel(value * 1000))).toEqual(
    ["100:00", "150:00", "70:00", "01:01", "00:10", "00:01", "00:00"],
  );
  expect([6000, 4400, 12.9, 0].map((value) => elapsedLabel(value * 1000))).toEqual(["100분", "73분 20초", "12초", "0초"]);
});
