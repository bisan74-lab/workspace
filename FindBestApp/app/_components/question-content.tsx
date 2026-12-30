import Link from "next/link";
import { answerSource, gradingNotice } from "@/lib/attribution";
import {
  cbtPath,
  type OpenedQuestion,
  questionDescription,
  questionPath,
  questionTitle,
  questionTrail,
  recordPath,
  type SessionAnswers,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";
import { Breadcrumb } from "./breadcrumb";
import { QuestionCheck } from "./cbt/question-check";
import { QuestionView } from "./question/question-view";
import { reportOf } from "./report";
import { SourceSection } from "./source-section";
import { WithSubjectNotice } from "./subject-notice";

// 문항 쪽의 글. 받은 문항과 정답을 그리기만 한다. 읽고 열어도 되는지 정하는 일은 쪽 파일이 한다.
// 정답이 HTML 안에 접혀 있으므로, 부르는 쪽은 그 회차를 열어도 될 때만 부른다.

/** 문항 쪽의 제목과 설명. */
export function questionTexts({ round, session, subjectName, question }: OpenedQuestion): {
  title: { absolute: string };
  description: string;
} {
  return {
    // 사이트 이름을 붙이지 않는다. 붙이면 40자를 넘는다.
    title: { absolute: `${questionTitle(round, session, question.number)} 기출문제` },
    description: questionDescription(session, subjectName, question),
  };
}

const LINK =
  "flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-2 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900";

/** 문항 쪽의 몸. `answers`는 그 교시의 정답 전부다(문항 번호 순). */
export function QuestionContent({
  round,
  session,
  subjectName,
  question,
  figures,
  notice,
  answers,
}: OpenedQuestion & { answers: SessionAnswers }) {
  const { number } = question;
  const report = reportOf(round, session);

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-4 px-3 py-4 break-keep">
      <header className="flex flex-col gap-1">
        <Breadcrumb trail={questionTrail(round, session, number)} />
        <h1 className="text-xl leading-snug font-bold tracking-tight">{questionTitle(round, session, number)}</h1>
        <WithSubjectNotice notice={notice} open>
          <p className="text-sm leading-snug text-neutral-600 dark:text-neutral-400">{subjectName}</p>
        </WithSubjectNotice>
      </header>
      <QuestionCheck
        key={questionPath(round, session, number)}
        number={number}
        accepted={answers[number - 1]}
        source={answerSource(round)}
        session={{
          examId: round.examId,
          year: round.year,
          stage: session.stage,
          period: session.period,
          minutes: session.minutes,
          subjects: session.subjects,
        }}
        sessionPath={sessionPath(round, session)}
        recordPath={recordPath(round.examId)}
        next={
          number === session.questionCount
            ? { text: `${sessionTitle(session)} 풀기`, path: cbtPath(round, session) }
            : { text: `다음 문항 ${number + 1}번`, path: questionPath(round, session, number + 1) }
        }
        {...(report === null ? {} : { report })}
      >
        <QuestionView round={round} session={session} question={question} figures={figures} pick />
      </QuestionCheck>
      <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{gradingNotice(round)}</p>
      <nav aria-label="문항 이동" className="grid grid-cols-2 gap-2">
        {number === 1 ? null : (
          <Link
            href={questionPath(round, session, number - 1)}
            prefetch={false}
            className={LINK}
          >
            {`← 앞 문항 ${number - 1}번`}
          </Link>
        )}
        {number === session.questionCount ? null : (
          <Link
            href={questionPath(round, session, number + 1)}
            prefetch={false}
            className={`${LINK} col-start-2`}
          >
            {`뒤 문항 ${number + 1}번 →`}
          </Link>
        )}
        <Link
          href={cbtPath(round, session)}
          prefetch={false}
          className={`${LINK} col-start-1`}
        >
          {`${sessionTitle(session)} 풀기`}
        </Link>
        <Link
          href={`${sessionPath(round, session)}#q-${number}`}
          prefetch={false}
          className={LINK}
        >
          {`${sessionTitle(session)} 문제 읽기`}
        </Link>
      </nav>
      <SourceSection round={round} />
    </main>
  );
}
