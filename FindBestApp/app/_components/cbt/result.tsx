import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { gradeAnswers, judgeStage, numberLabel, parseAnswerKey, scoreSubjects, type SubjectScore } from "@/lib/cbt/grade";
import { parseProgress } from "@/lib/cbt/progress";
import { elapsedLabel, type Run } from "@/lib/cbt/run";
import type { ProgressStore } from "@/lib/cbt/store";
import type { Passing, Subject } from "@/lib/content";
import { BUTTON } from "./button";

// 결과 화면(W-3a). 정답은 이 화면이 뜰 때 한 번 받아 셈하고, 결과만 풀이의 저장 값에 적는다.
// 받지 못하면 0점으로 치지 않는다: 저장된 결과가 있으면 그것을, 없으면 채점하지 못했다는 글을 보인다.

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

/** 정답을 받는다. 요청이 실패하거나 온 것이 그 교시의 정답이 아니면 null이다(없는 주소는 404에 HTML이 온다). */
async function fetchAnswerKey(path: string, questionCount: number) {
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    return response.ok ? parseAnswerKey(await response.json(), questionCount) : null;
  } catch {
    return null;
  }
}

/** 걸린 시간의 글. */
function elapsedText({ elapsed, late }: Submitted): string {
  if (elapsed === null) return "시간 없이 풀었습니다.";
  const text = `걸린 시간 ${elapsedLabel(elapsed)}`;
  return late ? `${text}. 시험 시간이 끝난 뒤에 제출해 시험 시간으로 적었습니다.` : text;
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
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
  answersPath,
  storageKey,
  subjects,
  stage,
  notes,
  show,
}: {
  run: Submitted;
  answers: Readonly<Record<number, number>>;
  total: number;
  store: ProgressStore;
  /** 정답 파일의 주소. */
  answersPath: string;
  storageKey: string;
  subjects: readonly Subject[];
  stage: Stage;
  /** 공단의 채점이 아니라는 말과 정답의 출처. */
  notes: ReactNode;
  /** 화면을 바꾸고 초점을 제목으로 보낸다. */
  show: (change: () => void) => void;
}) {
  const [grading, setGrading] = useState<"loading" | "failed" | "done">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void fetchAnswerKey(answersPath, total).then((key) => {
      if (!live) return;
      if (key !== null) store.record((picked) => gradeAnswers(subjects, picked, key));
      setGrading(key === null ? "failed" : "done");
    });
    return () => {
      live = false;
    };
  }, [attempt, answersPath, total, store, subjects]);

  const scores = run.result === undefined ? null : scoreSubjects(subjects, run.result, stage.passing);
  const answered = Object.keys(answers).length;
  const message = {
    loading: scores === null ? "채점하는 중입니다." : "",
    failed:
      scores === null
        ? "정답을 받지 못해 채점하지 못했습니다. 고른 답은 그대로 있습니다. 인터넷 연결을 확인하고 다시 채점해 주세요."
        : "정답을 다시 받지 못해 지난번에 채점한 점수를 보입니다.",
    done: "채점했습니다.",
  }[grading];

  return (
    <>
      {/* 채점이 끝난 것은 점수로 보이므로 낭독기에만 알린다. */}
      <p role="status" className={grading === "done" ? "sr-only" : "leading-relaxed font-semibold empty:hidden"}>
        {message}
      </p>
      {grading === "failed" ? (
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
          <StageJudgement stage={stage} storageKey={storageKey} own={scores} />
        </>
      )}
      <div className="flex flex-col gap-1 leading-relaxed tabular-nums">
        <p>{`답한 문항 ${answered}개, 답하지 않은 문항 ${total - answered}개`}</p>
        <p>{elapsedText(run)}</p>
        {scores !== null && run.result !== undefined && run.result.voidUnanswered > 0 ? (
          <p>{`전항 정답인 문항 ${run.result.voidUnanswered}개에 답하지 않아 틀린 것으로 셈했습니다. 실제 채점과 다를 수 있습니다.`}</p>
        ) : null}
      </div>
      {notes}
    </>
  );
}

function SubjectItem({ subject, subjectMin }: { subject: SubjectScore; subjectMin: number }) {
  const { name, correct, count, score, failed } = subject;
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-neutral-300 p-3 tabular-nums dark:border-neutral-700">
      <h3 className="leading-snug font-semibold">{name}</h3>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-xl font-bold">{`${numberLabel(score)}점`}</span>{" "}
        <span className={failed ? "font-bold underline underline-offset-4" : ""}>
          {failed ? `과락(${subjectMin}점 미만)` : "과락 아님"}
        </span>
      </p>
      <p className="text-sm">{`맞은 문항 ${correct}/${count}, 정답률 ${numberLabel((correct / count) * 100)}%`}</p>
    </li>
  );
}

/** 차수의 평균과 판정. 같은 차수의 다른 교시는 저장된 결과를 읽는다. 하나라도 채점하지 않았으면 판정하지 않는다. */
function StageJudgement({ stage, storageKey, own }: { stage: Stage; storageKey: string; own: readonly SubjectScore[] }) {
  // 저장된 글들을 한 문자열로 낸다. 부를 때마다 새 배열이면 React가 끝없이 다시 그린다.
  const texts: (string | null)[] = JSON.parse(
    useSyncExternalStore(subscribe, () => JSON.stringify(stage.sessions.map((session) => read(session.storageKey)))),
  );
  const ownPeriod = stage.sessions.find((session) => session.storageKey === storageKey)?.period ?? 0;
  const sessions = stage.sessions.map((session, i) => {
    if (session.storageKey === storageKey) return { period: session.period, submitted: true, scores: own };
    const count = session.subjects.reduce((last, { to }) => Math.max(last, to), 0);
    const run = parseProgress(texts[i], count, session.minutes * 60_000)?.run;
    const result = run?.state === "submitted" ? run.result : undefined;
    return {
      period: session.period,
      submitted: run?.state === "submitted",
      scores: result === undefined ? null : scoreSubjects(session.subjects, result, stage.passing),
    };
  });
  const missing = sessions.filter(({ scores }) => scores === null);
  const all = sessions.flatMap(({ scores }) => scores ?? []);
  const { average, passed } = judgeStage(all, stage.passing);
  const failed = all.filter((subject) => subject.failed).map(({ name }) => name);

  return (
    <section aria-labelledby="judgement-heading" className="flex flex-col gap-1 leading-relaxed tabular-nums">
      <h3 id="judgement-heading" className="font-semibold">{`${stage.stage}차 합격 기준`}</h3>
      {missing.length === 0 ? (
        <>
          <p className="text-lg font-bold">{passed ? "합격 기준을 넘었습니다." : "합격 기준을 넘지 못했습니다."}</p>
          <p>{`${stage.stage}차 ${all.length}과목 평균 ${numberLabel(average)}점`}</p>
          {failed.length === 0 ? null : <p>{`과락 과목: ${failed.join(", ")}`}</p>}
        </>
      ) : (
        missing.map(({ period, submitted }) => (
          <p key={period}>
            {submitted
              ? `제출한 ${period}교시가 아직 채점되지 않아 ${stage.stage}차의 합격 기준을 볼 수 없습니다. ${period}교시의 풀기 화면을 다시 열면 채점합니다.`
              : `${stage.stage}차의 합격 기준은 ${period}교시${period < ownPeriod ? "도" : "까지"} 풀어야 볼 수 있습니다.`}
          </p>
        ))
      )}
      <p className="text-sm">{`기준: ${stage.passingText}`}</p>
    </section>
  );
}
