import { statSync } from "node:fs";
import path from "node:path";
import { checkContentFileAt, checkExamsDir } from "./content-files.ts";

// 문항 데이터 검사 명령.
//   npm run content:check                    회차 폴더 검사: content/exams/ 아래의 모든 .json과 폴더 교차 검사
//   npm run content:check -- <파일…>         준 파일만 검사한다(저장소 밖의 절대 경로도 된다). 폴더 교차 검사는 하지 않는다
//   npm run content:check -- --dir <폴더>    회차 폴더 검사를 content/exams/ 대신 준 폴더에 한다(지어낸 회차로 시험할 때)
// 파일은 kind로 갈라 본다: "session"(교시 파일), "answers"(정답 파일), "exam"(종목 정의).
// kind가 없거나 다른 값이면 그 파일은 오류 한 줄이다.
// 폴더 교차 검사(lib/content/folder.ts)는 파일의 자리, 종목 정의, 교시 파일과 정답 파일의 짝을 본다.
// 회차 폴더 검사는 문항의 그림(figure 블록)이 가리키는 PNG 파일도 본다: 같은 폴더에 있고, PNG이고, 적힌 SHA-256과 같다.
// 파일만 주면 그림 파일은 보지 않는다(부분 파일은 그림과 다른 폴더에 있다).
// 옮기는 중인 회차(정답 파일이 없거나 교시 파일이 일부만 있다)는 오류가 아니고 `알림: …` 줄로 알린다.
// 모두 맞으면 종료 코드 0. 하나라도 어긋나면 종료 코드 1이고 오류마다 `<파일 경로>: <path>: <메시지>`를 한 줄씩 찍는다.

const USAGE = "쓰는 법: npm run content:check [-- <파일…> | -- --dir <폴더>]";

type Args =
  | { ok: true; files: string[]; dir: string | null }
  | { ok: false; problem: string };

/** `--dir <폴더>`(또는 `--dir=<폴더>`)만 옵션으로 읽는다. 나머지 인자는 지금까지처럼 모두 파일이다. */
function parseArgs(args: readonly string[]): Args {
  const files: string[] = [];
  let dir: string | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    const inline = arg.startsWith("--dir=") ? arg.slice("--dir=".length) : null;
    if (arg === "--dir" || inline !== null) {
      const value = inline ?? args[i + 1];
      if (inline === null) i += 1;
      if (value === undefined || value === "") {
        return { ok: false, problem: "--dir 뒤에 회차 폴더를 적습니다(예: --dir content/exams)" };
      }
      if (dir !== null) return { ok: false, problem: "--dir은 한 번만 줍니다" };
      dir = value;
    } else {
      files.push(arg);
    }
  }
  if (dir !== null && files.length > 0) {
    return { ok: false, problem: "--dir과 파일을 같이 주지 않습니다(폴더 검사와 파일 검사는 따로 돌립니다)" };
  }
  return { ok: true, files, dir };
}

function isDirectory(dir: string): boolean {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function summarize(count: number, where: string, errorCount: number, badFiles: number): number {
  if (errorCount === 0) {
    console.log(`검사한 파일 ${count}개${where}, 오류 0건`);
    return 0;
  }
  console.log(`검사한 파일 ${count}개${where}, 어긋난 파일 ${badFiles}개, 오류 ${errorCount}건`);
  return 1;
}

/** 준 파일만 검사한다. */
function checkFiles(files: readonly string[]): number {
  let errorCount = 0;
  let badFiles = 0;
  for (const shown of files) {
    const lines = checkContentFileAt(path.resolve(shown), shown);
    for (const line of lines) console.log(line);
    errorCount += lines.length;
    if (lines.length > 0) badFiles += 1;
  }
  return summarize(files.length, "", errorCount, badFiles);
}

/** 회차 폴더를 검사한다. `dir`이 null이면 content/exams/다. */
function checkFolder(dir: string | null): number {
  if (dir !== null && !isDirectory(path.resolve(dir))) {
    console.log(`${dir}: (폴더): 폴더가 없습니다`);
    return 1;
  }
  const shownDir = dir === null ? "content/exams" : path.normalize(dir).replace(/[\\/]+$/, "");
  const result = dir === null ? checkExamsDir() : checkExamsDir(path.resolve(dir), shownDir);
  for (const problem of result.problems) console.log(problem.line);
  for (const notice of result.notices) console.log(notice);
  const badFiles = new Set(result.problems.map((problem) => problem.shown)).size;
  const where = ` (${shownDir}/ 아래의 .json)`;
  return summarize(result.files.length, where, result.problems.length, badFiles);
}

function main(args: string[]): number {
  const parsed = parseArgs(args);
  if (!parsed.ok) {
    console.log(`${parsed.problem}\n${USAGE}`);
    return 1;
  }
  if (parsed.files.length > 0) return checkFiles(parsed.files);
  return checkFolder(parsed.dir);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`검사를 끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
