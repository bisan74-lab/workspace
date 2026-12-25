import { EMPTY_PROGRESS, parseProgress, type Progress, serializeProgress } from "./progress.ts";

// 풀이 하나를 `localStorage`에 두고 화면에 알리는 저장소(W-2b-1). React의 `useSyncExternalStore`에 그대로 넣는다.
//
// - 답은 쓸 때마다 저장을 다시 읽어 바뀐 문항만 합친다. 메모리의 답을 통째로 쓰면 다른 탭에서 고른 답을 지운다.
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
  /** 이 교시의 저장만 지우고 처음 상태로 돌아간다. */
  reset(): void;
}

const SERVER_STATE: ProgressState = { ...EMPTY_PROGRESS, ready: false, saved: true };

export function createProgressStore(key: string, questionCount: number): ProgressStore {
  const listeners = new Set<() => void>();
  let state: ProgressState | null = null;

  /** 저장소에 있는 풀이. 막혀 있으면 undefined. 이름을 읽는 것만으로 던지는 브라우저가 있어 그것까지 감싼다. */
  function read(): Progress | null | undefined {
    try {
      return parseProgress(window.localStorage.getItem(key), questionCount);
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

  function update(change: (answers: Record<number, number>) => void, current = snapshot().current): void {
    const before = snapshot();
    const stored = before.saved ? read() : undefined;
    const answers = { ...(stored === undefined ? before.answers : stored?.answers) };
    change(answers);
    const saved = stored !== undefined && write(serializeProgress({ answers, current }));
    set({ answers, current, ready: true, saved });
  }

  /** 다른 탭이 바꾼 답을 받아 온다. */
  function refresh(): void {
    const before = snapshot();
    const stored = before.saved ? read() : undefined;
    if (stored !== undefined) set({ ...before, answers: stored?.answers ?? {} });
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
      update((answers) => {
        answers[question] = choice;
      }),
    clear: (question) =>
      update((answers) => {
        delete answers[question];
      }),
    adopt(picked) {
      if (Object.keys(picked).every((question) => Number(question) in snapshot().answers)) return;
      update((answers) => {
        for (const [question, choice] of Object.entries(picked)) answers[Number(question)] ??= choice;
      });
    },
    move: (question) => update(() => {}, question),
    reset() {
      set({ ...EMPTY_PROGRESS, ready: true, saved: write(null) });
    },
  };
}
