# 기출한판

국가전문자격 기출문제를 CBT로 푸는 웹앱이다. 싣는 종목은 공인중개사와 주택관리사보 1차다. 제품 정의와 규칙은 `CLAUDE.md`, 할 일과 진행 상태는 `docs/backlog.md`, 확인된 사실은 `docs/facts.md`에 있다.

## 준비

Node.js 22.22.2 이상의 22 계열이 필요하다. 돌려 본 것이 22뿐이라 배포처가 다른 판을 고르지 않게 `package.json`의 `engines.node`에 이 계열만 적었다. 판을 올릴 때는 그 판에서 lint·test·build·e2e를 다시 돌린다.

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
| `npm run e2e` | 빌드해 둔 결과를 띄워 브라우저로 밟는다(Playwright). 먼저 `npm run build`를 돌린다. 아래 "브라우저로 밟는 시험". |
| `npm run build` | 프로덕션 빌드를 만든다. 빌드도 타입 검사를 한다. |
| `npm start` | 빌드한 결과를 띄운다. 포트는 `npm start -- -p 3100`처럼 준다. |
| `npm run content:check` | 문항 데이터가 형식과 글 규칙(`docs/content-format.md`)에 맞는지 검사한다. 파일에 적힌 `kind`로 갈라 교시 파일(`"session"`), 정답 파일(`"answers"`), 종목 정의(`"exam"`)의 형식으로 본다. 인자가 없으면 `content/exams/` 아래의 모든 `.json`을 보고 폴더 교차 검사(파일의 자리, 종목 정의, 교시 파일과 정답 파일의 짝)까지 한다. `npm run content:check -- <파일…>`이면 준 파일의 형식만 본다. `-- --dir <폴더>`는 폴더 검사를 다른 폴더에 한다. 어긋나면 종료 코드 1이고 오류마다 `<파일 경로>: <path>: <메시지>`를 한 줄씩 찍는다. 옮기는 중인 회차(정답 파일이 없거나 교시 파일이 일부만 있다)는 오류가 아니고 `알림: …` 줄로 알린다. |
| `npm run content:structure` | `npm run content:structure -- <교시 파일…> [--pages 1-3]`. 옮긴 파일을 원본의 구조 요약(`content/structure/`)과 견준다: 쪽마다 글상자 수, 표의 행 × 열(테두리 없는 표는 뺀다), 밑줄 수(문항 밖 밑줄은 뺀다). 종료 코드는 0 어긋난 곳 없음, 1 있음, 2 견주지 못함. |
| `npm run content:diff` | `npm run content:diff -- <A> <B> [--pages 1-3]`. 같은 교시를 따로 옮긴 두 파일을 문항 번호로 맞춰 견준다(독립 대조). 마지막 줄은 `불일치 N건(글자 a, 띄어쓰기 b, 구조 c), 문항 M개`. 정답 파일 둘을 주면 교시와 번호로 맞춰 정답을 견주고 마지막 줄은 `불일치 N건, 정답 M개`다(`--pages` 없이). 종료 코드는 0 불일치 없음, 1 있음, 2 견주지 못함. |
| `npm run content:merge` | `npm run content:merge -- <part 파일…> [--out <파일>]`. 쪽 묶음으로 옮긴 부분 파일(`part-p<AA>-<BB>.json`)을 같은 폴더의 재옮김(`recheck-p<AA>-<BB>.json`)과 견주어, 모두 형식·구조에 맞고 불일치 0건일 때만 교시 파일 하나로 합친다. 합친 파일의 `verification`은 모두 `"independent"`다. `--out`이 없으면 판정만 한다. 정답 파일은 `npm run content:merge -- <…/answers-part.json> [--out <…/answers.json>]`으로 합친다(재옮김은 같은 폴더의 `answers-recheck.json`. 불일치 0건이고 정답이 1개 이상일 때만 `verification: "independent"`로 쓴다). 종료 코드는 0 합침, 1 합치지 않음, 2 합치지 못함(이름·파일·JSON). |
| `npm run content:fetch` | `npm run content:fetch -- [--exam <종목>] [--download]`. 큐넷의 원본(문제지와 최종정답)이 `content/raw/<종목>/`에 있는지 목록(`content/sources/<종목>.json`)과 견준다. 종목은 `gongin`(2014~2026년, zip·PDF)과 `jutaek`(2015~2026년, zip·PDF·HWP·JPG)이고 `--exam`이 없으면 `gongin`이다. `--download`가 없으면 보기만 한다(네트워크를 쓰지 않고 아무 파일도 쓰지 않는다). 파일마다 `있음`, `있음(해시 없음)`, `받을 것`, `어긋남`을 찍는다. `--download`는 없는 것만 하나씩, 1.5초 넘게 쉬어 가며 받고 목록의 빈 `sha256`을 채운다. 어긋난 파일이 있으면 요청하지 않고, 받다가 실패하면 다시 시도하지 않고 멈춘다. **실제로 받는 것은 메인 세션만 한다**(개발·검증·재수정 담당은 `--download`를 가짜 `fetch` 없이 돌리지 않는다). 종료 코드는 0 맞음, 1 어긋난 파일이 있거나 받다가 실패함, 2 인자나 목록이 잘못됨. |

`content:*` 명령을 쓰는 순서(옮김 → 검사 → 독립 재옮김 → 견주기 → 합치기)와 출력의 꼴은 `docs/transcription.md`에 있다. 최종정답을 옮기는 순서는 그 문서의 "정답표 옮기기"다.

`next`를 부르는 명령에는 모두 `NEXT_TELEMETRY_DISABLED=1`이 붙어 있어 사용 통계를 보내지 않는다.

## 화면과 주소

화면 일곱과 정답 파일, `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, `sw.js`는 모두 빌드할 때 미리 만든다. 목록에 없는 주소는 한글 404 화면이다(쪽 파일 여섯과 `answers.json/route.ts`의 `dynamicParams = false`). 잠긴 회차의 교시·문항·푸는 화면(열 수 없으면 그 자리의 안내)과 정답 파일만 요청할 때마다 그린다(아래 "잠긴 회차의 주소").

| 주소 | 화면 | 파일 |
| --- | --- | --- |
| `/` | 사이트 설명, 종목 목록과 종목마다 풀 수 있는 회차의 수(무료와 이용권. 아직 열지 않은 회차는 세지 않는다). 공개 회차가 있는 종목만 나온다. 하나도 없으면 "준비 중입니다." 이 브라우저에서 풀던 교시가 있으면 목록 아래에 "이어 풀기"가 나온다 | `app/page.tsx` |
| `/<종목>` (예: `/gongin`) | 종목 홈. 회차 목록(연도가 큰 것부터, 무료/이용권/아직 열지 않음 표시, 문항 수)과 합격 기준, 기록 쪽으로 가는 링크. 이용권으로 여는 회차가 있으면 판매하지 않는다는 문장 | `app/[exam]/page.tsx` |
| `/<종목>/record` (예: `/gongin/record`) | 기록 쪽. 이 브라우저에 쌓인 지난 풀이로 과목별 정답률, 오답노트, 교시마다의 이력을 보인다. 미리 만든 HTML에는 틀만 있고 브라우저가 채운다. 종목 홈과 결과 화면에서 간다. 늘 `noindex`다 | `app/[exam]/record/page.tsx` |
| `/<종목>/<연도>` (예: `/gongin/2026`) | 회차. 교시마다 시험 시간·문항 수·과목과 번호 범위, 출처 표시. 무료 회차와 이용권으로 여는 회차에는 푸는 화면과 교시 쪽으로 가는 링크가 있고, 뒤의 것에는 이용권 안내도 있다. 아직 열지 않은 회차에는 링크가 없다 | `app/[exam]/[year]/page.tsx` |
| `/<종목>/<연도>/<차수>-<교시>` (예: `/gongin/2026/1-1`) | 교시. 무료 회차는 미리 만들고, **잠긴 회차는 이용권이 있을 때만 열린다.** 그 교시의 모든 문항(지문, 글상자, 표, 보기, 문항 출처)과 과목으로 건너뛰는 링크. 문항마다 `id="q-<번호>"`와 문항 쪽으로 가는 링크가 있다 | `app/[exam]/[year]/[session]/page.tsx` |
| `/<종목>/<연도>/<차수>-<교시>/<번호>` (예: `/gongin/2026/1-1/12`) | 문항 쪽. 무료 회차는 미리 만들고, **잠긴 회차는 이용권이 있을 때만 열린다.** 문항 하나와 접힌 정답("정답 보기"). 보기를 골라 채점할 수 있고, 채점한 자리에서 다음 문항(오답노트에 있는 문항이면 노트의 다음 문항)으로 잇는다. 교시 쪽의 그 자리와 푸는 화면, 앞·뒤 문항으로 간다. 번호에 0을 붙이지 않는다. 검색에 낸다(스위치로 닫을 수 있다. 아래 "배포") | `app/[exam]/[year]/[session]/[number]/page.tsx` |
| `/<종목>/<연도>/<차수>-<교시>/cbt` (예: `/gongin/2026/1-1/cbt`) | 푸는 화면. 무료 회차는 미리 만들고, **잠긴 회차는 이용권이 있을 때만 열린다.** 시간을 재거나 재지 않고 시작한다. 한 번에 한 문항을 보이고 답 고르기, 이전·다음, 답안 표, 이어 풀기, 멈추기, 제출이 된다. 제출하면 채점해 과목별 점수와 합격 기준을 넘었는지를 보이고, 틀린 문항을 정답과 함께 다시 볼 수 있고, 그 회차에서 다음에 풀 교시로 잇는다. 푸는 중에 뒤로 가면 나갈지 먼저 묻고, 채점한 문항에서 뒤로 가면 결과로 간다. 글이 교시 쪽과 같아 `noindex`다 | `app/[exam]/[year]/[session]/cbt/page.tsx` |
| `/<종목>/<연도>/<차수>-<교시>/answers.json` (예: `/gongin/2026/1-1/answers.json`) | 정답 파일(화면이 아니다). 무료 회차는 미리 만들고, **잠긴 회차는 이용권이 있을 때만 열린다.** `{"answers":[[2],[4],…]}` 꼴로 문항 번호 순이다. 푸는 화면이 제출한 뒤에만 받는다(문항 쪽은 받지 않는다). `X-Robots-Tag: noindex`가 붙는다 | `app/[exam]/[year]/[session]/answers.json/route.ts` |
| `/sitemap.xml`, `/robots.txt` | 검색 엔진이 읽는 파일(화면이 아니다). 앞의 것은 검색에 내는 쪽의 주소 목록이고, 뒤의 것은 아무것도 막지 않는다 | `app/sitemap.ts`, `app/robots.ts` |
| `/manifest.webmanifest`, `/favicon.ico`, `/apple-icon.png`, `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png` | 홈 화면에 더할 때와 탭에 쓰는 이름과 그림(화면이 아니다). 아래 "아이콘" | `app/manifest.ts`, `app/favicon.ico`, `app/apple-icon.png`, `public/` |
| `/sw.js` | 서비스 워커(화면이 아니다). 끊긴 때 받아 둔 교시나 안내를 내거나, 꺼져 있으면 앞의 워커를 치운다. **공개한 뒤에는 없애지 않는다.** 아래 "오프라인 안내" | `app/sw.js/route.ts` |

- 종목 홈, 회차, 교시, 문항 쪽의 맨 위에는 위치 표시(`사이트 이름 › 종목 › 회차 › 교시 › 번호`)가 있다.
- 종목과 연도는 회차 폴더의 이름 그대로다. 교시 마디는 교시 파일의 이름(`1-1`)과 같다.
- **잠긴 회차의 문항과 정답은 미리 만든 쪽과 브라우저로 가는 파일 어디에도 없다.** 미리 만드는 쪽이 부르는 함수(`findFreeSession`, `findFreeQuestion`, `findFreeAnswers`)는 무료 회차의 것만 준다. 무료 회차의 정답은 정답 파일과 문항 쪽의 HTML에 있고, 교시 쪽과 푸는 화면의 HTML에는 없다.
- **고른 답은 그 브라우저의 `localStorage`에만 있다.** 열쇠는 `cbt:<종목>-<연도>-<차수>-<교시>`이고 값은 `{"v":2,"answers":{"<번호>":<1~5>},"current":<보던 번호>,"run":<상태>}`다. `run`은 시작하기 전에는 null이고, 시작하면 `lib/cbt/run.ts`의 `Run`(재는 중·멈춤·시간이 끝난 뒤 계속·시간 없이·제출함)이다. 채점한 풀이는 제출함 안에 `result`(과목 순서대로 맞은 문항 수, 전항 정답인데 답하지 않은 문항 수)가 더 있다. `run`이 없던 `"v":1`의 값은 답을 살려 시작하지 않은 풀이로 읽는다. 어긋난 값은 버리고 처음 상태로 연다. 저장소가 막힌 브라우저에서는 메모리에만 두고 저장되지 않는다고 알린다. 서버로 보내지 않는다.
- **제출한 풀이는 지난 풀이로 쌓인다.** 열쇠는 `cbt-log:<종목>-<연도>-<차수>-<교시>`이고 값은 `{"v":1,"attempts":[…]}`다. 풀이 하나는 제출한 때 `at`, 걸린 시간 `elapsed`(시간 없이 풀었으면 null), 시간이 끝난 뒤 냈는지 `late`, 고른 답 `answers`, 채점한 것 `result`(`correct`·`voidUnanswered`와, 틀렸거나 답하지 않은 문항의 번호 `missed`)다. 채점하지 못한 풀이에는 `result`가 없고, 점수만 아는 풀이에는 `missed`가 없다. 둘 다 그 교시의 정답을 다음에 받은 때 채운다. 결과 화면이 뜰 때 적고 같은 `at`을 두 번 적지 않으므로, "다시 풀기"가 지우는 것은 진행 중인 풀이의 값뿐이다. 어긋난 풀이는 그것만 빼고 읽고, 모르는 `v`는 읽지도 덮어쓰지도 않는다. 적지 못하면 화면이 그렇다고 알린다(풀이만 적고 점수를 적지 못했으면 점수는 다음에 채점된다고 알린다). 제출하는 순간 진행 중인 풀이의 저장만 실패하고 지난 풀이에는 적혔으면, 저장에 남은 제출 전의 값을 지워 같은 풀이가 두 번 쌓이지 않게 한다. 정답은 저장하지 않는다. 시작 화면과 결과 화면이 최근 다섯 개를, 기록 쪽이 모두를 보인다.
- **풀지 않은 과목.** 제출한 풀이에 그 과목의 답이 하나도 없고 같은 교시의 다른 과목에는 답이 하나라도 있으면 풀지 않은 과목이다. 한 문항이라도 답했으면 푼 과목이고, 답이 하나도 없는 풀이는 모든 과목이 0점이다. 저장에 표시하지 않고 `answers`와 과목 범위에서 셈한다(`lib/cbt/grade.ts`의 `isSkipped` 하나). 저장된 `correct`에는 0이, `missed`에는 그 과목의 번호가 그대로 있으므로 읽는 쪽이 이 함수로 가린다. 결과 화면과 지난 풀이는 점수 대신 `풀지 않음`이라고 적고, 제출할 수 있는 창(확인 창, 시간이 끝났다는 창)은 이번 채점과 기록에서 빠진다고 미리 말한다. 채점한 문항을 다시 볼 때의 답안 표는 그 과목에 `풀지 않음`이라고 적고 번호만 두며, 수는 결과 화면과 같게 푼 과목의 것만 센다.
- **기록 쪽의 셈.** 정답률과 오답노트는 과목마다 **그 과목을 푼, 채점된 마지막 풀이**만 쓴다. 그래서 한 과목만 풀어 제출해도 다른 과목의 기록은 앞 풀이의 것 그대로이고, 한 교시의 과목들이 서로 다른 풀이를 기준으로 할 수 있다. 과목은 이름으로 묶는다(`lib/exams/subjects.ts`의 `groupSubjects`: 같은 차수에서 공백을 뗀 이름의 한쪽이 다른 쪽의 앞부분이면 같은 과목. 순서로 묶지 않는다). 오답노트의 번호는 문항 쪽으로 가고, 아직 열지 않은 회차의 번호는 링크가 아니다. 이용권으로 여는 회차의 번호는 누구에게나 링크이고, 이용권이 없으면 누른 뒤에 안내가 나온다. 기록과 오답노트는 무료라 이용권이 있는지로 가리지 않는다. 목록에 없는 회차의 이력은 푼 때와 맞은 수의 합(과 답하지 않은 전항 정답의 수)만 보이고 정답률에 넣지 않는다. 문항의 글과 정답은 싣지 않고, 아무것도 보내거나 받지 않는다.
- **오답노트에서 뺀 표시**의 열쇠는 `cbt-note:<종목>-<연도>-<차수>-<교시>`이고 값은 `{"v":2,"marks":[{"at":<어느 풀이의 것인가>,"removed":[<번호>,…]},…]}`다. 문항의 과목이 기준으로 하는 풀이의 표시만 들으므로, 그 과목을 다시 풀어 또 틀린 문항은 다시 나오고 다른 과목에서 뺀 것은 그대로다. 쓸 때는 저장을 다시 읽어 그 `at`의 표시만 바꾸고 다른 표시는 지우지 않는다. 표시가 하나뿐이던 `{"v":1,"at":…,"removed":[…]}`은 표시 하나로 읽고 다음에 쓸 때 새 꼴로 적는다. 모르는 `v`는 읽지도 덮어쓰지도 않는다.
- **"기록 모두 지우기"** 는 그 종목의 `cbt-log:`·`cbt-note:` 열쇠와, `cbt:` 가운데 제출한 풀이만 지운다. 제출하지 않은 풀이와 다른 종목의 것은 남는다.
- **문항 쪽은 이 브라우저의 그 교시 오답노트를 읽는다**(`app/_components/cbt/question-note.ts`). 셈은 기록 쪽과 같은 것이다. 노트에 남은 문항이면 그렇다는 글과 남은 수가 나오고, 채점하면 결과 바로 다음의 링크가 노트에 남은 더 큰 번호로, 없으면 기록 쪽으로 간다. 노트에 없으면 다음 번호로, 교시의 마지막 문항이면 푸는 화면으로 간다. 맞혀도 저절로 빠지지 않고, 채점한 뒤 "노트에서 빼기"로 뺀다(되돌릴 수 있다). 서버에서 그린 HTML에는 노트에 관한 글이 없다.
- **홈은 풀던 교시를 "이어 풀기"로 보인다.** 풀던 것은 시작했고 제출하지 않은 풀이다(`cbt:` 값의 `run`이 null도 제출함도 아닌 것). 교시마다 링크 하나에 회차와 교시, 답한 문항 수, 읽은 때의 상태(`멈춤`, `시간이 가고 있습니다`, `시험 시간 끝남`, `시간 없이 푸는 중`)가 있고 회차 목록의 차례다. 초마다 바꾸지 않는다. 읽기만 하고 쓰지 않으며, 서버에서 그린 HTML에는 이 글이 없다. 읽지 못하는 값, 목록에 없는 회차, 아직 열지 않은 회차의 것은 나오지 않는다. 이용권으로 여는 회차의 것은 나오고, 이용권이 없으면 누른 뒤에 안내가 나온다. 종목 홈에는 두지 않는다: 목록 위에 늦게 나오면 회차 목록이 밀려 누르려던 것과 다른 회차가 열린다.
- **결과 화면은 다음에 풀 교시로 가는 링크를 한 번에 하나만 둔다.** 합격 기준을 보려면 풀거나 다시 열어야 하는 같은 차수의 교시가 있으면 그렇다는 문장 바로 뒤에 그 교시로 가는 링크가 있다. 없으면 기록 쪽으로 가는 링크 앞에, 그 회차에서 지금 교시의 뒤에 있고 이 브라우저에 제출한 풀이가 없는(`cbt:` 값으로 본다) 첫 교시로 가는 링크가 있다. 그런 교시도 없거나, 아직 점수가 없는 풀이를 채점하는 중이면 링크가 없다(전에 채점한 풀이를 다시 열면 정답을 다시 받는 동안에도 있다).
- **문항 쪽에서 고른 답은 어디에도 저장하지 않는다.** 문항 쪽이 적는 것은 노트에서 뺀 표시뿐이다. 푸는 화면의 저장 값과 상관없고, 채점은 HTML에 이미 있는 정답으로 한다(요청이 없다). 자바스크립트가 꺼져 있어도 "정답 보기"는 펴진다.
- **시간은 벽시계로 잰다.** 끝나는 때를 저장하고 볼 때마다 지금 시각을 뺀다. 쪽을 닫아도 시간이 가고, 멈추면 남은 시간을 저장한다. 시간이 끝나도 스스로 제출하지 않는다. 제출한 풀이는 고칠 수 없고, "다시 풀기"를 누르면 시작 화면으로 돌아간다.
- **채점은 브라우저에서 한다.** 결과 화면을 열 때마다 정답 파일을 받아 다시 셈한다. 받지 못하면 저장된 점수를 보이고, 채점한 적이 없으면 채점하지 못했다고 알린다(0점으로 치지 않는다). 잠긴 회차에서 정답 파일이 404면(푸는 도중에 기한이 지난 때 등) 이용권 때문일 수 있다고 알린다. 그 글은 잠긴 회차의 푸는 화면만 서버에서 받는다. 합격 기준은 차수마다 보고, 그 해 그 차수의 교시를 모두 채점해야 판정한다. 풀지 않은 과목이 하나라도 있으면 평균도 판정도 내지 않고 그 과목을 적는다. 답하지 않은 문항은 전항 정답이어도 틀린 것으로 세고, 그런 문항이 있으면(풀지 않은 과목의 것은 빼고) 점수가 나오는 자리마다 적는다: 그 교시의 결과 화면, 다른 교시와 합친 차수의 판정(어느 교시의 것인지 함께), 지난 풀이와 기록 쪽의 이력(점수 아래 짧게). 저장된 `voidUnanswered`로 적으므로 전에 저장한 풀이에도 나온다.
- **채점한 문항 다시 보기**는 정답을 받은 때만 된다. 결과 화면의 번호를 누르면 그 문항이 열리고, 고른 보기와 정답인 보기에 `내 답`·`정답`이 붙는다(라디오의 이름에도). 라디오는 막힌다. 정답과 보던 자리는 저장하지 않으므로 새로 고치면 결과 화면부터 연다.
- 그리지 못하는 글이나 수식이 있으면 빌드가 실패하고 출력에 `2026년 제37회 공인중개사 1차 1교시 19번: …`처럼 자리가 찍힌다(`content:check`는 수식의 명령 이름을 보지 않는다).
- **공개 회차**만 화면에 나온다: 종목 정의의 교시마다 교시 파일이 있고, 그 파일이 모두 `complete: true`이고, 모든 문항이 `verification: "independent"`이고, `answers.json`이 있고 그것도 `"independent"`인 연도 폴더다. 옮기는 중인 회차는 목록에도 주소에도 없다(빌드는 성공하고, 빌드 출력에 `알림: …: 화면에 내지 않는 회차입니다(…)` 줄이 남는다).
- **무료 회차**는 종목마다 공개 회차 가운데 연도가 가장 큰 하나다. 나머지는 잠긴 회차다. 잠긴 회차는 다시 둘로 갈린다(`lib/exams/access.ts`의 `accessOf`): 열린 회차 목록에 있어 이용권으로 열리는 것(`이용권` 표시)과, 목록에 없어 이용권이 있어도 열리지 않는 것(`아직 열지 않음` 표시). 회차 쪽과 기록 쪽은 미리 만든 쪽이라 누가 이용권을 가졌는지 모른다. 링크는 누구에게나 보이고 판정은 누른 뒤에 서버가 한다.
- 형식 검사나 폴더 교차 검사에 걸리는 폴더(`npm run content:check`가 오류를 내는 폴더)로는 빌드가 실패한다. 빌드 출력에 검사 명령과 같은 오류 줄(`<파일 경로>: <path>: <메시지>`)이 찍힌다.
- 꼬리말은 `app/layout.tsx`에 있어 모든 쪽과 404 화면, 오류 화면(`app/error.tsx`)에 나온다.
- **화면을 그리다 오류가 나면** 한글 오류 화면이 나온다: 저장된 답과 기록은 그대로 있다는 글, "다시 열기"(같은 주소를 새로 읽는다), "홈으로 가기". 틀(`app/layout.tsx`)까지 깨진 때는 `app/global-error.tsx`가 같은 글을 틀 없이 보인다(꼬리말은 없다). 오류의 내용과 번호는 보이지 않고 어디로도 보내지 않는다. 서버에서 난 오류의 까닭은 서버의 로그에만 있다.

### 잠긴 회차의 주소 (`app/pass/`)

보이는 주소는 무료 회차와 같은 꼴이다(예: `/gongin/2025/1-1`, `/gongin/2025/1-1/cbt`, `/gongin/2025/1-1/12`, `/gongin/2025/1-1/answers.json`). `next.config.ts`의 `beforeFiles` rewrite가 잠긴 연도의 주소를 `app/pass/[exam]/[year]/[session]/`의 네 파일로 넘기고, 네 파일이 요청마다 이용권을 읽어 그린다. 열 수 없으면 화면 셋은 같은 주소에서 안내를 보이고, 정답 파일은 404다.

- **판정은 읽기 계층이 한다.** 잠긴 회차의 문항과 정답을 내는 함수(`findLockedSession`, `findLockedQuestion`, `findLockedAnswers`)는 이용권 목록과 지금 시각(`Date.now()`)을 꼭 받고, 안에서 `canOpen`을 부른다. 열 수 없으면 문항에 손대지 않고 null이다. `/pass/…`로 바로 들어와도 같다.
- **화면의 거절은 200의 안내다**(`app/_components/pass-guide.tsx`). 다른 주소로 보내지 않으므로 이용권이 생긴 뒤 새로 고치면 그 자리에서 열린다. `noindex`이고 canonical과 구조화 데이터가 없다. 이용권이 없는 것, 기한이 지난 것, 서명이 틀린 것을 가려 말하지 않는다. 아직 열지 않은 회차는 이용권이 있어도 없어도 아직 풀 수 없다고만 한다. 새는지는 상태 코드가 아니라 본문으로 본다.
- **안내는 문항을 모른다.** `findLockedAddress`가 이용권도 문항도 보지 않고 그 주소가 있는지만 보아 회차와 교시를 준다. 없는 교시와 번호는 404다(`RSC: 1` 요청이면 상태가 200이고 본문이 404 화면이다. Next.js의 동작).
- **안내의 글은 지금 있는 것만 말한다.** 판매하지 않는다는 문장은 이 파일의 `NOT_SOLD` 한 곳에만 있다. 판매를 시작하면 여기를 고친다. 쓰지 않는 말은 `tests/pass-guide.test.tsx`에 있다.
- **저장하지 않는다.** 쪽은 `force-dynamic`이라 Next.js가 `Cache-Control: private, no-cache, no-store…`를 붙이고, 정답 파일은 `private, no-store`를 직접 붙인다. 열려도 늘 `noindex`다. CDN에 "모두 저장" 규칙을 만들지 않는다.
- **rewrite는 빌드할 때 굳는다**(`lib/exams/rewrites.ts`). 띄울 때 `CONTENT_EXAMS_DIR`로 다른 폴더를 주면 잠긴 회차의 문항은 그 폴더에서 읽지만, 어느 연도를 넘길지는 빌드한 때의 것이다. 잠긴 회차가 없으면(공개 묶음) `/pass`로 가는 줄이 없다.
- rewrite에는 줄이 둘 더 있다. 없는 `…/record`, `…/cbt`, `…/answers.json`을 곧바로 404로 보낸다. 없으면 미리 받기 요청에 Next.js가 307을 되풀이한다. 종목을 대문자로 적은 주소(`/GONGIN/record`)에는 듣지 않는다(rewrite가 대소문자를 가리지 않는다).
- **새 해의 회차를 합치면 지금의 무료 회차는 잠기고, 열린 회차 목록에 더하기 전에는 이용권이 있어도 `아직 열지 않음`이다(교시·문항 쪽이 안내로 바뀌고, 정답은 404다).** 2027년을 합치기 전에 2026년을 어떻게 할지 정해야 한다(`docs/backlog.md` R-1의 ⓓ).

시험하는 법은 아래 "이용권"에 있다.

### 다른 회차 폴더로 빌드하기 (`CONTENT_EXAMS_DIR`)

읽을 회차 폴더는 환경 변수 `CONTENT_EXAMS_DIR`로 바꾼다. 없거나 빈 값이면 `content/exams/`를 읽는다. 잠긴 회차처럼 실제 자료에 아직 없는 꼴을 지어낸 폴더로 볼 때 쓴다.

```bash
CONTENT_EXAMS_DIR=/tmp/exams npm run build   # 쪽은 빌드 때 굳는다. 뜻이 있는 것은 빌드에 준 값이다
npm start -- -H 127.0.0.1 -p 4100
```

- 폴더의 꼴은 `content/exams/`와 같다(`<종목>/exam.json`, `<종목>/<연도>/…`). `npm run content:check -- --dir <폴더>`로 먼저 본다.
- 준 폴더가 없으면 빌드가 실패한다. 빈 폴더는 종목이 없는 사이트가 된다.
- 테스트(`tests/exams/`, 화면 테스트)도 같은 변수로 임시 폴더의 지어낸 회차를 읽는다. 저장소의 `content/exams/`를 고쳐 가며 시험하지 않는다.

## 이용권 (`PASS_SECRET`)

잠긴 회차는 셋이 모두 맞을 때만 열린다: 열린 회차 목록(`lib/open-rounds.ts`)에 있고, 그 종목의 이용권이 있고, 기한 전이다. 정하는 곳은 `lib/entitlement.ts`의 `canOpen` 하나다. 무료 회차는 이용권과 상관없이 열린다.

이용권은 서명한 쿠키 `pass`다. 담는 것은 판, 종목, 기한뿐이다. **`PASS_SECRET`은 그 서명을 확인하는 열쇠다.** 읽는 곳은 `lib/read-grants.ts` 하나다. 이 값을 아는 사람은 이용권을 만들 수 있다.

- **없으면 잠긴 회차가 모두 닫힌다.** 32바이트보다 짧아도 같다. 무료 회차는 그대로다.
- **`.env` 파일에 두지 않고 서버를 띄울 때만 환경 변수로 준다.** 빌드에는 필요 없다. standalone 빌드는 `.env`와 `.env.production`을 산출물에 복사하므로(Next.js 16.5.3의 `dist/build/index.js`에서 봄) 거기 두면 열쇠가 산출물에 딸려 간다.
- **배포용은 `local-`로 시작하지 않는 새 열쇠를 쓴다**(예: `openssl rand -base64 48`). `local-`로 시작하는 것은 아래 명령이 만드는 그 기기용 열쇠다. 열쇠를 저장소, 문서, 로그에 적지 않는다.
- 열쇠를 바꾸면 그전에 준 이용권이 모두 닫힌다.

그 기기에서 시험할 이용권은 스크립트로 만든다. 판정 코드에는 시험용 갈래가 없다.

```bash
export PASS_SECRET="$(node scripts/pass-cookie.ts --new-key)"            # 이 터미널에서만 쓰는 열쇠
node scripts/pass-cookie.ts --exam gongin --minutes 60                   # 쿠키 pass의 값. -1이면 기한이 지난 것
npm start -- -H 127.0.0.1 -p 4100                                        # 같은 터미널에서 띄워야 열쇠가 같다
```

빌드해서 띄운 뒤 다른 터미널에서 연다(`<쿠키 값>`은 둘째 줄이 찍은 것). 브라우저로 볼 때는 개발자 도구에서 쿠키 `pass`에 그 값을 넣는다.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4100/gongin/2025/1-1/answers.json                      # 404 (화면 셋은 200의 안내다)
curl -s -o /dev/null -w '%{http_code}\n' -H 'Cookie: pass=<쿠키 값>' http://127.0.0.1:4100/gongin/2025/1-1        # 200
curl -s -H 'Cookie: pass=<쿠키 값>' http://127.0.0.1:4100/gongin/2025/1-1/answers.json                             # 그 교시의 정답
```

스크립트는 열쇠가 `local-`로 시작하지 않으면 서명하지 않는다(종료 코드 1). 열쇠를 인자로 받지 않는다.

## 배포

**`SITE_URL`이 없으면 검색에 나오지 않는 빌드다.** 모든 쪽이 `noindex`이고 canonical과 구조화 데이터가 없으며 `sitemap.xml`의 주소가 0개다. 검색에 낼 배포를 빌드할 때만 준다.

```bash
SITE_URL=https://example.test npm run build   # 실제 도메인으로 바꾼다. 뜻이 있는 것은 빌드에 준 값이다(npm start에 줘도 바뀌지 않는다)
```

- `https://`로 시작하고 도메인까지만 있는 주소를 받는다(끝의 `/` 하나는 떼어 준다). 경로, 물음표, `#`, 계정이 있거나 `http://`이면 까닭을 찍고 빌드가 실패한다. 빈 값은 없는 것과 같다.
- **임시 주소로 배포할 때는 주지 않는다.** 임시 주소가 검색에 오르면 나중에 옮기기 어렵다.
- 검색에 내는 쪽은 홈, 종목 홈, 무료 회차, 그 교시들, 문항 쪽 320개다(지금 모두 330개). 이 쪽들은 자기 주소를 canonical로 하고 `sitemap.xml`에 든다. 푸는 화면, 기록 쪽, 잠긴 회차 쪽은 늘 `noindex`다.
- **문항 쪽만 검색에서 빼려면** `lib/site.ts`의 `INDEX_QUESTION_PAGES`(지금 `true`)를 `false`로 바꾸고 다시 빌드한다. 문항 쪽이 `noindex`가 되고 `sitemap.xml`의 주소는 10개가 된다. 스위치가 열려 있어도 `SITE_URL`이 없는 빌드는 색인되지 않는다. 열 때 받아들인 위험은 그 값 옆의 주석에 있다.
- **공유할 때의 글(`og:`)** 은 모든 쪽에 있다: 제목, 설명, 사이트 이름, 꼴, 언어. `og:url`은 canonical이 있는 쪽에만 같은 글자로 있다. 그림(`og:image`)은 없다. 값은 `lib/site.ts`와 쪽의 제목에서 온다.
- `vercel.json`은 함수의 지역을 서울(`icn1`)로 정한다. 적지 않으면 미국 워싱턴이다(`docs/facts.md` W-9a).
- **`.vercel/`은 커밋하지 않는다.** 그 안의 빌드 결과(`.vercel/output`)에는 잠긴 회차의 문항과 정답이 있다. ESLint와 Vitest도 이 폴더를 보지 않는다.

### 오류 신고를 받는 주소 (`REPORT_EMAIL`)

이 값을 주고 빌드하면 문항 쪽과, 푸는 화면에서 채점한 문항을 다시 볼 때 "이 문항의 오류를 메일로 알리기" 링크가 나온다. 없거나 빈 값이면 링크도 그에 관한 글도 없다.

```bash
SITE_URL=https://example.test REPORT_EMAIL=report@example.test npm run build   # 뜻이 있는 것은 빌드에 준 값이다
```

- **개인 메일을 쓰지 않는다.** 주소가 화면에 그대로 보이고, 수집하는 프로그램도 읽는다. 이 서비스만 쓰는 메일을 만들어 준다. 스팸이 많아지면 값을 바꿔 다시 빌드한다. 진짜 주소는 저장소에 적지 않는다.
- **개인정보 처리방침 쪽이 없는 동안에는 공개 배포에 주지 않는다**(`docs/backlog.md` W-11).
- 메일 주소 하나만 받는다. `@` 앞은 영문자·숫자·`.`·`_`·`+`·`-`, 뒤는 점이 하나 이상 있는 도메인이다. 그 밖의 값이면 까닭을 찍고 빌드가 실패한다.
- 링크는 이용자의 메일 앱을 열 뿐이다. 서버로 보내지 않고 저장하지 않는다. 제목과 본문에 채우는 것은 문항의 이름, 문항 식별자, 문항 쪽의 주소(`SITE_URL`이 없으면 경로)뿐이고 고른 답과 점수는 넣지 않는다. 글과 채우는 값은 `app/_components/report.tsx`에 있다.
- **`SITE_URL`과 `REPORT_EMAIL`은 `next.config.ts`의 `env`로 빌드에 굳는다.** 잠긴 회차의 쪽은 요청 때 그리지만 이 값들은 띄울 때 줘도 바뀌지 않는다. 다만 `npm start`도 설정 파일을 읽으므로, 띄울 때 어긋난 값을 주면 서버가 뜨지 않는다.

### 오프라인 안내 (`OFFLINE_ENABLED`)

`lib/site.ts`의 `OFFLINE_ENABLED`(지금 `false`) 하나로 켜고 끈다. 켜면 모든 쪽이 `/sw.js`를 등록하고, 연결이 끊긴 채 쪽을 열면 브라우저의 오류 대신 한글 안내와 "다시 열기"가 나온다. 주소는 열려던 것 그대로다.

- 워커는 쪽을 여는 요청을 받으면 **늘 서버에 먼저 묻는다.** 서버가 준 응답은 404와 500도 그대로 보인다(받아 둔 교시만 5xx일 때 받아 둔 것이 열린다). 캐시에 아무것도 넣지 않는다. 안내의 HTML은 워커 안의 글이라 따로 주소가 없다(`lib/offline.ts`).
- 사이트에 처음 온 때 끊겨 있으면 워커가 아직 없어 브라우저의 오류가 나온다. 앱 안의 링크는 미리 받아 둔 쪽이면 끊긴 채로도 열린다.
- 워커는 HTTPS와 이 컴퓨터(`localhost`, `127.0.0.1`)에서만 돈다. 집 와이파이 주소(`http://192.168.…`)로 연 휴대폰에서는 켜도 아무 일이 없다.
- **켜는 법**: 값을 `true`로 바꾸고 다시 빌드해 올린다. `npm test`는 저장소의 값이 `false`인지 보므로 `tests/offline.test.tsx`의 그 줄도 함께 바꾼다.
- **끄는 법**: 값을 `false`로 바꾼 빌드를 올린다. 이것 하나다. 그 빌드의 `/sw.js`는 빈 워커다. 켠 적이 있는 브라우저가 연결된 채 쪽을 한 번 열면 앞의 워커가 빈 것으로 바뀌고, 캐시가 모두 지워지고, 등록이 풀린다. 저장된 답과 기록(`localStorage`)은 그대로다. 이 기능이 생긴 뒤의 꺼진 판으로 되돌리는 배포도 같은 일을 한다.
- **끄는 법이 아닌 것**: `app/sw.js/route.ts`를 지우는 것, 이 기능이 생기기 전의 판으로 되돌리는 것. `/sw.js`가 404면 브라우저는 앞의 워커를 그대로 둔다. 그래도 연결된 채로는 늘 서버의 쪽이 보인다. 남은 워커는 끊긴 때 안내나 받아 둔 교시를 낼 뿐이다.
- 끈 뒤 연결된 채 다시 오지 않은 브라우저에는 워커와 받아 둔 교시가 남는다. 지울 길이 없다.

#### 받아 두기

켠 빌드에서는 **무료 회차**의 푸는 화면의 시작 화면에 "받아 두기"가 있다. 누르면 그 교시를 끊긴 채 열어 풀 수 있다. 끊긴 채 다른 쪽을 열면 안내에 받아 둔 교시의 목록이 나온다. 워커를 쓸 수 없는 브라우저에는 단추가 없다.

- **무엇이 어디에**: 푸는 화면의 HTML과 그 HTML이 부르는 `/_next/static/` 조각이 이 브라우저의 Cache Storage에 교시마다 묶음 하나(`saved:/gongin/2026/1-1/cbt` 꼴)로 들어간다. 받은 때와 교시의 이름은 저장하는 응답의 머리글에 둔다. 넣는 코드는 `lib/offline-save.ts`의 `saveSession` 하나다. 셋을 다 받으면 약 4.5MB다. 고른 답과 기록은 지금처럼 `localStorage`에 있다.
- **정답은 받지 않는다.** 끊긴 채 제출하면 채점하지 못했다고 나오고, 다시 연결된 뒤 "다시 채점"으로 채점한다.
- **잠긴 회차는 남지 않는다.** 이용권으로 연 화면에는 단추가 없다. 함수를 잠긴 주소로 불러도 셋이 저마다 막는다: 쿠키를 보내지 않는다, 200이 아니거나 다른 주소로 넘어간 응답을 버린다, `private`이나 `no-store`인 응답을 버린다. 셋 가운데 하나라도 빼지 않는다.
- **새것이 되는 때**: 받아 둔 교시를 연결된 채 다시 열면 뒤에서 새로 받아 바꾼다. 받다가 실패하면 앞의 것이 그대로다. 다시 열기 전까지는 문항을 고쳐도 옛 글이 열리므로 화면에 받은 날을 적는다.
- **지워지는 때**: "받은 것 지우기"를 누른 때, 연결된 채 그 주소를 새로 열었는데 404·410이거나 `private`·`no-store`인 때(무료였다가 잠긴 회차), 오프라인을 끈 빌드를 연 때, 브라우저가 사이트의 자료를 지운 때. 앱 안의 링크로 옮겨 간 때는 워커가 보지 못해 지워지지 않는다. 남는 것은 무료일 때 받은 글이다.
- `deploymentId`를 켜면 조각의 주소에 `?dpl=`이 붙어 `saveSession`이 주소를 모으는 줄을 고쳐야 한다.

## 아이콘

남색(`#1e3a8a`) 바탕에 흰 글자 `기출`이다. 파비콘의 16·32px는 두 글자를 넣으면 읽기 어려워 `기` 한 글자다. 공단의 표지와 닮은 모양은 쓰지 않는다. 이름은 그림에 없으므로 `lib/site.ts`의 이름을 바꿔도 그림은 그대로 쓴다.

| 파일 | 크기 | 쓰는 곳 |
| --- | --- | --- |
| `public/icon-192.png`, `public/icon-512.png` | 192, 512 | manifest(`any`) |
| `public/icon-maskable-512.png` | 512 | manifest(`maskable`). 기기가 둥글게 잘라도 글자가 남게 가운데 원(반지름은 너비의 40%) 안에 그린다 |
| `app/apple-icon.png` | 180 | 아이폰의 홈 화면 |
| `app/favicon.ico` | 16, 32, 48, 96 | 탭, 검색 결과 |

**글꼴은 Noto Sans KR(굵기 700)이다.** 라이선스는 SIL Open Font License 1.1이고, 글꼴 파일의 이름표에 적혀 있다. 이 라이선스는 글꼴로 만든 그림에는 이어지지 않아서 그림을 배포하는 데 조건도 표시할 의무도 없다(OFL FAQ 1.1, `docs/facts.md` "설치와 오프라인을 만들기 전에 확인한 것"의 질문 2). 글꼴 파일은 저장소에 넣지 않는다. 넣으면 라이선스 글을 함께 두어야 한다.

**그림은 커밋해 두고, 빌드할 때 그리지 않는다.** 다시 만들 때는 아래를 저장소 밖에 `draw.mjs`로 두고, 저장소 루트에서 `node <draw.mjs의 경로> <받을 폴더>`로 돌린 뒤 위 표의 자리로 옮긴다. Noto Sans KR과 `fc-match`(fontconfig)가 있어야 한다. `sharp`는 `package.json`에 없고 Next.js의 선택 의존성으로 설치된 것이라, 저장소의 코드는 이것을 가져다 쓰지 않는다. 그린 뒤 `npm test`가 크기, 투명하지 않은지, maskable의 글자 자리를 본다(`tests/install.test.ts`).

```js
// 쓰는 법(저장소 루트에서): node <이 파일> <받을 폴더>
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const out = process.argv[2];
const sharp = createRequire(path.resolve("package.json"))("sharp"); // Next.js가 딸려 설치하는 것
const FONT = "Noto Sans KR";
// 글꼴이 없으면 다른 글꼴로 조용히 그려지므로 먼저 본다.
if (!execFileSync("fc-match", ["-f", "%{family}", FONT], { encoding: "utf8" }).split(",").includes(FONT)) {
  throw new Error(`글꼴 ${FONT}이 없습니다`);
}

/** 512 기준의 그림. size는 글자 크기, x·y는 글자 밑줄의 가운데 자리다. */
const art = (text, size, x, y) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#1e3a8a"/>` +
      `<text x="${x}" y="${y}" font-family="${FONT}" font-weight="700" font-size="${size}" text-anchor="middle" fill="#fff">${text}</text></svg>`,
  );
const png = (svg, px) => sharp(svg).resize(px, px).png({ compressionLevel: 9 });

const wide = art("기출", 236, 256, 344);
const safe = art("기출", 180, 256, 323); // maskable: 글자가 가운데 원(반지름은 너비의 40%) 안에 든다
const small = art("기", 416, 270, 411); // 16·32px: 두 글자는 읽기 어렵다

// 바탕이 비치지 않게 알파를 뺀다.
for (const [name, svg, px] of [
  ["icon-192.png", wide, 192],
  ["icon-512.png", wide, 512],
  ["icon-maskable-512.png", safe, 512],
  ["apple-icon.png", wide, 180],
]) {
  writeFileSync(path.join(out, name), await png(svg, px).removeAlpha().toBuffer());
}

// favicon.ico: 머리 6바이트, 그림마다 16바이트, 그 뒤에 PNG(RGBA)를 차례로 붙인다.
const icons = [];
for (const [px, svg] of [[16, small], [32, small], [48, wide], [96, wide]]) {
  icons.push({ px, data: await png(svg, px).ensureAlpha().toBuffer() });
}
const head = Buffer.alloc(6 + 16 * icons.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(icons.length, 4);
let offset = head.length;
icons.forEach(({ px, data }, i) => {
  const at = 6 + 16 * i;
  head[at] = px;
  head[at + 1] = px;
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(data.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(path.join(out, "favicon.ico"), Buffer.concat([head, ...icons.map((icon) => icon.data)]));
```

## 구조

- `app/`: 화면(App Router). 저장소 루트에 두고 `src/`는 쓰지 않는다.
- `lib/site.ts`: 사이트 이름과 짧은 이름(홈 화면의 아이콘 밑)과 설명, 사이트의 주소(`SITE_URL`을 읽는 곳은 여기뿐이다), 문항 쪽을 검색에 낼지와 오프라인 안내를 켤지 정하는 스위치. 이 값은 여기 한 곳에서만 고친다.
- `lib/offline.ts`, `app/sw.js/route.ts`: 끊긴 때의 안내와 서비스 워커의 글, 그것을 `/sw.js`로 내는 자리. `lib/offline-save.ts`: 무료 교시를 받아 두는 함수. 위 "오프라인 안내"를 본다.
- `app/_components/`: 화면 조각(회차를 셋으로 가르는 표시, 이용권 안내, 위치 표시와 구조화 데이터, 꼬리말, 출처 표시). 밑줄로 시작하는 폴더라 주소가 되지 않는다.
- `app/_components/question/`: 문항 하나를 그리는 조각(`QuestionView`). 모두 서버에서 그린다. 보기는 읽는 화면에서는 `choices-view.tsx`가, 푸는 화면과 문항 쪽에서는 라디오로 `choice-picker.tsx`가 그린다. 라디오의 이름(`aria-label`)은 `spoken-text.ts`가 만들고 수식은 말로 푼다. 글은 `rich-text.tsx`가 `parseRichText`의 마디로 그리고(HTML로 넣지 않는다), 수식은 `math-text.tsx`가 MathML로 그린다. 받는 수식은 `math-parser.ts` 머리에 적힌 것뿐이고 그 밖은 던진다. 넓은 표와 긴 수식은 `scroll-area.tsx`의 칸 안에서만 가로로 밀린다.
- `app/_components/cbt/`: 푸는 화면, 문항 쪽, 기록 쪽의 브라우저 조각과 홈의 "이어 풀기"(`ongoing.tsx`가 서버에서 교시의 목록을 만들고 `ongoing-list.tsx`가 브라우저에서 저장을 읽는다). `"use client"`는 `player.tsx`(푸는 화면), `question-check.tsx`(문항 쪽. 오답노트를 읽는 일은 `question-note.ts`), `record.tsx`(기록 쪽. 오답노트의 교시 하나는 `note.tsx`), `ongoing-list.tsx`(홈), `save-session.tsx`(받아 두는 단추. 켠 빌드의 무료 회차에만 놓인다)와 `app/`의 오류 화면 둘에만 있다. 서버에서 그린 문항을 요소로 받아 하나씩 보이고 고른 값만 듣는다. 푸는 화면의 뒤로 가기는 `back-layer.ts`가 맡는다: 푸는 중이거나 채점한 문항을 볼 때만, 누른 때에 `history.pushState`로 기록 하나를 쌓고, 그 밖의 화면이 되면 내려온다. 초점이 있던 것이 다른 탭의 일이나 시간 때문에 사라질 때 초점을 옮기는 일은 `keep-focus.ts`가 맡는다. 채점한 문항의 표시(`review.tsx`)는 서버에서 그린 보기에 붙였다가 되돌린다. 문항을 그리는 코드와 읽기 계층을 여기서 가져오지 않는다(`tests/exams/boundaries.test.ts`가 끌려 들어가는 모듈의 목록을 지킨다).
- `lib/cbt/`: 풀이의 저장. `progress.ts`가 저장 값의 꼴과 검사, `run.ts`가 시계와 제출의 셈(지금 시각을 받는 순수 함수), `grade.ts`가 채점의 셈(풀지 않은 과목, 맞은 수, 과목 점수, 과락, 합격 기준, 문항마다 맞음·틀림·답 없음), `store.ts`가 진행 중인 풀이의 `localStorage`와 다른 탭의 변화를, `log.ts`가 지난 풀이의 꼴과 검사와 저장을, `record.ts`가 기록 쪽과 문항 쪽의 셈(정답률, 오답노트)과 뺀 표시와 지우기를, `ongoing.ts`가 풀던 것인지와 그 상태의 글을, `watch.ts`가 읽기만 하는 화면의 저장 읽기와 바뀐 것 듣기를 맡는다. 브라우저에서 돈다.
- `lib/exams/`: 콘텐츠 읽기 계층. 회차 폴더를 읽어 종목, 공개 회차, 교시(시험 시간, 문항 수, 과목), 무료 여부를 낸다(`listExams`, `findExam`, `findRound`, `loadCatalog`)와 무료 회차의 한 교시 문항(`findFreeSession`), 문항 하나(`findFreeQuestion`)와 정답(`findFreeAnswers`), 무료 회차의 교시와 문항의 주소 목록(`freeSessionParams`, `freeQuestionParams`), 이용권으로 연 잠긴 회차의 문항과 정답(`findLockedSession`, `findLockedQuestion`, `findLockedAnswers`), 안내 화면이 쓰는 잠긴 회차의 자리(`findLockedAddress`)를 낸다. 화면은 회차 폴더를 직접 읽지 않고 이 계층만 부른다. 잠긴 회차의 문항과 정답은 앞의 세 함수로만, 그 회차를 여는 이용권을 넘겼을 때만 내보낸다. `access.ts`가 회차를 셋(무료, 이용권, 아직 열지 않음)으로 가르고 이용권으로 여는 회차의 목록을 낸다. `read-folder.ts`가 폴더를 읽어 `lib/content/`의 검증기와 폴더 교차 검사에 넘기고, `catalog.ts`가 공개 회차와 무료 회차를 정하며, `labels.ts`가 화면에 찍는 짧은 글(`2026년 제37회`, `200문항`)을 한 문자열로 만든다. `search.ts`가 검색에 내는 쪽의 목록(`indexedPaths`), 쪽의 메타데이터와 공유할 때의 글(`pageMetadata`), 위치 표시의 칸을 만든다. `subjects.ts`가 해마다 조금 다른 과목 이름을 묶는다. 새 쪽은 `pageMetadata`로 메타데이터를 만들고, 목록에 넣지 않으면 저절로 `noindex`다. 값과 낱말을 화면 조각에서 따로 넣으면 미리 만든 HTML에 `<!-- -->`가 끼어 글자열이 이어지지 않는다.
- `lib/entitlement.ts`: 이용권 판정. 쿠키 값과 열쇠에서 이용권을 읽고(`grantsFromPass`) 회차를 여는지 정한다(`canOpen`). 순수 함수이고 `next/*`를 가져오지 않는다. 쿠키에 서명하는 `signPass`는 `scripts/pass-cookie.ts`만 쓴다.
- `app/pass/`: 잠긴 회차의 주소 넷. 위 "잠긴 회차의 주소"를 본다.
- `lib/open-rounds.ts`: 이용권으로 여는 회차의 목록과 회차를 더하는 조건.
- `lib/read-grants.ts`: 요청의 쿠키와 `PASS_SECRET`을 읽어 이용권을 낸다(`readGrants`). 이용권의 출처가 바뀌면 이 파일만 바꾼다.
- `lib/attribution.ts`: 출처 표시(회차 쪽과 교시 쪽), 문항마다 붙는 출처 한 줄, 결과 화면과 문항 쪽의 글(공단의 채점이 아니라는 말, 정답의 출처), 꼬리말의 글. 이 글은 여기 한 곳에만 둔다. 무엇을 적고 무엇을 적지 않는지는 `docs/facts.md` "화면을 만들기 전에 확인한 것 (W-1 분석)"의 두 목록을 따른다. 작성자와 자료실 이름, 차수에 붙는 말은 종목마다 달라 종목 정의(`exam.json`)의 `attribution`에서 받는다.
- `lib/content/`: 문항 데이터 형식. 형식의 원본은 `types.ts`의 타입이고(JSON Schema를 따로 두지 않는다), `validateSessionFile`(검증기: 구조와 글 규칙. 글 규칙의 낱낱은 `text-rules.ts`), `parseRichText`(글 문법), `questionId`(문항 식별자)를 내보낸다. 콘텐츠 명령이 쓰는 모듈도 여기 있다: `structure.ts`(구조 요약과 견주기), `diff.ts`(두 옮김 견주기), `merge.ts`(부분 파일 합치기). 정답 파일과 종목 정의의 것도 여기 있다: `validateAnswersFile`과 정답 견주기·합치기(`answers.ts`), `validateExamDefinition`(`exam-definition.ts`), 폴더 교차 검사(`folder.ts`).
- `scripts/`: Node로 바로 실행하는 TypeScript 스크립트. 아래 "스크립트를 쓸 때"를 지킨다.
- `scripts/py/`: 원본 PDF(문제지 zip 안의 PDF, zip이 아닌 문제지와 최종정답 PDF)를 그림으로 그리고(`render_pages.py`), 쪽별 구조를 세고(`page_structure.py`), 확대 그림에서 글자 사이의 빈 폭을 재는(`measure_gaps.py`) Python 도구. 이 저장소에는 커밋하지만 공개 저장소에는 없다(`.gitattributes`의 `export-ignore`. 이용 허락 확인 대기, `docs/backlog.md` L-1).
- `e2e/`, `playwright.config.ts`: 브라우저로 밟는 시험(Playwright). 아래 "브라우저로 밟는 시험"을 본다. `npm test`는 이 폴더를 보지 않는다.
- `tests/`: Vitest 테스트. `@/`는 저장소 루트를 가리킨다(`tsconfig.json`의 `paths`).
- `tests/fixtures/content/`: 검증기 시험용 파일. `gongin-2026-1-1.sample.json`은 V-4 표본을 정식 형식으로 바꾸고 글 규칙대로 고친 교시 파일, `*.structures.json`은 구조만 본뜬 예, `answers.sample.json`은 지어낸 정답 파일이다(실제 시험의 정답이 아니다). `render-cases.json`은 화면 시험용으로 지어낸 문항들이다(실제 자료에 없거나 드문 꼴). 콘텐츠가 아니다.
- `content/`: 문항 데이터. 파일은 세 가지다. 교시 파일(교시 하나가 파일 하나) `content/exams/<종목>/<연도>/<차수>-<교시>.json`, 정답 파일(최종정답 PDF 하나가 파일 하나) `content/exams/<종목>/<연도>/answers.json`, 종목 정의(교시 구성, 시험 시간, 합격 기준) `content/exams/<종목>/exam.json`. 문항에 그림이 있으면 자른 PNG가 교시 파일 옆에 있다(`docs/content-format.md`의 "그림"). `npm test`도 이 자리의 모든 `.json`을 검사하고 폴더 교차 검사를 한다. 교시 파일과 정답 파일은 `npm run content:merge`로만 쓴다(손으로 고치지 않는다). 종목 정의는 사람이 적는다. `content/pilot/`은 측정 기록이라 고치지 않는다. `content/raw/`(원본)는 커밋하지 않는다.
- `content/sources/`: 받을 원본의 목록. 종목마다 하나(`gongin.json`, `jutaek.json`)이고 파일마다 연도, 게시판, 게시글 번호(`artlSeq`), 첨부 번호(`fileSeq`), 이름, 바이트, SHA-256(아직 받지 않았으면 `null`)이 있고, 머리에 공공누리 제1유형 마크를 확인한 날이 있다. 커밋한다. 원본은 커밋하지 않으므로 이 목록이 어떤 파일로 작업했는지의 기록이다. 마크를 확인하지 않은 자료는 넣지 않는다. `sha256`은 `npm run content:fetch -- --exam <종목> --download`가 채운다(손으로 고치지 않는다).
- `content/structure/`: 원본 문제지의 구조 요약(쪽마다 글상자·표·밑줄 수). 받은 파일(zip이나 PDF) 하나에 파일 하나다: 문제지 파일이 하나인 회차는 `content/structure/<종목>/<연도>.json`, 교시마다 파일이 따로인 회차는 `<연도>-<차수>-<교시>.json`이고 커밋한다. 찾는 것은 파일 이름이 아니라 `sha256`과 PDF 이름이다. 문항의 글이 아니라 개수뿐이다.
- `content/work/`: 옮기는 동안의 작업물. 원본을 그린 그림과 쪽 묶음의 부분 파일(`part-p<AA>-<BB>.json`, `recheck-p<AA>-<BB>.json`), 정답표를 옮긴 파일(`answers/answers-part.json`, `answers/answers-recheck.json`)을 둔다. 커밋하지 않는다(`.gitignore`).
- `docs/transcription.md`: 그림 문제지를 옮기는 순서와 작업 규칙(쪽 묶음, 독립 대조, 부분 파일 합치기, 정답표 옮기기).
- `.venv/`: Python 도구의 가상환경 자리. ESLint·TypeScript·Vitest·Tailwind가 건드리지 않는다.

## 브라우저로 밟는 시험 (`e2e/`)

```bash
npm run build
npm run e2e
```

빌드한 결과(`.next`)를 띄워 아홉 길을 본다. 스스로 빌드하지 않으므로 코드를 고쳤으면 다시 빌드한다. 빌드한 결과가 없으면 빌드하라고 말하고 멈춘다.

| 길 | 파일 |
| --- | --- |
| 2026년 2차 2교시를 풀고, 채점하고, 결과 화면의 링크로 1교시에 갔다가 뒤로 오고, 틀린 문항을 다시 보고, 기록 쪽에서 찾아 문항 쪽에서 노트의 차례로 이어 푼다 | `e2e/solve.spec.ts` |
| 시간을 재며 풀다가 새로 고쳐 이어 풀고, 홈의 "이어 풀기"로 돌아와 이어 푼다 | `e2e/solve.spec.ts` |
| 폭 820의 푸는 화면에서 본문과 바닥글과 아래 막대의 폭이 같고 넓어져, 40번의 표가 밀지 않아도 다 보이는 것을 본다 | `e2e/solve.spec.ts` |
| 이용권 없이(또는 기한이 지난 이용권으로) 잠긴 회차의 모든 주소를 요청해 문항과 정답과 그림이 나오지 않는 것을 본다 | `e2e/locked.spec.ts` |
| 이용권으로 연 회차의 화면 셋에서 그림이 지문과 보기 사이에 나오는 것을 본다(밝은 배색과 어두운 배색) | `e2e/locked.spec.ts` |
| 끈 빌드: 어느 화면에서도 워커를 찾지 않고, 심어 둔 등록과 캐시를 빈 워커가 지우고 저장된 답은 남긴다 | `e2e/offline.spec.ts` |
| 켠 빌드: 워커를 하나 등록하고, 끊긴 채 연 쪽이 안내가 되고, 다시 이은 뒤 "다시 열기"로 그 쪽이 열린다 | `e2e/offline.spec.ts` |
| 켠 빌드: 무료 교시를 받아 두고, 끊긴 채 안내의 목록에서 열어 풀고 새로 고치고, 다시 이은 뒤 지운다 | `e2e/offline.spec.ts` |
| 켠 빌드: 이용권으로 연 잠긴 회차에 단추가 없고, 저장하는 함수를 그 주소로 불러도 캐시에 아무것도 남지 않는다 | `e2e/offline.spec.ts` |

- **잠긴 회차는 지어낸 것이다.** 저장소의 공인중개사 2026년에 지어낸 2025년을 더한 임시 폴더(`e2e/fake-exams.ts`)를 서버를 띄울 때만 `CONTENT_EXAMS_DIR`로 준다. 이 폴더로 빌드하지 않는다. 끝나면 지운다.
- 공개 묶음(2026년만)의 빌드에는 2025년의 주소를 넘기는 줄이 없어 `/pass/gongin/2025/…`만 본다. 어느 주소를 몇 번 요청했는지는 출력의 `잠긴 주소: …` 줄에 있다.
- `e2e/offline.spec.ts`는 `OFFLINE_ENABLED`를 읽어 켠 빌드와 끈 빌드에서 서로 다른 시험을 돌린다. 값을 바꿨으면 다시 빌드한 뒤 돌린다. 연결은 시험이 띄우는 중계 서버로 끊는다.
- 포트는 운영체제가 주는 빈 것을 쓴다. 이용권 열쇠는 돌릴 때마다 새로 만들어 서버에만 준다. 켜 둔 서버나 `PASS_SECRET`이 필요 없다.
- 일부만 돌리기: `npm run e2e -- solve`(파일), `npm run e2e -- -g "이어 풀기"`(이름), 되풀이하기: `npm run e2e -- solve --repeat-each=10`.

**브라우저가 없을 때.** `Executable doesn't exist at …`으로 실패하면 브라우저를 받는다. 길은 둘이다.

- `npx playwright install --only-shell chromium`: `~/.cache/ms-playwright`(리눅스)에 받는다. 이 컴퓨터의 다른 프로젝트와 함께 쓰는 자리다. 아무 프로젝트도 쓰지 않는 다른 판은 이때 지워진다(`--no-remove`를 붙이면 지우지 않는다).
- `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install --only-shell chromium`: 저장소의 `node_modules` 안에만 받는다. 시험을 돌릴 때도 `PLAYWRIGHT_BROWSERS_PATH=0 npm run e2e`로 같은 변수를 준다. `node_modules`를 지우면 같이 사라진다.

**실패했을 때.** 출력에 실패한 줄과 기다리던 것이 나온다. `test-results/<시험>/trace.zip`에는 걸음마다의 화면과 요청이 남는다. `npx playwright show-trace test-results/<시험>/trace.zip`으로 연다. `test-results/`는 커밋하지 않고, 다음에 돌릴 때 비워진다.

**Playwright의 판을 올리면 브라우저도 새로 받아야 한다.** 판마다 쓰는 브라우저가 정해져 있다(1.65.2는 `chromium_headless_shell-1255`).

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
