// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { ROOT } from "../content/helpers";

// 코드가 놓이는 자리의 약속(W-1 수용 기준 1·5·10과 "(사이클 10)" 줄들이 grep으로 보는 것).
// 화면은 회차 폴더를 직접 읽지 않고, 종목에 딸린 값은 파일에서 오고, 출처의 글은 한 곳에만 있다.

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(relative));
    else if (/\.(ts|tsx|css)$/.test(entry.name)) found.push(relative);
  }
  return found.sort();
}

interface Hit {
  file: string;
  line: number;
  text: string;
  /** 걸린 글자열이 그 줄에서 시작하는 자리. */
  index: number;
}

function grep(dirs: string[], pattern: RegExp): Hit[] {
  const hits: Hit[] = [];
  for (const file of dirs.flatMap(sourceFiles)) {
    readFileSync(path.join(ROOT, file), "utf8")
      .split("\n")
      .forEach((text, i) => {
        const match = pattern.exec(text);
        if (match !== null) hits.push({ file, line: i + 1, text, index: match.index });
      });
  }
  return hits;
}

const shown = (hits: Hit[]) => hits.map((hit) => `${hit.file}:${hit.line}: ${hit.text.trim()}`);

/** 걸린 자리가 주석 안인지(`//` 뒤, `/*` 뒤, `*`로 시작하는 줄). */
function inComment(hit: Hit): boolean {
  const before = hit.text.slice(0, hit.index);
  return before.includes("//") || before.includes("/*") || /^\s*\*/.test(hit.text);
}

test("화면(app/)은 회차 폴더를 직접 읽지 않는다", () => {
  expect(shown(grep(["app"], /node:fs|readFileSync|readdirSync|content\/exams/))).toEqual([]);
});

test("읽기 계층과 화면은 scripts/의 모듈을 가져오지 않는다(가져오면 빌드만 깨진다)", () => {
  expect(shown(grep(["lib/exams", "app"], /scripts\//))).toEqual([]);
});

test("종목 이름·회차·과목 이름은 코드에 박혀 있지 않다(주석, 사이트 설명, 출처의 글 파일만 예외)", () => {
  const hits = grep(["app", "lib"], /공인중개사|gongin|제37회|부동산학개론/).filter(
    (hit) => !inComment(hit) && hit.file !== "lib/site.ts" && hit.file !== "lib/attribution.ts",
  );
  expect(shown(hits)).toEqual([]);
});

test("출처의 글은 한 곳(lib/attribution.ts)에만 있다", () => {
  const files = new Set(grep(["app", "lib"], /공공누리/).map((hit) => hit.file));
  expect(Array.from(files)).toEqual(["lib/attribution.ts"]);
});

test("미리 만들지 않은 주소를 요청 때 그리지 않는다는 설정이 두 쪽 파일에 한 줄씩 있다", () => {
  const hits = grep(["app"], /dynamicParams/);
  expect(hits.map((hit) => `${hit.file}: ${hit.text}`)).toEqual([
    "app/[exam]/[year]/page.tsx: export const dynamicParams = false;",
    "app/[exam]/page.tsx: export const dynamicParams = false;",
  ]);
});

test("공공누리 마크 그림과 공단·큐넷의 로고 그림을 쓰지 않는다", () => {
  expect(shown(grep(["app"], /<img|next\/image|<svg|<picture|kogl|opentype|opencode/i))).toEqual([]);
});
