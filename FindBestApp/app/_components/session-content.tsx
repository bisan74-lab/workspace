import Link from "next/link";
import {
  cbtPath,
  type OpenedSession,
  minutesLabel,
  noticeFor,
  numberRangeLabel,
  questionCountLabel,
  questionPath,
  roundTitle,
  sessionTitle,
  sessionTrail,
} from "@/lib/exams";
import { Breadcrumb } from "./breadcrumb";
import { QuestionView } from "./question/question-view";
import { SourceSection } from "./source-section";
import { WithSubjectNotice } from "./subject-notice";

// 교시 쪽의 글. 받은 회차·교시·문항을 그리기만 한다. 문항을 읽고 열어도 되는지 정하는 일은 쪽 파일이 한다.

function pageTitle({ round, session }: Pick<OpenedSession, "round" | "session">): string {
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} 기출문제`;
}

/** 교시 쪽의 제목과 설명. */
export function sessionTexts(found: OpenedSession): { title: string; description: string } {
  const title = pageTitle(found);
  return { title, description: `${title} ${questionCountLabel(found.questions.length)}의 지문과 보기, 출처` };
}

/** 교시 쪽의 몸. */
export function SessionContent({ round, session, questions, figures, notices }: OpenedSession) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <Breadcrumb trail={sessionTrail(round, session)} />
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{pageTitle({ round, session })}</h1>
        <p className="text-sm text-neutral-700 dark:text-neutral-300">
          {`시험 시간 ${minutesLabel(session.minutes)}, ${questionCountLabel(session.questionCount)}`}
        </p>
        <Link
          href={cbtPath(round, session)}
          prefetch={false}
          className="mt-1 flex min-h-12 items-center justify-center rounded-lg bg-neutral-900 px-4 text-base font-semibold text-white active:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-950 dark:active:bg-neutral-300"
        >
          {`${sessionTitle(session)} 풀기`}
        </Link>
      </header>
      <nav aria-label="과목">
        <ul className="flex flex-col gap-2">
          {session.subjects.map((subject) => (
            <li key={subject.from}>
              <a
                href={`#subject-${subject.from}`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-neutral-300 px-4 py-2 text-base leading-snug active:bg-neutral-100 dark:border-neutral-700 dark:active:bg-neutral-900"
              >
                <span>{subject.name}</span>
                <span className="shrink-0 text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                  {numberRangeLabel(subject)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {session.subjects.map((subject) => (
        <section
          key={subject.from}
          aria-labelledby={`subject-${subject.from}`}
          className="flex flex-col gap-10 border-t border-neutral-300 pt-6 dark:border-neutral-700"
        >
          <div className="flex flex-col gap-1">
            <h2 id={`subject-${subject.from}`} className="scroll-mt-4 text-xl leading-snug font-bold">
              {subject.name}
            </h2>
            <WithSubjectNotice notice={noticeFor(notices, subject.from)} open>
              <p className="text-sm text-neutral-600 tabular-nums dark:text-neutral-400">{numberRangeLabel(subject)}</p>
            </WithSubjectNotice>
          </div>
          {questions
            .filter(({ number }) => number >= subject.from && number <= subject.to)
            .map((question) => (
              <div key={question.number} className="flex flex-col gap-1">
                <QuestionView round={round} session={session} question={question} figures={figures} />
                <Link
                  href={questionPath(round, session, question.number)}
                  prefetch={false}
                  className="inline-flex min-h-12 items-center self-start text-base text-neutral-700 underline underline-offset-4 dark:text-neutral-300"
                >
                  {`${question.number}번 풀고 정답 보기`}
                </Link>
              </div>
            ))}
        </section>
      ))}
      <SourceSection round={round} />
    </main>
  );
}
