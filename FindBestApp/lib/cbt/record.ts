import type { Subject } from "../content/index.ts";
import { isSkipped } from "./grade.ts";
import { type Attempt, type AttemptResult, type AttemptTotal, parseLog, parseTotals } from "./log.ts";
import { isMs, isRecord, logKey, noteKey, type Place, placeOf } from "./progress.ts";

// 기록 쪽(W-5b)의 셈과 저장. 한 종목의 지난 풀이(`log.ts`)를 모아 읽고, 오답노트에서 뺀 표시를 적는다. 브라우저에서 돈다.
// 문항 쪽(W-15)도 그 교시의 노트를 여기서 읽는다. 노트의 셈은 이것 하나뿐이다.
//
// - 정답률과 오답노트는 과목마다, 그 과목을 푼 채점된 마지막 풀이로 셈한다(W-14). 옛 풀이를 더하면 늘어도 낮게 나온다.
//   한 과목만 푼 풀이는 다른 과목의 기록을 바꾸지 않는다. 그래서 한 교시에 셈에 드는 풀이가 둘 이상일 수 있다.
// - 뺀 표시는 어느 풀이(`at`)의 것인지와 함께 적는다. 그 과목을 다시 풀어 채점하면 저절로 듣지 않아, 또 틀린 문항이 다시 나온다.
// - 지난 풀이의 값은 여기서 고치지 않는다. 지우는 것은 `clear`뿐이다.

/** 뺀 표시의 저장 값 `{ v, marks: [{ at, removed }] }`의 판. 모르는 판은 읽지도 덮어쓰지도 않는다. */
const NOTE_VERSION = 2;

/** 표시가 하나뿐이던 판(W-5b) `{ v, at, removed }`. 표시 하나로 읽고, 다음에 쓸 때 새 판으로 적는다. */
const NOTE_VERSION_WITH_ONE_MARK = 1;

type SessionPlace = Omit<Place, "examId">;

/** 목록에 있는 회차의 한 교시. 값은 모두 서버(쪽)에서 온다. */
export interface RecordSession extends SessionPlace {
  /** `2026년 제37회 1차 1교시`. */
  title: string;
  minutes: number;
  /** `group`은 과목 묶음의 차례다. */
  subjects: readonly (Subject & { group: number })[];
  /** 교시 쪽과 푸는 화면의 주소. 열 수 없는 회차면 null이다. */
  sessionPath: string | null;
  cbtPath: string | null;
}

/** 한 교시의 기록. */
export interface SessionRecord {
  session: RecordSession;
  /** 새것부터. */
  attempts: readonly Attempt[];
  /** `session.subjects`의 차례 그대로다. */
  subjects: readonly SubjectRecord[];
}

/** 한 교시의 한 과목의 기록. */
export interface SubjectRecord<S extends Subject = RecordSession["subjects"][number]> {
  subject: S;
  /** 이 과목을 푼 풀이가 있는가(채점하지 못한 것도 친다). */
  tried: boolean;
  /** 이 과목을 푼 채점된 마지막 풀이와 거기서 맞은 문항 수. 정답률과 오답노트의 기준이다. */
  last: (Attempt & { correct: number }) | undefined;
  /** `last`에서 틀렸거나 답하지 않은 이 과목의 문항. 점수만 아는 풀이면 null이다. */
  missed: readonly number[] | null;
  /** `missed` 가운데 노트에서 뺀 것. */
  removed: readonly number[];
}

/** 한 교시의 기록을 읽는 데 드는 것. */
export interface SessionShape<S extends Subject = Subject> extends Place {
  minutes: number;
  subjects: readonly S[];
}

/** 목록에 없는 교시의 기록. 과목을 몰라 맞은 수의 합만 안다. */
export interface UnlistedRecord extends SessionPlace {
  attempts: readonly AttemptTotal[];
}

export interface ExamRecord {
  /** 풀이가 있는 교시만. 받은 교시의 순서 그대로다. */
  sessions: readonly SessionRecord[];
  unlisted: readonly UnlistedRecord[];
}

/** 저장된 글의 뺀 표시들을 살피지 않고 꺼낸다. 깨진 글은 비어 있고, 모르는 판이면 덮지 않게 null이다. */
function marksOf(text: string | null | undefined): unknown[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text ?? "null");
  } catch {
    return [];
  }
  if (!isRecord(data) || !("v" in data)) return [];
  if (data.v === NOTE_VERSION_WITH_ONE_MARK) return isMs(data.at) ? [{ at: data.at, removed: data.removed }] : [];
  if (data.v !== NOTE_VERSION) return null;
  return Array.isArray(data.marks) ? data.marks : [];
}

/** 풀이 `at`에서 뺀 문항의 번호. */
function removedAt(marks: readonly unknown[], at: number): number[] {
  return marks.flatMap((mark) =>
    isRecord(mark) && mark.at === at && Array.isArray(mark.removed) ? mark.removed.filter((number) => isMs(number)) : [],
  );
}

function readSubject<S extends Subject>(
  subject: S,
  index: number,
  attempts: readonly Attempt[],
  marks: readonly unknown[],
): SubjectRecord<S> {
  const solved = attempts.filter(({ answers }) => !isSkipped(subject, answers));
  const last = solved.find((attempt): attempt is Attempt & { result: AttemptResult } => attempt.result !== undefined);
  if (last === undefined) return { subject, tried: solved.length > 0, last, missed: null, removed: [] };
  const missed = last.result.missed?.filter((number) => number >= subject.from && number <= subject.to) ?? null;
  const removed = removedAt(marks, last.at).filter((number) => missed?.includes(number));
  return { subject, tried: true, last: { ...last, correct: last.result.correct[index] }, missed, removed };
}

/** 저장된 글들(열쇠 → 글)에서 한 교시의 풀이와 과목마다의 기록을 읽는다. */
export function readSession<S extends Subject>(
  texts: Readonly<Record<string, string>>,
  session: SessionShape<S>,
): { attempts: readonly Attempt[]; subjects: readonly SubjectRecord<S>[] } {
  const { subjects, minutes } = session;
  const attempts = parseLog(texts[logKey(session)] ?? null, subjects, minutes * 60_000);
  const marks = marksOf(texts[noteKey(session)]) ?? [];
  return { attempts, subjects: subjects.map((subject, i) => readSubject(subject, i, attempts, marks)) };
}

/** 한 교시의 노트에 남은 문항(틀렸거나 답하지 않았고 빼지 않은 것). 번호가 커지는 순서다. */
export function notedNumbers(subjects: readonly SubjectRecord<Subject>[]): number[] {
  return subjects
    .flatMap(({ missed, removed }) => missed?.filter((number) => !removed.includes(number)) ?? [])
    .sort((a, b) => a - b);
}

/** 저장된 글들(열쇠 → 글)에서 한 종목의 기록을 읽는다. */
export function readRecord(
  texts: Readonly<Record<string, string>>,
  examId: string,
  sessions: readonly RecordSession[],
): ExamRecord {
  const found = sessions.map((session): SessionRecord => ({ session, ...readSession(texts, { ...session, examId }) }));
  const listed = new Set(sessions.map((session) => logKey({ ...session, examId })));
  const unlisted = Object.entries(texts).flatMap(([key, text]) => {
    const place = listed.has(key) ? null : placeOf("log", examId, key);
    const attempts = place === null ? [] : parseTotals(text);
    return place === null || attempts.length === 0 ? [] : [{ ...place, attempts }];
  });
  return {
    sessions: found.filter(({ attempts }) => attempts.length > 0),
    unlisted: unlisted.sort((a, b) => b.year - a.year || a.stage - b.stage || a.period - b.period),
  };
}

export interface SubjectRate {
  correct: number;
  /** 채점된 문항 수. 0이면 정답률이 없다. */
  count: number;
  /** 그 과목을 푼 풀이가 있는가(채점하지 못한 것도 친다). */
  tried: boolean;
  /** 채점된 과목이 둘 이상이고, 정답률이 가장 낮은 것이 이것 하나인가. */
  lowest: boolean;
}

/** 과목 묶음마다의 정답률. 교시의 과목마다 `last`만 셈한다. */
export function subjectRates(groupCount: number, records: readonly SessionRecord[]): SubjectRate[] {
  const rates = Array.from({ length: groupCount }, () => ({ correct: 0, count: 0, tried: false }));
  for (const { subject, tried, last } of records.flatMap(({ subjects }) => subjects)) {
    const rate = rates[subject.group];
    rate.tried ||= tried;
    if (last === undefined) continue;
    rate.correct += last.correct;
    rate.count += subject.to - subject.from + 1;
  }
  const graded = rates.filter(({ count }) => count > 0);
  const least = Math.min(...graded.map(({ correct, count }) => correct / count));
  const atLeast = graded.filter(({ correct, count }) => correct / count === least);
  return rates.map((rate) => ({ ...rate, lowest: graded.length > 1 && atLeast.length === 1 && atLeast[0] === rate }));
}

/** 제출한 풀이의 저장 값인가. 문항 수를 모르는(목록에 없는) 교시의 것도 가린다. */
function isSubmitted(text: string | null): boolean {
  try {
    const data: unknown = JSON.parse(text ?? "null");
    return isRecord(data) && isRecord(data.run) && data.run.state === "submitted";
  } catch {
    return false;
  }
}

export interface RecordStore {
  subscribe(listener: () => void): () => void;
  /** 이 종목의 지난 풀이와 뺀 표시: 열쇠 → 저장된 글을 JSON으로 적은 것(그대로면 같은 글자다). 저장소가 막혔으면 빈 글자다. */
  getSnapshot(): string;
  getServerSnapshot(): null;
  /** 풀이 `at`에서 뺀 문항의 번호를 바꾼다. 다른 풀이의 표시는 그대로 둔다. 적지 못했으면 false다. */
  editNote(place: SessionPlace, at: number, change: (removed: readonly number[]) => readonly number[]): boolean;
  /** 이 종목의 지난 풀이, 뺀 표시, 제출한 결과를 지운다. 제출하지 않은 풀이는 남는다. 다 지우지 못했으면 false다. */
  clear(): boolean;
}

/** 한 종목의 기록을 `localStorage`에서 읽고 화면에 알리는 저장소. React의 `useSyncExternalStore`에 그대로 넣는다. */
export function createRecordStore(examId: string): RecordStore {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const keys = () =>
    Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i) ?? "").sort();
  const isKept = (key: string) => placeOf("log", examId, key) !== null || placeOf("note", examId, key) !== null;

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
      try {
        const kept = keys().filter(isKept);
        return JSON.stringify(Object.fromEntries(kept.map((key) => [key, window.localStorage.getItem(key) ?? ""])));
      } catch {
        return "";
      }
    },
    getServerSnapshot: () => null,
    editNote(place, at, change) {
      const key = noteKey({ ...place, examId });
      try {
        // 쓰기 직전에 다시 읽어, 다른 탭에서 뺀 것을 지우지 않는다.
        const marks = marksOf(window.localStorage.getItem(key));
        if (marks === null) return false;
        const before = removedAt(marks, at);
        const removed = Array.from(new Set(change(before))).sort((a, b) => a - b);
        // 바뀌는 것이 없으면 쓰지 않는다. 새 풀이를 모르는 탭의 "되돌리기"가 빈 표시를 남기지 않는다.
        if (String(removed) !== String(before)) {
          const others = marks.filter((mark) => !(isRecord(mark) && mark.at === at));
          window.localStorage.setItem(key, JSON.stringify({ v: NOTE_VERSION, marks: [...others, { at, removed }] }));
        }
      } catch {
        return false;
      }
      notify();
      return true;
    },
    clear() {
      let cleared = true;
      try {
        const isResult = (key: string) =>
          placeOf("progress", examId, key) !== null && isSubmitted(window.localStorage.getItem(key));
        const all = keys();
        // 제출한 결과부터 지운다. 그것만 남으면 푸는 화면을 열 때 지운 기록이 되살아난다.
        for (const key of [...all.filter(isResult), ...all.filter(isKept)]) window.localStorage.removeItem(key);
      } catch {
        cleared = false;
      }
      notify();
      return cleared;
    },
  };
}
