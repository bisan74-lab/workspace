// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readJson, ROOT, SAMPLE_PATH, STRUCTURE_PATH } from "./helpers";

// 절차 문서(docs/transcription.md)가 저장소의 명령·파일과 어긋나지 않는지 본다(C-4a 수용 기준 13·14의 일부).
// 문서의 Python 명령은 여기서 돌리지 않는다(원본과 가상환경이 있어야 한다. 검증 담당이 직접 돌린다).

const doc = readFileSync(path.join(ROOT, "docs", "transcription.md"), "utf8");
const codeBlocks = Array.from(doc.matchAll(/```sh\n([\s\S]*?)```/g), (match) => match[1]);
const commands = codeBlocks.flatMap((block) => block.split("\n").filter((line) => line.trim() !== ""));

test("코드 블록의 npm 명령은 package.json에 있고, content:check·structure·diff가 모두 나온다", () => {
  const pkg = readJson(path.join(ROOT, "package.json")) as { scripts: Record<string, string> };
  const used = commands.flatMap((line) => Array.from(line.matchAll(/npm run ([\w:-]+)/g), (m) => m[1]));
  for (const name of used) expect(Object.keys(pkg.scripts), name).toContain(name);
  expect(new Set(used)).toEqual(new Set(["content:check", "content:structure", "content:diff"]));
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
    "옮긴 파일(`content/exams/…`)과 표본(`tests/fixtures/content/*.sample.json`)을 열지 않는다",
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
