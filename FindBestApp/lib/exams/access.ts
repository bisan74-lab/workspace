import { canOpen } from "../entitlement.ts";
import type { PublicExam, PublicRound } from "./catalog.ts";

// 회차를 누구에게나 똑같이 보이는 셋으로 가른다(M-2). 화면의 글과 링크를 정할 뿐, 문항을 내줄지는 여기서 정하지 않는다
// (그것은 `catalog.ts`의 `findLocked…`가 요청의 이용권으로 정한다).

/** `free`: 무료 회차. `pass`: 이용권이 있으면 열리는 회차. `unopened`: 이용권이 있어도 열리지 않는 회차. */
export type Access = "free" | "pass" | "unopened";

/**
 * 그 종목의 이용권이 있다고 치고 `canOpen`에 물어 가른다. 열린 회차 목록을 따로 읽지 않으므로 실제 판정과 어긋나지 않는다.
 * 묻는 데 쓰는 이용권은 기한이 1970년이라 실제 판정에서는 아무것도 열지 못한다.
 */
export function accessOf(round: Pick<PublicRound, "examId" | "year" | "free">): Access {
  if (round.free) return "free";
  return canOpen(round, [{ examId: round.examId, expiresAt: 1 }], 0) ? "pass" : "unopened";
}

/** 이용권으로 여는 회차: 열린 회차 목록과 자료에 모두 있는 것만. 연도가 큰 것부터다. */
export function passRounds(exam: PublicExam): readonly PublicRound[] {
  return exam.rounds.filter((round) => accessOf(round) === "pass");
}
