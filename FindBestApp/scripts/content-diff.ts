import path from "node:path";
import {
  answersLabel,
  diffAnswersFiles,
  differingExamKeys,
  formatAnswersDiffEntry,
  formatAnswersDiffSummary,
  formatNoAnswersCompared,
} from "../lib/content/answers.ts";
import {
  diffSessionFiles,
  formatDiffEntry,
  formatDiffSummary,
  formatNothingCompared,
  sessionLabel,
} from "../lib/content/diff.ts";
import { isRecord, show } from "../lib/content/fields.ts";
import {
  type AnswersFile,
  type SessionFile,
  validateAnswersFile,
  validateSessionFile,
} from "../lib/content/index.ts";
import { parseFileArgs } from "./cli-args.ts";
import { type JsonRead, readJsonAt } from "./content-files.ts";

// 같은 교시를 따로 옮긴 두 파일을 견주는 명령(독립 대조).
//   npm run content:diff -- <A> <B> [--pages 1-4]
// 문항을 번호로 맞춰 page, stem, choiceHeaders[i], choices[i], choiceFigures[i], blocks를 견준다. verification, note, complete, source는 견주지 않는다.
// --pages를 주면 어느 한쪽에서라도 page가 그 쪽에 드는 문항만 견준다(쪽 묶음 하나만 따로 옮겼을 때).
// 불일치마다 `<번호>번 <자리> <종류>: …`를 찍는다. 종류는 글자, 띄어쓰기(공백을 모두 빼면 같은 글), 구조다.
// 마지막 줄은 `불일치 N건(글자 a, 띄어쓰기 b, 구조 c), 문항 M개`다(M은 번호를 맞춰 견준 문항 수).
// 종료 코드: 0 불일치 없음 / 1 불일치 있음 / 2 견주지 못함(파일을 읽지 못함, 구조가 형식에 어긋남, 다른 교시, 인자 오류,
//           번호를 맞춰 견준 문항이 0개).
// 견준 문항이 0개이면(--pages의 쪽에 드는 문항이 없거나, 두 파일에 번호가 같은 문항이 없다) 마지막 줄 대신
// `견주지 못했습니다: 견준 문항이 없습니다. …` 한 줄을 찍는다. "불일치 0건"으로 끝내지 않는다.
// 글 규칙에만 어긋난 파일은 견준다(알림 한 줄을 찍는다). 구조가 어긋난 파일은 견주지 않는다.
//
// 정답 파일(kind: "answers") 둘도 견준다(C-2c). 둘 가운데 하나라도 정답 파일이면 이 길로 간다.
//   npm run content:diff -- <answers-part.json> <answers-recheck.json>
// 교시와 번호로 맞춰 다른 곳마다 `1차 1교시 22번 정답: A [2, 4] / B [2]`를 찍는다(형별, 정답 개수, 한쪽에만 있는 교시도 한 줄씩).
// verification, note, source, method는 견주지 않는다. 마지막 줄은 `불일치 N건, 정답 M개`다(M은 번호를 맞춰 견준 정답 수).
// 종료 코드의 뜻은 같다: 0 불일치 없음 / 1 불일치 있음 / 2 견주지 못함(파일을 읽지 못함, 형식에 어긋남,
//           두 파일의 kind나 exam이 다름, --pages를 줌, 견준 정답이 0개).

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

/** 파일에 적힌 kind를 찍을 모습. 객체가 아니면 `없음`. */
function shownKind(read: JsonRead): string {
  return read.ok && isRecord(read.data) && Object.hasOwn(read.data, "kind") ? show(read.data.kind) : "없음";
}

function isAnswers(read: JsonRead): boolean {
  return read.ok && isRecord(read.data) && read.data.kind === "answers";
}

/** 정답 파일로 검증한다. 형식에 어긋나면 오류 줄과 까닭을 찍고 null을 돌려준다. */
function loadAnswers(name: "A" | "B", shown: string, data: unknown): AnswersFile | null {
  const result = validateAnswersFile(data);
  if (result.ok) return result.value;
  for (const error of result.errors) console.log(`${shown}: ${error.path}: ${error.message}`);
  console.log(
    `견주지 못했습니다: ${name}(${shown})가 정답 파일 형식에 어긋납니다(${result.errors.length}건). npm run content:check를 먼저 통과시킵니다`,
  );
  return null;
}

/** 정답 파일 둘을 견준다. 둘 가운데 하나라도 `kind`가 `"answers"`일 때 부른다. */
function diffAnswers(
  shownA: string,
  readA: JsonRead,
  shownB: string,
  readB: JsonRead,
  pagesGiven: boolean,
): number {
  if (!readA.ok) console.log(`견주지 못했습니다: A(${shownA}): ${readA.reason}`);
  if (!readB.ok) console.log(`견주지 못했습니다: B(${shownB}): ${readB.reason}`);
  if (!readA.ok || !readB.ok) return 2;

  if (!isAnswers(readA) || !isAnswers(readB)) {
    console.log(
      `견주지 못했습니다: 두 파일의 kind가 다릅니다(A ${shownKind(readA)} / B ${shownKind(readB)}). 정답 파일은 정답 파일끼리 견줍니다`,
    );
    return 2;
  }
  if (pagesGiven) {
    console.log(
      "견주지 못했습니다: 정답 파일을 견줄 때는 --pages를 주지 않습니다(쪽이 아니라 교시와 번호로 맞춥니다)",
    );
    return 2;
  }
  const a = loadAnswers("A", shownA, readA.data);
  const b = loadAnswers("B", shownB, readB.data);
  if (a === null || b === null) return 2;

  const different = differingExamKeys(a.exam, b.exam);
  if (different.length > 0) {
    console.log(
      `견주지 못했습니다: 두 파일의 exam이 다릅니다(다른 키: ${different.join(", ")}. A ${answersLabel(a)} / B ${answersLabel(b)})`,
    );
    return 2;
  }

  console.log(`A: ${shownA}`);
  console.log(`B: ${shownB}`);
  const diff = diffAnswersFiles(a, b);
  if (diff.compared === 0) {
    // 견준 정답이 없으면 견준 것이 아니다. 교시 파일 때와 같이 0건이라고 찍지 않는다.
    console.log(formatNoAnswersCompared());
    return 2;
  }
  for (const entry of diff.entries) console.log(formatAnswersDiffEntry(entry));
  console.log(formatAnswersDiffSummary(diff));
  return diff.entries.length === 0 ? 0 : 1;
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
  // 정답 파일이 끼어 있으면 정답 파일끼리의 견주기다. 아니면 지금까지와 같이 교시 파일로 본다.
  const readA = readJsonAt(path.resolve(shownA));
  const readB = readJsonAt(path.resolve(shownB));
  if (isAnswers(readA) || isAnswers(readB)) {
    return diffAnswers(shownA, readA, shownB, readB, parsed.pages !== null);
  }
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
