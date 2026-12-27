import type { Subject } from "../content/index.ts";
import { type AnswerKey, gradeAnswers, numbersWith, type Result } from "./grade.ts";
import { isMs, isRecord, parseAnswers } from "./progress.ts";

// 지난 풀이(W-5a). 교시마다 열쇠 하나에 제출한 풀이를 쌓는다. 브라우저에서 돈다.
//
// - 풀이는 제출한 때(`at`)로 가른다. 같은 `at`을 두 번 적지 않는다.
// - 메모리에 따로 들고 있지 않는다. 쓰기 직전에 저장을 다시 읽어, 다른 탭이 적은 풀이를 지우지 않는다.
// - 적지 못하면(막힘, 자리가 모자람, 모르는 판) 저장은 그대로다. 적혔는지는 읽은 것(`getSnapshot`)에 그 `at`이 있는지로 본다.
// - 정답은 저장하지 않는다.

/** 저장 값의 판. 모르는 판의 값은 읽지도 덮어쓰지도 않는다(새 판의 앱이 적은 기록일 수 있다). */
const VERSION = 1;

/** `Date`가 다루는 가장 늦은 때. 이보다 크면 날짜로 적을 수 없다. */
const LAST_DATE = 8.64e15;

export interface AttemptResult extends Result {
  /**
   * 틀렸거나 답하지 않은 문항의 번호. 답하지 않은 것은 `answers`에 없다. 풀지 않은 과목의 번호도 들어 있어, 읽는 쪽이 `isSkipped`로 가린다.
   * 이력이 생기기 전에 채점해 둔 풀이를 정답을 받지 못한 채 열면 점수만 알고 번호는 모른다. 그때는 없고, 정답을 받으면 채운다.
   */
  missed?: readonly number[];
}

export interface Attempt {
  /** 제출한 때(밀리초). */
  at: number;
  /** 걸린 시간(밀리초). 시간 없이 풀었으면 null이다. */
  elapsed: number | null;
  /** 시간이 끝난 뒤 제출했는가. */
  late: boolean;
  answers: Readonly<Record<number, number>>;
  /** 채점한 것. 아직 채점하지 못했으면 없다. */
  result?: AttemptResult;
}

/** 제출한 풀이가 지난 풀이에 얼마나 적혔는가: 점수까지, 풀이만(점수는 다음에 정답을 받은 때 채운다), 적히지 않음. */
export type Recorded = "graded" | "ungraded" | "none";

/** 저장된 글의 풀이들을 살피지 않고 꺼낸다. 깨진 글은 빈 이력이고, 모르는 판이면 null이다. */
function entriesOf(text: string | null): unknown[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text ?? "null");
  } catch {
    return [];
  }
  if (!isRecord(data) || !("v" in data)) return [];
  if (data.v !== VERSION) return null;
  return Array.isArray(data.attempts) ? data.attempts : [];
}

/** 과목마다 문항 수와 맞지 않으면 undefined. 답에서 다시 셈할 수 있으므로 채점하지 않은 것으로 읽는다. */
function parseResult(value: unknown, subjects: readonly Subject[], questionCount: number): AttemptResult | undefined {
  if (!isRecord(value)) return undefined;
  const { correct, voidUnanswered, missed } = value;
  if (!Array.isArray(correct) || correct.length !== subjects.length || !isMs(voidUnanswered, questionCount)) return undefined;
  if (!subjects.every(({ from, to }, i) => isMs(correct[i], to - from + 1))) return undefined;
  if (missed === undefined) return { correct, voidUnanswered };
  if (!Array.isArray(missed)) return undefined;
  const missedIn = ({ from, to }: Subject) => missed.filter((number) => Number.isInteger(number) && number >= from && number <= to);
  const fits = subjects.every((subject, i) => missedIn(subject).length === subject.to - subject.from + 1 - correct[i]);
  return fits && subjects.flatMap(missedIn).length === missed.length ? { correct, voidUnanswered, missed } : undefined;
}

/** 풀이 하나를 읽는다. 어긋나면 null이다. */
function parseAttempt(value: unknown, subjects: readonly Subject[], limit: number): Attempt | null {
  if (!isRecord(value)) return null;
  const { at, elapsed, late } = value;
  if (!isMs(at, LAST_DATE) || !(elapsed === null || isMs(elapsed, limit)) || typeof late !== "boolean") return null;
  const questionCount = Math.max(...subjects.map(({ to }) => to));
  const answers = parseAnswers(value.answers, questionCount);
  if (answers === null) return null;
  const result = parseResult(value.result, subjects, questionCount);
  return { at, elapsed, late, answers, ...(result === undefined ? {} : { result }) };
}

/** 저장된 풀이들. 새것부터다. 어긋난 풀이는 그것만 빼고, 모르는 판이면 비어 있다. */
export function parseLog(text: string | null, subjects: readonly Subject[], limit: number): readonly Attempt[] {
  const found = new Map<number, Attempt>();
  for (const entry of entriesOf(text) ?? []) {
    const attempt = parseAttempt(entry, subjects, limit);
    if (attempt !== null && !found.has(attempt.at)) found.set(attempt.at, attempt);
  }
  return Array.from(found.values()).sort((a, b) => b.at - a.at);
}

/** 과목을 모르는 풀이에서 읽을 수 있는 것. */
export interface AttemptTotal {
  at: number;
  /** 맞은 문항 수의 합. 채점하지 못했으면 null이다. */
  correct: number | null;
  /** 전항 정답인데 답하지 않아 틀린 것으로 센 문항 수. 채점하지 못했거나 읽을 수 없으면 0이다. */
  voidUnanswered: number;
}

/** 목록에서 사라져 과목과 문항 수를 모르는 교시의 풀이들. 제출한 때, 맞은 수의 합, 답하지 않은 전항 정답의 수만 읽는다. 새것부터다. */
export function parseTotals(text: string | null): AttemptTotal[] {
  const found = new Map<number, AttemptTotal>();
  for (const entry of entriesOf(text) ?? []) {
    if (!isRecord(entry) || !isMs(entry.at, LAST_DATE) || found.has(entry.at)) continue;
    const { correct: counts, voidUnanswered }: Record<string, unknown> = isRecord(entry.result) ? entry.result : {};
    const graded = Array.isArray(counts) && counts.length > 0 && counts.every((count) => isMs(count));
    found.set(entry.at, {
      at: entry.at,
      correct: graded ? counts.reduce((sum, count) => sum + count, 0) : null,
      voidUnanswered: graded && isMs(voidUnanswered) ? voidUnanswered : 0,
    });
  }
  return Array.from(found.values()).sort((a, b) => b.at - a.at);
}

/**
 * 저장된 글에 풀이 `own`을 적은 글. 적을 수 없으면 null이고, 바뀌는 것이 없으면 받은 글 그대로다.
 * 정답(`key`)이 있으면 `own`과, 아직 채점하지 못한 앞의 풀이를 채점한다. 이미 채점한 앞의 풀이와 읽지 못하는 풀이는 그대로 둔다.
 */
export function withAttempt(
  text: string | null,
  own: Attempt,
  key: AnswerKey | null,
  subjects: readonly Subject[],
  limit: number,
): string | null {
  const entries = entriesOf(text);
  const read = (entry: unknown) => parseAttempt(entry, subjects, limit);
  const added = read(own);
  if (entries === null || added === null) return null;
  const known = entries.some((entry) => read(entry)?.at === own.at);
  const attempts = (known ? entries : [...entries, added]).map((entry) => {
    const attempt = read(entry);
    if (attempt === null) return entry;
    if (key === null) {
      // 앞서 점수를 적지 못한 풀이다. 아는 점수를 채운다.
      return attempt.at === own.at && attempt.result === undefined && added.result !== undefined ? added : entry;
    }
    if (attempt.at !== own.at && attempt.result?.missed !== undefined) return entry;
    const result: AttemptResult = {
      ...gradeAnswers(subjects, attempt.answers, key),
      missed: numbersWith(key, attempt.answers, ["wrong", "unanswered"]),
    };
    return { ...attempt, result };
  });
  const next = JSON.stringify({ v: VERSION, attempts });
  return next === JSON.stringify({ v: VERSION, attempts: entries }) ? text : next;
}

export interface LogStore {
  subscribe(listener: () => void): () => void;
  /** 저장된 풀이들. 새것부터다. */
  getSnapshot(): readonly Attempt[];
  getServerSnapshot(): readonly Attempt[];
  /** 제출한 풀이를 적는다. 정답이 있으면 채점한 것까지 적는다. */
  record(own: Attempt, key: AnswerKey | null): void;
}

const EMPTY: readonly Attempt[] = [];

/** 한 교시의 지난 풀이를 `localStorage`에 두고 화면에 알리는 저장소. React의 `useSyncExternalStore`에 그대로 넣는다. */
export function createLogStore(key: string, subjects: readonly Subject[], limit: number): LogStore {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  /** 마지막에 읽은 글과 그것을 푼 것. 글이 그대로면 같은 값을 돌려준다(새 값이면 React가 끝없이 다시 그린다). */
  let last: { text: string | null; attempts: readonly Attempt[] } = { text: null, attempts: EMPTY };

  return {
    subscribe(listener) {
      if (listeners.size === 0) {
        window.addEventListener("storage", notify);
        // 뒤로 가기 캐시에서 나온 쪽에는 그 사이의 `storage` 이벤트가 오지 않는다.
        window.addEventListener("pageshow", notify);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        window.removeEventListener("storage", notify);
        window.removeEventListener("pageshow", notify);
      };
    },
    getSnapshot() {
      let text: string | null;
      try {
        text = window.localStorage.getItem(key);
      } catch {
        return EMPTY;
      }
      if (text !== last.text) last = { text, attempts: parseLog(text, subjects, limit) };
      return last.attempts;
    },
    getServerSnapshot: () => EMPTY,
    record(own, answerKey) {
      try {
        const before = window.localStorage.getItem(key);
        const next = withAttempt(before, own, answerKey, subjects, limit);
        if (next === null || next === before) return;
        window.localStorage.setItem(key, next);
      } catch {
        return;
      }
      notify();
    },
  };
}
