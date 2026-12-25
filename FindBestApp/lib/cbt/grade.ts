import type { Passing, Subject } from "../content/index.ts";

// 채점(W-3a, W-3b). 브라우저에서 도는 순수 함수만 둔다. 과목·만점·기준값은 모두 받은 것을 쓴다.
//
// - 고른 답이 그 문항의 정답에 들어 있으면 맞다(복수 정답은 그 가운데 하나, 전항 정답은 아무거나).
// - 답하지 않은 문항은 틀린 것으로 친다. 전항 정답인 문항도 그렇다. 공단이 그런 문항을 어떻게 채점하는지는 확인하지 못했으므로
//   (docs/facts.md "질문 6. 채점의 사실") 몇 개인지 세어 화면이 알리게 한다.

/** 정답 파일의 `answers`. 문항 번호 순이고, 문항마다 맞는 것으로 치는 보기 번호들이다. */
export type AnswerKey = readonly (readonly number[])[];

/** 채점해서 저장하는 값. 점수와 판정은 여기서 다시 셈한다. */
export interface Result {
  /** 과목 순서대로 맞은 문항 수. */
  correct: readonly number[];
  /** 전항 정답인데 답하지 않아 틀린 것으로 센 문항 수. */
  voidUnanswered: number;
}

export interface SubjectScore {
  name: string;
  correct: number;
  count: number;
  score: number;
  /** 과락인가(과목마다 넘어야 하는 점수보다 낮은가). */
  failed: boolean;
}

export interface Judgement {
  average: number;
  passed: boolean;
}

/** 문항 하나의 채점. 답하지 않은 문항은 점수에서는 틀린 것과 같고 화면에서는 따로 보인다. */
export type Outcome = "correct" | "wrong" | "unanswered";

const CHOICES = [1, 2, 3, 4, 5];

/** 전항 정답인가(어느 보기를 골라도 맞는가). */
export function acceptsAll(accepted: readonly number[]): boolean {
  return CHOICES.every((choice) => accepted.includes(choice));
}

export function outcomeOf(accepted: readonly number[], choice: number | undefined): Outcome {
  if (choice === undefined) return "unanswered";
  return accepted.includes(choice) ? "correct" : "wrong";
}

/** 그 채점이 나온 문항의 번호들. */
export function numbersWith(
  key: AnswerKey,
  answers: Readonly<Record<number, number>>,
  outcomes: readonly Outcome[],
): number[] {
  return key.flatMap((accepted, i) => (outcomes.includes(outcomeOf(accepted, answers[i + 1])) ? [i + 1] : []));
}

/** 받은 정답 파일을 읽는다. 꼴이 다르거나 정답 수가 문항 수와 다르면 null이다(모자란 정답으로 채점하지 않는다). */
export function parseAnswerKey(value: unknown, questionCount: number): AnswerKey | null {
  const answers: unknown = typeof value === "object" && value !== null && "answers" in value ? value.answers : null;
  if (!Array.isArray(answers) || answers.length !== questionCount) return null;
  const isAccepted = (accepted: unknown): accepted is number[] =>
    Array.isArray(accepted) && accepted.length > 0 && accepted.every((choice) => CHOICES.includes(choice));
  return answers.every(isAccepted) ? answers : null;
}

export function gradeAnswers(
  subjects: readonly Subject[],
  answers: Readonly<Record<number, number>>,
  key: AnswerKey,
): Result {
  const correct = numbersWith(key, answers, ["correct"]);
  const unanswered = numbersWith(key, answers, ["unanswered"]);
  return {
    correct: subjects.map(({ from, to }) => correct.filter((number) => number >= from && number <= to).length),
    voidUnanswered: unanswered.filter((number) => acceptsAll(key[number - 1])).length,
  };
}

/** 과목마다의 점수. 저장된 결과가 이 과목들의 것이 아니면(과목 수나 문항 수가 맞지 않으면) null이다. */
export function scoreSubjects(
  subjects: readonly Subject[],
  { correct }: Result,
  passing: Passing,
): SubjectScore[] | null {
  if (correct.length !== subjects.length) return null;
  const scores = subjects.map(({ name, from, to }, i) => {
    const count = to - from + 1;
    const score = (correct[i] * passing.subjectFullScore) / count;
    return { name, correct: correct[i], count, score, failed: score < passing.subjectMin };
  });
  return scores.every((subject) => subject.correct <= subject.count) ? scores : null;
}

/** 한 차수의 합격 기준. `scores`는 그 차수의 모든 과목이다. 나눈 평균이 아니라 합으로 견준다(나누면 소수가 끝없이 이어진다). */
export function judgeStage(scores: readonly SubjectScore[], passing: Passing): Judgement {
  const sum = scores.reduce((total, { score }) => total + score, 0);
  return {
    average: sum / scores.length,
    passed: sum >= passing.averageMin * scores.length && !scores.some(({ failed }) => failed),
  };
}

/** 화면에 적는 수. 소수 둘째 자리까지 반올림한다. 견줄 때는 쓰지 않는다. */
export function numberLabel(value: number): string {
  return String(Math.round(value * 100) / 100);
}
