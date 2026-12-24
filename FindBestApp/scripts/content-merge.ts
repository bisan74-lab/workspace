import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  ANSWERS_BUNDLE,
  ANSWERS_PART_NAME,
  ANSWERS_RECHECK_NAME,
  answersOverwriteProblem,
  formatAnswersMergeSummary,
  formatMergedAnswers,
  mergeAnswers,
} from "../lib/content/answers.ts";
import {
  formatMergedBundle,
  formatMergeProblem,
  formatMergeSummary,
  type MergeBundle,
  mergeParts,
  overwriteProblem,
  PART_NAME_SHAPE,
  parsePartName,
  recheckFileName,
} from "../lib/content/merge.ts";
import { findStructure, readJsonAt } from "./content-files.ts";

// 쪽 묶음으로 옮긴 부분 파일을 교시 파일 하나로 합치는 명령(C-4e).
//   npm run content:merge -- <part 파일…> [--out <파일>]
// 묶음의 쪽 범위는 파일 이름 part-p<AA>-<BB>.json에서 읽고, 재옮김은 같은 폴더의 recheck-p<AA>-<BB>.json이다.
// 준 묶음이 모두 아래를 채울 때만 합친다(낱낱은 lib/content/merge.ts).
//   (가) part와 recheck가 둘 다 형식과 글 규칙에 맞는다(content:check와 같은 판정)
//   (나) 두 파일의 모든 문항의 page가 AA ~ BB 안이다
//   (다) 두 파일 각각 원본의 구조 요약과 어긋난 곳이 0이다(content:structure --pages <AA>-<BB>와 같은 판정)
//   (라) 두 파일의 불일치가 0건이고 견준 문항이 1개 이상이다(content:diff --pages <AA>-<BB>와 같은 판정)
//   (마) part들의 머리(exam, session, source, method, subjects)가 같고 쪽 범위와 문항 번호가 겹치지 않는다
// 합친 파일: 머리는 part의 것(note 없음), 문항은 번호 순, verification은 모두 "independent",
//           complete는 1 ~ 마지막 과목의 to가 모두 있으면 true.
// --out이 없으면 아무 파일도 쓰지 않고 판정(묶음마다 `p<AA>-<BB>: 통과(…)`)과 마지막 줄만 낸다.
// --out이 있으면 쓴 뒤 마지막 줄 앞에 `쓴 파일: <파일>`을 찍는다.
// --out 파일이 이미 있으면, 그 안의 문항 번호 가운데 합친 결과에 없는 것이 있을 때 쓰지 않는다(앞 묶음을 빼먹은 것이다).
// 마지막 줄(합쳤을 때): `합친 묶음 k개(<쪽 범위들>쪽), 문항 N개, 빠진 번호 M개, complete: <true|false>`
// 종료 코드: 0 합침(--out이 없으면 합칠 수 있음) / 1 합치지 않음(어긋난 것마다 `p<AA>-<BB>: <까닭>`, 또는 덮어쓰기 보호)
//           / 2 합치지 못함(인자 오류, 파일 이름이 꼴에 어긋남, 파일이 없음, JSON이 아님).
//
// 정답 파일도 합친다(C-2c). 준 파일의 이름이 answers-part.json이면 이 길로 간다(그 파일 하나만 준다).
//   npm run content:merge -- content/work/<종목>/<연도>/answers/answers-part.json [--out content/exams/<종목>/<연도>/answers.json]
// 재옮김은 같은 폴더의 answers-recheck.json이다. 두 파일이 정답 파일 형식에 맞고(content:check와 같은 판정),
// exam이 같고, 견주어 불일치 0건이며(content:diff와 같은 판정) 견준 정답이 1개 이상일 때만 합친다(lib/content/answers.ts).
// 합친 파일: 머리는 part의 것(note 없음), 교시는 차수·교시 순, verification은 "independent".
// 통과하면 `answers: 통과(정답 N개: <교시별 개수>. part와 recheck 불일치 0건)`을 찍고,
// 마지막 줄은 `합친 정답 파일: 교시 k개, 정답 N개, verification: independent`다.
// --out 파일이 이미 있으면, 그것이 정답 파일이 아니거나 다른 회차의 것이거나 합친 결과에 없는 정답이 들었을 때 쓰지 않는다.
// 종료 코드의 뜻은 같다: 0 합침 / 1 합치지 않음(어긋난 것마다 `answers: <까닭>`, 또는 덮어쓰기 보호) / 2 합치지 못함.

const USAGE = "쓰는 법: npm run content:merge -- <part 파일…> [--out <파일>]";

type Args = { ok: true; files: string[]; out: string | null } | { ok: false; problem: string };

function parseArgs(args: readonly string[]): Args {
  const files: string[] = [];
  let out: string | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    const inline = arg.startsWith("--out=") ? arg.slice("--out=".length) : null;
    if (arg === "--out" || inline !== null) {
      const value = inline ?? args[i + 1];
      if (inline === null) i += 1;
      if (value === undefined || value === "" || value.startsWith("--")) {
        return { ok: false, problem: "--out 뒤에 쓸 파일을 적습니다(예: --out content/exams/gongin/2026/1-1.json)" };
      }
      if (out !== null) return { ok: false, problem: "--out은 한 번만 줍니다" };
      out = value;
    } else if (arg.startsWith("--")) {
      return { ok: false, problem: `모르는 옵션입니다: ${arg}` };
    } else {
      files.push(arg);
    }
  }
  return { ok: true, files, out };
}

/** 합친 글을 파일에 쓴다. 옆에 임시 파일로 쓴 뒤 이름을 바꿔, 쓰다 멈춰도 반쯤 쓴 파일이 남지 않게 한다. */
function writeWhole(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}`;
  writeFileSync(temporary, text);
  renameSync(temporary, file);
}

/** 정답 파일을 합친다. `shown`은 `answers-part.json`의 경로, `shownOut`은 `--out`으로 준 경로(없으면 null)다. */
function mergeAnswersFiles(shown: string, shownOut: string | null): number {
  const shownRecheck = path.join(path.dirname(shown), ANSWERS_RECHECK_NAME);
  let unreadable = 0;
  const cannot = (file: string, reason: string) => {
    console.log(`합치지 못했습니다: ${file}: ${reason}`);
    unreadable += 1;
  };
  const part = readJsonAt(path.resolve(shown));
  if (!part.ok) cannot(shown, part.reason);
  const recheck = readJsonAt(path.resolve(shownRecheck));
  if (!recheck.ok) cannot(shownRecheck, `재옮김 파일을 읽지 못했습니다. ${recheck.reason}`);
  const out = shownOut === null ? null : path.resolve(shownOut);
  if (out !== null && (out === path.resolve(shown) || out === path.resolve(shownRecheck))) {
    cannot(shownOut ?? out, "--out이 합칠 입력 파일과 같습니다");
  }
  if (!part.ok || !recheck.ok || unreadable > 0) return 2;

  const result = mergeAnswers(part.data, recheck.data);
  if (!result.ok) {
    for (const problem of result.problems) console.log(`${ANSWERS_BUNDLE}: ${problem}`);
    console.log(
      `합치지 않았습니다: 어긋난 곳 ${result.problems.length}건(${ANSWERS_BUNDLE}). 아무 파일도 쓰지 않았습니다`,
    );
    return 1;
  }
  console.log(formatMergedAnswers(result));

  if (out !== null && shownOut !== null) {
    if (existsSync(out)) {
      const existing = readJsonAt(out);
      const problem = existing.ok
        ? answersOverwriteProblem(existing.data, result.file)
        : `이미 있는 파일을 읽지 못해 어떤 정답이 들었는지 알 수 없습니다(${existing.reason})`;
      if (problem !== null) {
        console.log(`덮어쓰지 않았습니다: ${shownOut}: ${problem}`);
        return 1;
      }
    }
    writeWhole(out, result.text);
    console.log(`쓴 파일: ${shownOut}`);
  }
  console.log(formatAnswersMergeSummary(result));
  return 0;
}

function main(args: string[]): number {
  const parsed = parseArgs(args);
  if (!parsed.ok) {
    console.log(`${parsed.problem}\n${USAGE}`);
    return 2;
  }
  if (parsed.files.length === 0) {
    console.log(`part 파일을 하나 이상 줍니다.\n${USAGE}`);
    return 2;
  }

  // 정답 파일(answers-part.json)은 교시 묶음과 다른 길이다. 하나만 따로 준다.
  if (parsed.files.some((file) => path.basename(file) === ANSWERS_PART_NAME)) {
    if (parsed.files.length !== 1) {
      console.log(
        `합치지 못했습니다: 정답 파일(${ANSWERS_PART_NAME})은 하나만 따로 줍니다(교시 묶음의 part와 같이 주지 않습니다. 지금 ${parsed.files.length}개)`,
      );
      return 2;
    }
    return mergeAnswersFiles(parsed.files[0], parsed.out);
  }

  // 읽기: 이름, 파일, JSON. 여기서 걸리면 판정하지 않는다(종료 코드 2).
  const bundles: MergeBundle[] = [];
  const inputs = new Set<string>();
  let unreadable = 0;
  const cannot = (shown: string, reason: string) => {
    console.log(`합치지 못했습니다: ${shown}: ${reason}`);
    unreadable += 1;
  };
  for (const shown of parsed.files) {
    const range = parsePartName(path.basename(shown));
    if (range === null) {
      cannot(
        shown,
        `파일 이름이 ${PART_NAME_SHAPE} 꼴이 아닙니다(AA·BB는 두 자리 쪽 번호이고 01 ≤ AA ≤ BB. 예: part-p01-03.json)`,
      );
      continue;
    }
    const shownRecheck = path.join(path.dirname(shown), recheckFileName(range));
    const part = readJsonAt(path.resolve(shown));
    if (!part.ok) cannot(shown, part.reason);
    const recheck = readJsonAt(path.resolve(shownRecheck));
    if (!recheck.ok) cannot(shownRecheck, `재옮김 파일을 읽지 못했습니다. ${recheck.reason}`);
    if (!part.ok || !recheck.ok) continue;
    inputs.add(path.resolve(shown)).add(path.resolve(shownRecheck));
    bundles.push({ range, part: part.data, recheck: recheck.data });
  }
  const out = parsed.out === null ? null : path.resolve(parsed.out);
  if (out !== null && inputs.has(out)) {
    cannot(parsed.out ?? out, "--out이 합칠 입력 파일과 같습니다");
  }
  if (unreadable > 0) return 2;

  // 판정과 합치기.
  const result = mergeParts(bundles, findStructure);
  if (!result.ok) {
    for (const problem of result.problems) console.log(formatMergeProblem(problem));
    const where = Array.from(new Set(result.problems.map((problem) => problem.where))).join(", ");
    console.log(
      `합치지 않았습니다: 어긋난 곳 ${result.problems.length}건(${where}). 아무 파일도 쓰지 않았습니다`,
    );
    return 1;
  }
  for (const bundle of result.bundles) console.log(formatMergedBundle(bundle));

  if (out !== null && parsed.out !== null) {
    if (existsSync(out)) {
      const existing = readJsonAt(out);
      const problem = existing.ok
        ? overwriteProblem(existing.data, result.file)
        : `이미 있는 파일을 읽지 못해 어떤 문항이 들었는지 알 수 없습니다(${existing.reason})`;
      if (problem !== null) {
        console.log(`덮어쓰지 않았습니다: ${parsed.out}: ${problem}`);
        return 1;
      }
    }
    writeWhole(out, result.text);
    console.log(`쓴 파일: ${parsed.out}`);
  }
  console.log(formatMergeSummary(result));
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // 예상하지 못한 오류도 스택 추적 없이 한 줄로 알린다.
  console.log(`합치기를 끝내지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
