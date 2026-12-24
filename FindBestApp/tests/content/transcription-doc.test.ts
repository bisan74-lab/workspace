// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readJson, ROOT, SAMPLE_PATH, STRUCTURE_PATH } from "./helpers";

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
    expect(line, line).toMatch(/bin\/python -I scripts\/py\/(render_pages|page_structure)\.py /);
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

  test("content/exams를 말하는 줄은 content:merge의 --out을 말하는 줄과 \"직접 적지 않는다\"를 말하는 줄뿐이다", () => {
    const lines = doc.split("\n").filter((line) => line.includes("content/exams"));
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
