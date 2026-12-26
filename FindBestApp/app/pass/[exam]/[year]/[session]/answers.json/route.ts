import { findLockedAnswers } from "@/lib/exams";
import { readGrants } from "@/lib/read-grants";

// 잠긴 회차의 정답 파일. 주소와 판정은 옆의 교시 쪽(`../page.tsx`)과 같다.
export const dynamic = "force-dynamic";

// 쪽과 달리 라우트 핸들러의 응답에는 Next.js가 `Cache-Control`을 붙이지 않는다. 거절에도 직접 붙인다.
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(_request: Request, { params }: RouteContext<"/pass/[exam]/[year]/[session]/answers.json">) {
  const { exam, year, session } = await params;
  const answers = findLockedAnswers(exam, year, session, await readGrants(), Date.now());
  if (answers === null) return new Response(null, { status: 404, headers: HEADERS });
  return Response.json({ answers }, { headers: HEADERS });
}
