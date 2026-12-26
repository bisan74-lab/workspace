import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionContent, sessionTexts } from "@/app/_components/session-content";
import { findFreeSession, freeSessionParams, pageMetadata, sessionPath } from "@/lib/exams";

// 교시 `/<종목>/<연도>/<차수>-<교시>`. 무료 회차의 교시만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
// 잠긴 회차의 문항은 읽기 계층이 주지 않으므로 주소를 잘못 만들어도 이 쪽은 404가 된다.
export const dynamicParams = false;

export function generateStaticParams() {
  return freeSessionParams();
}

export async function generateMetadata(props: PageProps<"/[exam]/[year]/[session]">): Promise<Metadata> {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  if (found === null) return {};
  return pageMetadata(sessionPath(found.round, found.session), sessionTexts(found));
}

export default async function SessionPage(props: PageProps<"/[exam]/[year]/[session]">) {
  const { exam, year, session } = await props.params;
  const found = findFreeSession(exam, year, session);
  if (found === null) notFound();
  return <SessionContent {...found} />;
}
