import path from "node:path";
import { checkSessionFileAt, EXAMS_DIR, listJsonFiles, REPO_ROOT } from "./content-files.ts";

// 교시 파일 검사 명령.
//   npm run content:check                검사 대상: content/exams/ 아래의 모든 .json
//   npm run content:check -- <파일…>     검사 대상: 준 파일(저장소 밖의 절대 경로도 된다)
// 모두 맞으면 종료 코드 0. 하나라도 어긋나면 종료 코드 1이고 오류마다 `<파일 경로>: <path>: <메시지>`를 한 줄씩 찍는다.

function main(args: string[]): number {
  const fromArgs = args.length > 0;
  const targets = fromArgs
    ? args.map((arg) => ({ file: path.resolve(arg), shown: arg }))
    : listJsonFiles(EXAMS_DIR).map((file) => ({ file, shown: path.relative(REPO_ROOT, file) }));

  let errorCount = 0;
  let badFiles = 0;
  for (const target of targets) {
    const lines = checkSessionFileAt(target.file, target.shown);
    for (const line of lines) console.log(line);
    errorCount += lines.length;
    if (lines.length > 0) badFiles += 1;
  }

  const where = fromArgs ? "" : " (content/exams/ 아래의 .json)";
  if (errorCount === 0) {
    console.log(`검사한 파일 ${targets.length}개${where}, 오류 0건`);
    return 0;
  }
  console.log(
    `검사한 파일 ${targets.length}개${where}, 어긋난 파일 ${badFiles}개, 오류 ${errorCount}건`,
  );
  return 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`검사를 끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
