// 사이트 이름과 설명, 사이트의 주소, 검색에 낼지와 오프라인 안내를 켤지를 정하는 스위치는 여기 한 곳에서만 정한다.
// 이름과 짧은 이름은 사용자가 정했다(2026-12-30, docs/backlog.md W-21).
// 이 모듈은 아무것도 가져오지 않는다.
export const SITE_NAME = "기출한판";
/** 홈 화면의 아이콘 밑에 붙는 이름. 길면 잘리므로 12자 안으로 적는다. 이름을 바꿀 때 함께 바꾼다. */
export const SITE_SHORT_NAME = "기출한판";
/** 홈의 설명. 지금 있는 기능만 적는다. */
export const SITE_DESCRIPTION =
  "공인중개사와 주택관리사보 1차 기출문제를 실제 시험처럼 시간을 재며 풀고, 과목별 점수와 틀린 문항을 확인하는 CBT";

/**
 * 문항 쪽(`/<종목>/<연도>/<차수>-<교시>/<번호>`)을 검색에 낼지. 두 조건을 갖춰 열었다:
 *   1. 정답과 채점이 문항 쪽 안에 있다(W-4a).
 *   2. 해설이 붙기 전에 열기로 사용자가 정했다(2026-12-25, docs/backlog.md R-1의 ⓔ).
 * 남은 위험: 남의 글을 옮긴 쪽 320개라 검색 엔진의 대량 생성 정책에 걸릴 수 있고, 걸리면 문항 쪽만이 아니라
 * 사이트가 검색에서 밀리거나 빠질 수 있다. 정답과 채점은 위험을 낮출 뿐이다(docs/facts.md W-4 분석 "질문 2").
 * 다시 닫으려면 이 값 하나를 `false`로 바꾸고 다시 빌드한다. 문항 쪽이 `noindex`가 되고 sitemap에서 빠진다.
 * 열려 있어도 `SITE_URL`이 없는 빌드는 색인되지 않는다.
 */
export const INDEX_QUESTION_PAGES: boolean = true;

/**
 * 오프라인 안내(서비스 워커)를 켤지. 켜면 모든 쪽이 `/sw.js`를 등록하고, 연결이 끊긴 채 쪽을 열면 안내가 나오고,
 * 무료 교시를 받아 둘 수 있다.
 * 끄려면 이 값을 `false`로 바꾼 빌드를 올린다. 그 빌드의 `/sw.js`가 켠 적이 있는 브라우저의 캐시와 등록을 지운다.
 * 환경 변수로 두지 않는다: 배포할 때 빠뜨리면 켜 둔 사람의 것이 조용히 지워진다. README "오프라인 안내"를 본다.
 */
export const OFFLINE_ENABLED: boolean = false;

/**
 * 사이트의 주소(`https://example.test` 꼴, 끝에 `/` 없음). 환경 변수 `SITE_URL`로 받고, 읽는 곳은 여기뿐이다.
 * 없거나 빈 값이면 null이고, 그때는 색인되지 않는 빌드다. 쪽은 빌드 때 굳으므로 뜻이 있는 것은 빌드에 준 값이다.
 * 어긋난 값이면 던진다(빌드가 실패한다). 받은 값에 비밀번호가 들었을 수 있어 오류 글에 되찍지 않는다.
 */
function siteUrl(): string | null {
  const given = process.env.SITE_URL;
  if (given === undefined || given === "") return null;
  const origin = given.replace(/\/$/, "");
  if (!origin.startsWith("https://") || !URL.canParse(origin) || new URL(origin).origin !== origin) {
    throw new Error(
      "환경 변수 SITE_URL이 잘못됐습니다. https://로 시작하고 도메인까지만 있는 주소여야 합니다(예: https://example.test). " +
        "경로, 물음표, #, 계정은 받지 않습니다. 도메인은 소문자로 적고 한글 도메인은 xn-- 꼴로 적습니다.",
    );
  }
  return origin;
}

/** `/`로 시작하는 주소를 절대 주소로 바꾼다. canonical·sitemap·구조화 데이터가 모두 이 글자를 그대로 쓴다. `SITE_URL`이 없으면 null. */
export function absoluteUrl(path: string): string | null {
  const url = siteUrl();
  return url === null ? null : `${url}${path}`;
}

/** 받는 메일 주소의 꼴. 링크를 깨거나 다른 칸을 더할 수 있는 글자(`?`, `&`, `,`, `#`, `%` 등)와 한글을 받지 않는다. */
const EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/**
 * 오류 신고를 받는 메일 주소. 환경 변수 `REPORT_EMAIL`로 받고, 읽는 곳은 여기뿐이다. 없거나 빈 값이면 null이고,
 * 그때는 신고 링크도 신고에 관한 글도 내지 않는다. 어긋난 값이면 던진다. 받은 값은 오류 글에 되찍지 않는다.
 */
export function reportEmail(): string | null {
  const given = process.env.REPORT_EMAIL;
  if (given === undefined || given === "") return null;
  if (!EMAIL.test(given)) {
    throw new Error(
      "환경 변수 REPORT_EMAIL이 잘못됐습니다. 메일 주소 하나여야 합니다(예: report@example.test). " +
        "@ 앞에는 영문자, 숫자, 점, 밑줄, +, -만, 뒤에는 점이 하나 이상 있는 도메인만 받습니다. 한글 도메인은 xn-- 꼴로 적습니다.",
    );
  }
  return given;
}

/**
 * 빌드에 굳히는 값(`next.config.ts`의 `env`). 잠긴 회차의 쪽은 요청 때 그리므로, 굳히지 않으면 띄울 때의 값을 읽어
 * 미리 만든 쪽과 달라진다. 없는 값은 빈 글자로 굳힌다. 빼면 띄울 때 준 값이 들어온다.
 * `OFFLINE_ENABLED`는 환경에서 받지 않고 위의 상수를 옮긴 것이다. 상수로 가르면 끈 빌드에도 받아 두는 조각이 실려,
 * 푸는 화면(`cbt/page.tsx`)이 이 값으로 갈라 조각을 뗀다.
 */
export function buildEnv(): Record<string, string> {
  return { SITE_URL: siteUrl() ?? "", REPORT_EMAIL: reportEmail() ?? "", OFFLINE_ENABLED: String(OFFLINE_ENABLED) };
}
