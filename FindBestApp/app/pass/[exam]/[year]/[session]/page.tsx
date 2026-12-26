import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionContent, sessionTexts } from "@/app/_components/session-content";
import { findLockedSession, pageMetadata, sessionPath } from "@/lib/exams";
import { readGrants } from "@/lib/read-grants";

// 잠긴 회차의 교시. 보이는 주소는 무료 회차와 같은 `/<종목>/<연도>/<차수>-<교시>`이고 `next.config.ts`의 rewrite가 여기로 넘긴다.
// 요청마다 이용권을 읽어 그린다. 미리 만들거나 저장하지 않는다. 열 수 없는 것과 없는 것은 똑같이 404다.
export const dynamic = "force-dynamic";

type Props = PageProps<"/pass/[exam]/[year]/[session]">;

async function find(props: Props) {
  const { exam, year, session } = await props.params;
  return findLockedSession(exam, year, session, await readGrants(), Date.now());
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props);
  if (found === null) return {};
  return pageMetadata(sessionPath(found.round, found.session), sessionTexts(found));
}

export default async function LockedSessionPage(props: Props) {
  const found = await find(props);
  if (found === null) notFound();
  return <SessionContent {...found} />;
}
