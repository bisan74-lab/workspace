import { notFound } from "next/navigation";
import { findFreeAnswers, freeSessionParams } from "@/lib/exams";

// 정답 파일 `/<종목>/<연도>/<차수>-<교시>/answers.json`(W-3a). 무료 회차에만 있고 빌드할 때 굳힌다.
// 푸는 화면이 제출한 뒤에만 받는다. 정답은 문항 쪽의 HTML에만 있고, 교시 쪽과 푸는 화면의 HTML에는 넣지 않는다.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return freeSessionParams();
}

export async function GET(_request: Request, { params }: RouteContext<"/[exam]/[year]/[session]/answers.json">) {
  const { exam, year, session } = await params;
  const answers = findFreeAnswers(exam, year, session);
  if (answers === null) notFound();
  return Response.json({ answers }, { headers: { "X-Robots-Tag": "noindex" } });
}
