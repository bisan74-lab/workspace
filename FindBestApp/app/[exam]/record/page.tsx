import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/app/_components/breadcrumb";
import { RecordView } from "@/app/_components/cbt/record";
import { gradingNotice } from "@/lib/attribution";
import {
  accessOf,
  cbtPath,
  findExam,
  groupSubjects,
  listExams,
  pageMetadata,
  recordPath,
  recordTrail,
  roundPath,
  roundTitle,
  sessionPath,
  sessionTitle,
} from "@/lib/exams";

// 기록 쪽 `/<종목>/record`(W-5b). 기록은 브라우저의 저장에만 있어 빌드 때는 틀만 만들고 `RecordView`가 채운다.
// 여기서 내는 것은 회차와 과목의 이름, 번호 범위, 주소뿐이다. 문항의 글과 정답은 무료 회차의 것도 싣지 않는다.
export const dynamicParams = false;

export function generateStaticParams() {
  return listExams().map((exam) => ({ exam: exam.id }));
}

export async function generateMetadata(props: PageProps<"/[exam]/record">): Promise<Metadata> {
  const { exam: examId } = await props.params;
  const exam = findExam(examId);
  if (exam === null) return {};
  return pageMetadata(recordPath(exam.id), {
    title: `${exam.name} 학습 기록`,
    description: `${exam.name} 기출문제를 푼 기록: 과목별 정답률, 오답노트, 지난 풀이`,
  });
}

export default async function RecordPage(props: PageProps<"/[exam]/record">) {
  const { exam: examId } = await props.params;
  const exam = findExam(examId);
  const free = exam?.rounds.find((round) => round.free);
  if (exam === null || free === undefined) notFound();
  const groups = groupSubjects(exam.rounds);

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <Breadcrumb trail={recordTrail(exam)} />
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{`${exam.name} 학습 기록`}</h1>
        <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          기록은 이 브라우저에만 있습니다. 브라우저 데이터를 지우거나 오래 들르지 않으면 사라질 수 있습니다.
        </p>
      </header>
      <noscript>
        <p className="rounded-lg border border-neutral-500 p-3 leading-relaxed">
          자바스크립트가 꺼져 있어 기록을 볼 수 없습니다. 기록은 이 브라우저에 있고, 자바스크립트가 그것을 읽어 보입니다.
        </p>
      </noscript>
      <RecordView
        examId={exam.id}
        examName={exam.name}
        passing={exam.passing}
        free={{ title: roundTitle(free), path: roundPath(free) }}
        groups={groups.map(({ stage, name }) => ({ stage, name }))}
        sessions={exam.rounds.flatMap((round) =>
          round.sessions.map((session) => ({
            year: round.year,
            stage: session.stage,
            period: session.period,
            title: `${roundTitle(round)} ${sessionTitle(session)}`,
            minutes: session.minutes,
            subjects: session.subjects.map((subject) => ({
              ...subject,
              group: groups.findIndex(({ members }) => members.some((member) => member.subject === subject)),
            })),
            // 아직 열지 않은 회차의 번호는 링크가 아니다. 이용권으로 여는 회차는 누른 뒤에 서버가 판정한다.
            sessionPath: accessOf(round) === "unopened" ? null : sessionPath(round, session),
            cbtPath: accessOf(round) === "unopened" ? null : cbtPath(round, session),
          })),
        )}
      />
      <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{gradingNotice(free)}</p>
    </main>
  );
}
