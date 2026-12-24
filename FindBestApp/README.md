# 국가전문자격 기출 CBT (임시 이름)

공인중개사 등 국가전문자격 기출문제를 CBT로 푸는 웹앱이다. 제품 정의와 규칙은 `CLAUDE.md`, 할 일과 진행 상태는 `docs/backlog.md`, 확인된 사실은 `docs/facts.md`에 있다.

## 준비

Node.js 22.22.2 이상(22 계열), 24.15.0 이상(24 계열), 또는 26 이상이 필요하다. 범위는 `package.json`의 `engines.node`에 적혀 있다.

```bash
npm ci
```

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 서버를 띄운다. |
| `npm run lint` | 타입 검사(`npm run typecheck`)를 한 뒤 ESLint를 돌린다. 경고도 실패로 친다. |
| `npm run typecheck` | 경로 타입과 `next-env.d.ts`를 만든 뒤 `tsc --noEmit`을 돌린다. 빌드하기 전에도 돈다. |
| `npm test` | Vitest를 한 번 돌리고 끝낸다(감시 모드 아님). |
| `npm run build` | 프로덕션 빌드를 만든다. 빌드도 타입 검사를 한다. |
| `npm start` | 빌드한 결과를 띄운다. 포트는 `npm start -- -p 3100`처럼 준다. |
| `npm run content:check` | 교시 파일(문항 데이터)이 형식과 글 규칙(`docs/content-format.md`)에 맞는지 검사한다. 인자가 없으면 `content/exams/` 아래의 모든 `.json`을, `npm run content:check -- <파일…>`이면 준 파일을 본다. 어긋나면 종료 코드 1이고 오류마다 `<파일 경로>: <path>: <메시지>`를 한 줄씩 찍는다. |

`next`를 부르는 명령에는 모두 `NEXT_TELEMETRY_DISABLED=1`이 붙어 있어 사용 통계를 보내지 않는다.

## 구조

- `app/`: 화면(App Router). 저장소 루트에 두고 `src/`는 쓰지 않는다.
- `lib/site.ts`: 사이트 이름과 설명. 이 값은 여기 한 곳에서만 고친다.
- `lib/content/`: 문항 데이터 형식. 형식의 원본은 `types.ts`의 타입이고(JSON Schema를 따로 두지 않는다), `validateSessionFile`(검증기: 구조와 글 규칙. 글 규칙의 낱낱은 `text-rules.ts`), `parseRichText`(글 문법), `questionId`(문항 식별자)를 내보낸다.
- `scripts/`: Node로 바로 실행하는 TypeScript 스크립트. 아래 "스크립트를 쓸 때"를 지킨다.
- `tests/`: Vitest 테스트. `@/`는 저장소 루트를 가리킨다(`tsconfig.json`의 `paths`).
- `tests/fixtures/content/`: 검증기 시험용 교시 파일. `*.sample.json`은 V-4 표본을 정식 형식으로 바꾸고 글 규칙대로 고친 것, `*.structures.json`은 구조만 본뜬 예다. 콘텐츠가 아니다.
- `content/`: 문항 데이터. 교시 하나가 파일 하나이고 자리는 `content/exams/<종목>/<연도>/<차수>-<교시>.json`이다. `npm test`도 이 자리의 모든 `.json`을 검사한다. `content/pilot/`은 측정 기록이라 고치지 않는다. `content/raw/`(원본)는 커밋하지 않는다.
- `.venv/`: Python 도구의 가상환경 자리. ESLint·TypeScript·Vitest·Tailwind가 건드리지 않는다.

## 스크립트를 쓸 때

`scripts/`의 `.ts` 파일은 의존성 없이 `node scripts/<이름>.ts`로 실행한다(Node가 타입만 지우고 돌린다. Node 22.23.2에서 확인했다). 그래서 스크립트와 스크립트가 끌어다 쓰는 `lib/` 모듈은 아래를 지킨다. 어기면 `npm run lint`의 타입 검사가 잡는다(`tsconfig.json`의 `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`).

- 서로 가져올 때 `.ts` 확장자까지 적은 상대 경로를 쓴다(`"../lib/content/index.ts"`). `@/` 별칭은 Node가 풀지 못한다. `tests/`와 `app/`에서는 `@/lib/content`로 가져와도 된다.
- 타입은 `import type`으로 가져온다.
- `enum`, 값이 있는 `namespace`, 생성자의 매개변수 속성처럼 지워지지 않는 문법을 쓰지 않는다.
- `package.json`의 명령에는 `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON`을 붙인다(`package.json`에 `"type"`이 없어서 나오는 경고를 끈다).

## 판을 고정한 까닭

`package.json`의 의존성은 모두 정확한 판으로 적는다. 2026-12-24 기준 최신판보다 낮게 둔 것이 둘 있다.

- `eslint` 9.39.5: `eslint-config-next` 16.5.3이 끌어오는 `eslint-plugin-react`·`eslint-plugin-import`·`eslint-plugin-jsx-a11y`의 peer 범위가 ESLint 9까지다. ESLint 10을 넣으면 설치할 때 peer 경고가 나고 `npm ls --all`이 실패한다.
- `typescript` 6.0.3: `typescript-eslint` 8.x의 peer 범위가 `<6.1.0`이다. TypeScript 7은 이 범위 밖이다.

두 판을 올리려면 위 플러그인들의 peer 범위가 넓어졌는지 먼저 확인한다.

## Next.js 설정에서 끈 것

- `agentRules: false`, `experimental.agentUpgrade: false`: 켜 두면 `next dev`가 저장소 루트에 `AGENTS.md`를 만들고, 빌드할 때 npm 레지스트리를 조회한다. 에이전트 지침은 `CLAUDE.md`에 있으므로 끈다. 보안 권고는 `npm audit`으로 확인한다.
