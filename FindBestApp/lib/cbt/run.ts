import type { Result } from "./grade.ts";

// 시작한 풀이의 상태와 시계(W-2b-2). 지금 시각을 받는 순수 함수만 둔다. 시각과 길이는 모두 밀리초다.
//
// 시간은 벽시계로 잰다: 끝나는 때를 적어 두고 볼 때마다 지금 시각을 뺀다. 째깍 수를 세면 숨은 탭과 닫은 쪽에서 틀어진다.

export type Run =
  /** 시간을 재는 중. 끝나는 때가 지났어도 사람이 고를 때까지 이 상태다. */
  | { state: "running"; endsAt: number }
  /** 멈춤. 멈춘 때의 남은 시간을 들고 있다. */
  | { state: "paused"; left: number }
  /** 시간이 끝난 뒤 시간 없이 계속 푸는 중. */
  | { state: "over" }
  /** 처음부터 시간 없이 푸는 중. */
  | { state: "untimed" }
  /**
   * 제출함. `elapsed`는 시간을 잰 동안(멈춘 동안은 뺀다)이고, 시간 없이 풀었으면 null이다. `late`는 시간이 끝난 뒤 제출했는가.
   * `result`는 채점한 것이다. 아직 채점하지 못했으면 없다.
   */
  | { state: "submitted"; at: number; elapsed: number | null; late: boolean; result?: Result };

/** 남은 시간. 기기의 시계를 바꿔도 0보다 작거나 시험 시간보다 크지 않다. 시간을 재지 않는 상태면 null. */
export function remaining(run: Run | null, now: number, limit: number): number | null {
  if (run?.state === "running") return Math.min(Math.max(run.endsAt - now, 0), limit);
  if (run?.state === "paused") return run.left;
  if (run?.state === "over") return 0;
  return null;
}

// 상태를 바꾸는 함수들. 그 일을 할 수 없는 상태면 받은 것을 그대로 돌려준다(다른 탭이 먼저 바꾼 때 등).

export function startRun(run: Run | null, timed: boolean, now: number, limit: number): Run {
  return run ?? (timed ? { state: "running", endsAt: now + limit } : { state: "untimed" });
}

export function pauseRun(run: Run | null, now: number, limit: number): Run | null {
  const left = remaining(run, now, limit);
  return run?.state === "running" && left ? { state: "paused", left } : run;
}

export function resumeRun(run: Run | null, now: number): Run | null {
  return run?.state === "paused" ? { state: "running", endsAt: now + run.left } : run;
}

/** 시간이 끝난 뒤에만 된다. */
export function continueAfterEnd(run: Run | null, now: number, limit: number): Run | null {
  return run?.state === "running" && remaining(run, now, limit) === 0 ? { state: "over" } : run;
}

export function submitRun(run: Run | null, now: number, limit: number): Run | null {
  if (run === null || run.state === "submitted") return run;
  const left = remaining(run, now, limit);
  return { state: "submitted", at: now, elapsed: left === null ? null : limit - left, late: left === 0 };
}

/** 시계의 글 `70:00`. 초는 올린다: 시작하면 시험 시간이 그대로 보이고, 정말 끝났을 때만 `00:00`이다. */
export function clockLabel(left: number): string {
  const seconds = Math.ceil(left / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

/** 걸린 시간의 글 `73분 20초`, `100분`, `12초`. */
export function elapsedLabel(elapsed: number): string {
  const seconds = Math.floor(elapsed / 1000);
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  return [minutes > 0 ? `${minutes}분` : "", rest > 0 || minutes === 0 ? `${rest}초` : ""].filter(Boolean).join(" ");
}

/** 제출한 풀이의 걸린 시간을 적는 문장. */
export function elapsedText({ elapsed, late }: { elapsed: number | null; late: boolean }): string {
  if (elapsed === null) return "시간 없이 풀었습니다.";
  const text = `걸린 시간 ${elapsedLabel(elapsed)}`;
  return late ? `${text}. 시험 시간이 끝난 뒤에 제출해 시험 시간으로 적었습니다.` : text;
}
