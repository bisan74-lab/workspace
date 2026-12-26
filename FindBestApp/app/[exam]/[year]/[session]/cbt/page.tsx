import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CbtContent, cbtTexts } from "@/app/_components/cbt/cbt-content";
import { cbtPath, findExam, findFreeSession, freeSessionParams, pageMetadata } from "@/lib/exams";

// 푸는 화면 `/<종목>/<연도>/<차수>-<교시>/cbt`. 교시 쪽과 같이 무료 회차에만 있다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeSessionParams();
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]/cbt">): Promise<Metadata> {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  if (found === null) return {};
  // 글이 교시 쪽과 같다. 검색에 내는 쪽의 목록에 없어 `noindex`가 붙고, 검색에는 교시 쪽만 나온다.
  return pageMetadata(cbtPath(found.round, found.session), cbtTexts(found));
}

export default async function CbtPage(props: PageProps<"/[exam]/[year]/[session]/cbt">) {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  const passing = findExam(exam)?.passing;
  if (found === null || passing === undefined) notFound();
  return <CbtContent {...found} passing={passing} />;
}
