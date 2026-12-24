import path from "node:path";
import {
  diffSessionFiles,
  formatDiffEntry,
  formatDiffSummary,
  formatNothingCompared,
  sessionLabel,
} from "../lib/content/diff.ts";
import { type SessionFile, validateSessionFile } from "../lib/content/index.ts";
import { parseFileArgs } from "./cli-args.ts";
import { readJsonAt } from "./content-files.ts";

// 같은 교시를 따로 옮긴 두 파일을 견주는 명령(독립 대조).
//   npm run content:diff -- <A> <B> [--pages 1-4]
// 문항을 번호로 맞춰 page, stem, choices[i], blocks를 견준다. verification, note, complete, source는 견주지 않는다.
// --pages를 주면 어느 한쪽에서라도 page가 그 쪽에 드는 문항만 견준다(쪽 묶음 하나만 따로 옮겼을 때).
// 불일치마다 `<번호>번 <자리> <종류>: …`를 찍는다. 종류는 글자, 띄어쓰기(공백을 모두 빼면 같은 글), 구조다.
// 마지막 줄은 `불일치 N건(글자 a, 띄어쓰기 b, 구조 c), 문항 M개`다(M은 번호를 맞춰 견준 문항 수).
// 종료 코드: 0 불일치 없음 / 1 불일치 있음 / 2 견주지 못함(파일을 읽지 못함, 구조가 형식에 어긋남, 다른 교시, 인자 오류,
//           번호를 맞춰 견준 문항이 0개).
// 견준 문항이 0개이면(--pages의 쪽에 드는 문항이 없거나, 두 파일에 번호가 같은 문항이 없다) 마지막 줄 대신
// `견주지 못했습니다: 견준 문항이 없습니다. …` 한 줄을 찍는다. "불일치 0건"으로 끝내지 않는다.
// 글 규칙에만 어긋난 파일은 견준다(알림 한 줄을 찍는다). 구조가 어긋난 파일은 견주지 않는다.

const USAGE = "쓰는 법: npm run content:diff -- <A> <B> [--pages 1-4]";

/** 파일을 읽어 구조가 형식에 맞는지 본다. 견줄 수 없으면 까닭을 찍고 null을 돌려준다. */
function load(name: "A" | "B", shown: string): SessionFile | null {
  const read = readJsonAt(path.resolve(shown));
  if (!read.ok) {
    console.log(`견주지 못했습니다: ${name}(${shown}): ${read.reason}`);
    return null;
  }
  const structural = validateSessionFile(read.data, { textRules: false });
  if (!structural.ok) {
    for (const error of structural.errors) console.log(`${shown}: ${error.path}: ${error.message}`);
    console.log(
      `견주지 못했습니다: ${name}(${shown})의 구조가 교시 파일 형식에 어긋납니다(${structural.errors.length}건). npm run content:check를 먼저 통과시킵니다`,
    );
    return null;
  }
  const full = validateSessionFile(read.data);
  if (!full.ok) {
    console.log(
      `알림: ${name}(${shown})는 글 규칙에 어긋난 곳이 ${full.errors.length}건 있습니다(npm run content:check). 견주기는 계속합니다`,
    );
  }
  return structural.value;
}

function main(args: string[]): number {
  const parsed = parseFileArgs(args);
  if (!parsed.ok) {
    console.log(`${parsed.problem}\n${USAGE}`);
    return 2;
  }
  if (parsed.files.length !== 2) {
    console.log(`파일을 둘 줍니다(지금 ${parsed.files.length}개).\n${USAGE}`);
    return 2;
  }
  const [shownA, shownB] = parsed.files;
  const a = load("A", shownA);
  const b = load("B", shownB);
  if (a === null || b === null) return 2;

  if (sessionLabel(a) !== sessionLabel(b)) {
    console.log(
      `견주지 못했습니다: 서로 다른 교시의 파일입니다(A ${sessionLabel(a)} / B ${sessionLabel(b)})`,
    );
    return 2;
  }

  console.log(`A: ${shownA}`);
  console.log(`B: ${shownB}`);
  const options = parsed.pages === null ? {} : { pages: new Set(parsed.pages) };
  const diff = diffSessionFiles(a, b, options);
  if (diff.compared === 0) {
    // 견준 문항이 없으면 견준 것이 아니다. 0건이라고 찍고 종료 코드 0으로 끝내면 대조를 건너뛴 것이 통과로 읽힌다.
    console.log(formatNothingCompared(diff, options));
    return 2;
  }
  for (const entry of diff.entries) {
    for (const line of formatDiffEntry(entry)) console.log(line);
  }
  console.log(formatDiffSummary(diff));
  return diff.entries.length === 0 ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`견주기를 끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
