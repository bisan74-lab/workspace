import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessBadge } from "@/app/_components/access-badge";
import { Breadcrumb } from "@/app/_components/breadcrumb";
import { PageTitle } from "@/app/_components/page-title";
import { accessLine, PassGuide } from "@/app/_components/pass-guide";
import { SourceSection } from "@/app/_components/source-section";
import {
  accessOf,
  cbtPath,
  examTitle,
  findExam,
  findRound,
  listExams,
  minutesLabel,
  numberRangeLabel,
  pageMetadata,
  type PublicRound,
  questionCountLabel,
  roundPath,
  roundTitle,
  roundTrail,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";

// 회차 `/<종목>/<연도>`. 공개 회차만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
export const dynamicParams = false;

export function generateStaticParams() {
  return listExams().flatMap((exam) =>
    exam.rounds.map((round) => ({ exam: exam.id, year: String(round.year) })),
  );
}

function pageTitle(round: PublicRound): string {
  return `${roundTitle(round)} ${examTitle({ name: round.examName, onlyStage: round.onlyStage })}`;
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]">): Promise<Metadata> {
  const { exam: examId, year } = await props.params;
  const round = findRound(examId, year);
  if (round === null) return {};
  const title = pageTitle(round);
  return pageMetadata(roundPath(round), {
    title,
    description: `${title}의 교시별 시험 시간, 문항 수, 과목과 출처`,
  });
}

export default async function RoundPage(props: PageProps<"/[exam]/[year]">) {
  const { exam: examId, year } = await props.params;
  const round = findRound(examId, year);
  const exam = findExam(examId);
  if (exam === null || round === null) notFound();
  const access = accessOf(round);

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <Breadcrumb trail={roundTrail(round)} />
      <header className="flex flex-col gap-3">
        <PageTitle title={pageTitle(round)} onlyStage={round.onlyStage} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <AccessBadge round={round} />
          <span className="text-sm text-neutral-700 dark:text-neutral-300">
            {questionCountLabel(round.questionCount)}
          </span>
        </div>
        {access === "free" ? null : (
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{accessLine(access)}</p>
        )}
      </header>
      {access === "pass" ? <PassGuide exam={exam} /> : null}
      <section aria-labelledby="sessions-heading" className="flex flex-col gap-3">
        <h2
          id="sessions-heading"
          className="text-sm font-semibold text-neutral-600 dark:text-neutral-400"
        >
          교시와 과목
        </h2>
        <ol className="flex flex-col gap-3">
          {round.sessions.map((session) => (
            <li
              key={`${session.stage}-${session.period}`}
              className="flex flex-col gap-3 rounded-xl border border-neutral-300 p-4 dark:border-neutral-700"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-lg font-semibold">{sessionTitle(session)}</h3>
                <p className="flex gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                  <span>{minutesLabel(session.minutes)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{questionCountLabel(session.questionCount)}</span>
                </p>
              </div>
              <ul className="flex flex-col gap-2">
                {session.subjects.map((subject) => (
                  <li
                    key={subject.from}
                    className="flex items-start justify-between gap-3 text-base leading-snug"
                  >
                    <span>{subject.name}</span>
                    <span className="shrink-0 text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                      {numberRangeLabel(subject)}
                    </span>
                  </li>
                ))}
              </ul>
              {access === "unopened" ? null : (
                // 누가 이용권을 가졌는지 모르는 쪽이라 링크는 누구에게나 보인다. 판정은 누른 뒤에 서버가 한다.
                // 두 쪽 모두 문항의 글이 다 든 큰 쪽이라 누르기 전에 미리 받지 않는다.
                <div className="flex flex-col gap-2">
                  <Link
                    href={cbtPath(round, session)}
                    prefetch={false}
                    className="flex min-h-12 items-center justify-center rounded-lg bg-neutral-900 px-4 text-base font-semibold text-white active:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-950 dark:active:bg-neutral-300"
                  >
                    {`${sessionTitle(session)} 풀기`}
                  </Link>
                  <Link
                    href={sessionPath(round, session)}
                    prefetch={false}
                    className="flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-4 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900"
                  >
                    {`${sessionTitle(session)} 문제 읽기`}
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
      <SourceSection round={round} />
    </main>
  );
}
