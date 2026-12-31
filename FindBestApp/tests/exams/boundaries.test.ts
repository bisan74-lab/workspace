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

test("종목 이름·회차·과목 이름은 코드에 박혀 있지 않다(주석, 사이트 설명, 이용권으로 여는 회차의 목록만 예외)", () => {
  const hits = grep(["app", "lib"], /공인중개사|gongin|제37회|부동산학개론|주택관리사|jutaek|회계원리|시설개론/).filter(
    (hit) => !inComment(hit) && !["lib/site.ts", "lib/open-rounds.ts"].includes(hit.file),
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
  const hits = grep(["app"], /<img|next\/image|<svg|<picture|kogl|opentype|opencode/i).filter((hit) => !inComment(hit));
  // 하나뿐인 `<img>`는 문항의 그림이다(C-2l). 지문의 그림과 보기의 그림(S-7a-3)이 같이 쓴다. 주소가 아니라 바이트를 받는다.
  expect(hits.map((hit) => `${hit.file}: ${hit.text.trim()}`)).toEqual([
    'app/_components/question/figure-view.tsx: return <img {...image} alt={figure.alt} className={`${className} h-auto max-w-full bg-white`} />;',
  ]);
});

test("글을 HTML로 넣는 곳은 구조화 데이터의 조각과 워커를 등록하는 글에 한 줄씩뿐이고, 브라우저 조각은 푸는 화면, 문항 쪽, 기록 쪽, 홈의 하나씩과 받아 두는 단추와 오류 화면 둘뿐이다", () => {
  const raw = grep(["app", "lib"], /dangerouslySetInnerHTML/);
  expect(raw.map((hit) => hit.file)).toEqual(["app/_components/breadcrumb.tsx", "app/layout.tsx"]);
  // W-7b-1: 켠 빌드에만 넣는 정해진 글이다. 문항이나 요청에서 온 것을 넣지 않는다.
  expect(raw[1].text.trim()).toBe("{OFFLINE_ENABLED && <script dangerouslySetInnerHTML={{ __html: REGISTER_WORKER }} />}");
  expect(grep(["app", "lib"], /["']use client["']/).map((hit) => hit.file)).toEqual([
    // W-17: 홈이 풀던 교시를 이 브라우저의 저장에서 읽는다. 서버는 풀던 것이 있는지 모른다.
    "app/_components/cbt/ongoing-list.tsx",
    "app/_components/cbt/player.tsx",
    "app/_components/cbt/question-check.tsx",
    "app/_components/cbt/record.tsx",
    // W-7b-2: 켠 빌드의 무료 회차에만 놓인다.
    "app/_components/cbt/save-session.tsx",
    // W-18: Next.js가 오류 화면을 브라우저 조각으로만 받는다.
    "app/error.tsx",
    "app/global-error.tsx",
  ]);
});

/** `"use client"`인 파일에서 시작해 값으로 가져오는 모듈을 끝까지 따라간다(타입만 가져온 줄은 지워진다). */
function modulesFrom(...files: string[]): string[] {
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
  files.forEach(follow);
  return Array.from(reached).sort();
}

test("브라우저로 가는 모듈에 문항을 그리는 코드와 읽기 계층이 끌려 들어가지 않는다", () => {
  expect(
    modulesFrom("app/_components/cbt/player.tsx", "app/_components/cbt/question-check.tsx", "app/_components/cbt/record.tsx"),
  ).toEqual([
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
    // W-15: 문항 쪽이 그 교시의 오답노트를 읽는다. 셈과 저장은 이미 있는 `lib/cbt/record.ts`의 것이다.
    "app/_components/cbt/question-note.ts",
    "app/_components/cbt/record.tsx",
    "app/_components/cbt/result.tsx",
    "app/_components/cbt/review.tsx",
    "app/_components/cbt/submit.tsx",
    "app/_components/question/marks.ts",
    "app/_components/report-section.tsx",
    "lib/cbt/grade.ts",
    "lib/cbt/log.ts",
    "lib/cbt/progress.ts",
    "lib/cbt/record.ts",
    "lib/cbt/run.ts",
    "lib/cbt/store.ts",
    // W-17: 결과 화면과 홈이 저장을 읽기만 할 때 같이 쓴다. 결과 화면에 있던 것을 옮겼다.
    "lib/cbt/watch.ts",
  ]);
});

test("홈의 브라우저 조각은 저장을 읽는 가벼운 모듈만 가져온다(푸는 화면과 채점은 오지 않는다)", () => {
  expect(modulesFrom("app/_components/cbt/ongoing-list.tsx")).toEqual([
    "app/_components/cbt/ongoing-list.tsx",
    "lib/cbt/ongoing.ts",
    "lib/cbt/progress.ts",
    "lib/cbt/run.ts",
    "lib/cbt/watch.ts",
  ]);
});

test("캐시에 넣는 코드는 lib/offline-save.ts에만 있고, 받아 두는 단추는 무료 회차의 푸는 화면만 넘긴다", () => {
  const files = (pattern: RegExp) => Array.from(new Set(grep(["app", "lib"], pattern).filter((hit) => !inComment(hit)).map((hit) => hit.file)));
  expect(files(/\bcaches\b|CacheStorage/)).toEqual(["lib/offline-save.ts", "lib/offline.ts"]);
  expect(files(/\.\s*(put|addAll)\b/)).toEqual(["lib/offline-save.ts"]);
  expect(shown(grep(["lib"], /\.\s*add\b/).filter((hit) => hit.file.startsWith("lib/offline")))).toEqual([]);
  expect(files(/offline-save"/)).toEqual(["app/_components/cbt/save-session.tsx"]);
  expect(files(/save-session"/)).toEqual(["app/[exam]/[year]/[session]/cbt/page.tsx"]);
  expect(files(/<CbtContent.* save=/)).toEqual(["app/[exam]/[year]/[session]/cbt/page.tsx"]);
});

test("문항을 내는 함수는 교시 쪽과 푸는 화면과 문항 쪽만 부른다", () => {
  const files = new Set(grep(["app"], /findFree(Session|Question)/).map((hit) => hit.file));
  expect(Array.from(files)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx",
    "app/[exam]/[year]/[session]/cbt/page.tsx",
    "app/[exam]/[year]/[session]/page.tsx",
  ]);
});

test("화면 조각은 회차·문항·정답과 이용권을 스스로 읽지 않는다(쪽 파일이 읽어 넘긴다)", () => {
  expect(shown(grep(["app/_components"], /\b(findFree\w*|findLocked\w*|findExam|findRound|listExams|loadCatalog|readGrants)\b/))).toEqual([]);
});

test("정답을 내는 함수는 정답 파일과 문항 쪽만 부른다", () => {
  const files = new Set(grep(["app"], /findFreeAnswers/).map((hit) => hit.file));
  expect(Array.from(files)).toEqual([
    "app/[exam]/[year]/[session]/[number]/page.tsx",
    "app/[exam]/[year]/[session]/answers.json/route.ts",
  ]);
});

const LOCKED_FILES = [
  "app/pass/[exam]/[year]/[session]/[number]/page.tsx",
  "app/pass/[exam]/[year]/[session]/answers.json/route.ts",
  "app/pass/[exam]/[year]/[session]/cbt/page.tsx",
  "app/pass/[exam]/[year]/[session]/page.tsx",
];

test("잠긴 회차의 문항과 정답을 내는 함수는 app/pass/의 네 파일만 부르고, 이용권과 지금 시각을 그 자리에서 읽어 넘긴다", () => {
  const files = (pattern: RegExp) => Array.from(new Set(grep(["app"], pattern).map((hit) => hit.file)));
  expect(files(/findLocked(Session|Question)/)).toEqual(LOCKED_FILES.filter((file) => file.endsWith("page.tsx")));
  expect(files(/findLockedAnswers/)).toEqual(LOCKED_FILES.slice(0, 2));
  expect(files(/readGrants/)).toEqual(LOCKED_FILES);
  // 시각을 다른 단위로 바꾸거나 저장해 두지 않는다.
  const clock = grep(["app/pass"], /Date|performance|\bnow\b/).map((hit) => hit.text.trim());
  expect(clock.sort()).toEqual([
    "const answers = findLockedAnswers(exam, year, session, grants, now);",
    "const found = findLockedQuestion(exam, year, session, number, grants, now);",
    "const now = Date.now();",
    "const answers = findLockedAnswers(exam, year, session, await readGrants(), Date.now());",
    "return findLockedSession(exam, year, session, await readGrants(), Date.now());",
    "return findLockedSession(exam, year, session, await readGrants(), Date.now());",
  ].sort());
});

test("이용권을 보고 여는지 정하는 `canOpen`은 읽기 계층의 판정 한 곳과 회차를 셋으로 가르는 한 곳만 부른다", () => {
  const calls = grep(["app", "lib"], /canOpen\(/).filter((hit) => !inComment(hit) && hit.file !== "lib/entitlement.ts");
  expect(calls.map((hit) => hit.file)).toEqual(["lib/exams/access.ts", "lib/exams/catalog.ts"]);
  // 가르는 데 쓰는 이용권은 실제 시각으로는 이미 지난 것이고, 그 파일은 문항과 정답을 모른다.
  expect(calls[0].text).toContain("canOpen(round, [{ examId: round.examId, expiresAt: 1 }], 0)");
  expect(shown(grep(["lib/exams"], /findLocked|findFree|answers/i).filter((hit) => hit.file === "lib/exams/access.ts" && !inComment(hit)))).toEqual([]);
  // 문항을 내는 판정은 받은 시각을 그대로 넘긴다.
  expect(calls[1].text).toContain("!canOpen(round, grants, now)");
});

test("app/pass/는 요청 때마다 그린다: 미리 만들기, 저장하기, 먼저 보이는 화면이 없다", () => {
  expect(sourceFiles("app/pass")).toEqual(LOCKED_FILES);
  expect(grep(["app/pass"], /^export const dynamic = "force-dynamic";$/).map((hit) => hit.file)).toEqual(LOCKED_FILES);
  expect(shown(grep(["app/pass"], /generateStaticParams|use cache|unstable_cache|revalidate|force-static|dynamicParams|\bcache\(/))).toEqual([]);
});

test("안내 화면은 문항·정답을 내는 함수의 값을 받지 않는다: 자리를 찾는 함수의 값만 받는다", () => {
  const guides = grep(["app"], /<GuideContent/).map((hit) => `${hit.file}: ${hit.text.trim()}`);
  expect(guides).toEqual([
    `${LOCKED_FILES[0]}: return <GuideContent {...address.place} at={address.number} />;`,
    `${LOCKED_FILES[2]}: return <GuideContent {...place} at="cbt" />;`,
    `${LOCKED_FILES[3]}: return <GuideContent {...place} at="read" />;`,
  ]);
  const files = Array.from(new Set(grep(["app"], /findLockedAddress/).map((hit) => hit.file)));
  expect(files).toEqual(LOCKED_FILES.filter((file) => file.endsWith("page.tsx")));
  expect(shown(grep(["app/_components"], /stem|choices|accepted/).filter((hit) => hit.file.endsWith("pass-guide.tsx")))).toEqual([]);
});

test("이용권을 판매하지 않는다는 문장은 코드 한 곳에만 있다", () => {
  expect(grep(["app", "lib"], /판매하지 않습니다/).map((hit) => hit.file)).toEqual(["app/_components/pass-guide.tsx"]);
});

test("이용권의 서명은 걸린 시간으로 알아낼 수 없는 견주기로 본다", () => {
  const text = readFileSync(path.join(ROOT, "lib/entitlement.ts"), "utf8");
  expect(text).toContain("return a.length === b.length && timingSafeEqual(a, b);");
  expect(text).toContain("if (!sameText(signature, signatureOf(body, secret))) return [];");
});

test("교시 쪽·푸는 화면·문항 쪽으로 가는 링크는 쪽을 미리 받지 않는다(글이 다 든 큰 쪽이거나, 한 쪽에 여든 개다)", () => {
  const links = grep(["app"], /<Link$/).map((hit) => {
    const lines = readFileSync(path.join(ROOT, hit.file), "utf8").split("\n").slice(hit.line, hit.line + 2);
    return { file: hit.file, href: lines[0].trim(), next: lines[1].trim() };
  });
  const big = links.filter(({ href }) => /sessionPath|cbtPath|readPath|questionPath|\{path\}/.test(href));
  expect(big.map(({ file, href }) => `${file}: ${href}`)).toEqual([
    "app/[exam]/[year]/page.tsx: href={cbtPath(round, session)}",
    "app/[exam]/[year]/page.tsx: href={sessionPath(round, session)}",
    "app/_components/breadcrumb.tsx: href={path}",
    "app/_components/cbt/cbt-content.tsx: href={readPath}",
    "app/_components/cbt/note.tsx: href={cbtPath}",
    "app/_components/cbt/note.tsx: href={`${sessionPath}/${number}`}",
    "app/_components/cbt/ongoing-list.tsx: href={path}",
    "app/_components/cbt/result.tsx: href={path}",
    "app/_components/question-content.tsx: href={questionPath(round, session, number - 1)}",
    "app/_components/question-content.tsx: href={questionPath(round, session, number + 1)}",
    "app/_components/question-content.tsx: href={cbtPath(round, session)}",
    "app/_components/question-content.tsx: href={`${sessionPath(round, session)}#q-${number}`}",
    "app/_components/session-content.tsx: href={cbtPath(round, session)}",
    "app/_components/session-content.tsx: href={questionPath(round, session, question.number)}",
  ]);
  expect(big.map(({ next }) => next)).toEqual(big.map(() => "prefetch={false}"));
  // 한 줄로 적은 링크. 채점한 뒤 다음 문항으로 가는 것(`question-check.tsx`)이 여기 든다.
  const inline = grep(["app"], /<Link /).filter((hit) => !inComment(hit));
  expect(inline.map(({ file }) => file)).toContain("app/_components/cbt/question-check.tsx");
  expect(shown(inline.filter(({ text }) => !text.includes(" prefetch={false} ")))).toEqual([]);
});

test("사이트의 주소를 읽는 곳은 lib/site.ts 하나이고, 코드에 적힌 주소는 큐넷과 schema.org와 예시뿐이다", () => {
  const read = grep(["app", "lib"], /SITE_URL/).filter((hit) => hit.text.includes("process.env"));
  expect(read.map((hit) => hit.file)).toEqual(["lib/site.ts"]);
  const hosts = grep(["app", "lib"], /https?:\/\/[^\s"'`)]*[a-z]/).map((hit) => /https?:\/\/([\w.-]+)/.exec(hit.text)?.[1]);
  expect(Array.from(new Set(hosts)).sort()).toEqual(["example.test", "schema.org", "www.q-net.or.kr"]);
});

test("신고를 받는 주소를 읽는 곳은 lib/site.ts 한 줄이고, 코드·테스트·README에 적힌 메일 주소는 모두 example.test다", () => {
  expect(shown(grep(["app", "lib"], /env\.REPORT_EMAIL/)).map((hit) => hit.replace(/:\d+:/, ":"))).toEqual([
    "lib/site.ts: const given = process.env.REPORT_EMAIL;",
  ]);
  const files = [...["app", "lib", "tests", "scripts"].flatMap(sourceFiles), "next.config.ts", "README.md"];
  const domains = files.flatMap((file) =>
    Array.from(readFileSync(path.join(ROOT, file), "utf8").matchAll(/[\w.+-]+@((?:[a-z0-9-]+\.)+[a-z]{2,})/gi), ([, domain]) => domain),
  );
  expect(domains.length).toBeGreaterThan(0);
  expect(domains.filter((domain) => !/(^|\.)example\.test$/.test(domain))).toEqual([]);
});

test("모든 쪽이 메타데이터를 만드는 함수 하나를 쓰고, `robots`와 canonical을 스스로 적지 않는다", () => {
  const pages = sourceFiles("app").filter((file) => path.basename(file) === "page.tsx");
  expect(pages).toHaveLength(10);
  const using = new Set(grep(["app"], /return pageMetadata\(/).map((hit) => hit.file));
  expect(pages.filter((file) => !using.has(file))).toEqual([]);
  expect(shown(grep(["app"], /robots:|alternates|canonical|metadataBase/))).toEqual([]);
});

const ENTITLEMENT_FILES = ["lib/entitlement.ts", "lib/open-rounds.ts", "lib/read-grants.ts"];

test("이용권의 열쇠와 요청의 쿠키를 읽는 곳은 lib/read-grants.ts 하나다", () => {
  const secret = grep(["app", "lib"], /PASS_SECRET/);
  expect(secret.map((hit) => `${hit.file}: ${hit.text.trim()}`)).toEqual([
    "lib/read-grants.ts: return grantsFromPass(pass, process.env.PASS_SECRET);",
  ]);
  expect(grep(["app", "lib"], /["']next\/headers["']/).map((hit) => hit.file)).toEqual(["lib/read-grants.ts"]);
  expect(readFileSync(path.join(ROOT, "next.config.ts"), "utf8")).not.toMatch(/PASS_SECRET|next\/headers/);
});

test("이용권을 보고 여는지 정하는 곳은 lib/entitlement.ts 하나이고, 사이트의 코드는 이용권에 서명하지 않는다", () => {
  const files = (pattern: RegExp) => Array.from(new Set(grep(["app", "lib"], pattern).filter((hit) => !inComment(hit)).map((hit) => hit.file)));
  expect(files(/expiresAt/)).toEqual(["lib/entitlement.ts", "lib/exams/access.ts"]);
  expect(files(/OPEN_ROUNDS/)).toEqual(["lib/entitlement.ts", "lib/open-rounds.ts"]);
  expect(files(/signPass/)).toEqual(["lib/entitlement.ts"]);
});

test("판정 코드는 next/*를 가져오지 않고, 시험용 갈래나 다른 환경 변수가 없다", () => {
  const hits = grep(["lib"], /.*/).filter((hit) => ENTITLEMENT_FILES.includes(hit.file));
  expect(Array.from(new Set(hits.map((hit) => hit.file)))).toEqual(ENTITLEMENT_FILES);
  expect(shown(hits.filter((hit) => /NODE_ENV|시험|테스트|개발|\b(local|dev|test|debug|mock)|console\./i.test(hit.text)))).toEqual([]);
  expect(hits.filter((hit) => hit.text.includes("process.env"))).toHaveLength(1);
  expect(shown(hits.filter((hit) => /["']next\//.test(hit.text) && hit.file !== "lib/read-grants.ts"))).toEqual([]);
});

test("lib/과 app/은 scripts/의 모듈을 가져오지 않는다", () => {
  expect(shown(grep(["app", "lib"], /(from|import|require)\b.*["'][^"']*scripts\//))).toEqual([]);
});
