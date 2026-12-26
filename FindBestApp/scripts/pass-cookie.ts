import { randomBytes } from "node:crypto";
import { signPass } from "../lib/entitlement.ts";

// 이 기기에서 띄운 서버를 시험할 이용권 쿠키를 만드는 명령.
//   node scripts/pass-cookie.ts --new-key
//       이 기기에서만 쓸 열쇠를 새로 찍는다(`local-`로 시작한다).
//   PASS_SECRET=<열쇠> node scripts/pass-cookie.ts --exam gongin --minutes 60
//       지금부터 60분짜리 이용권의 쿠키 값 하나를 찍는다. `--minutes -1`이면 기한이 이미 지난 것이다.
// 배포용 열쇠로 이용권을 만드는 도구가 되지 않게, 열쇠가 `local-`로 시작하지 않으면 서명하지 않는다.
// 열쇠는 환경 변수로만 받는다(인자는 명령 기록과 프로세스 목록에 남는다). 파일을 쓰지 않는다.
// 표준 출력에는 만든 값만 찍고, 까닭과 쓰는 법은 표준 오류에 찍는다. 받은 열쇠와 인자는 되찍지 않는다. 실패하면 종료 코드 1.

const LOCAL_PREFIX = "local-";
const USAGE = [
  "쓰는 법: node scripts/pass-cookie.ts --new-key",
  "         PASS_SECRET=<열쇠> node scripts/pass-cookie.ts --exam <종목> --minutes <분>",
].join("\n");

type Args =
  | { ok: true; kind: "new-key" }
  | { ok: true; kind: "sign"; examId: string; minutes: number }
  | { ok: false; problem: string };

function parseArgs(args: readonly string[]): Args {
  if (args.length === 1 && args[0] === "--new-key") return { ok: true, kind: "new-key" };
  const given = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i];
    // 잘못 적은 인자가 열쇠일 수 있어 무엇이었는지 되찍지 않는다.
    if (name !== "--exam" && name !== "--minutes") return { ok: false, problem: `${i + 1}번째 인자를 읽을 수 없습니다` };
    if (given.has(name)) return { ok: false, problem: `${name}은 한 번만 줍니다` };
    given.set(name, args[i + 1] ?? "");
  }
  const examId = given.get("--exam") ?? "";
  if (examId === "" || examId.startsWith("--")) {
    return { ok: false, problem: "--exam 뒤에 종목 폴더의 이름을 적습니다(예: --exam gongin)" };
  }
  const minutesText = given.get("--minutes") ?? "";
  const minutes = Number(minutesText);
  if (!/^-?\d+$/.test(minutesText) || !Number.isSafeInteger(minutes)) {
    return { ok: false, problem: "--minutes 뒤에 분을 정수로 적습니다(예: --minutes 60)" };
  }
  return { ok: true, kind: "sign", examId, minutes };
}

function fail(problem: string): number {
  console.error(problem);
  return 1;
}

function main(args: readonly string[]): number {
  const parsed = parseArgs(args);
  if (!parsed.ok) return fail(`${parsed.problem}\n${USAGE}`);
  if (parsed.kind === "new-key") {
    console.log(`${LOCAL_PREFIX}${randomBytes(32).toString("base64url")}`);
    return 0;
  }
  const secret = process.env.PASS_SECRET ?? "";
  if (secret === "") return fail(`환경 변수 PASS_SECRET이 없습니다\n${USAGE}`);
  if (!secret.startsWith(LOCAL_PREFIX)) {
    return fail(`PASS_SECRET이 ${LOCAL_PREFIX}로 시작하지 않아 서명하지 않습니다(이 명령은 이 기기용 열쇠만 씁니다)`);
  }
  console.log(signPass({ examId: parsed.examId, expiresAt: Date.now() + parsed.minutes * 60_000 }, secret));
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.exitCode = fail(`이용권을 만들지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
}
