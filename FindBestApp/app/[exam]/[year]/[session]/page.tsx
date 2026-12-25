import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuestionView } from "@/app/_components/question/question-view";
import { SourceSection } from "@/app/_components/source-section";
import {
  cbtPath,
  findFreeSession,
  type FreeSession,
  freeSessionParams,
  minutesLabel,
  numberRangeLabel,
  questionCountLabel,
  questionPath,
  roundPath,
  roundTitle,
  sessionTitle,
} from "@/lib/exams";

// 교시 `/<종목>/<연도>/<차수>-<교시>`. 무료 회차의 교시만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
// 잠긴 회차의 문항은 읽기 계층이 주지 않으므로 주소를 잘못 만들어도 이 쪽은 404가 된다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeSessionParams();
}

function pageTitle({ round, session }: FreeSession): string {
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} 기출문제`;
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]">): Promise<Metadata> {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  if (found === null) return {};
  const title = pageTitle(found);
  return { title, description: `${title} ${questionCountLabel(found.questions.length)}의 지문과 보기, 출처` };
}

export default async function SessionPage(props: PageProps<"/[exam]/[year]/[session]">) {
  const { exam, year, session: segment } = await props.params;
  const found = findFreeSession(exam, year, segment);
  if (found === null) notFound();
  const { round, session, questions } = found;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <nav aria-label="위치">
        <Link
          href={roundPath(round)}
          className="-ml-2 inline-flex min-h-12 items-center px-2 text-base text-neutral-700 underline underline-offset-4 dark:text-neutral-300"
        >
          {`← ${roundTitle(round)} ${round.examName}`}
        </Link>
      </nav>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{pageTitle(found)}</h1>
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
            <p className="text-sm text-neutral-600 tabular-nums dark:text-neutral-400">{numberRangeLabel(subject)}</p>
          </div>
          {questions
            .filter(({ number }) => number >= subject.from && number <= subject.to)
            .map((question) => (
              <div key={question.number} className="flex flex-col gap-1">
                <QuestionView round={round} session={session} question={question} />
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
