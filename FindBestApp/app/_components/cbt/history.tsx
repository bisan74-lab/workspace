import { numberLabel, scoreSubjects, type SubjectScore } from "@/lib/cbt/grade";
import type { Attempt } from "@/lib/cbt/log";
import { elapsedText } from "@/lib/cbt/run";
import type { Passing, Subject } from "@/lib/content";

/** 시작 화면과 결과 화면에 보이는 풀이의 수. */
const SHOWN = 5;

/** 제출한 날. 기기의 시간대로 적는다. */
export function dateLabel(at: number): string {
  const date = new Date(at);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** 점수 아래의 짧은 글: 전항 정답인데 답하지 않은 문항이 있는 풀이에만 있다. */
export function VoidUnanswered({ count }: { count: number }) {
  return count === 0 ? null : <p className="text-sm">{`전항 정답 ${count}개에 답하지 않아 틀린 것으로 셈함`}</p>;
}

/** 결과 화면의 과목 하나. 풀지 않은 과목에는 이름과 그 말만 있다. 지난 풀이의 `AttemptItem`과 같은 점수를 같은 말로 적는다. */
export function SubjectItem({ subject, subjectMin }: { subject: SubjectScore; subjectMin: number }) {
  const { name, correct, count, score, failed, skipped } = subject;
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-neutral-300 p-3 tabular-nums dark:border-neutral-700">
      <h3 className="leading-snug font-semibold">{name}</h3>
      {skipped ? (
        <p>풀지 않음</p>
      ) : (
        <>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-xl font-bold">{`${numberLabel(score)}점`}</span>{" "}
            <span className={failed ? "font-bold underline underline-offset-4" : ""}>
              {failed ? `과락(${subjectMin}점 미만)` : "과락 아님"}
            </span>
          </p>
          <p className="text-sm">{`맞은 문항 ${correct}/${count}, 정답률 ${numberLabel((correct / count) * 100)}%`}</p>
        </>
      )}
    </li>
  );
}

/** 지난 풀이(W-5a). 새것부터 다섯 개까지 보인다. `current`면 지금 보고 있는 풀이가 목록에 없다. */
export function PastAttempts({
  attempts,
  subjects,
  passing,
  current = false,
}: {
  attempts: readonly Attempt[];
  subjects: readonly Subject[];
  passing: Passing;
  current?: boolean;
}) {
  if (attempts.length === 0) return null;
  return (
    <section aria-labelledby="history-heading" className="flex flex-col gap-2 tabular-nums">
      <h3 id="history-heading" className="font-semibold">
        지난 풀이
      </h3>
      {attempts.length <= SHOWN ? null : (
        <p className="text-sm">
          {`${current ? `이번 풀이까지 모두 ${attempts.length + 1}` : `모두 ${attempts.length}`}번 풀었습니다. 최근 ${SHOWN}개를 보입니다.`}
        </p>
      )}
      <ol className="flex flex-col gap-2">
        {attempts.slice(0, SHOWN).map((attempt) => (
          <AttemptItem key={attempt.at} attempt={attempt} subjects={subjects} passing={passing} />
        ))}
      </ol>
    </section>
  );
}

/** 지난 풀이 하나. 기록 쪽도 쓴다. */
export function AttemptItem({ attempt, subjects, passing }: { attempt: Attempt; subjects: readonly Subject[]; passing: Passing }) {
  const scores = attempt.result === undefined ? null : scoreSubjects(subjects, attempt.answers, attempt.result, passing);
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-neutral-300 p-3 leading-snug dark:border-neutral-700">
      <p className="font-semibold">{dateLabel(attempt.at)}</p>
      {scores === null ? (
        <p>채점하지 못함</p>
      ) : (
        scores.map(({ name, score, skipped }, index) => (
          // 글자를 크게 키워 나란히 들어가지 않으면 점수가 다음 줄로 간다.
          <p key={index} className="flex flex-wrap items-start gap-x-3">
            <span className="grow basis-48">{name}</span> <span className="shrink-0">{skipped ? "풀지 않음" : `${numberLabel(score)}점`}</span>
          </p>
        ))
      )}
      {scores === null ? null : <VoidUnanswered count={attempt.result?.voidUnanswered ?? 0} />}
      <p className="text-sm text-neutral-600 dark:text-neutral-400">{elapsedText(attempt)}</p>
    </li>
  );
}
