import { parseProgress } from "./progress.ts";
import { remaining, type Run } from "./run.ts";

// 풀던 것(W-17): 시작했고 제출하지 않은 풀이. 홈이 읽는다. 읽기만 하고 쓰지 않는다.

function stateText(run: Run, now: number, limit: number): string {
  if (run.state === "paused") return "멈춤";
  const left = remaining(run, now, limit);
  if (left === null) return "시간 없이 푸는 중";
  return left === 0 ? "시험 시간 끝남" : "시간이 가고 있습니다";
}

/** 저장된 글이 풀던 것이면 답한 문항 수와 `now`의 상태를 적은 글. 아니면(시작 전, 제출함, 읽지 못하는 값) null이다. */
export function ongoingText(text: string | null, questionCount: number, limit: number, now: number): string | null {
  const progress = parseProgress(text, questionCount, limit);
  if (progress === null || progress.run === null || progress.run.state === "submitted") return null;
  return `답한 문항 ${Object.keys(progress.answers).length}개, ${stateText(progress.run, now, limit)}`;
}
