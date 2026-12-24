import type { Exam, Session } from "./types.ts";

/**
 * 문항 식별자 `<종목>-<연도>-<차수>-<교시>-<번호>`를 돌려준다(예: `gongin-2026-1-1-40`).
 * 문항 번호가 교시마다 1번부터 다시 시작하므로 교시까지 들어간다. 형별은 넣지 않는다(회차마다 한 형만 옮긴다).
 * 교시 파일을 그대로 넘겨도 된다.
 */
export function questionId(
  head: { exam: Pick<Exam, "id" | "year">; session: Pick<Session, "stage" | "period"> },
  number: number,
): string {
  return `${head.exam.id}-${head.exam.year}-${head.session.stage}-${head.session.period}-${number}`;
}
