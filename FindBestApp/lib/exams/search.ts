import type { Metadata } from "next";
import { absoluteUrl, INDEX_QUESTION_PAGES, SITE_NAME } from "../site.ts";
import { listExams, type PublicRound, type RoundSession } from "./catalog.ts";
import { examPath, questionPath, recordPath, roundPath, roundTitle, sessionPath, sessionTitle } from "./labels.ts";

// 검색 노출(W-4b). 검색에 내는 쪽은 `indexedPaths`의 목록 하나가 정한다.
// `noindex`, canonical, sitemap, 구조화 데이터가 모두 이 목록을 보므로 서로 어긋나지 않는다.
// 목록에 없는 쪽(잠긴 회차, 푸는 화면, 기록 쪽, 새로 만든 쪽)은 저절로 `noindex`다.

/** 검색에 내는 쪽의 주소: 홈, 종목 홈, 무료 회차, 그 교시들. 문항 쪽은 스위치가 열렸을 때만 든다. */
export function indexedPaths(): string[] {
  const sessionPaths = (round: PublicRound, session: RoundSession) => [
    sessionPath(round, session),
    ...(INDEX_QUESTION_PAGES
      ? Array.from({ length: session.questionCount }, (_, i) => questionPath(round, session, i + 1))
      : []),
  ];
  return [
    "/",
    ...listExams().flatMap((exam) => [
      examPath(exam.id),
      ...exam.rounds
        .filter((round) => round.free)
        .flatMap((round) => [
          roundPath(round),
          ...round.sessions.flatMap((session) => sessionPaths(round, session)),
        ]),
    ]),
  ];
}

/** 검색에 내는 쪽이면 그 쪽의 절대 주소, 아니면 null. `SITE_URL`이 없으면 늘 null이다. */
export function indexedUrl(path: string): string | null {
  const url = absoluteUrl(path);
  return url !== null && indexedPaths().includes(path) ? url : null;
}

/** 쪽마다 적는 글. 둘 다 있어야 한다(공유할 때의 글도 이것으로 만든다). */
interface PageTexts {
  title: string | { absolute: string };
  description: string;
}

/**
 * 쪽의 메타데이터. 모든 쪽이 이 함수로 만든다(`tests/exams/boundaries.test.ts`가 본다).
 * 검색에 내는 쪽에는 자기 주소의 canonical을, 나머지에는 `noindex`를 붙인다. `path`는 그 쪽의 주소다.
 * 공유할 때의 글(`og:`)은 모든 쪽에 넣는다. 검색에 내지 않는 쪽도 메신저로 보낸다. `og:url`은 canonical이 있을 때만, 같은 글자로 넣는다.
 */
export function pageMetadata(path: string, { title, description }: PageTexts): Metadata {
  const url = indexedUrl(path);
  return {
    title,
    description,
    // 제목에 사이트 이름을 붙이지 않는다. 이름은 `siteName`에 따로 있다.
    openGraph: { title, description, siteName: SITE_NAME, type: "website", locale: "ko_KR", ...(url !== null && { url }) },
    ...(url === null ? { robots: { index: false } } : { alternates: { canonical: url } }),
  };
}

/** 위치 표시의 한 칸. */
export interface Crumb {
  name: string;
  path: string;
}

/** 종목 홈의 위치. 첫 칸의 이름은 `홈`이 아니라 사이트 이름이다(docs/facts.md W-4 분석 "질문 3"). */
export function examTrail(exam: { id: string; name: string }): Crumb[] {
  return [
    { name: SITE_NAME, path: "/" },
    { name: exam.name, path: examPath(exam.id) },
  ];
}

/** 기록 쪽의 위치. */
export function recordTrail(exam: { id: string; name: string }): Crumb[] {
  return [...examTrail(exam), { name: "학습 기록", path: recordPath(exam.id) }];
}

/** 회차의 위치. */
export function roundTrail(round: PublicRound): Crumb[] {
  return [
    ...examTrail({ id: round.examId, name: round.examName }),
    { name: roundTitle(round), path: roundPath(round) },
  ];
}

/** 교시의 위치. */
export function sessionTrail(round: PublicRound, session: RoundSession): Crumb[] {
  return [...roundTrail(round), { name: sessionTitle(session), path: sessionPath(round, session) }];
}

/** 문항의 위치. */
export function questionTrail(round: PublicRound, session: RoundSession, number: number): Crumb[] {
  return [...sessionTrail(round, session), { name: `${number}번`, path: questionPath(round, session, number) }];
}
