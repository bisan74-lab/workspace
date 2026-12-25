// 풀이 하나(교시 하나를 푸는 중의 답과 자리)를 저장하는 글의 꼴(W-2b-1).
// 브라우저에서 도는 순수 함수만 둔다. 저장소를 만지는 일은 `store.ts`가 한다.

/** 저장 값의 판. 꼴을 바꾸면 올린다. 다른 판의 값은 읽지 않고 버린다. */
const VERSION = 1;

const CHOICE_COUNT = 5;

export interface Progress {
  /** 문항 번호 → 고른 보기(1~5). 답하지 않은 문항은 열쇠가 없다. */
  answers: Readonly<Record<number, number>>;
  /** 보고 있는 문항의 번호. */
  current: number;
}

export const EMPTY_PROGRESS: Progress = { answers: {}, current: 1 };

/** 저장소의 열쇠 `cbt:<종목>-<연도>-<차수>-<교시>`. 교시마다 풀이가 하나다. */
export function progressKey(place: { examId: string; year: number; stage: number; period: number }): string {
  return `cbt:${place.examId}-${place.year}-${place.stage}-${place.period}`;
}

export function serializeProgress({ answers, current }: Progress): string {
  return JSON.stringify({ v: VERSION, answers, current });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerIn(value: unknown, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;
}

/**
 * 저장된 글을 읽는다. 하나라도 어긋나면(JSON이 아님, 다른 판, 없는 번호, 1~5가 아닌 답) 통째로 버리고 null을 낸다.
 * 일부만 살리면 사람이 고르지 않은 상태를 고른 것처럼 보일 수 있다.
 */
export function parseProgress(text: string | null, questionCount: number): Progress | null {
  if (text === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.v !== VERSION || !isRecord(data.answers)) return null;
  if (!isIntegerIn(data.current, questionCount)) return null;
  const answers: Record<number, number> = {};
  for (const [key, choice] of Object.entries(data.answers)) {
    if (!/^[1-9]\d*$/.test(key) || !isIntegerIn(Number(key), questionCount)) return null;
    if (!isIntegerIn(choice, CHOICE_COUNT)) return null;
    answers[Number(key)] = choice;
  }
  return { answers, current: data.current };
}
