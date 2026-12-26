import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuestionContent, questionTexts } from "@/app/_components/question-content";
import { findLockedAnswers, findLockedQuestion, pageMetadata, questionPath } from "@/lib/exams";
import { readGrants } from "@/lib/read-grants";

// 잠긴 회차의 문항 쪽. 주소와 판정은 옆의 교시 쪽(`../page.tsx`)과 같다. 정답이 HTML 안에 접혀 있으므로 정답도 같은 판정을 거친다.
export const dynamic = "force-dynamic";

type Props = PageProps<"/pass/[exam]/[year]/[session]/[number]">;

async function find(props: Props) {
  const { exam, year, session, number } = await props.params;
  const grants = await readGrants();
  const now = Date.now();
  const found = findLockedQuestion(exam, year, session, number, grants, now);
  const answers = findLockedAnswers(exam, year, session, grants, now);
  return found === null || answers === null ? null : { ...found, answers };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props);
  if (found === null) return {};
  return pageMetadata(questionPath(found.round, found.session, found.question.number), questionTexts(found));
}

export default async function LockedQuestionPage(props: Props) {
  const found = await find(props);
  if (found === null) notFound();
  return <QuestionContent {...found} />;
}
