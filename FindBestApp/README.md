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
| `npm run content:check` | 문항 데이터가 형식과 글 규칙(`docs/content-format.md`)에 맞는지 검사한다. 파일에 적힌 `kind`로 갈라 교시 파일(`"session"`), 정답 파일(`"answers"`), 종목 정의(`"exam"`)의 형식으로 본다. 인자가 없으면 `content/exams/` 아래의 모든 `.json`을 보고 폴더 교차 검사(파일의 자리, 종목 정의, 교시 파일과 정답 파일의 짝)까지 한다. `npm run content:check -- <파일…>`이면 준 파일의 형식만 본다. `-- --dir <폴더>`는 폴더 검사를 다른 폴더에 한다. 어긋나면 종료 코드 1이고 오류마다 `<파일 경로>: <path>: <메시지>`를 한 줄씩 찍는다. 옮기는 중인 회차(정답 파일이 없거나 교시 파일이 일부만 있다)는 오류가 아니고 `알림: …` 줄로 알린다. |
| `npm run content:structure` | `npm run content:structure -- <교시 파일…> [--pages 1-3]`. 옮긴 파일을 원본의 구조 요약(`content/structure/`)과 견준다: 쪽마다 글상자 수, 표의 행 × 열, 밑줄 수. 종료 코드는 0 어긋난 곳 없음, 1 있음, 2 견주지 못함. |
| `npm run content:diff` | `npm run content:diff -- <A> <B> [--pages 1-3]`. 같은 교시를 따로 옮긴 두 파일을 문항 번호로 맞춰 견준다(독립 대조). 마지막 줄은 `불일치 N건(글자 a, 띄어쓰기 b, 구조 c), 문항 M개`. 정답 파일 둘을 주면 교시와 번호로 맞춰 정답을 견주고 마지막 줄은 `불일치 N건, 정답 M개`다(`--pages` 없이). 종료 코드는 0 불일치 없음, 1 있음, 2 견주지 못함. |
| `npm run content:merge` | `npm run content:merge -- <part 파일…> [--out <파일>]`. 쪽 묶음으로 옮긴 부분 파일(`part-p<AA>-<BB>.json`)을 같은 폴더의 재옮김(`recheck-p<AA>-<BB>.json`)과 견주어, 모두 형식·구조에 맞고 불일치 0건일 때만 교시 파일 하나로 합친다. 합친 파일의 `verification`은 모두 `"independent"`다. `--out`이 없으면 판정만 한다. 정답 파일은 `npm run content:merge -- <…/answers-part.json> [--out <…/answers.json>]`으로 합친다(재옮김은 같은 폴더의 `answers-recheck.json`. 불일치 0건이고 정답이 1개 이상일 때만 `verification: "independent"`로 쓴다). 종료 코드는 0 합침, 1 합치지 않음, 2 합치지 못함(이름·파일·JSON). |

`content:*` 명령을 쓰는 순서(옮김 → 검사 → 독립 재옮김 → 견주기 → 합치기)와 출력의 꼴은 `docs/transcription.md`에 있다. 최종정답을 옮기는 순서는 그 문서의 "정답표 옮기기"다.

`next`를 부르는 명령에는 모두 `NEXT_TELEMETRY_DISABLED=1`이 붙어 있어 사용 통계를 보내지 않는다.

## 구조

- `app/`: 화면(App Router). 저장소 루트에 두고 `src/`는 쓰지 않는다.
- `lib/site.ts`: 사이트 이름과 설명. 이 값은 여기 한 곳에서만 고친다.
- `lib/content/`: 문항 데이터 형식. 형식의 원본은 `types.ts`의 타입이고(JSON Schema를 따로 두지 않는다), `validateSessionFile`(검증기: 구조와 글 규칙. 글 규칙의 낱낱은 `text-rules.ts`), `parseRichText`(글 문법), `questionId`(문항 식별자)를 내보낸다. 콘텐츠 명령이 쓰는 모듈도 여기 있다: `structure.ts`(구조 요약과 견주기), `diff.ts`(두 옮김 견주기), `merge.ts`(부분 파일 합치기). 정답 파일과 종목 정의의 것도 여기 있다: `validateAnswersFile`과 정답 견주기·합치기(`answers.ts`), `validateExamDefinition`(`exam-definition.ts`), 폴더 교차 검사(`folder.ts`).
- `scripts/`: Node로 바로 실행하는 TypeScript 스크립트. 아래 "스크립트를 쓸 때"를 지킨다.
- `scripts/py/`: 원본 PDF(문제지 zip 안의 PDF, zip이 아닌 최종정답 PDF)를 그림으로 그리고 쪽별 구조를 세는 Python 도구. 이 저장소에는 커밋하지만 공개 저장소에는 없다(`.gitattributes`의 `export-ignore`. 이용 허락 확인 대기, `docs/backlog.md` L-1).
- `tests/`: Vitest 테스트. `@/`는 저장소 루트를 가리킨다(`tsconfig.json`의 `paths`).
- `tests/fixtures/content/`: 검증기 시험용 파일. `gongin-2026-1-1.sample.json`은 V-4 표본을 정식 형식으로 바꾸고 글 규칙대로 고친 교시 파일, `*.structures.json`은 구조만 본뜬 예, `answers.sample.json`은 지어낸 정답 파일이다(실제 시험의 정답이 아니다). 콘텐츠가 아니다.
- `content/`: 문항 데이터. 파일은 세 가지다. 교시 파일(교시 하나가 파일 하나) `content/exams/<종목>/<연도>/<차수>-<교시>.json`, 정답 파일(최종정답 PDF 하나가 파일 하나) `content/exams/<종목>/<연도>/answers.json`, 종목 정의(교시 구성, 시험 시간, 합격 기준) `content/exams/<종목>/exam.json`. `npm test`도 이 자리의 모든 `.json`을 검사하고 폴더 교차 검사를 한다. 교시 파일과 정답 파일은 `npm run content:merge`로만 쓴다(손으로 고치지 않는다). 종목 정의는 사람이 적는다. `content/pilot/`은 측정 기록이라 고치지 않는다. `content/raw/`(원본)는 커밋하지 않는다.
- `content/structure/`: 원본 문제지의 구조 요약(쪽마다 글상자·표·밑줄 수). 자리는 `content/structure/<종목>/<연도>.json`이고 커밋한다. 문항의 글이 아니라 개수뿐이다.
- `content/work/`: 옮기는 동안의 작업물. 원본을 그린 그림과 쪽 묶음의 부분 파일(`part-p<AA>-<BB>.json`, `recheck-p<AA>-<BB>.json`), 정답표를 옮긴 파일(`answers/answers-part.json`, `answers/answers-recheck.json`)을 둔다. 커밋하지 않는다(`.gitignore`).
- `docs/transcription.md`: 그림 문제지를 옮기는 순서와 작업 규칙(쪽 묶음, 독립 대조, 부분 파일 합치기, 정답표 옮기기).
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
