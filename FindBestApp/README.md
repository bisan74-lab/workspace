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

`next`를 부르는 명령에는 모두 `NEXT_TELEMETRY_DISABLED=1`이 붙어 있어 사용 통계를 보내지 않는다.

## 구조

- `app/`: 화면(App Router). 저장소 루트에 두고 `src/`는 쓰지 않는다.
- `lib/site.ts`: 사이트 이름과 설명. 이 값은 여기 한 곳에서만 고친다.
- `tests/`: Vitest 테스트. `@/`는 저장소 루트를 가리킨다(`tsconfig.json`의 `paths`).
- `content/`: 문항 데이터. `content/raw/`(원본)는 커밋하지 않는다.
- `.venv/`: Python 도구의 가상환경 자리. ESLint·TypeScript·Vitest·Tailwind가 건드리지 않는다.

## 판을 고정한 까닭

`package.json`의 의존성은 모두 정확한 판으로 적는다. 2026-12-24 기준 최신판보다 낮게 둔 것이 둘 있다.

- `eslint` 9.39.5: `eslint-config-next` 16.5.3이 끌어오는 `eslint-plugin-react`·`eslint-plugin-import`·`eslint-plugin-jsx-a11y`의 peer 범위가 ESLint 9까지다. ESLint 10을 넣으면 설치할 때 peer 경고가 나고 `npm ls --all`이 실패한다.
- `typescript` 6.0.3: `typescript-eslint` 8.x의 peer 범위가 `<6.1.0`이다. TypeScript 7은 이 범위 밖이다.

두 판을 올리려면 위 플러그인들의 peer 범위가 넓어졌는지 먼저 확인한다.

## Next.js 설정에서 끈 것

- `agentRules: false`, `experimental.agentUpgrade: false`: 켜 두면 `next dev`가 저장소 루트에 `AGENTS.md`를 만들고, 빌드할 때 npm 레지스트리를 조회한다. 에이전트 지침은 `CLAUDE.md`에 있으므로 끈다. 보안 권고는 `npm audit`으로 확인한다.
