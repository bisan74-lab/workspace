// @vitest-environment node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  downloadUrl,
  type FetchLike,
  fillSha256,
  REQUEST_LIMIT_MS,
  REST_MS,
  runFetchCommand,
  type SourceFile,
  validateSources,
} from "@/scripts/fetch-sources";
import { type Draft, readJson, ROOT } from "./helpers";

// 원본 내려받기(npm run content:fetch). 네트워크를 쓰지 않는다: 지어낸 응답과 임시 폴더만 쓰고 content/raw/를 읽지 않는다.

const MANIFEST = path.join(ROOT, "content", "sources", "gongin.json");
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

const realFetch = vi.fn(() => {
  throw new Error("테스트에서 진짜 fetch를 불렀다");
});

let dir = "";
let rawDir = "";
let manifestPath = "";

beforeEach(() => {
  realFetch.mockClear();
  vi.stubGlobal("fetch", realFetch);
  dir = mkdtempSync(path.join(os.tmpdir(), "content-fetch-"));
  rawDir = path.join(dir, "raw");
  manifestPath = path.join(dir, "sources.json");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
  expect(realFetch).not.toHaveBeenCalled();
});

// ---- 지어낸 파일 셋. 목록에는 옛 연도부터 적어, 받는 차례가 목록의 차례가 아님을 본다 ----

const BODY = {
  old: Buffer.from("%PDF-1.4 지어낸 옛 정답"),
  middle: Buffer.from("PK\x03\x04 지어낸 문제지"),
  recent: Buffer.from("%PDF-1.7 지어낸 새 정답"),
};
const entry = (year: number, fileSeq: number, name: string, body: Buffer): SourceFile => ({
  year,
  board: name.endsWith(".zip") ? "기출문제" : "최종정답",
  artlSeq: fileSeq + 1000,
  fileSeq,
  name,
  bytes: body.length,
  sha256: null,
});
const OLD = entry(2014, 11, "제0회 옛 정답.pdf", BODY.old);
const MIDDLE = entry(2015, 22, "2015년 지어낸 문제지_1차 1교시.zip", BODY.middle);
const RECENT = entry(2016, 33, "2016년 지어낸 정답.pdf", BODY.recent);
const BODIES = new Map([
  [11, BODY.old],
  [22, BODY.middle],
  [33, BODY.recent],
]);

function manifestOf(files: unknown[]): Draft {
  return {
    exam: "gongin",
    source: "지어낸 자료실",
    license: "공공누리 제1유형",
    licenseCheckedOn: "2026-12-24",
    files,
  };
}

function writeManifest(files: unknown[] = [OLD, MIDDLE, RECENT]): string {
  const rows = files.map((file) => `    ${JSON.stringify(file)}`).join(",\n");
  const text = JSON.stringify(manifestOf([]), null, 2).replace('"files": []', `"files": [\n${rows}\n  ]`);
  writeFileSync(manifestPath, `${text}\n`);
  return `${text}\n`;
}

function place(file: SourceFile, body: Buffer | string): string {
  const target = path.join(rawDir, String(file.year), file.name);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, body);
  return target;
}

const saved = (file: SourceFile) => path.join(rawDir, String(file.year), file.name);
const recorded = () => (readJson(manifestPath) as Draft).files.map((file: SourceFile) => file.sha256);
/** 저장 폴더 아래의 모든 파일(남은 `.part`까지). */
const savedFiles = () =>
  existsSync(rawDir)
    ? readdirSync(rawDir, { recursive: true, withFileTypes: true })
        .filter((item) => item.isFile())
        .map((item) => item.name)
        .sort()
    : [];

const okHeaders = (length: number) => ({
  "Content-Type": "application/octet-stream;;charset=UTF-8",
  "Content-Length": String(length),
});
const respond = (body: Buffer) =>
  new Response(new Uint8Array(body), { status: 200, headers: okHeaders(body.length) });

interface Call {
  url: string;
  init: RequestInit;
}

/** 명령을 돌린다. `answer`가 없으면 fileSeq에 맞는 바른 응답을 준다. */
async function run(args: string[], answer?: (seq: number, call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const events: string[] = [];
  const lines: string[] = [];
  const fakeFetch: FetchLike = async (url, init) => {
    const seq = Number(new URL(url).searchParams.get("fileSeq"));
    calls.push({ url, init });
    events.push(`요청 ${seq}`);
    return answer === undefined ? respond(BODIES.get(seq)!) : answer(seq, { url, init });
  };
  const code = await runFetchCommand(args, {
    fetch: fakeFetch,
    sleep: async (ms) => {
      sleeps.push(ms);
      events.push("쉼");
    },
    rawDir,
    manifestPath,
    say: (line) => lines.push(line),
  });
  return { code, calls, sleeps, events, lines, output: lines.join("\n") };
}

describe("목록 content/sources/gongin.json", () => {
  const { files, errors } = validateSources(readJson(MANIFEST));
  const facts = readFileSync(path.join(ROOT, "docs", "facts.md"), "utf8");
  // facts.md "전 회차 첨부파일 목록"의 두 표
  const rows = Array.from(
    facts.matchAll(/^\| (\d{4}) \| (\d+) \| (bbs\/Q004\/Q004_\d+) \| (\d+) \| (.+?) \| ([\d,]+) \|/gm),
  ).map((match) => ({
    year: Number(match[1]),
    board: facts.lastIndexOf("최종정답(게시판 code 1206)", match.index) === -1 ? "기출문제" : "최종정답",
    artlSeq: Number(match[2]),
    filePath: match[3],
    fileSeq: Number(match[4]),
    name: match[5],
    bytes: Number(match[6].replaceAll(",", "")),
  }));

  test("36줄(문제지 23, 최종정답 13)이고 바이트의 합이 90,683,413이다", () => {
    expect(errors).toEqual([]);
    expect(files).toHaveLength(36);
    expect(files.filter((file) => file.board === "기출문제")).toHaveLength(23);
    expect(files.filter((file) => file.board === "최종정답")).toHaveLength(13);
    expect(files.reduce((sum, file) => sum + file.bytes, 0)).toBe(90_683_413);
    expect((readJson(MANIFEST) as Draft).licenseCheckedOn).toBe("2026-12-24");
  });

  test("줄마다 facts.md의 2014~2026년 표와 같다", () => {
    const wanted = rows.filter((row) => row.year >= 2014).sort((a, b) => a.fileSeq - b.fileSeq);
    expect(wanted).toHaveLength(36);
    const listed = files
      .map((file) => ({
        year: file.year,
        board: file.board,
        artlSeq: file.artlSeq,
        filePath: new URL(downloadUrl(file)).searchParams.get("filePath"),
        fileSeq: file.fileSeq,
        name: file.name,
        bytes: file.bytes,
      }))
      .sort((a, b) => a.fileSeq - b.fileSeq);
    expect(listed).toEqual(wanted);
  });

  test("이미 받아 둔 7개의 sha256이 facts.md와 같다", () => {
    const known = new Map([
      [2270826, "0d7239f615045e20481cb97af2671d1285cf9e99b5cbf7793fca17b8805da841"],
      [2271914, "e2693b4e90670bb4d8b66547b51aa13aab61b2bdc8db40a930b026aca64a54f6"],
      [2244815, "540d822e940901ec55c49db3ac0ccd744ddd8ca1e833e10fff27b70d110a5551"],
      [2246112, "5a92223685d939ca2ce81bbc55abbfc4c4b044a6b9f9c74024c2fb6794dc6da7"],
      [2230817, "21a9d580279a8ba9af5b420114301f3d798275bfa9b17eee5ffbf5998713c69d"],
      [2209031, "1b0c9f8d847fa73da2d5ce55a65aa025f287a7a72de20fd0f157ca191cfe3b0a"],
      [2201834, "1a7768eacd48ebbad98f21e005d633b76d666298ebeaf12b0702ced65749e9e4"],
    ]);
    // 나머지는 내려받으면 채워진다. null이거나 64자리라는 것은 validateSources가 본다.
    const listed = files.filter((file) => known.has(file.fileSeq));
    expect(new Map(listed.map((file) => [file.fileSeq, file.sha256]))).toEqual(known);
  });

  test("마크를 확인하지 못한 회차(2014년 앞)의 번호와 이름이 목록에도 스크립트에도 없다", () => {
    const excluded = rows.filter((row) => row.year < 2014);
    expect(excluded).toHaveLength(2);
    const texts = [MANIFEST, ...["fetch-exams.ts", "fetch-sources.ts"].map((name) => path.join(ROOT, "scripts", name))];
    for (const text of texts.map((file) => readFileSync(file, "utf8"))) {
      for (const row of excluded) {
        for (const value of [row.artlSeq, row.fileSeq, row.name]) expect(text).not.toContain(String(value));
      }
      expect(text).not.toMatch(/readdir|opendir|glob\(/);
    }
  });

  test("저장 자리는 .gitignore에 걸리는 content/raw/ 아래다", () => {
    expect(readFileSync(path.join(ROOT, ".gitignore"), "utf8").split("\n")).toContain("content/raw/");
    expect(readFileSync(path.join(ROOT, "scripts", "fetch-exams.ts"), "utf8")).toContain(
      'path.join(REPO_ROOT, "content", "raw", "gongin")',
    );
  });
});

describe("목록 검사: 어긋나면 요청 0번, 종료 코드 2", () => {
  const bad: [string, string, (files: Draft[]) => void][] = [
    ["2014보다 작은 연도", "files[0].year", (files) => (files[0].year = 2012)],
    ["2026보다 큰 연도", "files[0].year", (files) => (files[0].year = 2027)],
    ["모르는 게시판", "files[0].board", (files) => (files[0].board = "시험통계")],
    ["정수가 아닌 artlSeq", "files[0].artlSeq", (files) => (files[0].artlSeq = "1011")],
    ["정수가 아닌 fileSeq", "files[0].fileSeq", (files) => (files[0].fileSeq = 1.5)],
    ["정수가 아닌 바이트", "files[0].bytes", (files) => (files[0].bytes = 10.5)],
    ["짧은 sha256", "files[0].sha256", (files) => (files[0].sha256 = "ab12")],
    ["대문자 sha256", "files[0].sha256", (files) => (files[0].sha256 = "A".repeat(64))],
    ["이름에 /", "files[0].name", (files) => (files[0].name = "a/b.pdf")],
    ["이름에 \\", "files[0].name", (files) => (files[0].name = "a\\b.pdf")],
    ["이름에 ..", "files[0].name", (files) => (files[0].name = "a..pdf")],
    ["이름에 제어 문자", "files[0].name", (files) => (files[0].name = "a\nb.pdf")],
    [".zip·.pdf가 아닌 이름", "files[0].name", (files) => (files[0].name = "통계.hwp")],
    ["같은 fileSeq", "files[1].fileSeq", (files) => (files[1].fileSeq = files[0].fileSeq)],
    [
      "같은 저장 경로",
      "files[1].name",
      (files) => Object.assign(files[1], { year: files[0].year, name: files[0].name }),
    ],
    ["빠진 칸", "files[0].sha256", (files) => delete files[0].sha256],
    ["모르는 칸(주소)", "files[0].url", (files) => (files[0].url = "https://example.com/")],
  ];
  test.each(bad)("%s", async (_, where, change) => {
    const files: Draft[] = structuredClone([OLD, MIDDLE, RECENT]);
    change(files);
    const text = writeManifest(files);
    for (const args of [[], ["--download"]]) {
      const result = await run(args);
      expect(result.code).toBe(2);
      expect(result.calls).toHaveLength(0);
      expect(result.output).toContain(`: ${where}: `);
    }
    expect(readFileSync(manifestPath, "utf8")).toBe(text);
    expect(existsSync(rawDir)).toBe(false);
  });

  test("목록이 없거나 JSON이 아니거나 머리가 다르다", async () => {
    expect((await run(["--download"])).code).toBe(2);
    writeFileSync(manifestPath, "{");
    expect((await run(["--download"])).code).toBe(2);
    writeFileSync(manifestPath, JSON.stringify({ ...manifestOf([OLD]), license: "모름" }));
    const result = await run(["--download"]);
    expect(result.code).toBe(2);
    expect(result.calls).toHaveLength(0);
  });
});

describe("인자 없이: 보기만 한다", () => {
  test("네 상태를 찍고 아무것도 쓰지 않는다", async () => {
    const extra = entry(2017, 44, "더 있는 것.pdf", BODY.old);
    const text = writeManifest([{ ...OLD, sha256: sha256(BODY.old) }, MIDDLE, RECENT, extra]);
    place(OLD, BODY.old);
    place(MIDDLE, BODY.middle);
    place(extra, "짧다");
    const before = savedFiles();

    const result = await run([]);
    expect(result.code).toBe(1);
    expect(result.calls).toHaveLength(0);
    expect(result.lines[0]).toMatch(/^어긋남 {2}2017\/더 있는 것\.pdf: 크기가 /);
    expect(result.lines[1]).toMatch(/^받을 것 {2}2016\//);
    expect(result.lines[2]).toMatch(/^있음\(해시 없음\) {2}2015\//);
    expect(result.lines[3]).toMatch(/^있음 {2}2014\//);
    expect(result.lines.at(-1)).toBe(`있음 2개, 받을 것 1개, ${RECENT.bytes}바이트, 어긋남 1개`);
    expect(readFileSync(manifestPath, "utf8")).toBe(text);
    expect(savedFiles()).toEqual(before);
  });

  test("어긋난 것이 없으면 종료 코드 0이고 폴더도 만들지 않는다", async () => {
    writeManifest();
    const result = await run([]);
    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toMatch(/^있음 0개, 받을 것 3개, \d+바이트$/);
    expect(existsSync(rawDir)).toBe(false);
  });

  test.each([[["--force"]], [["--download", "--fast"]], [["content/raw"]]])("모르는 인자 %j는 2", async (args) => {
    writeManifest();
    const result = await run(args);
    expect(result.code).toBe(2);
    expect(result.calls).toHaveLength(0);
  });

  test("명령을 실제로 띄운다(모르는 인자: 목록도 폴더도 보기 전에 끝난다)", () => {
    const result = spawnSync("npm", ["run", "--silent", "content:fetch", "--", "--nope"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stdout).toContain("모르는 인자입니다: --nope");
    expect(result.stderr).toBe("");
  });
});

describe("이미 있는 파일", () => {
  test("해시까지 같으면 요청하지 않는다", async () => {
    const text = writeManifest([{ ...OLD, sha256: sha256(BODY.old) }]);
    place(OLD, BODY.old);
    const result = await run(["--download"]);
    expect([result.code, result.calls.length]).toEqual([0, 0]);
    expect(readFileSync(manifestPath, "utf8")).toBe(text);
  });

  test("해시가 비었고 크기와 머리가 맞으면 요청 없이 그 해시만 적는다", async () => {
    const text = writeManifest([OLD, MIDDLE]);
    place(OLD, BODY.old);
    place(MIDDLE, BODY.middle);
    const result = await run(["--download"]);
    expect([result.code, result.calls.length]).toEqual([0, 0]);
    expect(readFileSync(manifestPath, "utf8")).toBe(
      text
        .replace('"sha256":null', `"sha256":"${sha256(BODY.old)}"`)
        .replace('"sha256":null', `"sha256":"${sha256(BODY.middle)}"`),
    );
  });

  const sameSize = Buffer.from(BODY.old);
  sameSize[sameSize.length - 1] ^= 1;
  test.each<[string, SourceFile, Buffer, string]>([
    ["크기가 다르다", OLD, Buffer.from("%PDF-"), "크기가"],
    ["해시가 다르다", { ...OLD, sha256: sha256(BODY.old) }, sameSize, "sha256이"],
    ["머리가 다르다", OLD, Buffer.alloc(OLD.bytes, "x"), "파일 머리가"],
  ])("%s: 어긋남이면 첫 요청 전에 멈추고 그대로 둔다", async (_, file, body, reason) => {
    // 해시만 비어 있는 다른 파일이 있어도 목록에 쓰지 않는다.
    const text = writeManifest([file, MIDDLE, RECENT]);
    const target = place(file, body);
    place(MIDDLE, BODY.middle);
    const result = await run(["--download"]);
    expect([result.code, result.calls.length]).toEqual([1, 0]);
    expect(result.output).toContain(`어긋남  2014/${file.name}: ${reason}`);
    expect(readFileSync(target)).toEqual(body);
    expect(readFileSync(manifestPath, "utf8")).toBe(text);
  });

  test("끊어진 심볼릭 링크와 폴더도 덮어쓰지 않는다", async () => {
    writeManifest();
    mkdirSync(saved(OLD), { recursive: true });
    mkdirSync(path.dirname(saved(MIDDLE)), { recursive: true });
    symlinkSync(path.join(dir, "없다"), saved(MIDDLE));
    const result = await run(["--download"]);
    expect([result.code, result.calls.length]).toEqual([1, 0]);
    expect(result.output).toContain("어긋남 2개");
  });
});

describe("받기", () => {
  test("최근 연도부터 하나씩, 사이마다 1.5초 이상 쉬고, 저장하고, 해시만 적는다", async () => {
    const text = writeManifest();
    const result = await run(["--download"]);
    expect(result.code).toBe(0);
    expect(result.events).toEqual(["요청 33", "쉼", "요청 22", "쉼", "요청 11"]);
    expect(result.sleeps).toEqual([REST_MS, REST_MS]);
    expect(REST_MS).toBeGreaterThanOrEqual(1500);
    expect(readFileSync(saved(OLD))).toEqual(BODY.old);
    expect(readFileSync(saved(MIDDLE))).toEqual(BODY.middle);
    expect(readFileSync(saved(RECENT))).toEqual(BODY.recent);
    expect(savedFiles()).toHaveLength(3);
    let wanted = text;
    for (const body of [BODY.old, BODY.middle, BODY.recent]) {
      wanted = wanted.replace('"sha256":null', `"sha256":"${sha256(body)}"`);
    }
    expect(readFileSync(manifestPath, "utf8")).toBe(wanted);
    expect(result.lines.at(-1)).toBe("받은 것 3개, 남은 것 0개");

    const again = await run(["--download"]);
    expect([again.code, again.calls.length, again.sleeps.length]).toEqual([0, 0, 0]);
  });

  test("주소와 머리", async () => {
    writeManifest([MIDDLE]);
    const { calls } = await run(["--download"]);
    expect(calls[0].url).toBe(
      "https://www.q-net.or.kr/cst003.do?id=cst00302s01&gSite=L&gId=08&fileCode=R001" +
        "&filePath=bbs%2FQ004%2FQ004_22" +
        "&fileName=2015%EB%85%84%20%EC%A7%80%EC%96%B4%EB%82%B8%20%EB%AC%B8%EC%A0%9C%EC%A7%80_1%EC%B0%A8%201%EA%B5%90%EC%8B%9C.zip" +
        "&fileSeq=22&artlSeq=1022&href=0",
    );
    const { signal, ...init } = calls[0].init;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(init).toEqual({
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "fetch-script/1.0", "Accept-Encoding": "identity" },
    });
  });

  test("앞 실행이 남긴 .part가 있어도 새로 받는다", async () => {
    writeManifest([OLD]);
    place({ ...OLD, name: `${OLD.name}.part` }, "반쯤 받은 것");
    expect((await run(["--download"])).code).toBe(0);
    expect(savedFiles()).toEqual([OLD.name]);
  });

  const headers = okHeaders(OLD.bytes);
  const reply = (body: Buffer | null, init: ResponseInit) => () =>
    new Response(body === null ? null : new Uint8Array(body), init);
  const flipped = Buffer.from(BODY.old);
  flipped[flipped.length - 1] ^= 1;
  const failures: [string, () => Response, string][] = [
    ["상태 403", reply(BODY.old, { status: 403, headers }), "상태 코드가 403"],
    ["리다이렉트", reply(null, { status: 302, headers: { Location: "https://example.com/" } }), "상태 코드가 302"],
    [
      "Content-Type",
      reply(BODY.old, { status: 200, headers: { ...headers, "Content-Type": "text/html" } }),
      "Content-Type이 text/html",
    ],
    [
      "Content-Length가 다르다",
      reply(BODY.old, { status: 200, headers: { ...headers, "Content-Length": "1414" } }),
      `Content-Length가 1414바이트입니다(목록은 ${OLD.bytes}바이트)`,
    ],
    [
      "Content-Length가 없다",
      reply(BODY.old, { status: 200, headers: { "Content-Type": headers["Content-Type"] } }),
      "Content-Length가 없습니다",
    ],
    [
      "덜 왔다",
      reply(BODY.old.subarray(0, 9), { status: 200, headers }),
      `받은 것이 9바이트입니다(목록은 ${OLD.bytes}바이트)`,
    ],
    ["빈 응답", reply(null, { status: 200, headers }), "받은 것이 0바이트"],
    ["파일 머리", reply(Buffer.alloc(OLD.bytes, "x"), { status: 200, headers }), "파일 머리가"],
    ["sha256", reply(flipped, { status: 200, headers }), "sha256이"],
  ];
  test.each(failures)("%s: 저장하지 않고 다시 시도하지 않는다", async (_, answer, reason) => {
    const text = writeManifest([{ ...OLD, sha256: sha256(BODY.old) }]);
    const result = await run(["--download"], answer);
    expect([result.code, result.calls.length]).toEqual([1, 1]);
    expect(result.output).toContain(`실패  2014/${OLD.name}: `);
    expect(result.output).toContain(reason);
    expect(result.lines.at(-1)).toBe("멈췄습니다. 받은 것 0개, 남은 것 1개");
    expect(savedFiles()).toEqual([]);
    expect(readFileSync(manifestPath, "utf8")).toBe(text);
  });

  test("zip의 머리도 본다", async () => {
    writeManifest([MIDDLE]);
    const result = await run(["--download"], () => respond(Buffer.alloc(MIDDLE.bytes, "x")));
    expect(result.code).toBe(1);
    expect(result.output).toContain("파일 머리가 PK");
  });

  test("목록보다 많이 오면 끝까지 받지 않고 끊는다", async () => {
    writeManifest([OLD]);
    let pulled = 0;
    let cancelled = false;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(OLD.bytes));
      },
      cancel() {
        cancelled = true;
      },
    });
    const result = await run(["--download"], () => new Response(endless, { status: 200, headers }));
    expect(result.code).toBe(1);
    expect(result.output).toContain("목록보다 많이 와서 끊었습니다");
    expect(pulled).toBeLessThan(5);
    expect(cancelled).toBe(true);
    expect(savedFiles()).toEqual([]);
  });

  test("네트워크 오류: 까닭을 찍고 멈춘다", async () => {
    writeManifest();
    const result = await run(["--download"], () => {
      throw new TypeError("fetch failed", { cause: new Error("read ECONNRESET") });
    });
    expect([result.code, result.calls.length]).toEqual([1, 1]);
    expect(result.output).toContain("네트워크 오류: fetch failed: read ECONNRESET");
    expect(savedFiles()).toEqual([]);
  });

  test.each(["응답이 오지 않는다", "본문이 멎는다"])("120초를 넘기면 끊는다: %s", async (what) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    writeManifest([OLD]);
    let signal: AbortSignal | null | undefined;
    let asked = () => {};
    const waiting = new Promise<void>((resolve) => (asked = resolve));
    const running = run(["--download"], (_, call) => {
      signal = call.init.signal;
      asked();
      if (what === "응답이 오지 않는다") return new Promise<Response>(() => {});
      return new Response(new ReadableStream({ pull: () => new Promise(() => {}) }), { status: 200, headers });
    });
    await waiting;
    await vi.advanceTimersByTimeAsync(REQUEST_LIMIT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await running;
    expect(REQUEST_LIMIT_MS).toBe(120_000);
    expect(result.code).toBe(1);
    expect(result.output).toContain("시간 넘김: 120초");
    expect(signal?.aborted).toBe(true);
    expect(savedFiles()).toEqual([]);
  });

  test("셋 가운데 둘째에서 실패하면 요청은 2번이고, 다시 돌리면 남은 2번만 요청한다", async () => {
    writeManifest();
    const first = await run(["--download"], (seq) =>
      seq === 22 ? new Response("막힘", { status: 429 }) : respond(BODIES.get(seq)!),
    );
    expect(first.code).toBe(1);
    expect(first.events).toEqual(["요청 33", "쉼", "요청 22"]);
    expect(first.output).toContain(`실패  2015/${MIDDLE.name}: 상태 코드가 429`);
    expect(first.lines.at(-1)).toBe("멈췄습니다. 받은 것 1개, 남은 것 2개");
    expect(savedFiles()).toEqual([RECENT.name]);
    expect(recorded()).toEqual([null, null, sha256(BODY.recent)]);

    const second = await run(["--download"]);
    expect(second.code).toBe(0);
    expect(second.events).toEqual(["요청 22", "쉼", "요청 11"]);
    expect(recorded()).toEqual([sha256(BODY.old), sha256(BODY.middle), sha256(BODY.recent)]);
  });
});

describe("fillSha256", () => {
  const hash = "0".repeat(64);
  test("여러 줄로 적힌 목록에서도 그 자리만 바꾼다", () => {
    const text = JSON.stringify(manifestOf([OLD, MIDDLE]), null, 2);
    const wanted = JSON.stringify(manifestOf([OLD, { ...MIDDLE, sha256: hash }]), null, 2);
    expect(fillSha256(text, 22, hash)).toBe(wanted);
  });

  test("있던 값은 바꾸지 않고, 없는 번호는 던진다", () => {
    const text = JSON.stringify(manifestOf([{ ...OLD, sha256: "1".repeat(64) }]));
    expect(() => fillSha256(text, 11, hash)).toThrow("fileSeq 11");
    expect(() => fillSha256(text, 1, hash)).toThrow("fileSeq 1");
  });
});
