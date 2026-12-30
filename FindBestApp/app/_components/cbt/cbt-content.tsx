import Link from "next/link";
import type { ReactNode } from "react";
import { resultNotices } from "@/lib/attribution";
import { logKey, progressKey } from "@/lib/cbt/progress";
import {
  answersPath,
  cbtPath,
  type OpenedSession,
  minutesLabel,
  noticeFor,
  numberRangeLabel,
  passingLabel,
  type PublicExam,
  questionCountLabel,
  recordPath,
  roundTitle,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";
import { NoticeText } from "../notice-text";
import { QuestionView } from "../question/question-view";
import { reportOf } from "../report";
import { SourceSection } from "../source-section";
import { WithSubjectNotice } from "../subject-notice";
import { Player } from "./player";

// 푸는 화면의 글. 받은 회차·교시·문항을 그리기만 한다. 문항을 읽고 열어도 되는지 정하는 일은 쪽 파일이 한다.
// 문항은 모두 서버에서 그려 HTML에 넣고, 브라우저 조각(`Player`)은 하나씩 보이며 고른 값만 듣는다. 정답은 HTML에 넣지 않고,
// 제출한 뒤에 `Player`가 정답 파일(`answers.json`)을 받아 채점한다.

function pageTitle({ round, session }: Pick<OpenedSession, "round" | "session">): string {
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} 풀기`;
}

/** 푸는 화면의 제목과 설명. */
export function cbtTexts(found: OpenedSession): { title: string; description: string } {
  const title = pageTitle(found);
  return { title, description: `${title}. ${questionCountLabel(found.questions.length)}의 답을 고르고 이어서 풉니다.` };
}

/** 잠긴 회차의 정답 요청이 거절됐을 때(푸는 도중에 기한이 지난 때 등) 결과 화면이 보이는 글. */
const REFUSED =
  "정답을 받지 못해 채점하지 못했습니다. 고른 답은 그대로 있습니다. 인터넷 연결이 아니라 이용권 때문일 수 있습니다. 이용권이 없거나 기한이 지났으면 정답을 받을 수 없습니다. 이용권이 있을 때 다시 채점해 주세요.";

/** 시작 화면에 놓는 시험 시간·문항 수·과목과 시계의 안내. */
function Intro({ minutes, questionCount, subjects }: OpenedSession["session"]) {
  return (
    <>
      <p className="font-semibold">{`시험 시간 ${minutesLabel(minutes)}, ${questionCountLabel(questionCount)}`}</p>
      <ul className="flex flex-col gap-2">
        {subjects.map((subject) => (
          <li key={subject.from} className="flex flex-wrap items-start gap-x-3 leading-snug">
            {/* 글자를 크게 키워 나란히 들어가지 않으면 번호가 다음 줄로 간다. */}
            <span className="grow basis-48">{subject.name}</span>
            <span className="shrink-0 text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
              {numberRangeLabel(subject)}
            </span>
          </li>
        ))}
      </ul>
      <p className="leading-relaxed">
        시간을 재면 화면을 닫아도 시간이 갑니다. 쉴 때는 멈추기를 누르세요. 시간이 끝나도 저절로 제출되지 않습니다.
      </p>
    </>
  );
}

/**
 * 푸는 화면의 몸. `passing`은 그 종목의 합격 기준이다. `save`는 받아 두는 단추이고 시작 화면에 놓인다.
 * 켠 빌드의 무료 회차의 쪽만 넘긴다. 잠긴 회차의 쪽(`app/pass/`)은 넘기지 않아 단추가 생길 길이 없다.
 */
export function CbtContent({
  round,
  session,
  questions,
  figures,
  notices,
  passing,
  save,
}: OpenedSession & Pick<PublicExam, "passing"> & { save?: ReactNode }) {
  const storageKey = progressKey({ ...round, ...session });
  const readPath = sessionPath(round, session);
  const report = reportOf(round, session);

  return (
    // 높이가 화면 하나보다 작아지지 않아야 아래에 붙은 단추 줄이 짧은 문항에서도 같은 자리에 있다.
    <main className="mx-auto flex min-h-dvh w-full max-w-page flex-col gap-4 px-3 pt-4 break-keep">
      <header className="flex flex-col gap-1">
        <nav aria-label="위치">
          <Link
            href={readPath}
            prefetch={false}
            className="inline-flex min-h-12 items-center text-base text-neutral-700 underline underline-offset-4 dark:text-neutral-300"
          >
            {`← ${sessionTitle(session)} 문제 읽기`}
          </Link>
        </nav>
        <h1 className="text-lg leading-snug font-bold tracking-tight">{pageTitle({ round, session })}</h1>
      </header>
      <noscript>
        <p className="rounded-lg border border-neutral-500 p-3 leading-relaxed">
          자바스크립트가 꺼져 있어 1번만 보입니다. 모든 문항은 <a href={readPath} className="underline underline-offset-4">{`${sessionTitle(session)} 문제 읽기`}</a>에서 볼 수 있습니다.
        </p>
      </noscript>
      <Player
        key={storageKey}
        storageKey={storageKey}
        logKey={logKey({ ...round, ...session })}
        minutes={session.minutes}
        subjects={session.subjects}
        intro={
          save === undefined ? (
            <Intro {...session} />
          ) : (
            <>
              <Intro {...session} />
              {save}
            </>
          )
        }
        answersPath={answersPath(round, session)}
        {...(round.free ? {} : { refused: REFUSED })}
        {...(report === null ? {} : { report })}
        stage={{
          stage: session.stage,
          passing,
          passingText: passingLabel(passing),
          sessions: round.sessions.map((other) => ({
            stage: other.stage,
            period: other.period,
            title: sessionTitle(other),
            path: cbtPath(round, other),
            storageKey: progressKey({ ...round, ...other }),
            minutes: other.minutes,
            subjects: other.subjects,
          })),
        }}
        notes={
          <>
            <Link
              href={recordPath(round.examId)}
              prefetch={false}
              className="flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-4 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-800"
            >
              학습 기록과 오답노트
            </Link>
            <div className="flex flex-col gap-2 rounded-xl bg-neutral-100 p-4 text-sm leading-relaxed text-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
              {resultNotices(round, session.stage).map((sentence, index) => (
                <p key={index}>
                  <NoticeText sentence={sentence} />
                </p>
              ))}
            </div>
          </>
        }
        items={questions.map((question) => {
          const notice = noticeFor(notices, question.number);
          return (
            <div key={question.number} className="flex flex-col gap-1">
              {/* 과목의 첫 문항에서만 펼쳐 둔다. 답안 표로 아무 문항에나 바로 갈 수 있어 나머지에도 접힌 줄이 있다. */}
              <WithSubjectNotice notice={notice} open={question.number === notice?.from}>
                <p className="text-sm leading-snug text-neutral-600 dark:text-neutral-400">
                  {session.subjects.find(({ from, to }) => question.number >= from && question.number <= to)?.name}
                </p>
              </WithSubjectNotice>
              <QuestionView round={round} session={session} question={question} figures={figures} pick />
            </div>
          );
        })}
      >
        <SourceSection round={round} />
      </Player>
    </main>
  );
}
