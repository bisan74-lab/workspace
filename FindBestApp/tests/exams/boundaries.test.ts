// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

test("미리 만들지 않은 주소를 요청 때 그리지 않는다는 설정이 쪽 파일 여섯과 정답 파일에 한 줄씩 있다", () => {
  const hits = grep(["app"], /dynamicParams/);
  expect(hits.map((hit) => `${hit.file}: ${hit.text}`)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx: export const dynamicParams = false;",
    "app/[exam]/[year]/[session]/answers.json/route.ts: export const dynamicParams = false;",
    "app/[exam]/[year]/[session]/cbt/page.tsx: export const dynamicParams = false;",
    "app/[exam]/[year]/[session]/page.tsx: export const dynamicParams = false;",
    "app/[exam]/[year]/page.tsx: export const dynamicParams = false;",
    "app/[exam]/page.tsx: export const dynamicParams = false;",
    "app/[exam]/record/page.tsx: export const dynamicParams = false;",
  ]);
});

test("공공누리 마크 그림과 공단·큐넷의 로고 그림을 쓰지 않는다", () => {
  expect(shown(grep(["app"], /<img|next\/image|<svg|<picture|kogl|opentype|opencode/i))).toEqual([]);
});

test("글을 HTML로 넣는 곳은 구조화 데이터의 조각에 한 줄뿐이고, 브라우저 조각은 푸는 화면과 문항 쪽과 기록 쪽의 하나씩뿐이다", () => {
  expect(grep(["app", "lib"], /dangerouslySetInnerHTML/).map((hit) => hit.file)).toEqual(["app/_components/breadcrumb.tsx"]);
  expect(grep(["app", "lib"], /["']use client["']/).map((hit) => hit.file)).toEqual([
    "app/_components/cbt/player.tsx",
    "app/_components/cbt/question-check.tsx",
    "app/_components/cbt/record.tsx",
  ]);
});

test("브라우저로 가는 모듈에 문항을 그리는 코드와 읽기 계층이 끌려 들어가지 않는다", () => {
  // `"use client"`인 파일에서 시작해 값으로 가져오는 모듈을 끝까지 따라간다(타입만 가져온 줄은 지워진다).
  const reached = new Set<string>();
  const follow = (file: string) => {
    if (reached.has(file)) return;
    reached.add(file);
    const text = readFileSync(path.join(ROOT, file), "utf8");
    for (const [, target] of text.matchAll(/^(?:import|export) (?!type )[^;]*?from "([@.][^"]*)";/gm)) {
      const base = target.startsWith("@/") ? target.slice(2) : path.join(path.dirname(file), target);
      const found = [base, `${base}.ts`, `${base}.tsx`].find((name) => /\.tsx?$/.test(name) && existsSync(path.join(ROOT, name)));
      if (found === undefined) throw new Error(`${file}: ${target}를 찾지 못했다`);
      follow(found);
    }
  };
  follow("app/_components/cbt/player.tsx");
  follow("app/_components/cbt/question-check.tsx");
  follow("app/_components/cbt/record.tsx");
  expect(Array.from(reached).sort()).toEqual([
    "app/_components/cbt/answer-sheet.tsx",
    "app/_components/cbt/back-layer.ts",
    "app/_components/cbt/button.ts",
    "app/_components/cbt/clock.tsx",
    "app/_components/cbt/dialog.tsx",
    "app/_components/cbt/history.tsx",
    "app/_components/cbt/keep-focus.ts",
    "app/_components/cbt/leave.tsx",
    "app/_components/cbt/note.tsx",
    "app/_components/cbt/number-buttons.tsx",
    "app/_components/cbt/pick-row.ts",
    "app/_components/cbt/player.tsx",
    "app/_components/cbt/question-check.tsx",
    "app/_components/cbt/record.tsx",
    "app/_components/cbt/result.tsx",
    "app/_components/cbt/review.tsx",
    "app/_components/cbt/submit.tsx",
    "app/_components/question/marks.ts",
    "lib/cbt/grade.ts",
    "lib/cbt/log.ts",
    "lib/cbt/progress.ts",
    "lib/cbt/record.ts",
    "lib/cbt/run.ts",
    "lib/cbt/store.ts",
  ]);
});

test("문항을 내는 함수는 교시 쪽과 푸는 화면과 문항 쪽만 부른다", () => {
  const files = new Set(grep(["app"], /findFree(Session|Question)/).map((hit) => hit.file));
  expect(Array.from(files)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx",
    "app/[exam]/[year]/[session]/cbt/page.tsx",
    "app/[exam]/[year]/[session]/page.tsx",
  ]);
});

test("정답을 내는 함수는 정답 파일과 문항 쪽만 부른다", () => {
  const files = new Set(grep(["app"], /findFreeAnswers/).map((hit) => hit.file));
  expect(Array.from(files)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx",
    "app/[exam]/[year]/[session]/answers.json/route.ts",
  ]);
});

test("교시 쪽·푸는 화면·문항 쪽으로 가는 링크는 쪽을 미리 받지 않는다(글이 다 든 큰 쪽이거나, 한 쪽에 여든 개다)", () => {
  const links = grep(["app"], /<Link$/).map((hit) => {
    const lines = readFileSync(path.join(ROOT, hit.file), "utf8").split("\n").slice(hit.line, hit.line + 2);
    return { file: hit.file, href: lines[0].trim(), next: lines[1].trim() };
  });
  const big = links.filter(({ href }) => /sessionPath|cbtPath|readPath|questionPath|\{path\}/.test(href));
  expect(big.map(({ file, href }) => `${file}: ${href}`)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx: href={questionPath(round, session, number - 1)}",
    "app/[exam]/[year]/[session]/[number]/page.tsx: href={questionPath(round, session, number + 1)}",
    "app/[exam]/[year]/[session]/[number]/page.tsx: href={cbtPath(round, session)}",
    "app/[exam]/[year]/[session]/[number]/page.tsx: href={`${sessionPath(round, session)}#q-${number}`}",
    "app/[exam]/[year]/[session]/cbt/page.tsx: href={readPath}",
    "app/[exam]/[year]/[session]/page.tsx: href={cbtPath(round, session)}",
    "app/[exam]/[year]/[session]/page.tsx: href={questionPath(round, session, question.number)}",
    "app/[exam]/[year]/page.tsx: href={cbtPath(round, session)}",
    "app/[exam]/[year]/page.tsx: href={sessionPath(round, session)}",
    "app/_components/breadcrumb.tsx: href={path}",
    "app/_components/cbt/note.tsx: href={cbtPath}",
    "app/_components/cbt/note.tsx: href={`${sessionPath}/${number}`}",
  ]);
  expect(big.map(({ next }) => next)).toEqual(big.map(() => "prefetch={false}"));
});

test("사이트의 주소를 읽는 곳은 lib/site.ts 하나이고, 코드에 적힌 주소는 큐넷과 schema.org와 예시뿐이다", () => {
  const read = grep(["app", "lib"], /SITE_URL/).filter((hit) => hit.text.includes("process.env"));
  expect(read.map((hit) => hit.file)).toEqual(["lib/site.ts"]);
  const hosts = grep(["app", "lib"], /https?:\/\/[^\s"'`)]*[a-z]/).map((hit) => /https?:\/\/([\w.-]+)/.exec(hit.text)?.[1]);
  expect(Array.from(new Set(hosts)).sort()).toEqual(["example.test", "schema.org", "www.q-net.or.kr"]);
});

test("모든 쪽이 메타데이터를 만드는 함수 하나를 쓰고, `robots`와 canonical을 스스로 적지 않는다", () => {
  const pages = sourceFiles("app").filter((file) => path.basename(file) === "page.tsx");
  expect(pages).toHaveLength(7);
  const using = new Set(grep(["app"], /return pageMetadata\(/).map((hit) => hit.file));
  expect(pages.filter((file) => !using.has(file))).toEqual([]);
  expect(shown(grep(["app"], /robots:|alternates|canonical|metadataBase/))).toEqual([]);
});
