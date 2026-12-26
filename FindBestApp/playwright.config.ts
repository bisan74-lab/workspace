import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { writeFakeExams } from "./e2e/fake-exams.ts";

// 브라우저로 밟는 시험(`npm run e2e`)의 설정. 스스로 빌드하지 않고, 먼저 빌드해 둔 `.next`를 띄운다.
// 지어낸 회차 폴더와 이용권 열쇠는 띄우는 서버에만 준다. 지어낸 폴더로 빌드하지 않는다(`.next`가 배포에 섞일 수 있다).

if (!existsSync(path.join(__dirname, ".next/BUILD_ID"))) {
  throw new Error("빌드한 결과(.next)가 없습니다. `npm run build`를 먼저 돌린 뒤 `npm run e2e`를 돌려 주세요.");
}

// 일꾼은 이 파일을 다시 읽고 환경 변수는 물려받는다. 처음 읽은 프로세스만 만들고 치운다.
if (process.env.E2E_EXAMS_DIR === undefined) {
  const dir = mkdtempSync(path.join(tmpdir(), "e2e-exams-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  // Playwright는 Ctrl+C(SIGINT)일 때만 서버를 끄고 끝낸다. `kill`과 터미널을 닫은 것도 같은 길로 보내 서버를 남기지 않는다.
  for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => process.kill(process.pid, "SIGINT"));
  writeFakeExams(path.join(__dirname, "content/exams"), dir);
  process.env.E2E_EXAMS_DIR = dir;
  // 돌릴 때마다 새 열쇠다. 파일에 적거나 찍지 않는다.
  process.env.E2E_PASS_SECRET = `local-${randomBytes(32).toString("base64url")}`;
}

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: "list",
  // 느린 컴퓨터에서도 흔들리지 않게 넉넉히 기다린다. 기다리는 일은 단언이 한다(정한 시간을 쉬지 않는다).
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: {
    // 아래 `wait`가 서버의 출력에서 받아 넣는다.
    baseURL: process.env.E2E_URL,
    viewport: { width: 390, height: 844 },
    trace: "retain-on-failure",
  },
  webServer: {
    // 포트 0: 운영체제가 빈 포트를 준다. 주소를 띄운 서버의 출력에서 받으므로 남의 서버에 붙을 수 없다.
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 0",
    env: {
      CONTENT_EXAMS_DIR: process.env.E2E_EXAMS_DIR ?? "",
      PASS_SECRET: process.env.E2E_PASS_SECRET ?? "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    // 이름 붙인 묶음은 대문자 환경 변수(`E2E_URL`)가 된다. `target`이 ES2017이라 정규식 글자 그대로는 적을 수 없다(TS1503).
    wait: { stdout: new RegExp("Local:\\s+(?<e2e_url>http://127\\.0\\.0\\.1:\\d+)[\\s\\S]*Ready") },
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
