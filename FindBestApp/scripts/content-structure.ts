import path from "node:path";
import { validateSessionFile } from "../lib/content/index.ts";
import { compareStructure, formatNumberList } from "../lib/content/structure.ts";
import { parseFileArgs } from "./cli-args.ts";
import { findStructure, readJsonAt, REPO_ROOT } from "./content-files.ts";

// 옮긴 교시 파일을 원본의 구조 요약(content/structure/)과 견주는 명령.
//   npm run content:structure -- <교시 파일…> [--pages 1-4]
// 견주는 것은 쪽마다 글상자 수, 표의 행 × 열 묶음, 밑줄(<u>) 수다. page가 문항 번호 순서에서 줄어드는 곳도 잡는다.
// 견주는 쪽: complete가 true이면 1 ~ source.pageCount 모두, false이면 문항이 하나라도 있는 쪽.
//           --pages로 준 쪽은 문항이 없어도 견준다(위의 쪽에 더해진다).
// 구조 요약은 source.sha256과 source.pdf로 찾는다.
// 종료 코드: 0 어긋난 곳 없음 / 1 어긋난 곳 있음 / 2 견주지 못함(파일을 읽지 못함, 형식에 어긋남, 구조 요약 없음, 인자 오류).
// 줄은 모두 `<파일 경로>: `로 시작한다.

const USAGE = "쓰는 법: npm run content:structure -- <교시 파일…> [--pages 1-4]";

/** 파일 하나를 견주고 종료 코드를 돌려준다. */
function compareFile(shown: string, pages: number[] | null): number {
  const say = (line: string) => console.log(`${shown}: ${line}`);

  const read = readJsonAt(path.resolve(shown));
  if (!read.ok) {
    say(`견주지 못했습니다: ${read.reason}`);
    return 2;
  }
  const result = validateSessionFile(read.data);
  if (!result.ok) {
    for (const error of result.errors) say(`${error.path}: ${error.message}`);
    say(
      `견주지 못했습니다: 교시 파일 형식에 어긋난 곳이 ${result.errors.length}건 있습니다. npm run content:check를 먼저 통과시킵니다`,
    );
    return 2;
  }
  const session = result.value;

  const outOfRange = (pages ?? []).filter((page) => page > session.source.pageCount);
  if (outOfRange.length > 0) {
    say(
      `견주지 못했습니다: --pages의 ${formatNumberList(outOfRange)}쪽은 1 ~ ${session.source.pageCount}(source.pageCount) 밖입니다`,
    );
    return 2;
  }

  const found = findStructure(session.source.sha256, session.source.pdf);
  if (!found.ok) {
    say(`견주지 못했습니다: ${found.reason}`);
    return 2;
  }

  const comparison = compareStructure(session, found.pdf, { extraPages: pages ?? [] });
  say(`원본의 구조 요약: ${path.relative(REPO_ROOT, found.file)}의 "${found.pdf.pdf}"`);
  for (const mismatch of comparison.mismatches) say(mismatch.line);
  for (const notice of comparison.notices) say(notice);
  const compared =
    comparison.pages.length === 0 ? "없음" : `${formatNumberList(comparison.pages, "·")}쪽`;
  say(`견준 쪽 ${compared}, 어긋난 곳 ${comparison.mismatches.length}`);
  return comparison.mismatches.length === 0 ? 0 : 1;
}

function main(args: string[]): number {
  const parsed = parseFileArgs(args);
  if (!parsed.ok) {
    console.log(`${parsed.problem}\n${USAGE}`);
    return 2;
  }
  if (parsed.files.length === 0) {
    console.log(`교시 파일을 하나 이상 줍니다.\n${USAGE}`);
    return 2;
  }
  let exitCode = 0;
  for (const file of parsed.files) exitCode = Math.max(exitCode, compareFile(file, parsed.pages));
  return exitCode;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`견주기를 끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
