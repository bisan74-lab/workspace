// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import { findRound } from "@/lib/exams";
import { findStructure } from "@/scripts/content-files";
import { readJson, ROOT, SAMPLE_PATH, sampleDraft, STRUCTURE_PATH } from "./helpers";
import { createHash } from "node:crypto";

// 절차 문서(docs/transcription.md)가 저장소의 명령·파일과 어긋나지 않는지 본다(C-4a 수용 기준 13·14의 일부).
// C-4e(수용 기준 8)부터는 부분 파일 방식(쪽 묶음을 content/work/의 부분 파일로 옮기고 content:merge로 합친다)에 맞는지도 본다.
// 문서의 Python 명령은 여기서 돌리지 않는다(원본과 가상환경이 있어야 한다. 검증 담당이 직접 돌린다).

const doc = readFileSync(path.join(ROOT, "docs", "transcription.md"), "utf8");
const codeBlocks = Array.from(doc.matchAll(/```sh\n([\s\S]*?)```/g), (match) => match[1]);
const commands = codeBlocks.flatMap((block) => block.split("\n").filter((line) => line.trim() !== ""));

/** `## 5. 400dpi로 다시 볼 자리`처럼 번호가 붙은 절의 본문(다음 `## ` 앞까지). */
function section(title: string): string {
  const head = new RegExp(`^## \\d+\\. ${title}$`, "m").exec(doc);
  if (head === null) throw new Error(`절이 없다: ${title}`);
  const rest = doc.slice(head.index + head[0].length);
  const next = rest.search(/^## /m);
  return next === -1 ? rest : rest.slice(0, next);
}

/** `### 렌더링`처럼 번호가 없는 소절의 본문(다음 `##`나 `###` 앞까지). */
function subsection(title: string): string {
  const head = `\n### ${title}\n`;
  const start = doc.indexOf(head);
  if (start === -1) throw new Error(`소절이 없다: ${title}`);
  const rest = doc.slice(start + head.length);
  const next = rest.search(/^##/m);
  return next === -1 ? rest : rest.slice(0, next);
}

test("코드 블록의 npm 명령은 package.json에 있고, content:check·structure·diff·merge가 모두 나온다", () => {
  const pkg = readJson(path.join(ROOT, "package.json")) as { scripts: Record<string, string> };
  const used = commands.flatMap((line) => Array.from(line.matchAll(/npm run ([\w:-]+)/g), (m) => m[1]));
  for (const name of used) expect(Object.keys(pkg.scripts), name).toContain(name);
  expect(new Set(used)).toEqual(
    new Set(["content:check", "content:structure", "content:diff", "content:merge"]),
  );
});

test("줄임말 S는 표본이고, 문서가 가리키는 구조 요약과 문서가 있다", () => {
  const assigned = commands.find((line) => line.startsWith("S="));
  expect(assigned).toBe(`S="${path.relative(ROOT, SAMPLE_PATH)}"`);
  expect(doc).toContain(`\`${path.relative(ROOT, STRUCTURE_PATH)}\``);
  expect(existsSync(STRUCTURE_PATH)).toBe(true);
  for (const file of ["docs/content-format.md", "docs/facts.md", "docs/backlog.md"]) {
    expect(doc).toContain(`\`${file}\``);
    expect(existsSync(path.join(ROOT, file))).toBe(true);
  }
});

test("Python 명령은 모두 격리 방식(-I)으로 적혀 있다", () => {
  const python = commands.filter((line) => line.includes("scripts/py/"));
  expect(python.length).toBeGreaterThanOrEqual(5);
  for (const line of python) {
    if (line.includes("pip install")) continue;
    expect(line, line).toMatch(/bin\/python -I scripts\/py\/(render_pages|page_structure|measure_gaps)\.py /);
  }
});

test("순서, 읽는 순서, 400dpi로 다시 볼 자리, 보고할 것, 묶음 기록이 적혀 있다", () => {
  for (const piece of [
    "L1 → L2 → L3 → R1 → R2 → R3",
    '`verification: "none"`',
    '`"independent"`',
    "--pages <묶음의 쪽>",
    "--dpi 400 --clip",
    "한자",
    "수식의 지수와 분수",
    "표 안의 숫자",
    "금액과 자릿수 쉼표가 있는 숫자",
    "부분 파일(`part-*.json`), 표본(`tests/fixtures/content/*.sample.json`), 옮기는 담당의 확대 폴더(`zoom-part-…/`)와 보고를 열지 않는다",
    "원문의 `$` 글자",
    "읽을 때 확신이 낮았던 글자",
    "든 시간과 토큰(메인 세션이 적는다)",
    "요청 사이 1초 이상",
    "2013년 자료는 쓰지 않는다",
    "`scripts/py/`는 공개 저장소에 올라가지 않는다",
    "L-1",
  ]) {
    expect(doc, piece).toContain(piece);
  }
});

describe("부분 파일 방식(C-4e 수용 기준 8)", () => {
  test("1. 순서와 산출물: 묶음은 3쪽, 옮김과 고침은 부분 파일, 합치기는 content:merge, 그림은 담당별 폴더", () => {
    const text = section("순서와 산출물");
    const rows = text.split("\n").filter((line) => /^\| \d+ \|/.test(line));
    const row = (step: string) => {
      const found = rows.filter((line) => line.split("|")[2].trim() === step);
      if (found.length !== 1) throw new Error(`순서 표에 "${step}" 줄이 ${found.length}개다`);
      return found[0];
    };
    expect(text).toContain("쪽 묶음(3쪽)");
    const partPath = "part-p<AA>-<BB>.json";
    expect(text).toContain("`content/work/<종목>/<연도>/<차수>-<교시>/`");
    expect(row("옮김")).toContain(`\`W/${partPath}\``);
    expect(row("옮김")).toContain("옮기는 담당");
    expect(row("고침")).toContain(`\`W/${partPath}\``);
    expect(row("고침")).toContain("재수정 담당");
    expect(row("독립 재옮김")).toContain("`W/recheck-p<AA>-<BB>.json`");
    expect(row("렌더링")).toContain("메인 세션");
    expect(row("렌더링")).toContain("`W/img/");
    // 대조 상태를 손으로 바꾸던 줄은 "합치기"가 됐다.
    expect(rows.map((line) => line.split("|")[2].trim())).not.toContain("대조 상태");
    const merge = row("합치기");
    expect(merge).toContain("메인 세션");
    for (const piece of ["`content:merge`가 불일치 0건을", '`verification`을 `"independent"`로 적어', "`--out`", "`content/exams/", "손으로 바꾸지 않는다"]) {
      expect(merge, piece).toContain(piece);
    }
    for (const piece of [
      "`W/zoom-part-p<AA>-<BB>/`",
      "`W/zoom-recheck-p<AA>-<BB>/`",
      "`W/zoom-fix-p<AA>-<BB>/`",
      "쪽 경계에 걸친 문항은 문항 번호가 찍힌 쪽의 묶음이 맡",
      "부분 파일과 재옮김 파일에는 `note`를 넣지 않는다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("한 번 더 보기는 합치기 앞이다(순서 표의 번호, 6절의 순서)", () => {
    const rows = section("순서와 산출물")
      .split("\n")
      .filter((line) => /^\| \d+ \|/.test(line))
      .map((line) => line.split("|").map((cell) => cell.trim()));
    const numberOf = (step: string) => Number(rows.find((cells) => cells[2] === step)?.[1]);
    expect(numberOf("두 옮김 견주기")).toBeLessThan(numberOf("한 번 더 보기"));
    expect(numberOf("한 번 더 보기")).toBeLessThan(numberOf("합치기"));
    expect(numberOf("고침")).toBeLessThan(numberOf("합치기"));
    expect(numberOf("합치기")).toBeLessThan(numberOf("묶음 기록"));
    const rules = section("독립 대조의 규칙");
    expect(rules).toContain("합치기가 마지막이다");
    expect(rules).toContain("한 번 더 보기를 끝내기 전에는 `불일치 0건`이어도 합치지 않는다");
  });

  test('3. 명령에 "부분 파일 합치기" 소절이 있다: 쓰는 법, 조건, 마지막 줄, 종료 코드, 덮어쓰기 보호', () => {
    expect(section("명령")).toContain("\n### 부분 파일 합치기\n");
    const text = subsection("부분 파일 합치기");
    const block = /```sh\n([\s\S]*?)```/.exec(text)?.[1] ?? "";
    const lines = block.split("\n").filter((line) => line !== "");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(line, line).toMatch(/^npm run content:merge -- content\/work\/gongin\/2026\/1-1\/part-p01-03\.json( |$)/);
    }
    expect(lines.some((line) => !line.includes("--out"))).toBe(true);
    expect(lines.some((line) => / --out content\/exams\/gongin\/2026\/1-1\.json$/.test(line))).toBe(true);
    for (const piece of [
      "`npm run content:merge -- <part 파일…> [--out <파일>]`",
      "`part-p<AA>-<BB>.json`",
      "`recheck-p<AA>-<BB>.json`",
      "(가) part와 recheck가 둘 다 교시 파일 형식과 글 규칙에 맞는다",
      "(나) 두 파일의 모든 문항의 `page`가 `AA` ~ `BB` 안이다",
      "(다) 두 파일 각각 `content:structure --pages <AA>-<BB>`와 같은 판정으로 어긋난 곳이 0이다",
      "(라) `content:diff --pages <AA>-<BB>`와 같은 판정으로 불일치 0건이고 견준 문항이 1개 이상이다",
      "(마) 준 part들의 머리(`exam`, `session`, `source`, `method`, `subjects`)가 모두 같고, 쪽 범위가 겹치지 않고, 문항 번호가 겹치지 않는다",
      "`합친 묶음 k개(<쪽 범위들>쪽), 문항 N개, 빠진 번호 M개, complete: <true|false>`",
      "`p<AA>-<BB>: <까닭>`",
      "덮어쓰기 보호",
      "종료 코드: 0 합침",
      "1 합치지 않음",
      "2 합치지 못함",
      "아무 파일도 쓰지 않고 판정과 마지막 줄만 낸다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    // 예로 적은 마지막 줄이 꼴에 맞는다.
    const example = /예: `(합친 묶음 [^`]+)`/.exec(text)?.[1] ?? "";
    expect(example).toMatch(
      /^합친 묶음 \d+개\(\d+(-\d+)?(, \d+(-\d+)?)*쪽\), 문항 \d+개, 빠진 번호 \d+개, complete: (true|false)$/,
    );
  });

  test("5. 400dpi로 다시 볼 자리: 천간 글자는 빼고, 대상 문항을 찍는 명령이 표본에서 돈다", () => {
    const text = section("400dpi로 다시 볼 자리");
    expect(text).toContain("천간 글자(甲·乙·丙·丁·戊·己·庚·辛·壬·癸)는 대상에서 뺀다");
    expect(text).toContain('`docs/backlog.md` "결정"의 사이클 7 줄');
    const command = commands.find((line) => line.startsWith("node -e '"));
    if (command === undefined) throw new Error("대상 문항을 찍는 명령이 없다");
    expect(text).toContain(command);
    expect(command.endsWith("' <파일>")).toBe(true);
    // 명령을 표본에 그대로 돌린다. 6번의 한자는 찍히고, 천간 글자만 있는 문항은 찍히지 않는다.
    const run = (file: string) => {
      const result = spawnSync("sh", ["-c", command.replace("<파일>", '"$1"'), "sh", file], {
        cwd: ROOT,
        encoding: "utf8",
      });
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      return result.stdout.trimEnd().split("\n");
    };
    expect(run(SAMPLE_PATH)).toEqual([
      "6번(p1): 한자",
      "31번(p5): 쉼표 숫자",
      "32번(p5): 쉼표 숫자",
      "33번(p5): 수식",
      "39번(p6): 쉼표 숫자",
      "40번(p6): 표, 쉼표 숫자",
    ]);
  });

  test("6. 독립 대조의 규칙: 대조 상태는 누구도 손으로 바꾸지 않고 content:merge가 적는다", () => {
    const text = section("독립 대조의 규칙");
    expect(text).toContain("누구도 손으로 바꾸지 않는다. `content:merge`가 적는다");
    expect(text).toContain("부분 파일이 틀린 곳은 고치지 않고 고칠 자리 목록(문항 번호, 자리, 지금 글, 바른 글)으로 낸다");
    expect(text).toContain("재수정 담당이 그 자리만 부분 파일에서 고친다");
    // 교시 파일에 바로 옮기던 방식의 말이 남아 있지 않다.
    for (const old of ["대조하는 담당이 바꾼다", '`"independent"`로 바꾼다', "대조 상태를 바꿀 때"]) {
      expect(doc, old).not.toContain(old);
    }
  });

  test("content/exams를 말하는 줄은 content:merge의 --out을 말하는 줄과 \"직접 적지 않는다\"를 말하는 줄뿐이다(그림 파일은 따로 본다)", () => {
    // 문항의 그림(`.png`)은 `content:merge`가 쓰지 않는다. 메인 세션이 잘라 넣는다(C-2l).
    const lines = doc.split("\n").filter((line) => line.includes("content/exams") && !line.includes(".png"));
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) {
      const aboutOut = line.includes("content:merge") && line.includes("--out");
      expect(aboutOut || line.includes("직접 적지 않는다"), line).toBe(true);
    }
    expect(lines.some((line) => line.includes("직접 적지 않는다"))).toBe(true);
  });
});

test("대표 글자 표를 다시 적지 않는다(글 규칙은 docs/content-format.md를 가리키기만 한다)", () => {
  expect(doc).not.toContain("U+318D");
  expect(doc).not.toMatch(/U\+[0-9A-F]{4}/);
  expect(doc).toContain('`docs/content-format.md` "글 규칙"');
});

describe("PyMuPDF를 부르는 코드는 scripts/py/ 밖에 싣지 않는다(이용 허락 확인 대기, backlog L-1)", () => {
  // 찾는 글을 이 파일에 그대로 적지 않으려고 낱말을 이어 만든다.
  const libraries = [["py", "mupdf"].join(""), ["fi", "tz"].join("")];
  const importing = new RegExp(`\\b(?:import|from)\\b[^\\n]*\\b(?:${libraries.join("|")})\\b`);

  function textFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return textFiles(full);
      return /\.(ts|tsx|mts|md|json)$/.test(entry.name) ? [full] : [];
    });
  }

  test("문서(facts.md 제외), README, lib, app, tests, scripts의 TypeScript에 그런 줄이 없다", () => {
    // docs/facts.md에는 이 규칙이 생기기 전에 실린 스크립트가 있다(L-1이 다룬다). 여기서는 더 늘지 않는지만 본다.
    const files = [
      path.join(ROOT, "README.md"),
      path.join(ROOT, "docs", "transcription.md"),
      path.join(ROOT, "docs", "content-format.md"),
      ...["lib", "app", "tests"].flatMap((dir) => textFiles(path.join(ROOT, dir))),
      ...readdirSync(path.join(ROOT, "scripts"))
        .filter((name) => name.endsWith(".ts"))
        .map((name) => path.join(ROOT, "scripts", name)),
    ];
    expect(files.length).toBeGreaterThan(20);
    const hits = files.filter((file) => importing.test(readFileSync(file, "utf8")));
    expect(hits.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});

describe("정답표 옮기기(C-2c 수용 기준 7·8)", () => {
  const text = subsection("정답표 옮기기");
  const block = /```sh\n([\s\S]*?)```/.exec(text)?.[1] ?? "";
  const lines = block.split("\n").filter((line) => line !== "");
  const facts = readFileSync(path.join(ROOT, "docs", "facts.md"), "utf8");

  test('"10. 최종정답" 절 아래에 소절이 있고, 형식 문서의 "정답 파일"을 가리킨다', () => {
    expect(section("최종정답")).toContain("\n### 정답표 옮기기\n");
    expect(section("최종정답")).toContain('`docs/content-format.md` "정답 파일"');
    expect(text).toContain("`content/work/<종목>/<연도>/answers/`");
  });

  test("그리는 명령 셋: 첫 인자가 PDF이고 둘째 인자가 -이며, 표 하나에 --clip 하나다(1쪽에 둘, 2쪽에 하나)", () => {
    expect(lines[0]).toBe('A26="content/raw/gongin/2026/2026년 제37회 공인중개사 최종정답.pdf"');
    const render = lines.filter((line) => line.includes("render_pages.py"));
    const parsed = render.map((line) => {
      const match =
        /^\.venv\/bin\/python -I scripts\/py\/render_pages\.py "\$A26" - (\d) content\/work\/gongin\/2026\/answers\/img --dpi 300 --clip ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(
          line,
        );
      if (match === null) throw new Error(`꼴이 다른 명령: ${line}`);
      return { page: Number(match[1]), clip: match.slice(2).map(Number) };
    });
    expect(parsed.map(({ page }) => page)).toEqual([1, 1, 2]);
    for (const { clip } of parsed) {
      const [x0, y0, x1, y1] = clip;
      expect(0 <= x0 && x0 < x1 && x1 <= 1 && 0 <= y0 && y0 < y1 && y1 <= 1).toBe(true);
    }
    // 1쪽의 두 구역은 세로로 겹치지 않는다(한 장에 표 하나).
    expect(parsed[0].clip[3]).toBeLessThanOrEqual(parsed[1].clip[1]);
    // 명령이 만드는 그림 이름과 --clip 값이 표에 그대로 적혀 있다.
    for (const { page, clip } of parsed) {
      const name = `p0${page}-clip-${clip.join("-")}-300dpi.png`;
      expect(text, name).toContain(`| \`${name}\` | ${page} | \`${clip.join(" ")}\` |`);
    }
    expect(text).toContain("첫 인자가 PDF 파일이면(이름이 `.pdf`로 끝난다) 둘째 인자에 zip 안의 이름 대신 `-`를 적는다");
  });

  test("순서: 그리기 → 옮김 → content:check → 독립 재옮김 → content:diff → 판정·고침 → content:merge", () => {
    const order = [
      "**그리기**",
      "**옮김**",
      "**형식 검사**",
      "**독립 재옮김**",
      "**견주기**",
      "**판정과 고침.**",
      "**합치기**",
      "**폴더 검사**",
    ].map((piece) => text.indexOf(piece));
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const work = "content/work/gongin/2026/answers";
    expect(lines.slice(4)).toEqual([
      `npm run content:check -- ${work}/answers-part.json`,
      `npm run content:diff -- ${work}/answers-part.json ${work}/answers-recheck.json`,
      `npm run content:merge -- ${work}/answers-part.json`,
      `npm run content:merge -- ${work}/answers-part.json --out content/exams/gongin/2026/answers.json`,
      "npm run content:check",
    ]);
    for (const piece of [
      "`WA/answers-part.json`",
      "`WA/answers-recheck.json`",
      '`verification: "none"`',
      '`verification: "independent"`로, `note` 없이 쓴다',
      "`1차 1교시 22번 정답: A [2, 4] / B [2]`",
      "`불일치 N건, 정답 M개`",
      "`WA/answers-part.json`과 옮기는 담당의 확대 폴더·보고를 열지 않고",
      '`docs/content-format.md` "폴더 교차 검사"',
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test('표 읽는 법이 docs/facts.md "최종정답 자료 (V-2)"와 같다', () => {
    const start = facts.indexOf("\n## 최종정답 자료 (V-2)\n");
    expect(start).toBeGreaterThan(-1);
    const source = facts.slice(start, facts.indexOf("\n## ", start + 1));
    // 사실 문서가 말하는 것.
    for (const piece of [
      "과목마다 8행 × 10칸",
      "쌍이 5개씩 있다",
      "정답은 아라비아 숫자 1~5다(동그라미 숫자가 아님)",
      "정답 칸에 숫자를 쉼표로 이어 적는다",
      "| `2,4` | 복수 정답 |",
      "| `1,2,3,4,5` | 전항 정답 |",
      "2026년 정답표에는 형별 표시가 없고",
      "2026년 정답 200개는 모두 숫자 하나다",
    ]) {
      expect(source, piece).toContain(piece);
    }
    // 절차 문서가 같은 것을 말한다.
    for (const piece of [
      '`docs/facts.md` "최종정답 자료 (V-2)"',
      "8행 × 10칸",
      "한 줄에 번호·정답 쌍이 5개다",
      "회색 칸이 문항 번호, 그 오른쪽의 흰 칸이 정답이다",
      "정답은 아라비아 숫자 1~5다(동그라미 숫자가 아니다)",
      "`2,4`는 `[2, 4]`, `1,2,3,4,5`는 `[1, 2, 3, 4, 5]`로 적는다",
      "2026년 정답표에는 형별 표시가 없다",
      "2026년은 200칸 모두 숫자 하나로 확인돼 있다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test('머리 값: source는 docs/facts.md "받은 원본 파일"의 2026년 최종정답 줄과 같다', () => {
    const row = facts.split("\n").find((line) => line.startsWith("| `2026/2026년 제37회 공인중개사 최종정답.pdf` |"));
    if (row === undefined) throw new Error("받은 원본 파일 표에 2026년 최종정답 줄이 없다");
    const sha256 = /`([0-9a-f]{64})`/.exec(row)?.[1];
    const artlSeq = /최종정답 · (\d+)/.exec(row)?.[1];
    expect(text).toContain(
      `{ "artlSeq": ${artlSeq}, "download": "2026년 제37회 공인중개사 최종정답.pdf", "sha256": "${sha256}", "pageCount": 2 }`,
    );
    expect(facts).toContain("2026년 최종정답은 **첨부 PDF 1개(2쪽)**");
    // exam은 표본(2026년 1차 1교시)의 exam과 같다.
    const exam = (readJson(SAMPLE_PATH) as { exam: Record<string, unknown> }).exam;
    const written = /`exam`은 그 회차의 교시 파일과 같다: `(\{[^`]+\})`/.exec(text)?.[1] ?? "";
    expect(JSON.parse(written)).toEqual(exam);
  });
});

test("README의 명령·구조 줄이 새 파일 종류(정답 파일, 종목 정의)를 말한다(C-2c 수용 기준 8)", () => {
  const readme = readFileSync(path.join(ROOT, "README.md"), "utf8");
  const row = (name: string) => {
    const found = readme.split("\n").find((line) => line.startsWith(`| \`npm run ${name}\` |`));
    if (found === undefined) throw new Error(`README에 ${name} 줄이 없다`);
    return found;
  };
  for (const piece of ['`"session"`', '`"answers"`', '`"exam"`', "폴더 교차 검사", "`-- --dir <폴더>`", "`알림: …`"]) {
    expect(row("content:check"), piece).toContain(piece);
  }
  expect(row("content:diff")).toContain("`불일치 N건, 정답 M개`");
  expect(row("content:merge")).toContain("answers-part.json");
  expect(row("content:merge")).toContain("`answers-recheck.json`");
  const structure = readme.slice(readme.indexOf("\n## 구조\n"));
  for (const piece of [
    "`content/exams/<종목>/<연도>/answers.json`",
    "`content/exams/<종목>/exam.json`",
    "`answers.sample.json`",
    "`validateAnswersFile`",
    "`validateExamDefinition`",
    "폴더 교차 검사(`folder.ts`)",
    "`answers/answers-part.json`",
  ]) {
    expect(structure, piece).toContain(piece);
  }
});

describe("첫 물결 뒤에 더한 잣대(C-2d 수용 기준 6)", () => {
  test('3. 명령의 "확대": 구역을 셈하는 식, 위아래 여백 0.05, where.txt', () => {
    const text = subsection("확대(400dpi)");
    for (const piece of [
      "쪽에서의 세로 자리 = 조각의 y0 + (그림 안의 세로 픽셀 ÷ 그림 높이) × (y1 − y0)",
      "`0.05`씩 넉넉히 잡는다",
      "`where.txt`",
      "메인 세션이 회차마다 한 번",
      "`page_structure.py --where`의 출력을 `content/work/<종목>/<연도>/where.txt`로 받아 둔다",
      "커밋하지 않는다",
      "담당은 읽기만 하고 `page_structure.py`를 돌리지 않는다",
      "`--dpi 800`",
    ]) {
      expect(text, piece).toContain(piece);
    }
    // 식의 예가 "조각이 덮는 자리"에 적힌 조각 2의 값과 맞고 셈이 맞다.
    expect(subsection("렌더링")).toContain("조각 2는 y 0.293 ~ 0.707");
    const example = /조각 2\(y ([\d.]+) ~ ([\d.]+), 그림 높이 (\d+)px\)의 위에서 (\d+)px에 있는 줄은 [^=]+ = ([\d.]+)다/.exec(text);
    if (example === null) throw new Error("식의 예가 없다");
    const [y0, y1, height, pixel, result] = example.slice(1).map(Number);
    expect([y0, y1, height]).toEqual([0.293, 0.707, 1186]);
    expect(y0 + (pixel / height) * (y1 - y0)).toBeCloseTo(result, 3);
    // 예로 든 --clip이 그 자리에서 위아래로 0.05씩이다.
    const clip = /예라면 `--clip ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)`다/.exec(text);
    if (clip === null) throw new Error("--clip의 예가 없다");
    expect(Number(clip[2])).toBeCloseTo(result - 0.05, 3);
    expect(Number(clip[4])).toBeCloseTo(result + 0.05, 3);
  });

  test('"1. 순서와 산출물": 렌더링 단계에 where.txt가 있고, 판정의 갈래가 넷이다', () => {
    const rows = section("순서와 산출물")
      .split("\n")
      .filter((line) => /^\| \d+ \|/.test(line));
    const row = (step: string) => {
      const found = rows.filter((line) => line.split("|")[2].trim() === step);
      if (found.length !== 1) throw new Error(`순서 표에 "${step}" 줄이 ${found.length}개다`);
      return found[0];
    };
    expect(row("렌더링")).toContain("`where.txt`");
    expect(row("판정")).toContain("부분 파일이 맞음 / 재옮김 파일이 맞음 / 둘 다 틀림 / `가릴 수 없음`");
    expect(row("판정")).toContain("`가릴 수 없음`은 재옮김 파일을 부분 파일의 값에 맞춘다");
  });

  test("5. 400dpi로 다시 볼 자리: 대상 문항을 찍는 명령은 바이트까지 그대로이고, 스스로 골라 확대할 숫자가 적혀 있다", () => {
    const text = section("400dpi로 다시 볼 자리");
    const command = commands.find((line) => line.startsWith("node -e '"));
    if (command === undefined) throw new Error("대상 문항을 찍는 명령이 없다");
    // C-2d 전(커밋 4622764)의 그 줄을 sha256으로 굳힌다. 명령과 그 대상은 넓히지 않는다.
    expect(createHash("sha256").update(command).digest("hex")).toBe(
      "5b371ad705bf150de0b7fc2a53ab776007ec79cffeef3ae93d5604f38baca38e",
    );
    for (const piece of [
      "**명령이 찍지 않는 숫자는 스스로 골라 확대한다.**",
      "조문 번호, 기간, 날짜, 분수, 금액, 소수는 명령이 찍지 않는다",
      "200dpi에서 획이 뭉개져 다른 숫자로도 읽히는 자리",
      "0이 이어져 자릿수를 세어야 하는 숫자(`0.0004`, `1/6000`)",
      "종류를 `스스로 고름`으로 적는다",
      "없으면 없다고 적는다",
      "모든 문항을 덮을 필요는 없다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    // 좁은 틈 문단: 옮길 때의 말로 남기고, 불일치의 판정은 6절로 잇는다.
    const gap = text.split("\n").find((line) => line.startsWith("좁은 틈을 띌지 붙일지는 확대해서 재지 않는다."));
    if (gap === undefined) throw new Error('"좁은 틈은 확대해서 재지 않는다" 문단이 없다');
    for (const piece of [
      "수식 뒤의 한글과 날짜의 마침표 뒤는 글 규칙 3의 1·11의 예와 견주어 정하고",
      "그 자리만 확대한다",
      "이것은 옮길 때의 말이다",
      '두 옮김의 불일치를 판정할 때는 "6. 독립 대조의 규칙"의 "틈으로 띄어쓰기를 판정하는 법"을 따른다',
    ]) {
      expect(gap, piece).toContain(piece);
    }
  });

  test("6. 독립 대조의 규칙: 판정의 갈래가 넷이고, 가릴 수 없음의 조건과 처리가 있다", () => {
    const text = section("독립 대조의 규칙");
    for (const piece of [
      "**판정의 갈래는 넷이다**: 부분 파일이 맞음 / 재옮김 파일이 맞음 / 둘 다 틀림 / `가릴 수 없음`",
      "**넷째 갈래 `가릴 수 없음`.**",
      "① `띄어쓰기` 종류의 불일치다",
      "② 그 자리를 400dpi로 봤는데도 그림으로 가릴 수 없다",
      "③ 글 규칙(1·2·3)에도 맞는 줄이 없다",
      "`글자`·`구조` 불일치에는 쓰지 못한다",
      "대조하는 담당이 재옮김 파일을 부분 파일의 값에 맞춘다(부분 파일은 고치지 않는다)",
      "보고에 번호·자리·두 값을 적는다",
      "`가릴 수 없음 d곳`",
      "한 묶음에 3곳 이상이면 새 묶음을 열기 전에 기획을 부른다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("6. 독립 대조의 규칙: 틈으로 띄어쓰기를 판정하는 법", () => {
    const text = section("독립 대조의 규칙");
    for (const piece of [
      "**틈으로 띄어쓰기를 판정하는 법.**",
      "눈어림한 픽셀 숫자로 판정하지 않는다",
      "그 줄 하나만 든 800dpi 조각을 그린다(`--dpi 800 --clip`, 세로 0.02쯤)",
      "같은 줄의 낱말 사이, 낱말 안 글자 사이와 나란히 놓고 셋 가운데 하나로 적는다",
      "`붙음` / `좁은 틈`(낱말 사이의 절반쯤) / `낱말 사이만큼`",
      "그 줄의 낱말 사이 너비만큼만 좁게 잘라 그 조각이 온통 흰지 본다",
      "닫는 괄호·낫표 뒤는 같은 쪽·같은 글꼴에서 그 부호에 조사가 붙은 자리와도 견준다",
      "좁은 틈을 한쪽은 띄고 한쪽은 붙여 생긴 불일치는 `가릴 수 없음`이 아니라 띈 쪽이 틀린 것이다",
      "셋으로 보는 자리에서 `가릴 수 없음`은 재지 못했을 때만이다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("7·8: 띄어 쓴 글이 든 수식은 보고하고, 묶음 기록에 가릴 수 없음·줄 끝·스스로 고른 자리가 있다", () => {
    expect(section("옮기지 말고 보고할 것")).toContain("**수식 안에 띄어 쓴 글이 있어야 하는 식.**");
    const record = section("묶음 기록");
    for (const piece of [
      "(부분 파일 / 재옮김 파일 / 둘 다 틀림 / `가릴 수 없음`)",
      "줄 끝에서 줄 안 용례 없이 적은 자리",
      "스스로 골라 확대한 자리는 종류를 `스스로 고름`으로 적는다",
    ]) {
      expect(record, piece).toContain(piece);
    }
  });

  test("기준이 든 낱말이 문서에 있다", () => {
    for (const piece of ["`where.txt`", "`가릴 수 없음`", "`스스로 고름`", "`0.05`", "`--dpi 800`", "`낱말 사이만큼`"]) {
      expect(doc, piece).toContain(piece);
    }
  });
});

/** 정답 파일의 `form`을 정하는 규칙. 두 문서와 `lib/content/types.ts`가 같은 말을 해야 한다(C-4f-1 수용 기준 8). */
const FORM_RULE = [
  "정답표가 맞는 문제지의 형이다",
  "정답표에 형별이 적혀 있으면 그것을 적는다",
  "문제지에도 정답표에도 없으면 null이다",
  "문제지에만 있으면 표본 문항을 풀어 순서가 같음을 확인한 회차에서만 문제지의 형을 적고, 확인하지 못했으면 옮기지 말고 보고한다",
  '2025년은 "A"다',
];

describe("2025년 제36회 준비물(C-4f-1 수용 기준 7·8)", () => {
  test("렌더링과 순서: 2025년의 조각 크기와 구조 요약의 자리", () => {
    const rendering = subsection("렌더링");
    expect(rendering).toContain("1029 × 1070");
    expect(rendering).toContain("1029 × 1186");
    const order = section("순서와 산출물");
    expect(order).toContain("`content/structure/gongin/2025.json`");
    expect(existsSync(path.join(ROOT, "content", "structure", "gongin", "2025.json"))).toBe(true);
  });

  test("구조 요약: 2025년으로도 확인함, 겹줄의 merged, 줄 넘김 밑줄의 규칙과 한계", () => {
    const text = subsection("구조 요약");
    for (const piece of [
      "2026년 30쪽과 2025년 30쪽에서 눈으로 센 값과 한 쪽도 어긋나지 않았다",
      "**`merged`가 `true`여도 병합 칸이 없을 수 있다.**",
      "겹줄이 칸마다 끊겨",
      "**줄 넘김 밑줄은 하나로 센다.**",
      "같은 글상자 안에서 윗줄 밑줄이 그 글상자의 오른쪽 변 가까이에서 끝나고 바로 아랫줄 밑줄이 왼쪽 변 가까이에서 시작할 때만 잇는다",
      "쪽이 아니라 그 글상자의 변에서 잰다",
      "글상자와 표 밖의 밑줄도 같은 단 안에서 잇는다",
      "표 안의 밑줄과 단을 넘는 밑줄은 잇지 않는다",
      "밑줄 수가 어긋나는 것으로 드러난다",
      "옮긴 글을 고치지 말고 보고한다",
      "`밑줄(윗줄에서 이어짐)`",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("보고할 것: 글상자 + 밖의 표는 적고, 보기의 열 머리글은 choiceHeaders에 적고(C-2e), 나머지 형식 밖 구조는 보고한다", () => {
    const text = section("옮기지 말고 보고할 것");
    expect(text).not.toContain("글상자·표가 2개 이상");
    for (const piece of [
      "글상자와 글상자 밖의 표가 위아래로 이어지면 원문 순서대로 `blocks`에 적는다. 나란히 놓여 순서를 가릴 수 없으면 보고한다",
      "그림·도형·그래프",
      "묶음 문항",
      "보기 안의 표·글상자",
      "보기 위에 열 머리글 줄이 있으면 `choiceHeaders`에 적는다",
      "머리글 없이 열만 나뉘어 경계가 사라지면 보고한다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    expect(doc).not.toContain("C-2e가 형식을 넓힐 때까지");
  });

  test("원문의 $ 글자는 보고하지 않고 `\\$`로 적는다(S-7a-4 수용 기준 8)", () => {
    const line = section("옮기지 말고 보고할 것").split("\n").find((text) => text.startsWith("- **원문의 `$` 글자.**")) ?? "";
    expect(line).toContain("보고할 것이 아니다. `\\$`로 적는다");
    expect(line).toContain("수식이나 태그 안에 `$` 글자가 든 것만 파일에 넣지 않고 보고한다");
    expect(doc).not.toContain("적는 방법이 없다");
    const draft = sampleDraft();
    draft.questions[0].stem = /`([^`]+)`\(지어낸 예\)/.exec(line)?.[1];
    expect(draft.questions[0].stem).toContain("\\$");
    expect(validateSessionFile(draft).ok).toBe(true);
    expect(JSON.parse(/`("[^`]+")`/.exec(line)?.[1] ?? "")).toBe("\\$70");
  });

  test("표 아래의 각주는 footnote로 적고 보고하지 않는다. 모서리 칸의 구분 + 괄호 글은 구분이다(C-2g)", () => {
    const report = section("옮기지 말고 보고할 것");
    expect(report).toContain(
      "글상자 밖의 표나 글상자 바로 뒤에 테두리 없이 이어지는 글은 각주가 아니어도 보고할 것이 아니다. `footnote` 블록으로 적는다",
    );
    expect(report).not.toContain("각주가 아닌 글이 이어지는 것");
    expect(doc).not.toContain("글상자·표와 보기 사이에 글이 더 이어지는 것");
    const rules = subsection("글상자 밖의 표 앞뒤의 글");
    for (const piece of [
      "번호나 머리 기호마다 블록 하나씩, 위에서부터 적는다",
      "`값<sup>1)</sup>`",
      "글상자 안의 표 아래에 있는 각주는 글상자의 글 항목으로 적는다",
    ]) {
      expect(rules, piece).toContain(piece);
    }
    expect(subsection("`headerRows`, `headerCols`(표의 머리줄·머리칸)")).toContain(
      "`구분` 뒤에 괄호 글이 붙은 칸도 `구분`으로 본다",
    );
    expect(subsection("두 옮김 견주기")).toContain("각주의 `text`, 그림의 `file`·`sha256`·`alt`)를 견준다");
  });

  test("정답표: 2025년의 구역 셋이 그림 이름과 함께 표에 있다", () => {
    const text = subsection("정답표 옮기기");
    for (const [page, clip, size] of [
      [1, "0.12 0.15 0.86 0.5", "1836 × 1228"],
      [1, "0.12 0.515 0.86 0.87", "1836 × 1246"],
      [2, "0.12 0.1 0.86 0.41", "1836 × 1088"],
    ]) {
      const name = `p0${page}-clip-${String(clip).replaceAll(" ", "-")}-300dpi.png`;
      const row = text.split("\n").find((line) => line.includes(`| \`${name}\` | ${page} | \`${clip}\` |`));
      expect(row, name).toContain(`| ${size} |`);
    }
  });

  test("형별: 두 문서와 types.ts의 주석이 같은 말을 한다", () => {
    const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");
    const plain = (text: string) => text.replace(/^\s*\* ?/gm, "").replaceAll("`", "").replace(/\s+/g, " ");
    const types = read("lib", "content", "types.ts");
    const sources = {
      transcription: subsection("정답표 옮기기"),
      format: read("docs", "content-format.md"),
      types: types.slice(types.indexOf("export interface AnswersSession")),
    };
    for (const [name, text] of Object.entries(sources)) {
      for (const piece of FORM_RULE) expect(plain(text), `${name}: ${piece}`).toContain(piece);
    }
  });
});

describe("2024~2022년 준비물(C-4g 수용 기준 8)", () => {
  test("구조 요약: 주의와 종료 코드 3의 뜻, 끊긴 테두리, 옛 한계가 남지 않음", () => {
    const text = subsection("구조 요약");
    for (const piece of [
      "**`주의:`와 종료 코드 3: 그 요약을 쓰지 말고 기획을 부른다.**",
      "`주의: <PDF 이름> <쪽>쪽 <까닭>`",
      "그 파일은 커밋하지 않고",
      "굵기 0.2pt 이상인 선분",
      "2024·2023·2022년의 30쪽씩도 같다",
      "테두리가 제목으로 끊긴 글상자(1행 × 1열로 나오는 묶음)는 표가 아니라 글상자 하나로 센다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    expect(doc).not.toContain("글상자 밖의 밑줄은 잇지 않는다");
    expect(doc).not.toContain("굵기 0.3pt");
  });

  test("렌더링: A4 크기 회차의 기본 조각은 245dpi, 확대는 400dpi 그대로", () => {
    const line = subsection("렌더링")
      .split("\n")
      .find((candidate) => candidate.includes("`--dpi 245`"));
    if (line === undefined) throw new Error("--dpi 245 줄이 없다");
    for (const piece of ["쪽이 A4 크기(약 595 × 841pt)인 회차", "확대는 400dpi 그대로다", "틈의 px는 다른 회차의 값과 견주지 않는다"]) {
      expect(line, piece).toContain(piece);
    }
  });

  test("제목 줄의 level과 글상자 둘: 4절과 7절이 같은 말을 한다", () => {
    const rules = section("옮길 때의 잣대");
    for (const piece of [
      "머리 기호 없이 바뀐 줄도 새 항목이 아니라 앞 항목의 글이다(글 규칙 3의 21)",
      "**제목 줄은 따로 본다.**",
      "가운데에 놓이거나 테두리에 걸친 제목 줄",
      "`level` 0인 글 항목으로, 보이는 순서대로 적는다",
      '다른 항목의 `level`은 제목 줄을 빼고 "가장 왼쪽"을 정한다',
      "첫 항목이 제목 줄이 아닐 때의 말이다",
    ]) {
      expect(rules, piece).toContain(piece);
    }
    const report = section("옮기지 말고 보고할 것");
    expect(report).toContain("첫 항목이 제목 줄이면 보고할 것이 아니다");
    expect(report).toContain("글상자만 둘이면 `blocks`에 `box` 둘을 위에서부터 적는다");
    expect(section("묶음 기록")).toContain("옮기지 않은 부호: 번호·자리·부호(글 규칙 3의 22");
  });
});

describe("틈 재는 명령(C-4f-2 수용 기준 4)", () => {
  test('3. 명령의 "틈 재기": 그리는 명령이 만드는 그림을 재는 명령이 그대로 읽는다', () => {
    const text = subsection("틈 재기");
    expect(section("명령")).toContain("\n### 틈 재기\n");
    const [render, measure, ...rest] = (/```sh\n([\s\S]*?)```/.exec(text)?.[1] ?? "").trimEnd().split("\n");
    expect(rest).toEqual([]);
    const drawn = /render_pages\.py "\$Z26" "[^"]+" (\d) (\S+) --dpi 800 --clip ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(render);
    if (drawn === null) throw new Error(`꼴이 다른 명령: ${render}`);
    const [page, folder, ...clip] = drawn.slice(1);
    expect(measure).toBe(
      `.venv/bin/python -I scripts/py/measure_gaps.py ${folder}/p0${page}-clip-${clip.join("-")}-800dpi.png`,
    );
    for (const piece of [
      "`measure_gaps.py <조각 PNG> [--y Y0 Y1]`",
      "파일을 만들지 않는다",
      "소괄호는 400dpi로 환산한 폭이다",
      "**먹 구간은 글자가 아니다.**",
      "`멈춤: …`을 찍고 종료 코드 1이다",
      "`높음`이 붙은 줄은 보통 글줄보다 뚜렷이 높은 것이다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("6. 독립 대조의 규칙: 쓰는 때와 쓰지 않는 때, 적는 법", () => {
    const text = section("독립 대조의 규칙");
    for (const piece of [
      "쓰는 때: 첫 견주기에서 나온 `띄어쓰기` 불일치 가운데 틈의 폭으로 갈린 자리를 판정할 때, 그런 자리를 고치기 전에 확인할 때",
      '옮길 때는 한글과 한글 사이를 눈으로 가릴 수 없는 자리에만 쓴다("5. 400dpi로 다시 볼 자리"의 끝)',
      "쓰지 않는 때: 옮길 때의 그 밖의 자리, 두 옮김이 같은 자리, 줄 끝, 수식 안",
      "같은 줄의 낱말 사이, 글자 사이를 잰 값과 견주어 위의 셋 가운데 하나로 적는다",
      "px로 금을 긋지 않는다",
      "셋 가운데 어느 것인지 가리기 어려우면 같은 줄 평균의 4분의 3으로 정한다: 그보다 좁으면 `좁은 틈`, 그 이상이면 `낱말 사이만큼`이다",
      "보고에 적는 px는 이 명령이 찍은 값뿐이다",
      "눈어림한 px는 적지 않는다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    expect(section("400dpi로 다시 볼 자리")).toContain("그때만 쓰고 옮길 때는 쓰지 않는다");
  });
});

describe("다음 회차를 열기 전에 메운 절차(C-2f 수용 기준 1·2·5)", () => {
  test("머리 값은 heads.json에서 베끼고, 견주기 전에 열지 않는 것과 문서의 예의 규칙이 있다", () => {
    const order = section("순서와 산출물");
    for (const piece of [
      "메인 세션이 회차마다 한 번 `content/work/<종목>/<연도>/heads.json`에 적어 두고",
      "두 담당에게 주는 파일 경로에 이 파일을 넣는다",
      "`docs/facts.md`와 `docs/backlog.md`를 아예 열지 않고, `content:diff`로 견주기 전에 `content/pilot/`을 열지 않는다",
      "무료 회차(2026년)의 것이거나 `지어낸 예`라고 적은 것뿐이다",
      "아직 옮기지 않은 회차의 글·답·구조는 싣지 않는다",
    ]) {
      expect(order, piece).toContain(piece);
    }
    expect(section("독립 대조의 규칙")).toContain("머리는 `heads.json`에서 베끼고");
    expect(section("최종정답")).toContain('`heads.json`의 `"answers"`에서 베낀다');
  });

  test("줄 끝의 판정과 묶음 기록이 글 규칙 3의 3의 대표값과 같은 말을 한다", () => {
    const rules = section("독립 대조의 규칙");
    for (const piece of [
      "**줄이 바뀐 자리는 글 규칙이 먼저 정한다.**",
      "**3의 3의 ④(대표값)까지 간 자리에서는 `가릴 수 없음`이 나오지 않는다.**",
      "6(그 밖에는 띈다)으로 갈렸으면 띈 쪽이 맞다",
      "3의 4나 17이 `읽은 대로` 적으라고 한 자리에서 갈린 곳만 ③을 채운 것으로 보고 `가릴 수 없음`으로 한다",
    ]) {
      expect(rules, piece).toContain(piece);
    }
    expect(doc).not.toContain("한 낱말인지");
    expect(doc).toContain("**옮기는 담당과 대조하는 담당은 `docs/facts.md`와 `docs/backlog.md`를 열지 않는다.**");
    expect(section("묶음 기록")).toContain("대표값으로 적은 곳(글 규칙 3의 3의 ④)");
  });

  test("한 줄 안의 한글과 한글 사이는 글 규칙 3의 25로 판정하고, 옮길 때 재는 예외가 세 자리에서 같다(C-2h)", () => {
    const rules = section("독립 대조의 규칙");
    for (const piece of [
      "`낱말 사이만큼` 셋은 틈의 한쪽이 숫자·단위 기호·위첨자·수식·물결표·영문자·한자·문장 부호인 자리와 금액의 `원` 앞에만 쓴다",
      "**그 밖의 한글과 한글 사이는 글 규칙 3의 25로 판정한다**",
      "같은 줄의 낱말 안 글자 사이 가운데 가장 넓은 것보다 넓으면 띈 쪽이, 같거나 좁으면 붙인 쪽이 맞다",
      "다른 낱말 사이의 너비나 그 절반과는 견주지 않는다",
      "그런 자리의 좁은 틈을 한쪽은 띄고",
    ]) {
      expect(rules, piece).toContain(piece);
    }
    expect(subsection("틈 재기")).toContain("한 줄 안의 한글과 한글 사이를 눈으로 가릴 수 없는 자리만 예외다");
    expect(section("400dpi로 다시 볼 자리")).toContain("눈으로 가릴 수 없는 자리만 800dpi로 재어 글 규칙 3의 25로 정한다");
  });

  test("content:diff가 견주는 것에 choiceHeaders가 있고, 원본은 메인 세션이 content:fetch로 받는다", () => {
    expect(subsection("두 옮김 견주기")).toContain("`choiceHeaders[i]`");
    expect(readFileSync(path.join(ROOT, "scripts", "content-diff.ts"), "utf8")).toContain("choiceHeaders[i]");
    expect(section("원본을 다루는 규칙")).toContain("원본을 새로 받는 일은 `npm run content:fetch`로 메인 세션만 한다");
  });

  // git 저장소가 아닌 곳(풀어 놓은 묶음)에서는 속성을 물을 수 없다.
  const inGit = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ROOT }).status === 0;
  const attribute = (file: string) => {
    const result = spawnSync("git", ["check-attr", "export-ignore", file], { cwd: ROOT, encoding: "utf8" });
    expect(result.status).toBe(0);
    return result.stdout.trim().split(": ").at(-1);
  };
  const EXAMS = ["gongin", "jutaek"];

  test.skipIf(!inGit).each(EXAMS)("%s: 무료 회차가 아닌 회차는 파일이 아직 없어도 공개 묶음에서 빠진다(.gitattributes)", (exam) => {
    const files = ["1-1.json", "1-1-1.png", "1-1-29.png", "answers.json"];
    // 폴더 자체도 본다. git archive는 폴더에 걸린 속성으로 폴더를 통째로 뺀다(파일의 속성만 보면 폴더 줄이 빠져도 모른다).
    expect(attribute(`content/exams/${exam}/2026`)).toBe("unspecified");
    for (let year = 2014; year <= 2025; year += 1) {
      expect(attribute(`content/exams/${exam}/${year}`), String(year)).toBe("set");
      for (const file of files) {
        expect(attribute(`content/exams/${exam}/${year}/${file}`), `${year}/${file}`).toBe("set");
      }
    }
    for (const file of [...files.map((name) => `2026/${name}`), "exam.json"]) {
      expect(attribute(`content/exams/${exam}/${file}`), file).toBe("unspecified");
    }
  });

  test.skipIf(!inGit)("저장소에 있는 회차 폴더 가운데 읽기 계층이 무료라고 한 회차만 공개 묶음에 나간다(L-2)", () => {
    const real = path.join(ROOT, "content", "exams");
    const folders = readdirSync(real).flatMap((exam) =>
      readdirSync(path.join(real, exam))
        .filter((name) => /^\d/.test(name))
        .map((year) => ({ exam, year })),
    );
    expect(new Set(folders.map(({ exam }) => exam))).toEqual(new Set(EXAMS));
    for (const { exam, year } of folders) {
      const expected = findRound(exam, year)?.free === true ? "unspecified" : "set";
      const folder = `content/exams/${exam}/${year}`;
      expect(attribute(folder), folder).toBe(expected);
      for (const name of readdirSync(path.join(ROOT, folder))) {
        expect(attribute(`${folder}/${name}`), `${folder}/${name}`).toBe(expected);
      }
    }
  });
});

describe("문항 안의 그림(C-2l)", () => {
  test("자르기 명령은 그린 파일을 교시 파일 옆의 `<차수>-<교시>-<번호>.png`로 옮긴다", () => {
    const text = subsection("그림 자르기");
    const [render, copy, hash] = commands.slice(commands.findIndex((line) => line.startsWith("F14=")) + 1);
    const clip = /" (\d+) "\$F14" --dpi (\d+) --clip ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(render);
    if (clip === null) throw new Error(render);
    const [, page, dpi, ...ratios] = clip;
    const drawn = `p${page.padStart(2, "0")}-clip-${ratios.join("-")}-${dpi}dpi.png`;
    expect(copy).toBe(`cp "$F14/${drawn}" content/exams/gongin/2014/1-1-29.png`);
    expect(hash).toBe("sha256sum content/exams/gongin/2014/1-1-29.png");
    expect(text).toContain("같은 명령은 언제나 같은 바이트를 낸다");
  });

  test("alt를 적는 법이 있고, 받지 않은 그림은 여전히 보고한다", () => {
    const rules = subsection("그림의 `alt`");
    for (const piece of ["그림에 찍힌 글과 수를 빠짐없이 적는다", "`이름(딸린 글, 딸린 글).`", "`제곱미터`"]) {
      expect(rules, piece).toContain(piece);
    }
    expect(section("옮기지 말고 보고할 것")).toContain("받지 않은 그림이 보이면 보고한다. 스스로 자르지 않는다");
  });
});

describe("보기의 그림과 표 없음(S-7a-3)", () => {
  test("자르고 이름 짓는 법: 다섯 장이고, 이름의 끝이 보기의 번호다", () => {
    const text = subsection("그림 자르기");
    expect(text).toContain("보기마다 하나씩 다섯 장으로 자른다");
    expect(text).toContain("`<차수>-<교시>-<번호>-<보기>.png`");
    expect(text).toContain("`1-1-3-1.png`부터 `1-1-3-5.png`까지다(지어낸 예)");
  });

  test("alt의 네 꼴과 보기의 꼴이 있고, 예는 모두 형식 검사를 통과한다", () => {
    const rules = subsection("그림의 `alt`");
    const rows = Array.from(rules.matchAll(/^ {2}\| ([가-라])\. .*\| `([^`]+)` \|$/gm), ([, kind, alt]) => ({ kind, alt }));
    expect(rows.map(({ kind }) => kind)).toEqual(["가", "나", "다", "라"]);
    expect(rules).toContain("메인 세션이 알려 준 것으로 적는다. 알려 주지 않았으면 적지 말고 보고한다");
    const shapes = ["원 안에 글자 Z.", "물결 모양의 선 하나.", "긴 선과 점 하나가 되풀이되는 가로선.", "사각형 안에 빗금 하나."];
    for (const alt of shapes) expect(rules).toContain(`\`${alt}\``);
    for (const alt of [...rows.map((row) => row.alt), ...shapes]) {
      const draft = sampleDraft();
      draft.questions[0].blocks = [{ type: "figure", file: "1-1-1.png", sha256: "0".repeat(64), alt }];
      expect(validateSessionFile(draft), alt).toMatchObject({ ok: true });
    }
  });

  test("답을 드러내지 않는다: 규칙과 나쁜 예, 좋은 예가 있다", () => {
    const rule = subsection("그림의 `alt`").split("\n").find((line) => line.startsWith("- **답을 드러내지 않는다.**"));
    for (const piece of [
      "그림의 이름·용도·뜻을 적지 않는다",
      "지문이 묻는 말과 보기에 나오는 낱말도 그림에 찍혀 있지 않으면 쓰지 않는다",
      "나쁜 예: `창고 기호`",
      "좋은 예: `사각형 안에 빗금 하나.`",
    ]) {
      expect(rule, piece).toContain(piece);
    }
  });

  test("`없음`: 언제 주고 무엇이 적히는지, 멈추는 때", () => {
    const text = subsection("구조 요약");
    for (const piece of ['`--seen-tables "<PDF 이름>" <쪽> 없음`', '`"seenTables": []`', "선으로 센 표가 없는 쪽에 주면 `멈춤:`이다"]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("견주는 것과 보고할 것에 보기의 그림이 있다", () => {
    expect(subsection("두 옮김 견주기")).toContain("보기의 그림(`choiceFigures[i]`)도 `file`·`sha256`·`alt`를 견준다");
    expect(section("옮기지 말고 보고할 것")).toContain(
      "보기 안의 그림은 메인 세션이 `file`과 `sha256`을 준 문항만 적는다",
    );
  });

  test("형별: 정답표에 표시가 없는 2025년은 공인중개사의 것이라고 두 문서가 말한다", () => {
    const format = readFileSync(path.join(ROOT, "docs", "content-format.md"), "utf8");
    for (const text of [doc, format]) {
      expect(text).toContain('공인중개사 2025년은 `"A"`다(문제지는 A형이고 정답표에는 표시가 없다');
      expect(text).not.toMatch(/(?<!공인중개사 )2025년은 `"A"`다/);
    }
  });
});

describe("쌓인 글 규칙과 구조 요약의 자리(C-2i)", () => {
  const LEVEL = "`level`(글상자 안 항목의 들여쓰기)";
  const HEADER = "`headerRows`, `headerCols`(표의 머리줄·머리칸)";
  const AROUND = "글상자 밖의 표 앞뒤의 글";

  // row는 docs/backlog.md C-2i의 "넣을 자리와 문장" 표의 번호다. 나머지 번호는 format-doc.test.ts에 있다.
  test.each([
    {
      row: 12,
      title: LEVEL,
      pieces: [
        "왼쪽부터 따로 항목으로 둔다",
        "**한 줄에 놓인 항목의 `level`은 모두 그 줄의 맨 왼쪽 항목과 같다.** 맨 왼쪽이 가장 바깥이면 0이다",
        "지어낸 예: 한 단 들여쓴 `-` 항목 둘이 한 줄에 나란하면 `1, 1`이다",
      ],
    },
    {
      row: 16,
      title: AROUND,
      pieces: [
        "지문과 글상자 밖의 표 사이에 떨어져 찍힌 줄(오른쪽 끝의 `(단위: …)`, 표에 붙은 번호 달린 소제목)은 위에서부터 지문 끝에 한 칸 띄어 잇는다",
        "떨어진 너비는 옮기지 않는다",
        "`… 얼마인가?` / `(단위: 원)`은 `… 얼마인가? (단위: 원)`(지어낸 예)",
        "줄 끝을 가릴 수 없는 자리가 아니므로 글 규칙 3의 3·4를 쓰지 않는다",
      ],
    },
    {
      row: 17,
      title: AROUND,
      pieces: [
        "`footnote`는 **글상자 밖의 표 바로 뒤에 테두리 없이 이어지는 글**이다",
        "각주도, 번호를 달고 이어지는 자료 항목도 여기에 적는다",
        "번호 없이 이어진 줄은 앞 블록에 잇는다",
        "떼지 않고 그 뒤는 한 칸 띈다: `(2) 가나 다라`(지어낸 예)",
        "글상자 바로 뒤에 테두리 없이 이어지는 글도 `footnote`로 적는다",
      ],
    },
    {
      row: 19,
      title: LEVEL,
      pieces: [
        "머리 기호 `○`는 글자보다 조금 안쪽에 찍혀 보인다",
        "`○` 항목과 머리 기호 없는 글을 견줄 때 첫 줄의 시작이 반 글자도 차이 나지 않으면 같은 자리로 본다",
        "그보다 조금 안쪽에 보이는 `○` 항목은 `0, 0`이다",
      ],
    },
    {
      row: 25,
      title: HEADER,
      pieces: [
        "모서리 칸의 글이 첫 열이 아니라 머리줄에 늘어선 값의 이름이고, 첫 열의 칸이 그 오른쪽 값들의 이름이면 **1**이다",
      ],
    },
    {
      row: 26,
      title: LEVEL,
      pieces: [
        "**머리 기호가 하나도 없는 글상자.** 같은 왼쪽 자리의 줄이 저마다 이름표와 쌍점으로 시작하면 줄마다 항목이고 `level`은 모두 0이다",
        "`가나: …` / `다라: …`는 항목 둘, `0, 0`이다(지어낸 예)",
        "머리 기호가 있는 항목 안에서 바뀐 줄은 글 규칙 3의 21대로 잇는다",
      ],
    },
    {
      row: 27,
      title: HEADER,
      pieces: ["여러 열에 걸치고 그 아래 열들이 모두 이름이면 **걸친 열의 수**다. 두 열이면 2다"],
    },
    {
      row: 31,
      title: LEVEL,
      pieces: [
        "**글상자에서 `○` 항목 뒤에 이어지는 `-` 항목은 언제나 그 `○`의 `level` + 1이다.** 시작 자리를 재지 않는다",
        "머리 기호로 정하는 예외는 바로 아래 하나뿐이다",
      ],
    },
    {
      row: 39,
      title: LEVEL,
      pieces: [
        "저마다 이름은 왼쪽에 값은 오른쪽 끝에 떨어져 찍힌 줄이 둘 이상 이어지면 줄마다 항목 하나이고, `level`은 모두 첫 줄의 항목과 같다",
      ],
    },
  ])("표의 $row 번: 문장이 4절의 그 소절에 있다", ({ title, pieces }) => {
    expect(section("옮길 때의 잣대")).toContain(`\n### ${title}\n`);
    const text = subsection(title);
    for (const piece of pieces) expect(text, piece).toContain(piece);
  });

  test("옛 문장이 남아 있지 않다", () => {
    for (const old of ["새 금을 긋지 않는다", "지금 형식에 담지 못한다", "까닭은 셋이다", "`level` 0인 글 항목으로 푼다"]) {
      expect(doc, old).not.toContain(old);
    }
  });

  test("최종정답: A형·B형으로 나뉜 회차는 A형만 옮기고, 그림에 다른 형의 표가 들지 않게 자른다", () => {
    for (const piece of [
      '**문제지와 정답표가 A형·B형으로 나뉜 회차는 A형 문제지와 A형 정답표만 옮기고 `form`은 `"A"`로 적는다.**',
      "두 형은 문항 순서가 달라 섞으면 정답이 틀린다",
      "정답표 그림은 형별이 적힌 제목까지 들고 다른 형의 표가 들지 않게 자른다",
    ]) {
      expect(subsection("정답표 옮기기"), piece).toContain(piece);
    }
  });

  test("구조 요약: 주의의 까닭은 둘이고, 가는 괘선을 함께 센 쪽은 알림과 종료 코드 0이다", () => {
    const text = subsection("구조 요약");
    for (const piece of [
      "까닭은 둘이다: 단 구분선이 없다, 그 PDF에 과목 제목 상자가 하나도 없다",
      "**`알림:`과 종료 코드 0: 요약을 쓰되, 메인 세션이 그 쪽의 표를 그림과 한 번 견준다.**",
      "`알림: <PDF 이름> <쪽>쪽 …`",
      "그보다 가는 긴 가로선·세로선을 맞닿은 것끼리 묶어",
      "짧은 토막으로 그린 가는 표는 여전히 놓칠 수 있다",
    ]) {
      expect(text, piece).toContain(piece);
    }
  });

  test("구조 요약의 자리: 문서·README·주석이 같은 말을 하고, 커밋된 파일이 그 이름이며 sha256과 PDF 이름으로 찾아진다", () => {
    const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");
    const readmeLine = read("README.md").split("\n").find((line) => line.startsWith("- `content/structure/`:"));
    expect(section("순서와 산출물")).toContain("`<연도>-<차수>-<교시>.json`");
    const places = {
      명령: subsection("구조 요약"),
      README: readmeLine ?? "",
      "structure.ts": read("lib", "content", "structure.ts"),
      "content-files.ts": read("scripts", "content-files.ts"),
    };
    for (const [name, text] of Object.entries(places)) {
      expect(text, name).toContain("<연도>-<차수>-<교시>.json");
      expect(text.replaceAll("`", ""), name).toContain("찾는 것은 파일 이름이 아니라 sha256과 PDF 이름이다");
    }

    const folder = path.join(ROOT, "content", "structure", "gongin");
    const names = readdirSync(folder);
    expect(names).toContain("2019-1-1.json");
    for (const name of names) {
      expect(name).toMatch(/^\d{4}(-\d-\d)?\.json$/);
      const file = path.join(folder, name);
      const summary = readJson(file) as { sha256: string; pdfs: { pdf: string }[] };
      for (const { pdf } of summary.pdfs) {
        const found = findStructure(summary.sha256, pdf);
        expect(found.ok && found.file, `${name} ${pdf}`).toBe(file);
      }
    }
  });
});

describe("1단 쪽(S-7a-1 수용 기준 7)", () => {
  test("렌더링: 가로띠 셋의 구역, y0 ~ y1, 그림 이름이 표에 있다", () => {
    const text = subsection("렌더링");
    for (const [y0, y1] of [["0", "0.373"], ["0.293", "0.707"], ["0.627", "1"]]) {
      expect(text).toContain(`| \`0 ${y0} 1 ${y1}\` | ${y0} ~ ${y1} | \`clip-0-${y0}-1-${y1}\` |`);
    }
    expect(text).toContain("모든 글줄이 가운데서 잘리는데 오류는 나지 않는다");
    expect(text).toContain("읽는 순서는 위 → 가운데 → 아래다");
  });

  test("구조 요약: 새 인자 셋과 두 키, 되풀이된 열 머리글의 밑줄", () => {
    const text = subsection("구조 요약");
    for (const piece of [
      '`--outside-boxes "<PDF 이름>" <쪽> <개수>`',
      '`--seen-tables "<PDF 이름>" <쪽> <행x열,…>`',
      "쪽이 1단인 zip에는 `--one-column`을 준다",
      "`boxes` 뒤에 `outsideBoxes`가",
      "`tables` 뒤에 `seenTables`",
      "**되풀이된 열 머리글의 밑줄도 이것으로 준다.**",
      "단 구분선이 **있는** 쪽이 `주의:`이고",
    ]) {
      expect(text, piece).toContain(piece);
    }
    const checked = subsection("옮긴 파일 검사");
    expect(checked).toContain("요약의 `boxes`에서 `outsideBoxes`를 뺀 수");
    expect(checked).toContain("요약의 `tables`(`seenTables`가 있는 쪽은 그것");
  });

  test("구조 요약: zip이 아닌 PDF를 주는 법, source의 두 이름, 요약의 자리(S-9)", () => {
    const text = subsection("구조 요약");
    for (const piece of [
      "**zip이 아닌 PDF.**",
      "첫 인자에 그 PDF 파일을 준다",
      "요약의 `download`와 `pdf`는 둘 다 그 파일의 이름이고 `sha256`은 그 파일의 것이다",
      "교시 파일의 `source.pdf`도 `source.download`와 같은 이름이다",
      "받은 파일 하나에 파일 하나이고 도구의 출력 그대로다",
      "주택관리사보 2022~2024년은 PDF 둘이라 `<연도>-1-1.json`과 `<연도>-1-2.json`이다",
    ]) {
      expect(text, piece).toContain(piece);
    }
    expect(section("순서와 산출물")).toContain("**받은 파일 하나에 파일 하나다**");
  });

  test("README: content:fetch의 종목·연도·형식, 받는 사람, 목록과 요약의 자리(S-9)", () => {
    const lines = readFileSync(path.join(ROOT, "README.md"), "utf8").split("\n");
    const line = (head: string) => lines.find((one) => one.startsWith(head)) ?? "";
    const fetching = line("| `npm run content:fetch` |");
    for (const piece of [
      "[--exam <종목>] [--download]",
      "`gongin`(2014~2026년, zip·PDF)",
      "`jutaek`(2015~2026년, zip·PDF·HWP·JPG)",
      "**실제로 받는 것은 메인 세션만 한다**",
    ]) {
      expect(fetching, piece).toContain(piece);
    }
    expect(line("- `content/sources/`:")).toContain("`jutaek.json`");
    expect(line("- `content/structure/`:")).toContain("받은 파일(zip이나 PDF) 하나에 파일 하나다");
    expect(line("- `scripts/py/`:")).toContain("zip이 아닌 문제지와 최종정답 PDF");
  });

  test("4절: 선이 빠진 표, 글상자 뒤의 글, 이름 없는 도면", () => {
    const tables = subsection("선이 빠진 표");
    expect(tables).toContain("줄 사이의 가로선이 빠져 있어도 글줄마다 한 행으로 적는다");
    expect(tables).toContain("열마다 끊긴 짧은 가로선만 있으면 글상자가 아니라 표다");
    expect(subsection("글상자 밖의 표 앞뒤의 글")).toContain("묻는 문장이어도 `footnote` 하나로 적는다");
    const alt = subsection("그림의 `alt`");
    expect(alt).toContain("**이름이 하나도 없고 치수만 찍힌 도면**은 바깥 도형부터 도형마다 한 문장이다");
    expect(alt).toContain("`바깥 사각형(가로 8m, 세로 3m). 안쪽 사각형(가로 2m, 세로 1m).`");
    expect(section("옮기지 말고 보고할 것")).not.toContain("글상자 뒤의 글");
  });

  test("형별: 정답표에만 있을 때의 말이 두 문서와 types.ts의 두 자리에서 같다", () => {
    const plain = (text: string) => text.replace(/^\s*\* ?/gm, "").replaceAll("`", "").replace(/\s+/g, " ");
    const read = (...parts: string[]) => plain(readFileSync(path.join(ROOT, ...parts), "utf8"));
    const rule =
      "문제지에는 형별이 없고 정답표에만 있으면, 표본 문항을 풀어 순서가 같음을 확인한 회차에서만 두 파일에 정답표의 형을 적는다";
    for (const text of [plain(doc), read("docs", "content-format.md"), read("lib", "content", "types.ts")]) {
      expect(text).toContain(rule);
    }
  });
});
