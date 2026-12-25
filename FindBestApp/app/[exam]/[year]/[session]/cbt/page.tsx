import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Player } from "@/app/_components/cbt/player";
import { QuestionView } from "@/app/_components/question/question-view";
import { NoticeText } from "@/app/_components/notice-text";
import { SourceSection } from "@/app/_components/source-section";
import { resultNotices } from "@/lib/attribution";
import { logKey, progressKey } from "@/lib/cbt/progress";
import {
  answersPath,
  cbtPath,
  findExam,
  findFreeSession,
  type FreeSession,
  freeSessionParams,
  minutesLabel,
  numberRangeLabel,
  pageMetadata,
  passingLabel,
  questionCountLabel,
  recordPath,
  roundTitle,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";

// 푸는 화면 `/<종목>/<연도>/<차수>-<교시>/cbt`. 교시 쪽과 같이 무료 회차에만 있다.
// 문항은 모두 서버에서 그려 HTML에 넣고, 브라우저 조각(`Player`)은 하나씩 보이며 고른 값만 듣는다. 정답은 HTML에 넣지 않고,
// 제출한 뒤에 `Player`가 정답 파일(`answers.json`)을 받아 채점한다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeSessionParams();
}

function pageTitle({ round, session }: FreeSession): string {
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} 풀기`;
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]/cbt">): Promise<Metadata> {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  if (found === null) return {};
  const title = pageTitle(found);
  // 글이 교시 쪽과 같다. 검색에 내는 쪽의 목록에 없어 `noindex`가 붙고, 검색에는 교시 쪽만 나온다.
  return pageMetadata(cbtPath(found.round, found.session), {
    title,
    description: `${title}. ${questionCountLabel(found.questions.length)}의 답을 고르고 이어서 풉니다.`,
  });
}

/** 시작 화면에 놓는 시험 시간·문항 수·과목과 시계의 안내. */
function Intro({ minutes, questionCount, subjects }: FreeSession["session"]) {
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

export default async function CbtPage(props: PageProps<"/[exam]/[year]/[session]/cbt">) {
  const { exam, year, session: segment } = await props.params;
  const found = findFreeSession(exam, year, segment);
  const passing = findExam(exam)?.passing;
  if (found === null || passing === undefined) notFound();
  const { round, session, questions } = found;
  const storageKey = progressKey({ ...round, ...session });
  const readPath = sessionPath(round, session);

  return (
    // 높이가 화면 하나보다 작아지지 않아야 아래에 붙은 단추 줄이 짧은 문항에서도 같은 자리에 있다.
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-3 pt-4 break-keep">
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
        <h1 className="text-lg leading-snug font-bold tracking-tight">{pageTitle(found)}</h1>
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
        intro={<Intro {...session} />}
        answersPath={answersPath(round, session)}
        stage={{
          stage: session.stage,
          passing,
          passingText: passingLabel(passing),
          sessions: round.sessions
            .filter(({ stage }) => stage === session.stage)
            .map(({ stage, period, minutes, subjects }) => ({
              period,
              storageKey: progressKey({ ...round, stage, period }),
              minutes,
              subjects,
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
        items={questions.map((question) => (
          <div key={question.number} className="flex flex-col gap-1">
            <p className="text-sm leading-snug text-neutral-600 dark:text-neutral-400">
              {session.subjects.find(({ from, to }) => question.number >= from && question.number <= to)?.name}
            </p>
            <QuestionView round={round} session={session} question={question} pick />
          </div>
        ))}
      >
        <SourceSection round={round} />
      </Player>
    </main>
  );
}
