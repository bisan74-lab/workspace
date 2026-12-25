import type { Result } from "./grade.ts";
import { EMPTY_PROGRESS, parseProgress, type Progress, serializeProgress } from "./progress.ts";
import { continueAfterEnd, pauseRun, resumeRun, type Run, startRun, submitRun } from "./run.ts";

// 풀이 하나를 `localStorage`에 두고 화면에 알리는 저장소(W-2b-1, W-2b-2, W-3a). React의 `useSyncExternalStore`에 그대로 넣는다.
//
// - 쓸 때마다 저장을 다시 읽어 바뀐 것만 합친다. 메모리의 것을 통째로 쓰면 다른 탭에서 고른 답이나 제출을 지운다.
// - 제출한 풀이는 바뀌지 않는다. 다른 탭에서 제출한 것도 같다. 채점 결과를 적는 것(`record`)과 `reset`으로 지우는 것만 된다.
// - 보고 있는 문항은 탭마다 따로다. 저장의 것은 처음 열 때만 읽는다(다른 탭이 넘길 때 이 탭까지 넘어가지 않게).
// - 저장소가 막혀 있으면(읽기나 쓰기가 던지면) 그때부터 메모리에만 두고 `saved`를 false로 알린다.

export interface ProgressState extends Progress {
  /** 저장을 읽었는가. 서버에서 그린 것과 하이드레이션 때의 첫 그리기에서만 false다. */
  ready: boolean;
  /** 고른 답이 이 브라우저에 저장되고 있는가. */
  saved: boolean;
}

export interface ProgressStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ProgressState;
  getServerSnapshot(): ProgressState;
  /** 보기를 고른다. */
  choose(question: number, choice: number): void;
  /** 고른 답을 지운다. */
  clear(question: number): void;
  /** 자바스크립트가 붙기 전에 화면에서 고른 답을 받는다. 저장에 이미 답이 있는 문항은 저장이 이긴다. */
  adopt(picked: Readonly<Record<number, number>>): void;
  /** 보고 있는 문항을 바꾼다. */
  move(question: number): void;
  /** 풀이를 시작한다. 고른 답과 보던 문항은 그대로 둔다. */
  start(timed: boolean): void;
  pause(): void;
  resume(): void;
  /** 시간이 끝난 뒤 시간 없이 계속 푼다. */
  continueUntimed(): void;
  submit(): void;
  /**
   * 제출한 것을 저장하지 못해 남은, 제출하기 전의 값을 지운다. 지난 풀이에 적힌 뒤에 부른다.
   * 두면 새로 고친 뒤 같은 답을 다시 제출해 지난 풀이에 둘이 쌓인다.
   */
  dropLeftover(): void;
  /** 제출한 풀이를 채점해 결과를 적는다. 저장된 답으로 셈한다. 제출한 풀이가 아니면 아무것도 바꾸지 않는다. */
  record(grade: (answers: Progress["answers"]) => Result): void;
  /** 이 교시의 저장만 지우고 처음 상태로 돌아간다. */
  reset(): void;
}

const SERVER_STATE: ProgressState = { ...EMPTY_PROGRESS, ready: false, saved: true };

/** 풀이 하나의 저장소를 만든다. `limit`은 시험 시간(밀리초)이다. */
export function createProgressStore(key: string, questionCount: number, limit: number): ProgressStore {
  const listeners = new Set<() => void>();
  let state: ProgressState | null = null;
  /** 제출한 것을 저장하지 못한 때 저장에 남은 글. */
  let leftover: string | null = null;

  /** 저장소에 있는 풀이. 막혀 있으면 undefined. 이름을 읽는 것만으로 던지는 브라우저가 있어 그것까지 감싼다. */
  function read(): Progress | null | undefined {
    try {
      return parseProgress(window.localStorage.getItem(key), questionCount, limit);
    } catch {
      return undefined;
    }
  }

  function snapshot(): ProgressState {
    if (state === null) {
      const stored = read();
      state = { ...(stored ?? EMPTY_PROGRESS), ready: true, saved: stored !== undefined };
    }
    return state;
  }

  function set(next: ProgressState): void {
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** `text`가 null이면 지운다. 저장했으면 true. */
  function write(text: string | null): boolean {
    try {
      if (text === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  }

  /** 저장을 다시 읽어 `change`를 하고 쓴다. 제출한 풀이도 바꾼다. */
  function rewrite(change: (progress: Progress) => Progress): void {
    const before = snapshot();
    const stored = before.saved ? read() : undefined;
    const base: Progress =
      stored === undefined ? before : stored === null ? EMPTY_PROGRESS : { ...stored, current: before.current };
    const { answers, current, run } = change(base);
    const saved = stored !== undefined && write(serializeProgress({ answers, current, run }));
    set({ answers, current, run, ready: true, saved });
  }

  function update(change: (progress: Progress) => Progress): void {
    rewrite((progress) => (progress.run?.state === "submitted" ? progress : change(progress)));
  }

  function updateRun(change: (run: Run | null, now: number, limit: number) => Run | null): void {
    update((progress) => ({ ...progress, run: change(progress.run, Date.now(), limit) }));
  }

  /** 다른 탭이 바꾼 답과 상태를 받아 온다. */
  function refresh(): void {
    const before = snapshot();
    const stored = before.saved ? read() : undefined;
    if (stored === undefined) return;
    set({ ...before, ...(stored === null ? EMPTY_PROGRESS : { ...stored, current: before.current }) });
  }

  // `key`가 null이면 저장소를 통째로 비운 것이다.
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) refresh();
  };
  // 뒤로 가기 캐시에서 나온 쪽에는 그 사이의 `storage` 이벤트가 오지 않는다.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) refresh();
  };

  return {
    subscribe(listener) {
      if (listeners.size === 0) {
        window.addEventListener("storage", onStorage);
        window.addEventListener("pageshow", onPageShow);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        window.removeEventListener("storage", onStorage);
        window.removeEventListener("pageshow", onPageShow);
      };
    },
    getSnapshot: snapshot,
    getServerSnapshot: () => SERVER_STATE,
    choose: (question, choice) =>
      update((progress) => ({ ...progress, answers: { ...progress.answers, [question]: choice } })),
    clear: (question) =>
      update((progress) => {
        const answers = { ...progress.answers };
        delete answers[question];
        return { ...progress, answers };
      }),
    adopt(picked) {
      if (Object.keys(picked).every((question) => Number(question) in snapshot().answers)) return;
      update((progress) => ({ ...progress, answers: { ...picked, ...progress.answers } }));
    },
    move: (question) => update((progress) => ({ ...progress, current: question })),
    start: (timed) => updateRun((run, now, limit) => startRun(run, timed, now, limit)),
    pause: () => updateRun(pauseRun),
    resume: () => updateRun(resumeRun),
    continueUntimed: () => updateRun(continueAfterEnd),
    submit() {
      const wasSaved = snapshot().saved;
      updateRun(submitRun);
      const before = wasSaved && !snapshot().saved ? read() : null;
      if (before && before.run?.state !== "submitted") leftover = window.localStorage.getItem(key);
    },
    dropLeftover() {
      try {
        // 그 사이 다른 탭이 바꾼 값이면 두어야 한다.
        if (leftover !== null && window.localStorage.getItem(key) === leftover) window.localStorage.removeItem(key);
      } catch {
        // 지우지 못하면 남는다. 잃는 것은 없다.
      }
      leftover = null;
    },
    record: (grade) =>
      rewrite(({ run, ...progress }) => ({
        ...progress,
        run: run?.state === "submitted" ? { ...run, result: grade(progress.answers) } : run,
      })),
    reset() {
      set({ ...EMPTY_PROGRESS, ready: true, saved: write(null) });
    },
  };
}
