// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { checkSessionFileAt } from "@/scripts/content-files";
import {
  type Draft,
  questionIndex,
  readJson,
  runNpmScript,
  runScript,
  SAMPLE_PATH,
  sampleDraft,
} from "./helpers";

// 부분 파일 합치기(npm run content:merge)를 실제로 돌려 본다(C-4e 수용 기준 1~6).
// 입력은 docs/backlog.md C-4e의 `T`와 같다: 표본 S에서 1쪽 문항(1~9번)만 남기고 note를 뺀 part-p01-01.json,
// 5·6쪽 문항(31~40번)만 남긴 part-p05-06.json, 그리고 각각 같은 내용의 recheck-….json.
// 시험마다 운영체제의 임시 폴더에 새 `T`를 만든다. content/raw/, .venv/, content/work/는 읽지 않는다.
// 견주는 구조 요약은 커밋된 것(content/structure/)이다.

// 시험마다 명령(node 프로세스)을 한 번 넘게 띄운다. 기기가 바쁘면 한 번에 1초 넘게 걸리므로 넉넉히 둔다.
vi.setConfig({ testTimeout: 60_000 });

let root = "";
let count = 0;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "content-merge-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const P1 = "part-p01-01.json";
const P56 = "part-p05-06.json";
const R1 = "recheck-p01-01.json";
const R56 = "recheck-p05-06.json";

/** S에서 그 쪽들의 문항만 남기고 note를 뺀 부분 파일. */
function partOf(pages: number[]): Draft {
  const draft = sampleDraft();
  delete draft.note;
  draft.questions = draft.questions.filter((q: Draft) => pages.includes(q.page));
  return draft;
}

function write(file: string, content: unknown): void {
  writeFileSync(file, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
}

/** 새 `T` 폴더를 만들어 그 경로를 돌려준다. */
function makeT(): string {
  count += 1;
  const dir = path.join(root, `T${count}`);
  mkdirSync(dir);
  write(path.join(dir, P1), partOf([1]));
  write(path.join(dir, R1), partOf([1]));
  write(path.join(dir, P56), partOf([5, 6]));
  write(path.join(dir, R56), partOf([5, 6]));
  return dir;
}

/** `T`의 파일 하나를 읽어 바꾸고 다시 쓴다. */
function edit(dir: string, name: string, change: (draft: Draft) => void): void {
  const file = path.join(dir, name);
  const draft = readJson(file) as Draft;
  change(draft);
  write(file, draft);
}

function question(draft: Draft, number: number): Draft {
  return draft.questions[questionIndex(draft, number)];
}

function linesOf(stdout: string): string[] {
  return stdout.trimEnd().split("\n");
}

const STACK_LINE = /^ {4}at /m;
const SUMMARY_19 = "합친 묶음 2개(1, 5-6쪽), 문항 19개, 빠진 번호 61개, complete: false";
const PASSED = [
  "p01-01: 통과(문항 9개: 1~9번. part와 recheck 불일치 0건)",
  "p05-06: 통과(문항 10개: 31~40번. part와 recheck 불일치 0건)",
];
const T_FILES = [P1, P56, R1, R56];

describe("기준 1·4: 쓰는 법과 마지막 줄", () => {
  test("--out이 없으면 판정과 마지막 줄만 내고 아무 파일도 쓰지 않는다", () => {
    const dir = makeT();
    const result = runScript("content:merge", [path.join(dir, P1), path.join(dir, P56)]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(linesOf(result.stdout)).toEqual([...PASSED, SUMMARY_19]);
    expect(readdirSync(dir).sort()).toEqual(T_FILES);
  });

  test("npm run content:merge -- … --out: 종료 코드 0, 마지막 줄, 쓴 파일은 검사와 S와의 견주기를 통과한다", () => {
    const dir = makeT();
    const out = path.join(dir, "out.json");
    const result = runNpmScript("content:merge", [
      path.join(dir, P1),
      path.join(dir, P56),
      "--out",
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.output).not.toMatch(STACK_LINE);
    const lines = linesOf(result.stdout);
    expect(lines.at(-1)).toBe(SUMMARY_19);
    expect(lines.slice(-4)).toEqual([...PASSED, `쓴 파일: ${out}`, SUMMARY_19]);
    // 쓴 파일 말고는 생긴 것이 없다(임시 파일이 남지 않는다).
    expect(readdirSync(dir).sort()).toEqual(["out.json", ...T_FILES]);

    // content:check와 같은 판정으로 오류 0건.
    expect(checkSessionFileAt(out)).toEqual([]);
    const check = runScript("content:check", [out]);
    expect(check.status).toBe(0);
    expect(linesOf(check.stdout).at(-1)).toBe("검사한 파일 1개, 오류 0건");
    // S와 글·구조가 같다.
    const diff = runScript("content:diff", [out, SAMPLE_PATH]);
    expect(diff.status).toBe(0);
    expect(linesOf(diff.stdout).at(-1)).toBe("불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 19개");

    const text = readFileSync(out, "utf8");
    const file = JSON.parse(text) as Draft;
    expect(file.questions).toHaveLength(19);
    expect(file.questions.map((q: Draft) => q.verification)).toEqual(Array(19).fill("independent"));
    expect(file.questions.map((q: Draft) => q.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
    ]);
    expect(Object.hasOwn(file, "note")).toBe(false);
    expect(file.complete).toBe(false);
    // 키 순서는 S와 같고(note만 없다) 2칸 들여쓰기에 끝 줄바꿈 하나다.
    const sample = sampleDraft();
    expect(Object.keys(file)).toEqual(Object.keys(sample).filter((name) => name !== "note"));
    expect(Object.keys(file.questions[0])).toEqual(Object.keys(sample.questions[0]));
    expect(text).toBe(`${JSON.stringify(file, null, 2)}\n`);
    // 머리는 part의 것이다.
    const part = readJson(path.join(dir, P1)) as Draft;
    for (const name of ["kind", "schemaVersion", "exam", "session", "source", "method", "subjects"]) {
      expect(file[name], name).toEqual(part[name]);
    }
  });

  test("--out=<파일> 꼴도 받고, 없는 폴더는 만들며, part를 준 순서는 결과를 바꾸지 않는다", () => {
    const dir = makeT();
    const first = path.join(dir, "a", "b", "1-1.json");
    const second = path.join(dir, "c.json");
    const forward = runScript("content:merge", [path.join(dir, P1), path.join(dir, P56), `--out=${first}`]);
    const backward = runScript("content:merge", ["--out", second, path.join(dir, P56), path.join(dir, P1)]);
    expect(forward.status).toBe(0);
    expect(backward.status).toBe(0);
    expect(linesOf(backward.stdout).at(-1)).toBe(SUMMARY_19);
    expect(readFileSync(second).equals(readFileSync(first))).toBe(true);
  });

  test("part에 적힌 verification은 보지 않는다(모두 independent로 적힌 part도 같은 바이트가 나온다)", () => {
    const plain = makeT();
    const marked = makeT();
    edit(marked, P56, (d) => {
      for (const q of d.questions) q.verification = "independent";
    });
    const outs = [plain, marked].map((dir) => {
      const out = path.join(dir, "out.json");
      const result = runScript("content:merge", [path.join(dir, P1), path.join(dir, P56), "--out", out]);
      expect(result.status).toBe(0);
      return readFileSync(out);
    });
    expect(outs[1].equals(outs[0])).toBe(true);
  });

  test("상대 경로로 준 part도 읽는다(같은 폴더의 recheck를 찾는다)", () => {
    const dir = makeT();
    const relative = path.relative(process.cwd(), path.join(dir, P1));
    const result = runScript("content:merge", [relative]);
    expect(result.status).toBe(0);
    expect(linesOf(result.stdout).at(-1)).toBe(
      "합친 묶음 1개(1쪽), 문항 9개, 빠진 번호 71개, complete: false",
    );
  });
});

describe("기준 1: 합치지 못하는 입력은 종료 코드 2이고 까닭을 한 줄로 찍는다", () => {
  /** 종료 코드 2, 스택 추적 없음, --out 파일이 생기지 않음을 보고 출력의 줄들을 돌려준다. */
  function refused(dir: string, args: string[]): string[] {
    const out = path.join(dir, "out.json");
    const result = runScript("content:merge", [...args, "--out", out]);
    expect(result.output).not.toMatch(STACK_LINE);
    expect(result.status).toBe(2);
    expect(existsSync(out)).toBe(false);
    return linesOf(result.stdout);
  }

  test.each([
    "part-p1-1.json",
    "part-p06-05.json",
    "part-p00-01.json",
    "p01-01.json",
    "part-p01-01.json.bak",
    "recheck-p01-01.json",
  ])("이름이 part-p<AA>-<BB>.json 꼴이 아니다: %s", (name) => {
    const dir = makeT();
    const file = path.join(dir, name);
    write(file, partOf([1]));
    expect(refused(dir, [file, path.join(dir, P56)])).toEqual([
      `합치지 못했습니다: ${file}: 파일 이름이 part-p<AA>-<BB>.json 꼴이 아닙니다(AA·BB는 두 자리 쪽 번호이고 01 ≤ AA ≤ BB. 예: part-p01-03.json)`,
    ]);
  });

  test("part 파일이 없다", () => {
    const dir = makeT();
    rmSync(path.join(dir, P1));
    expect(refused(dir, [path.join(dir, P1), path.join(dir, P56)])).toEqual([
      `합치지 못했습니다: ${path.join(dir, P1)}: 파일이 없습니다`,
    ]);
  });

  test("(기준 6 나) recheck-p05-06.json을 지우면 재옮김 파일이 없다는 한 줄이 나온다", () => {
    const dir = makeT();
    rmSync(path.join(dir, R56));
    expect(refused(dir, [path.join(dir, P1), path.join(dir, P56)])).toEqual([
      `합치지 못했습니다: ${path.join(dir, R56)}: 재옮김 파일을 읽지 못했습니다. 파일이 없습니다`,
    ]);
  });

  test("part가 JSON이 아니다", () => {
    const dir = makeT();
    write(path.join(dir, P1), '{ "kind": "session", ');
    const lines = refused(dir, [path.join(dir, P1), path.join(dir, P56)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(`합치지 못했습니다: ${path.join(dir, P1)}: JSON으로 읽을 수 없습니다(`);
  });

  test("recheck가 JSON이 아니다", () => {
    const dir = makeT();
    write(path.join(dir, R1), "옮기는 중");
    const lines = refused(dir, [path.join(dir, P1)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(
      `합치지 못했습니다: ${path.join(dir, R1)}: 재옮김 파일을 읽지 못했습니다. JSON으로 읽을 수 없습니다(`,
    );
  });

  test("part 파일을 주지 않았다", () => {
    const dir = makeT();
    expect(refused(dir, [])).toEqual([
      "part 파일을 하나 이상 줍니다.",
      "쓰는 법: npm run content:merge -- <part 파일…> [--out <파일>]",
    ]);
  });

  test("모르는 옵션, 값이 없는 --out, --out이 입력 파일과 같은 것은 받지 않는다", () => {
    const dir = makeT();
    const part = path.join(dir, P1);
    const unknown = runScript("content:merge", [part, "--pages", "1"]);
    expect(unknown.status).toBe(2);
    expect(linesOf(unknown.stdout)[0]).toBe("모르는 옵션입니다: --pages");
    const noValue = runScript("content:merge", [part, "--out"]);
    expect(noValue.status).toBe(2);
    expect(linesOf(noValue.stdout)[0]).toContain("--out 뒤에 쓸 파일을 적습니다");
    const before = readFileSync(path.join(dir, R1));
    const same = runScript("content:merge", [part, "--out", path.join(dir, R1)]);
    expect(same.status).toBe(2);
    expect(linesOf(same.stdout)).toEqual([
      `합치지 못했습니다: ${path.join(dir, R1)}: --out이 합칠 입력 파일과 같습니다`,
    ]);
    expect(readFileSync(path.join(dir, R1)).equals(before)).toBe(true);
  });
});

describe("기준 2·6: 하나라도 어긋나면 쓰지 않고 종료 코드 1, 어긋난 것마다 p<AA>-<BB>: <까닭>", () => {
  /** 두 part를 --out과 함께 돌려, 종료 코드 1과 --out 파일이 없음을 보고 줄들을 돌려준다(마지막 줄은 뗀다). */
  function rejected(dir: string, files: string[] = [P1, P56]): string[] {
    const out = path.join(dir, "out.json");
    const result = runScript("content:merge", [...files.map((name) => path.join(dir, name)), "--out", out]);
    expect(result.output).not.toMatch(STACK_LINE);
    expect(result.status).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(readdirSync(dir).sort()).toEqual([...new Set([...T_FILES, ...files])].sort());
    const lines = linesOf(result.stdout);
    const problems = lines.slice(0, -1);
    const where = [...new Set(problems.map((line) => line.slice(0, line.indexOf(":"))))].join(", ");
    expect(lines.at(-1)).toBe(
      `합치지 않았습니다: 어긋난 곳 ${problems.length}건(${where}). 아무 파일도 쓰지 않았습니다`,
    );
    for (const line of problems) expect(line).toMatch(/^p\d{2}-\d{2}: /);
    return problems;
  }

  test("(가) recheck-p05-06.json의 40번 choices[2]를 798,800,000원으로: p05-06 줄에 불일치 1건", () => {
    const dir = makeT();
    edit(dir, R56, (d) => {
      expect(question(d, 40).choices[2]).toBe("793,800,000원");
      question(d, 40).choices[2] = "798,800,000원";
    });
    expect(rejected(dir)).toEqual([
      'p05-06: part(A)와 recheck(B): 40번 choices[2] 글자: 3번째 글자부터 다릅니다(A "793,800,000원" / B "798,800,000원")',
      "p05-06: part와 recheck가 같지 않습니다: 불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 10개. npm run content:diff로 봅니다",
    ]);
  });

  test("(다) part-p05-06.json과 그 recheck에서 38번의 page를 4로: 쪽 범위 밖", () => {
    const dir = makeT();
    for (const name of [P56, R56]) edit(dir, name, (d) => (question(d, 38).page = 4));
    const problems = rejected(dir);
    expect(problems).toContain("p05-06: part에 쪽 범위(5-6쪽) 밖의 문항이 있습니다(38번 4쪽)");
    expect(problems).toContain("p05-06: recheck에 쪽 범위(5-6쪽) 밖의 문항이 있습니다(38번 4쪽)");
  });

  test("(라) part-p01-01.json과 그 recheck에서 1번의 blocks를 []로: 1쪽 글상자 5 대 4", () => {
    const dir = makeT();
    for (const name of [P1, R1]) edit(dir, name, (d) => (question(d, 1).blocks = []));
    expect(rejected(dir)).toEqual([
      "p01-01: part 구조: 1쪽 글상자: 원본 5, 옮긴 파일 4(옮긴 문항 1~9번)",
      "p01-01: recheck 구조: 1쪽 글상자: 원본 5, 옮긴 파일 4(옮긴 문항 1~9번)",
    ]);
  });

  test("(마) part-p01-01.json과 그 recheck의 subjects[0].name을 부동산학으로: 머리가 다르다", () => {
    const dir = makeT();
    for (const name of [P1, R1]) edit(dir, name, (d) => (d.subjects[0].name = "부동산학"));
    expect(rejected(dir)).toEqual(["p05-06: part의 머리가 p01-01의 part와 다릅니다(subjects)"]);
  });

  test("(바) part-p05-06.json과 그 recheck에 9번을 page 5로 바꿔 더함: 번호가 겹친다(9번)", () => {
    const dir = makeT();
    for (const name of [P56, R56]) {
      edit(dir, name, (d) => {
        const nine = question(sampleDraft(), 9);
        nine.page = 5;
        d.questions.unshift(nine);
      });
    }
    expect(rejected(dir)).toContain("p05-06: 문항 번호가 p01-01의 part와 겹칩니다(9번)");
  });

  test("(바) 9번을 맨 뒤에 더해 형식(번호 오름차순)에도 어긋난 파일이어도 번호가 겹친다는 줄이 나온다", () => {
    const dir = makeT();
    for (const name of [P56, R56]) {
      edit(dir, name, (d) => {
        const nine = question(sampleDraft(), 9);
        nine.page = 5;
        d.questions.push(nine);
      });
    }
    const problems = rejected(dir);
    expect(problems).toContain("p05-06: 문항 번호가 p01-01의 part와 겹칩니다(9번)");
    expect(problems.some((line) => line.startsWith("p05-06: part가 교시 파일 형식이나 글 규칙에 어긋납니다("))).toBe(true);
  });

  test("part가 글 규칙에 어긋나면(content:check가 떨어뜨리는 파일) 합치지 않는다", () => {
    const dir = makeT();
    for (const name of [P1, R1]) edit(dir, name, (d) => (question(d, 5).choices[0] += " "));
    const file = path.join(dir, P1);
    const check = runScript("content:check", [file]);
    expect(check.status).toBe(1);
    const problems = rejected(dir);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^p01-01: part가 교시 파일 형식이나 글 규칙에 어긋납니다\(1건\. 첫 오류: questions\[4\]\.choices\[0\]: 5번: 글 규칙에 어긋납니다: /);
    expect(problems[1]).toMatch(/^p01-01: recheck가 교시 파일 형식이나 글 규칙에 어긋납니다\(1건\. /);
  });

  test("쪽 범위가 겹치는 part를 같이 주면 합치지 않는다", () => {
    const dir = makeT();
    write(path.join(dir, "part-p06-06.json"), partOf([6]));
    write(path.join(dir, "recheck-p06-06.json"), partOf([6]));
    const out = path.join(dir, "out.json");
    const result = runScript("content:merge", [
      path.join(dir, "part-p06-06.json"),
      path.join(dir, P56),
      "--out",
      out,
    ]);
    expect(result.status).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(linesOf(result.stdout)).toEqual([
      "p06-06: 쪽 범위가 p05-06의 쪽 범위와 겹칩니다",
      "p06-06: 문항 번호가 p05-06의 part와 겹칩니다(38~40번)",
      "합치지 않았습니다: 어긋난 곳 2건(p06-06). 아무 파일도 쓰지 않았습니다",
    ]);
  });

  test("어긋난 묶음이 있으면 --out이 없어도 종료 코드 1이다", () => {
    const dir = makeT();
    edit(dir, R1, (d) => (question(d, 1).stem += "?"));
    const result = runScript("content:merge", [path.join(dir, P1), path.join(dir, P56)]);
    expect(result.status).toBe(1);
    expect(linesOf(result.stdout).at(-1)).toBe(
      "합치지 않았습니다: 어긋난 곳 2건(p01-01). 아무 파일도 쓰지 않았습니다",
    );
  });
});

describe("기준 5: 덮어쓰기 보호", () => {
  test("앞 묶음을 빼먹고 같은 --out에 합치면 쓰지 않고 빠질 번호를 찍는다. 같은 묶음을 다시 주면 바이트까지 같다", () => {
    const dir = makeT();
    const out = path.join(dir, "out.json");
    const both = [path.join(dir, P1), path.join(dir, P56), "--out", out];
    expect(runScript("content:merge", both).status).toBe(0);
    const written = readFileSync(out);

    const onlyFirst = runScript("content:merge", [path.join(dir, P1), "--out", out]);
    expect(onlyFirst.status).toBe(1);
    expect(onlyFirst.output).not.toMatch(STACK_LINE);
    expect(linesOf(onlyFirst.stdout)).toEqual([
      PASSED[0],
      `덮어쓰지 않았습니다: ${out}: 이미 있는 파일의 문항 가운데 합친 결과에 없는 번호가 있습니다(31~40번, 10개). 앞 묶음의 part를 빼먹지 않았는지 봅니다`,
    ]);
    expect(readFileSync(out).equals(written)).toBe(true);

    const again = runScript("content:merge", both);
    expect(again.status).toBe(0);
    expect(linesOf(again.stdout).at(-1)).toBe(SUMMARY_19);
    expect(readFileSync(out).equals(written)).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(["out.json", ...T_FILES]);
  });

  test("묶음을 더해 가며 같은 --out에 쓰는 것은 된다(1쪽 → 1쪽과 5·6쪽)", () => {
    const dir = makeT();
    const out = path.join(dir, "out.json");
    expect(runScript("content:merge", [path.join(dir, P1), "--out", out]).status).toBe(0);
    expect((readJson(out) as Draft).questions).toHaveLength(9);
    const grown = runScript("content:merge", [path.join(dir, P1), path.join(dir, P56), "--out", out]);
    expect(grown.status).toBe(0);
    expect((readJson(out) as Draft).questions).toHaveLength(19);
  });

  test("이미 있는 파일이 JSON이 아니거나 다른 교시의 것이면 덮어쓰지 않는다", () => {
    const dir = makeT();
    const out = path.join(dir, "out.json");
    const args = [path.join(dir, P1), path.join(dir, P56), "--out", out];

    write(out, "쓰다 만 파일");
    const broken = runScript("content:merge", args);
    expect(broken.status).toBe(1);
    expect(linesOf(broken.stdout).at(-1)).toContain(`덮어쓰지 않았습니다: ${out}: 이미 있는 파일을 읽지 못해`);
    expect(readFileSync(out, "utf8")).toBe("쓰다 만 파일");

    const other = partOf([1]);
    other.session.stage = 2;
    write(out, other);
    const before = readFileSync(out);
    const wrong = runScript("content:merge", args);
    expect(wrong.status).toBe(1);
    expect(linesOf(wrong.stdout).at(-1)).toBe(
      `덮어쓰지 않았습니다: ${out}: 이미 있는 파일의 exam·session이 합친 결과(gongin 2026년 제37회 1차 1교시(형별 없음))와 다릅니다. 다른 교시의 파일입니다`,
    );
    expect(readFileSync(out).equals(before)).toBe(true);
  });
});
