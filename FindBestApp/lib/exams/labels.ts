import { periodLabel } from "../content/fields.ts";
import type { Passing } from "../content/index.ts";

// 화면에 찍는 짧은 글. 값과 낱말을 한 문자열로 만들어 준다.
// 화면 조각에서 `{year}년 제{round}회`처럼 따로 넣으면 미리 만든 HTML에 `<!-- -->`가 끼어
// `2026년 제37회` 같은 글자열이 이어지지 않는다(docs/facts.md "화면을 만들기 전에 확인한 것").
// 이 모듈은 파일을 읽지 않는다.

/** `2026년 제37회`. */
export function roundTitle(round: { year: number; round: number }): string {
  return `${round.year}년 제${round.round}회`;
}

/** `1차 1교시`. 교시 이름을 쓰지 않는 해(`periodNames: false`)의 교시면 `1차`. */
export function sessionTitle(session: { stage: number; period: number; periodNames?: false }): string {
  if (session.periodNames === false) return `${session.stage}차`;
  return periodLabel(session.stage, session.period);
}

/** `200문항`. */
export function questionCountLabel(count: number): string {
  return `${count}문항`;
}

/** `1개 회차`. */
export function roundCountLabel(count: number): string {
  return `${count}개 회차`;
}

/** `100분`. */
export function minutesLabel(minutes: number): string {
  return `${minutes}분`;
}

/** `1~40번`. */
export function numberRangeLabel(range: { from: number; to: number }): string {
  return `${range.from}~${range.to}번`;
}

/** `과목마다 100점 만점에 40점 이상, 전 과목 평균 60점 이상`. 차수별로 묶는 방법은 말하지 않는다(종목 정의에 없다). */
export function passingLabel(passing: Passing): string {
  return `과목마다 ${passing.subjectFullScore}점 만점에 ${passing.subjectMin}점 이상, 전 과목 평균 ${passing.averageMin}점 이상`;
}

/** 무료 회차와 잠긴 회차를 가르는 표시의 글자. 색이 없어도 글자로 구분된다. */
export function accessLabel(round: { free: boolean }): string {
  return round.free ? "무료" : "이용권";
}

/** 주소 `/<종목>`. */
export function examPath(examId: string): string {
  return `/${examId}`;
}

/** 주소 `/<종목>/<연도>`. */
export function roundPath(round: { examId: string; year: number }): string {
  return `/${round.examId}/${round.year}`;
}

/** 주소의 교시 마디 `<차수>-<교시>`(예: `1-1`). 교시 파일의 이름과 같다. */
export function sessionSegment(session: { stage: number; period: number }): string {
  return `${session.stage}-${session.period}`;
}

/** 주소 `/<종목>/<연도>/<차수>-<교시>`. */
export function sessionPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${roundPath(round)}/${sessionSegment(session)}`;
}

/** 푸는 화면의 주소 `/<종목>/<연도>/<차수>-<교시>/cbt`. */
export function cbtPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${sessionPath(round, session)}/cbt`;
}

/** 정답 파일의 주소 `/<종목>/<연도>/<차수>-<교시>/answers.json`. 푸는 화면이 제출한 뒤에만 받는다. */
export function answersPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${sessionPath(round, session)}/answers.json`;
}
