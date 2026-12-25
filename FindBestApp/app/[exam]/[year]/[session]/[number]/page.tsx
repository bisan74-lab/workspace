import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/app/_components/breadcrumb";
import { QuestionCheck } from "@/app/_components/cbt/question-check";
import { QuestionView } from "@/app/_components/question/question-view";
import { SourceSection } from "@/app/_components/source-section";
import { answerSource, gradingNotice } from "@/lib/attribution";
import {
  cbtPath,
  findFreeAnswers,
  findFreeQuestion,
  freeQuestionParams,
  pageMetadata,
  questionDescription,
  questionPath,
  questionTitle,
  questionTrail,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";

// 문항 쪽 `/<종목>/<연도>/<차수>-<교시>/<번호>`(W-4a). 무료 회차의 문항만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
// 정답이 미리 만든 HTML 안에 접혀 있다. 그래도 되는 것은 무료 회차뿐이고, 문항과 정답을 내는 두 함수가 그것을 지킨다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeQuestionParams();
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]/[number]">): Promise<Metadata> {
  const { exam, year, session: segment, number } = await props.params;
  const found = findFreeQuestion(exam, year, segment, number);
  if (found === null) return {};
  const { round, session, subjectName, question } = found;
  // 검색에 낼지는 lib/site.ts의 스위치가 정한다.
  return pageMetadata(questionPath(round, session, question.number), {
    // 사이트 이름을 붙이지 않는다. 붙이면 40자를 넘는다.
    title: { absolute: `${questionTitle(round, session, question.number)} 기출문제` },
    description: questionDescription(session, subjectName, question),
  });
}

const LINK =
  "flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-2 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900";

export default async function QuestionPage(props: PageProps<"/[exam]/[year]/[session]/[number]">) {
  const { exam, year, session: segment, number: numberSegment } = await props.params;
  const found = findFreeQuestion(exam, year, segment, numberSegment);
  const answers = findFreeAnswers(exam, year, segment);
  if (found === null || answers === null) notFound();
  const { round, session, subjectName, question } = found;
  const { number } = question;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-3 py-4 break-keep">
      <header className="flex flex-col gap-1">
        <Breadcrumb trail={questionTrail(round, session, number)} />
        <h1 className="text-xl leading-snug font-bold tracking-tight">{questionTitle(round, session, number)}</h1>
        <p className="text-sm leading-snug text-neutral-600 dark:text-neutral-400">{subjectName}</p>
      </header>
      <QuestionCheck
        key={questionPath(round, session, number)}
        number={number}
        accepted={answers[number - 1]}
        source={answerSource(round)}
      >
        <QuestionView round={round} session={session} question={question} pick />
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
