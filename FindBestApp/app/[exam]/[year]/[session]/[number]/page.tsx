import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuestionContent, questionTexts } from "@/app/_components/question-content";
import { findFreeAnswers, findFreeQuestion, freeQuestionParams, pageMetadata, questionPath } from "@/lib/exams";

// 문항 쪽 `/<종목>/<연도>/<차수>-<교시>/<번호>`(W-4a). 무료 회차의 문항만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
// 정답이 미리 만든 HTML 안에 접혀 있다. 그래도 되는 것은 무료 회차뿐이고, 문항과 정답을 내는 두 함수가 그것을 지킨다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeQuestionParams();
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]/[number]">): Promise<Metadata> {
  const { exam, year, session, number } = await props.params;
  const found = findFreeQuestion(exam, year, session, number);
  if (found === null) return {};
  // 검색에 낼지는 lib/site.ts의 스위치가 정한다.
  return pageMetadata(questionPath(found.round, found.session, found.question.number), questionTexts(found));
}

export default async function QuestionPage(props: PageProps<"/[exam]/[year]/[session]/[number]">) {
  const { exam, year, session, number } = await props.params;
  const found = findFreeQuestion(exam, year, session, number);
  const answers = findFreeAnswers(exam, year, session);
  if (found === null || answers === null) notFound();
  return <QuestionContent {...found} answers={answers} />;
}
