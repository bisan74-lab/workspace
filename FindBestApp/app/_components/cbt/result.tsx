import { type ReactNode, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  type AnswerKey,
  gradeAnswers,
  isSkipped,
  judgeStage,
  numberLabel,
  parseAnswerKey,
  scoreSubjects,
  solvedNumbersWith,
  type SubjectScore,
} from "@/lib/cbt/grade";
import { parseProgress } from "@/lib/cbt/progress";
import type { Attempt, LogStore, Recorded } from "@/lib/cbt/log";
import { elapsedText, type Run } from "@/lib/cbt/run";
import type { ProgressStore } from "@/lib/cbt/store";
import type { Passing, Subject } from "@/lib/content";
import { BUTTON } from "./button";
import { PastAttempts, SubjectItem } from "./history";
import { NumberButtons } from "./number-buttons";

// 결과 화면(W-3a, W-3b). 정답은 이 화면이 뜰 때 한 번 받아 셈하고, 결과만 풀이의 저장 값에 적는다.
// 받지 못하면 0점으로 치지 않는다: 저장된 결과가 있으면 그것을, 없으면 채점하지 못했다는 글을 보인다.
// 틀린 문항의 번호는 정답을 받은 때만 보인다. 정답은 저장하지 않는다.
// 지난 풀이(W-5a)에는 이 화면이 뜰 때 적고, 정답을 받으면 결과를 채운다. "다시 풀기"는 기록을 책임지지 않는다.

/** 합격 기준을 함께 보는 한 차수. 값은 모두 서버(쪽)에서 온다. */
export interface Stage {
  stage: number;
  passing: Passing;
  /** 합격 기준을 말로 적은 것. */
  passingText: string;
  /** 그 해 그 차수의 모든 교시. 지금 푸는 교시도 들어 있다. 교시가 하나면 그것만으로 판정한다. */
  sessions: readonly { period: number; storageKey: string; minutes: number; subjects: readonly Subject[] }[];
}

type Submitted = Extract<Run, { state: "submitted" }>;

/** 이보다 오래 걸리면 받지 못한 것으로 친다. */
const FETCH_TIMEOUT = 15_000;

/** 정답을 받는다. 404면 "refused"이고, 그 밖에 요청이 실패하거나 온 것이 그 교시의 정답이 아니면 null이다. */
async function fetchAnswerKey(path: string, questionCount: number): Promise<AnswerKey | "refused" | null> {
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    if (response.status === 404) return "refused";
    return response.ok ? parseAnswerKey(await response.json(), questionCount) : null;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 지난 풀이에 적는다. 적혔으면 제출하기 전의 값이 진행 중인 풀이로 남지 않게 한다. */
function keep(log: LogStore, store: ProgressStore, own: Attempt, key: AnswerKey | null): void {
  log.record(own, key);
  if (log.getSnapshot().some(({ at }) => at === own.at)) store.dropLeftover();
}

/** 전항 정답인데 답하지 않은 문항이 점수에 어떻게 들었는지 알리는 글. */
function voidNote(count: number): string {
  return `전항 정답인 문항 ${count}개에 답하지 않아 틀린 것으로 셈했습니다. 실제 채점과 다를 수 있습니다.`;
}

/** 틀리거나 답하지 않은 문항이 없을 때의 글. 풀지 않은 과목이 있으면 모든 문항이라고 하지 않는다. */
export function allCorrectText(subjects: readonly Subject[], answers: Readonly<Record<number, number>>): string {
  return subjects.some((subject) => isSkipped(subject, answers))
    ? "푼 과목의 문항을 모두 맞혔습니다."
    : "모든 문항을 맞혔습니다.";
}

/** 다른 탭에서 채점한 것과, 뒤로 가기 캐시에 있는 동안 바뀐 것을 듣는다. */
function subscribe(look: () => void): () => void {
  window.addEventListener("storage", look);
  window.addEventListener("pageshow", look);
  return () => {
    window.removeEventListener("storage", look);
    window.removeEventListener("pageshow", look);
  };
}

export function ResultView({
  run,
  answers,
  total,
  store,
  log,
  past,
  recorded,
  answersPath,
  refused,
  storageKey,
  subjects,
  stage,
  notes,
  saved,
  show,
  onReview,
}: {
  run: Submitted;
  answers: Readonly<Record<number, number>>;
  total: number;
  store: ProgressStore;
  log: LogStore;
  /** 지금 보는 것을 뺀 지난 풀이. */
  past: readonly Attempt[];
  /** 지금 보는 결과가 지난 풀이에 적혔는가. */
  recorded: Recorded;
  /** 정답 파일의 주소. */
  answersPath: string;
  /** 정답 파일이 404일 때의 글. 없으면 다른 실패와 같은 글을 보인다. */
  refused?: string;
  storageKey: string;
  subjects: readonly Subject[];
  stage: Stage;
  /** 공단의 채점이 아니라는 말과 정답의 출처. */
  notes: ReactNode;
  /** 화면을 바꾸고 초점을 제목으로 보낸다. */
  show: (change: () => void) => void;
  /** 이 브라우저에 풀이가 저장되고 있는가. */
  saved: boolean;
  /** 채점한 문항을 연다. `all`이면 틀린 문항만 보던 것을 끄고 모든 문항을 다닌다. */
  onReview: (key: AnswerKey, number: number, all?: boolean) => void;
}) {
  const [grading, setGrading] = useState<"loading" | "failed" | "refused" | "done">("loading");
  const [attempt, setAttempt] = useState(0);
  const [answerKey, setAnswerKey] = useState<AnswerKey | null>(null);

  // 제출한 풀이는 바뀌지 않는다. 이 화면은 풀이마다(`key`) 새로 뜨므로 뜬 때의 것을 들고 있는다.
  const [own] = useState<Attempt>(() => ({
    at: run.at,
    elapsed: run.elapsed,
    late: run.late,
    answers,
    ...(run.result === undefined ? {} : { result: run.result }),
  }));

  // 그리기 전에 적어, 남기지 못했다는 글이 잠깐 보였다 사라지지 않게 한다.
  useLayoutEffect(() => keep(log, store, own, null), [log, store, own]);

  useEffect(() => {
    let live = true;
    void fetchAnswerKey(answersPath, total).then((answer) => {
      if (!live) return;
      const key = answer === "refused" ? null : answer;
      if (key !== null) {
        keep(log, store, own, key);
        store.record((picked) => gradeAnswers(subjects, picked, key));
      }
      setAnswerKey(key);
      setGrading(answer === null ? "failed" : answer === "refused" ? answer : "done");
    });
    return () => {
      live = false;
    };
  }, [attempt, answersPath, total, store, log, own, subjects]);

  const scores = run.result === undefined ? null : scoreSubjects(subjects, answers, run.result, stage.passing);
  const answered = Object.keys(answers).length;
  // 풀지 않은 과목은 과목의 칸이 말한다. 아래의 "답하지 않은 문항" 목록과 수가 같게 여기서도 뺀다.
  const solved = subjects.reduce((sum, subject) => sum + (isSkipped(subject, answers) ? 0 : subject.to - subject.from + 1), 0);
  const failed =
    scores === null
      ? "정답을 받지 못해 채점하지 못했습니다. 고른 답은 그대로 있습니다. 인터넷 연결을 확인하고 다시 채점해 주세요."
      : "정답을 다시 받지 못해 지난번에 채점한 점수를 보입니다.";
  const message = {
    loading: scores === null ? "채점하는 중입니다." : "",
    failed,
    refused: (scores === null ? refused : undefined) ?? failed,
    done: "채점했습니다.",
  }[grading];

  return (
    <>
      {/* 채점이 끝난 것은 점수로 보이므로 낭독기에만 알린다. */}
      <p role="status" className={grading === "done" ? "sr-only" : "leading-relaxed font-semibold empty:hidden"}>
        {message}
      </p>
      {grading === "failed" || grading === "refused" ? (
        <button
          type="button"
          onClick={() =>
            show(() => {
              setGrading("loading");
              setAttempt(attempt + 1);
            })
          }
          className={BUTTON}
        >
          다시 채점
        </button>
      ) : null}
      {scores === null ? null : (
        <>
          <ul className="flex flex-col gap-3">
            {scores.map((subject, index) => (
              <SubjectItem key={index} subject={subject} subjectMin={stage.passing.subjectMin} />
            ))}
          </ul>
          <StageJudgement stage={stage} storageKey={storageKey} own={scores} saved={saved} />
        </>
      )}
      <div className="flex flex-col gap-1 leading-relaxed tabular-nums">
        <p>{`답한 문항 ${answered}개, 답하지 않은 문항 ${solved - answered}개`}</p>
        <p>{elapsedText(run)}</p>
        {scores !== null && run.result !== undefined && run.result.voidUnanswered > 0 ? (
          <p>{voidNote(run.result.voidUnanswered)}</p>
        ) : null}
      </div>
      <p role="status" className="leading-relaxed font-semibold empty:hidden">
        {
          {
            graded: "",
            ungraded: "이번 풀이는 지난 풀이에 남았지만 점수는 적지 못했습니다. 점수는 다음에 이 교시를 채점할 때 함께 채점됩니다.",
            none: "이번 결과를 지난 풀이에 남기지 못했습니다. 다시 풀면 이번 결과는 지워집니다.",
          }[recorded]
        }
      </p>
      {scores === null || answerKey === null ? null : (
        <Mistakes
          subjects={subjects}
          answers={answers}
          answerKey={answerKey}
          onPick={(number, all) => onReview(answerKey, number, all)}
        />
      )}
      <PastAttempts attempts={past} subjects={subjects} passing={stage.passing} current />
      {notes}
    </>
  );
}

/** 과목마다 틀린 문항과 답하지 않은 문항의 번호. 누르면 그 문항이 열린다. 풀지 않은 과목의 번호는 없다. */
function Mistakes({
  subjects,
  answers,
  answerKey,
  onPick,
}: {
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
  answerKey: AnswerKey;
  onPick: (number: number, all?: boolean) => void;
}) {
  const groups = [
    { name: "틀린 문항", numbers: solvedNumbersWith(subjects, answerKey, answers, ["wrong"]) },
    { name: "답하지 않은 문항", numbers: solvedNumbersWith(subjects, answerKey, answers, ["unanswered"]) },
  ];
  return (
    <section aria-labelledby="review-heading" className="flex flex-col gap-3">
      <h3 id="review-heading" className="font-semibold">
        문항 다시 보기
      </h3>
      {groups.every(({ numbers }) => numbers.length === 0) ? <p>{allCorrectText(subjects, answers)}</p> : null}
      <button type="button" onClick={() => onPick(1, true)} className={BUTTON}>
        1번부터 모두 보기
      </button>
      {subjects.map(({ name, from, to }) => {
        const own = groups
          .map((group) => ({ ...group, numbers: group.numbers.filter((number) => number >= from && number <= to) }))
          .filter(({ numbers }) => numbers.length > 0);
        return own.length === 0 ? null : (
          <section key={from} aria-label={`${name} 다시 볼 문항`} className="flex flex-col gap-2">
            <h4 className="text-sm leading-snug font-semibold">{name}</h4>
            {own.map((group) => (
              <div key={group.name} role="group" aria-label={group.name} className="flex flex-col gap-1.5">
                <p className="text-sm tabular-nums">{`${group.name} ${group.numbers.length}개`}</p>
                <NumberButtons numbers={group.numbers} onPick={onPick} />
              </div>
            ))}
          </section>
        );
      })}
    </section>
  );
}

/** 차수의 평균과 판정. 같은 차수의 다른 교시는 저장된 결과를 읽는다. 하나라도 채점하지 않았거나 풀지 않은 과목이 있으면 판정하지 않는다. */
function StageJudgement({
  stage,
  storageKey,
  own,
  saved,
}: {
  stage: Stage;
  storageKey: string;
  own: readonly SubjectScore[];
  saved: boolean;
}) {
  // 저장된 글들을 한 문자열로 낸다. 부를 때마다 새 배열이면 React가 끝없이 다시 그린다.
  const texts: (string | null)[] = JSON.parse(
    useSyncExternalStore(subscribe, () => JSON.stringify(stage.sessions.map((session) => read(session.storageKey)))),
  );
  const ownPeriod = stage.sessions.find((session) => session.storageKey === storageKey)?.period ?? 0;
  const sessions = stage.sessions.map((session, i) => {
    // 지금 보는 교시의 `voidNote`는 결과 화면이 적는다. 여기서는 다른 교시의 것만 센다.
    if (session.storageKey === storageKey) return { period: session.period, submitted: true, scores: own, voidUnanswered: 0 };
    const count = session.subjects.reduce((last, { to }) => Math.max(last, to), 0);
    const progress = parseProgress(texts[i], count, session.minutes * 60_000);
    const run = progress?.run;
    const result = run?.state === "submitted" ? run.result : undefined;
    return {
      period: session.period,
      submitted: run?.state === "submitted",
      scores: result === undefined ? null : scoreSubjects(session.subjects, progress?.answers ?? {}, result, stage.passing),
      voidUnanswered: result?.voidUnanswered ?? 0,
    };
  });
  const missing = sessions.filter(({ scores }) => scores === null);
  const all = sessions.flatMap(({ scores }) => scores ?? []);
  const judged = missing.length > 0 ? null : judgeStage(all, stage.passing);
  const skipped = all.filter((subject) => subject.skipped).map(({ name }) => name);
  const failed = all.filter((subject) => subject.failed).map(({ name }) => name);

  return (
    <section aria-labelledby="judgement-heading" className="flex flex-col gap-1 leading-relaxed tabular-nums">
      <h3 id="judgement-heading" className="font-semibold">{`${stage.stage}차 합격 기준`}</h3>
      {judged !== null ? (
        <>
          <p className="text-lg font-bold">{judged.passed ? "합격 기준을 넘었습니다." : "합격 기준을 넘지 못했습니다."}</p>
          <p>{`${stage.stage}차 ${all.length}과목 평균 ${numberLabel(judged.average)}점`}</p>
          {failed.length === 0 ? null : <p>{`과락 과목: ${failed.join(", ")}`}</p>}
          {sessions.map(({ period, voidUnanswered }) =>
            voidUnanswered === 0 ? null : <p key={period}>{`${period}교시에서 ${voidNote(voidUnanswered)}`}</p>,
          )}
        </>
      ) : missing.length > 0 && !saved ? (
        // 다른 교시를 풀어도 그 결과를 여기서 읽을 수 없다. 풀면 볼 수 있다고 말하지 않는다.
        <p>{`이 브라우저에는 결과가 저장되지 않아 다른 교시의 점수와 함께 보는 ${stage.stage}차의 합격 기준을 볼 수 없습니다.`}</p>
      ) : (
        missing.map(({ period, submitted }) => (
          <p key={period}>
            {submitted
              ? `제출한 ${period}교시가 아직 채점되지 않아 ${stage.stage}차의 합격 기준을 볼 수 없습니다. ${period}교시의 풀기 화면을 다시 열면 채점합니다.`
              : `${stage.stage}차의 합격 기준은 ${period}교시${period < ownPeriod ? "도" : "까지"} 풀어야 볼 수 있습니다.`}
          </p>
        ))
      )}
      {skipped.length === 0 ? null : (
        <p>{`풀지 않은 과목이 있어 ${stage.stage}차의 합격 기준을 볼 수 없습니다: ${skipped.join(", ")}`}</p>
      )}
      <p className="text-sm">{`기준: ${stage.passingText}`}</p>
    </section>
  );
}
