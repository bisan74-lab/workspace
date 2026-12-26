import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CbtContent, cbtTexts } from "@/app/_components/cbt/cbt-content";
import { cbtPath, findExam, findLockedSession, pageMetadata } from "@/lib/exams";
import { readGrants } from "@/lib/read-grants";

// 잠긴 회차의 푸는 화면. 주소와 판정은 옆의 교시 쪽(`../page.tsx`)과 같다.
export const dynamic = "force-dynamic";

type Props = PageProps<"/pass/[exam]/[year]/[session]/cbt">;

async function find(props: Props) {
  const { exam, year, session } = await props.params;
  return findLockedSession(exam, year, session, await readGrants(), Date.now());
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props);
  if (found === null) return {};
  return pageMetadata(cbtPath(found.round, found.session), cbtTexts(found));
}

export default async function LockedCbtPage(props: Props) {
  const found = await find(props);
  const passing = found === null ? undefined : findExam(found.round.examId)?.passing;
  if (found === null || passing === undefined) notFound();
  return <CbtContent {...found} passing={passing} />;
}
