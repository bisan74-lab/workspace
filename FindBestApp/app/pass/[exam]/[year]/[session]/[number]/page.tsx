import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideContent, guideTexts } from "@/app/_components/pass-guide";
import { QuestionContent, questionTexts } from "@/app/_components/question-content";
import { findLockedAddress, findLockedAnswers, findLockedQuestion, pageMetadata, questionPath } from "@/lib/exams";
import { readGrants } from "@/lib/read-grants";

// 잠긴 회차의 문항 쪽. 주소와 판정과 안내는 옆의 교시 쪽(`../page.tsx`)과 같다. 정답이 HTML 안에 접혀 있으므로 정답도 같은 판정을 거친다.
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

async function findAddress(props: Props) {
  const { exam, year, session, number } = await props.params;
  const place = findLockedAddress(exam, year, session, number);
  return place === null ? null : { place, number: Number(number) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props);
  if (found !== null) {
    return pageMetadata(questionPath(found.round, found.session, found.question.number), questionTexts(found));
  }
  const address = await findAddress(props);
  if (address === null) return {};
  const { place, number } = address;
  return pageMetadata(questionPath(place.round, place.session, number), guideTexts(place, number));
}

export default async function LockedQuestionPage(props: Props) {
  const found = await find(props);
  if (found !== null) return <QuestionContent {...found} />;
  const address = await findAddress(props);
  if (address === null) notFound();
  return <GuideContent {...address.place} at={address.number} />;
}
