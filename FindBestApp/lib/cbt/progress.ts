import type { Result } from "./grade.ts";
import type { Run } from "./run.ts";

// 풀이 하나(교시 하나의 답과 자리와 시계)를 저장하는 글의 꼴(W-2b-1, W-2b-2).
// 브라우저에서 도는 순수 함수만 둔다. 저장소를 만지는 일은 `store.ts`가 한다.

/** 저장 값의 판. 꼴을 바꾸면 올린다. 모르는 판의 값은 읽지 않고 버린다. */
const VERSION = 2;

/** 시계가 없던 판(W-2b-1). `run`이 없다. 답과 자리를 그대로 받고 시작하지 않은 풀이로 읽는다. */
const VERSION_WITHOUT_RUN = 1;

const CHOICE_COUNT = 5;

export interface Progress {
  /** 문항 번호 → 고른 보기(1~5). 답하지 않은 문항은 열쇠가 없다. */
  answers: Readonly<Record<number, number>>;
  /** 보고 있는 문항의 번호. */
  current: number;
  /** 시작한 풀이의 상태. 시작하지 않았으면 null이다(자바스크립트가 붙기 전에 고른 답만 있을 수 있다). */
  run: Run | null;
}

export const EMPTY_PROGRESS: Progress = { answers: {}, current: 1, run: null };

/** 한 교시의 자리. */
export interface Place {
  examId: string;
  year: number;
  stage: number;
  period: number;
}

const placeName = ({ examId, year, stage, period }: Place) => `${examId}-${year}-${stage}-${period}`;

/** 저장소의 열쇠 `cbt:<종목>-<연도>-<차수>-<교시>`. 교시마다 풀이가 하나다. */
export function progressKey(place: Place): string {
  return `cbt:${placeName(place)}`;
}

/** 지난 풀이(`log.ts`)의 열쇠 `cbt-log:<종목>-<연도>-<차수>-<교시>`. */
export function logKey(place: Place): string {
  return `cbt-log:${placeName(place)}`;
}

/** 오답노트에서 뺀 표시(`record.ts`)의 열쇠 `cbt-note:<종목>-<연도>-<차수>-<교시>`. */
export function noteKey(place: Place): string {
  return `cbt-note:${placeName(place)}`;
}

const KEYS = { progress: progressKey, log: logKey, note: noteKey };

/** 위의 함수들을 거꾸로 푼다. 그 종목의 그 열쇠가 아니면 null이다. */
export function placeOf(kind: keyof typeof KEYS, examId: string, key: string): Omit<Place, "examId"> | null {
  const [year, stage, period] = (/-(\d+)-(\d+)-(\d+)$/.exec(key) ?? []).slice(1).map(Number);
  const place = { year, stage, period };
  return KEYS[kind]({ examId, ...place }) === key ? place : null;
}

export function serializeProgress({ answers, current, run }: Progress): string {
  return JSON.stringify({ v: VERSION, answers, current, run });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isIntegerIn(value: unknown, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;
}

/** 밀리초. 0 이상 `max` 이하의 정수다. */
export function isMs(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
}

/** 저장된 답을 읽는다. 하나라도 어긋나면(없는 번호, 1~5가 아닌 답) null이다. */
export function parseAnswers(value: unknown, questionCount: number): Record<number, number> | null {
  if (!isRecord(value)) return null;
  const answers: Record<number, number> = {};
  for (const [key, choice] of Object.entries(value)) {
    if (!/^[1-9]\d*$/.test(key) || !isIntegerIn(Number(key), questionCount)) return null;
    if (!isIntegerIn(choice, CHOICE_COUNT)) return null;
    answers[Number(key)] = choice;
  }
  return answers;
}

/** 저장된 채점 결과를 읽는다. 답에서 다시 셈할 수 있는 값이라, 어긋나면 풀이를 버리지 않고 채점하지 않은 것으로 읽는다. */
function parseResult(value: unknown, questionCount: number): Result | undefined {
  if (!isRecord(value) || !Array.isArray(value.correct)) return undefined;
  const counts: unknown[] = [...value.correct, value.voidUnanswered];
  if (!counts.every((count): count is number => count === 0 || isIntegerIn(count, questionCount))) return undefined;
  return { correct: counts.slice(0, -1), voidUnanswered: counts[counts.length - 1] };
}

/** 저장된 `run`을 읽는다. 어긋나면 undefined. */
function parseRun(value: unknown, questionCount: number, limit: number): Run | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const { state, endsAt, left, at, elapsed, late } = value;
  switch (state) {
    case "running":
      return isMs(endsAt) ? { state, endsAt } : undefined;
    case "paused":
      return isMs(left, limit) ? { state, left } : undefined;
    case "over":
    case "untimed":
      return { state };
    case "submitted": {
      if (!isMs(at) || !(elapsed === null || isMs(elapsed, limit)) || typeof late !== "boolean") return undefined;
      const result = parseResult(value.result, questionCount);
      return { state, at, elapsed, late, ...(result === undefined ? {} : { result }) };
    }
    default:
      return undefined;
  }
}

/**
 * 저장된 글을 읽는다. `limit`은 시험 시간(밀리초)이다.
 * 하나라도 어긋나면(JSON이 아님, 모르는 판, 없는 번호, 1~5가 아닌 답, 모르는 상태) 통째로 버리고 null을 낸다.
 * 일부만 살리면 사람이 고르지 않은 상태를 고른 것처럼 보일 수 있다.
 */
export function parseProgress(text: string | null, questionCount: number, limit: number): Progress | null {
  if (text === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  if (data.v !== VERSION && data.v !== VERSION_WITHOUT_RUN) return null;
  const run = data.v === VERSION_WITHOUT_RUN ? null : parseRun(data.run, questionCount, limit);
  if (run === undefined) return null;
  if (!isIntegerIn(data.current, questionCount)) return null;
  const answers = parseAnswers(data.answers, questionCount);
  return answers === null ? null : { answers, current: data.current, run };
}
