import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { REPO_ROOT } from "./content-files.ts";
import { runFetchCommand } from "./fetch-sources.ts";

// 큐넷 자료실의 원본(문제지와 최종정답)을 받는 명령. 하는 일과 종목마다의 연도·형식은 ./fetch-sources.ts에 있다.
//   npm run content:fetch                    보기만 한다: 파일마다 있음 / 있음(해시 없음) / 받을 것 / 어긋남. 네트워크도 쓰기도 없다
//   npm run content:fetch -- --download      없는 것만 하나씩 받는다. 큐넷에 요청을 보낸다: 메인 세션만 돌린다
//   npm run content:fetch -- --exam jutaek   종목을 고른다. 없으면 gongin이다. --download와 같이 줄 수 있다(차례는 상관없다)
// 받을 것은 content/sources/<종목>.json에 있는 것뿐이고, 저장 자리는 content/raw/<종목>/<연도>/<파일 이름>이다(커밋하지 않는다).
// 받다가 실패하면 스스로 다시 시도하지 않고 멈춘다. 다시 돌리면 남은 것만 받는다.
// 종료 코드: 0 맞음 / 1 어긋난 파일이 있거나 받다가 실패함 / 2 인자나 목록이 잘못됨.

try {
  process.exitCode = await runFetchCommand(process.argv.slice(2), {
    fetch: (url, init) => globalThis.fetch(url, init),
    sleep: (ms) => sleep(ms),
    rawRoot: path.join(REPO_ROOT, "content", "raw"),
    sourcesDir: path.join(REPO_ROOT, "content", "sources"),
    say: (line) => console.log(line),
  });
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
