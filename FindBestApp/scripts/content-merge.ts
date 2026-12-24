import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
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
