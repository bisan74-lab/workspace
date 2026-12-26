import type { PublicExam } from "./catalog.ts";
import { sessionSegment } from "./labels.ts";

// `next.config.ts`의 `beforeFiles` rewrite를 만든다. 보이는 주소는 바뀌지 않고, 그리는 쪽만 정한다.
// 빌드할 때 굳는다. 띄울 때 다른 회차 폴더를 줘도 이 목록은 바뀌지 않는다.
// 여는지는 여기서 정하지 않는다. `/pass/…`의 쪽이 읽기 계층의 판정을 거친다.

export interface Rewrite {
  source: string;
  destination: string;
}

/** 어느 쪽 파일에도 걸리지 않는 주소. 여기로 넘기면 404 화면이 나온다. */
const NOWHERE = "/_none/_none/_none/_none/_none/_none";

/**
 * 잠긴 회차의 주소(`/<종목>/<연도>/` 아래 전부)를 요청 때 그리는 `/pass/…`로 넘긴다.
 * 잠긴 회차가 없는 종목은 뺀다. 연도 목록이 비면 `source`가 틀린 꼴이 되어 빌드가 실패한다(공개 묶음).
 */
function lockedRewrites(exams: readonly PublicExam[]): Rewrite[] {
  return exams.flatMap((exam) => {
    const years = exam.rounds.filter((round) => !round.free).map((round) => round.year);
    if (years.length === 0) return [];
    return [{ source: `/:exam(${exam.id})/:year(${years.join("|")})/:rest+`, destination: "/pass/:exam/:year/:rest+" }];
  });
}

/** 준 마디들로 시작하는 주소를 빼는 정규식 조각. 뺄 것이 없으면 빈 글자다. */
function except(paths: readonly string[]): string {
  return paths.length === 0 ? "" : `(?!(?:${paths.join("|")})/)`;
}

/**
 * 끝 마디의 이름이 정해진 쪽(`record`, `cbt`, `answers.json`)의 없는 주소를 곧바로 404로 보낸다.
 * 그냥 두면 Next.js(16.5.3)가 그 쪽에서 못 찾은 뒤 머리를 뗀 요청으로 옆의 `[year]`·`[number]` 쪽을 다시 찾고,
 * 거기서 `_rsc` 값이 맞지 않는다며 같은 주소로 307을 되풀이한다(미리 받기 요청일 때).
 */
function missingRewrites(exams: readonly PublicExam[]): Rewrite[] {
  const sessions = exams.flatMap((exam) =>
    exam.rounds
      .filter((round) => round.free)
      .flatMap((round) => round.sessions.map((session) => `${exam.id}/${round.year}/${sessionSegment(session)}`)),
  );
  return [
    { source: `/:path(${except(exams.map((exam) => exam.id))}[^/]+)/record`, destination: NOWHERE },
    { source: `/:path(${except(sessions)}[^/]+/[^/]+/[^/]+)/:last(cbt|answers\\.json)`, destination: NOWHERE },
  ];
}

/** 잠긴 회차의 것이 앞이다. `/pass/…`로 넘어간 주소는 마디가 하나 늘어 뒤의 것에 걸리지 않는다. */
export function examRewrites(exams: readonly PublicExam[]): Rewrite[] {
  return [...lockedRewrites(exams), ...missingRewrites(exams)];
}
