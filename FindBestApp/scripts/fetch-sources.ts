import { createHash } from "node:crypto";
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  checkOneOf,
  expectObject,
  readInt,
  readName,
  type Report,
  reporter,
  show,
} from "../lib/content/fields.ts";
import type { ContentError } from "../lib/content/index.ts";
import { readJsonAt } from "./content-files.ts";

// 큐넷 자료실의 원본(문제지 zip, 최종정답 PDF)을 목록대로 받는 일. 명령은 ./fetch-exams.ts다.
// 목록(content/sources/<종목>.json)에 있는 것만 받는다. 게시판을 훑지 않고, 받은 파일의 안을 열지 않고,
// 저장 폴더를 훑지 않는다(목록에 있는 경로만 본다).
// fetch·쉬는 함수·저장 폴더·목록 경로를 모두 밖에서 받으므로 테스트는 네트워크 없이 돈다.

export const FIRST_YEAR = 2014;
export const LAST_YEAR = 2026;
export const BOARDS = ["기출문제", "최종정답"] as const;

/** 앞 응답을 다 받은 뒤 다음 요청까지 쉬는 시간. 1.5초 이상이어야 하고, 타이머가 조금 일찍 깨는 몫을 더했다. */
export const REST_MS = 1_600;
/** 요청 하나(응답을 다 받을 때까지)의 한도. */
export const REQUEST_LIMIT_MS = 120_000;

const ENDPOINT = "https://www.q-net.or.kr/cst003.do";
// Node의 fetch는 압축을 스스로 청하고 풀어서, 압축돼 오면 Content-Length와 받은 바이트가 달라진다. 그래서 identity를 적는다.
const REQUEST_HEADERS = { "User-Agent": "fetch-script/1.0", "Accept-Encoding": "identity" };

export interface SourceFile {
  year: number;
  board: (typeof BOARDS)[number];
  artlSeq: number;
  fileSeq: number;
  name: string;
  bytes: number;
  /** 받은 파일의 SHA-256. 아직 받지 않았으면 null. */
  sha256: string | null;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface FetchDeps {
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  /** 저장 폴더. 파일은 그 아래 `<연도>/<파일 이름>`에 둔다. */
  rawDir: string;
  manifestPath: string;
  say: (line: string) => void;
}

// ---- 목록 ----

const SHA256 = /^[0-9a-f]{64}$/;

function checkFileName(report: Report, name: string, where: string): void {
  if (/[/\\\p{Cc}]/u.test(name) || name.includes("..")) {
    report(where, `/, \\, .., 제어 문자를 넣을 수 없습니다(지금 ${show(name)})`);
  } else if (!/.\.(?:zip|pdf)$/.test(name)) {
    report(where, `.zip이나 .pdf로 끝나야 합니다(지금 ${show(name)})`);
  }
}

/** 목록을 검사한다. 하나라도 어긋나면 `files`를 쓰지 않는다. */
export function validateSources(data: unknown): { files: SourceFile[]; errors: ContentError[] } {
  const errors: ContentError[] = [];
  const report = reporter(errors);
  const root = expectObject(report, data, "", ["exam", "source", "license", "licenseCheckedOn", "files"]);
  if (root === null) return { files: [], errors };
  checkOneOf(report, root, "", "exam", ["gongin"]);
  readName(report, root, "", "source");
  checkOneOf(report, root, "", "license", ["공공누리 제1유형"]);
  const checkedOn = readName(report, root, "", "licenseCheckedOn");
  if (checkedOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(checkedOn)) {
    report("licenseCheckedOn", `YYYY-MM-DD 꼴이어야 합니다(지금 ${show(checkedOn)})`);
  }
  if (!Array.isArray(root.files)) {
    if (Object.hasOwn(root, "files")) report("files", `배열이어야 합니다(지금 ${show(root.files)})`);
    return { files: [], errors };
  }
  const seenSeq = new Set<number>();
  const seenPath = new Set<string>();
  root.files.forEach((value: unknown, index) => {
    const where = `files[${index}]`;
    const file = expectObject(report, value, where, [
      "year",
      "board",
      "artlSeq",
      "fileSeq",
      "name",
      "bytes",
      "sha256",
    ]);
    if (file === null) return;
    const year = readInt(report, file, where, "year", FIRST_YEAR);
    if (year !== undefined && year > LAST_YEAR) {
      report(`${where}.year`, `${LAST_YEAR} 이하여야 합니다(지금 ${year})`);
    }
    checkOneOf(report, file, where, "board", BOARDS);
    readInt(report, file, where, "artlSeq", 1);
    const fileSeq = readInt(report, file, where, "fileSeq", 1);
    if (fileSeq !== undefined) {
      if (seenSeq.has(fileSeq)) report(`${where}.fileSeq`, `앞에 나온 번호입니다(${fileSeq})`);
      seenSeq.add(fileSeq);
    }
    const name = readName(report, file, where, "name");
    if (name !== undefined) {
      checkFileName(report, name, `${where}.name`);
      const saved = `${year}/${name}`;
      if (seenPath.has(saved)) report(`${where}.name`, `앞에 나온 저장 경로입니다(${saved})`);
      seenPath.add(saved);
    }
    readInt(report, file, where, "bytes", 1);
    const sha256 = file.sha256;
    if (sha256 !== undefined && sha256 !== null && !(typeof sha256 === "string" && SHA256.test(sha256))) {
      report(`${where}.sha256`, `null이거나 소문자 16진수 64자리여야 합니다(지금 ${show(sha256)})`);
    }
  });
  return { files: errors.length === 0 ? (root.files as SourceFile[]) : [], errors };
}

/**
 * 목록의 글에서 `fileSeq` 줄의 `sha256`만 `null`에서 `sha256`으로 바꾼 글을 돌려준다. 나머지는 한 글자도 바꾸지 않는다.
 * 이미 값이 있거나 자리를 하나로 정할 수 없으면 던진다.
 */
export function fillSha256(text: string, fileSeq: number, sha256: string): string {
  const objects = Array.from(text.matchAll(/\{[^{}]*\}/g)).filter((match) =>
    new RegExp(`"fileSeq":\\s*${fileSeq}\\s*[,}]`).test(match[0]),
  );
  const empty = /("sha256":\s*)null(?=\s*[,}])/;
  if (objects.length !== 1 || !empty.test(objects[0][0])) {
    throw new Error(`목록에서 fileSeq ${fileSeq}의 빈 sha256 자리를 찾지 못했습니다`);
  }
  const [object] = objects;
  const filled = object[0].replace(empty, `$1"${sha256}"`);
  return text.slice(0, object.index) + filled + text.slice(object.index + object[0].length);
}

function recordSha256(manifestPath: string, fileSeq: number, sha256: string): void {
  const text = fillSha256(readFileSync(manifestPath, "utf8"), fileSeq, sha256);
  const temporary = `${manifestPath}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, manifestPath);
}

// ---- 이미 있는 파일 ----

export type FileState =
  | { kind: "있음" }
  | { kind: "있음(해시 없음)"; sha256: string }
  | { kind: "받을 것" }
  | { kind: "어긋남"; reason: string };

const count = (value: number) => value.toLocaleString("en-US");
const shownPath = (file: SourceFile) => `${file.year}/${file.name}`;
const savedPath = (rawDir: string, file: SourceFile) => path.join(rawDir, String(file.year), file.name);

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // Node의 fetch는 까닭(ECONNRESET 등)을 cause에 넣고 메시지는 "fetch failed"뿐이다.
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

/** 디스크에 있는 파일의 크기·머리·해시를 목록과 견준다. 받은 `.part`와 이미 있던 파일을 같은 눈으로 본다. */
function inspect(filePath: string, file: SourceFile): { sha256: string } | { reason: string } {
  const stat = statSync(filePath);
  if (!stat.isFile()) return { reason: "파일이 아닙니다" };
  if (stat.size !== file.bytes) {
    return { reason: `크기가 ${count(stat.size)}바이트입니다(목록은 ${count(file.bytes)}바이트)` };
  }
  const data = readFileSync(filePath);
  const [magic, shown] = file.name.endsWith(".zip") ? ["PK\x03\x04", "PK\\x03\\x04"] : ["%PDF-", "%PDF-"];
  if (data.toString("latin1", 0, magic.length) !== magic) {
    return { reason: `파일 머리가 ${shown}가 아닙니다` };
  }
  const sha256 = createHash("sha256").update(data).digest("hex");
  if (file.sha256 !== null && sha256 !== file.sha256) {
    return { reason: `sha256이 ${sha256}입니다(목록은 ${file.sha256})` };
  }
  return { sha256 };
}

export function stateOf(rawDir: string, file: SourceFile): FileState {
  const target = savedPath(rawDir, file);
  try {
    // 끊어진 심볼릭 링크도 "있는 것"으로 본다(덮어쓰지 않는다).
    if (lstatSync(target, { throwIfNoEntry: false }) === undefined) return { kind: "받을 것" };
    const result = inspect(target, file);
    if ("reason" in result) return { kind: "어긋남", reason: result.reason };
    return file.sha256 === null ? { kind: "있음(해시 없음)", sha256: result.sha256 } : { kind: "있음" };
  } catch (error) {
    return { kind: "어긋남", reason: `읽지 못했습니다(${describeError(error)})` };
  }
}

// ---- 받기 ----

export function downloadUrl(file: SourceFile): string {
  const params: [string, string | number][] = [
    ["id", "cst00302s01"],
    ["gSite", "L"],
    ["gId", "08"],
    ["fileCode", "R001"],
    ["filePath", `bbs/Q004/Q004_${file.fileSeq}`],
    ["fileName", file.name],
    ["fileSeq", file.fileSeq],
    ["artlSeq", file.artlSeq],
    ["href", 0],
  ];
  // URLSearchParams는 공백을 +로 적으므로 쓰지 않는다.
  return `${ENDPOINT}?${params.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("&")}`;
}

/** 까닭을 알고 멈추는 실패. 메시지를 그대로 찍는다. */
class FetchFailure extends Error {}

function checkHead(response: Response, file: SourceFile): void {
  if (response.status !== 200) throw new FetchFailure(`상태 코드가 ${response.status}입니다(200이어야 합니다)`);
  const type = response.headers.get("content-type");
  if (type === null || !type.toLowerCase().startsWith("application/octet-stream")) {
    throw new FetchFailure(`Content-Type이 ${type ?? "없음"}입니다(application/octet-stream이어야 합니다)`);
  }
  const length = response.headers.get("content-length");
  if (length !== String(file.bytes)) {
    const shown = length === null ? "없습니다" : `${length}바이트입니다`;
    throw new FetchFailure(`Content-Length가 ${shown}(목록은 ${count(file.bytes)}바이트)`);
  }
}

/** 한 파일을 청해 열어 둔 `.part`에 쓴다. 목록보다 많이 오면 그 자리에서 끊는다. */
async function requestInto(fd: number, file: SourceFile, fetchLike: FetchLike): Promise<void> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new FetchFailure(`시간 넘김: ${REQUEST_LIMIT_MS / 1000}초 안에 다 받지 못했습니다`)),
      REQUEST_LIMIT_MS,
    );
  });
  const network = async <T>(work: Promise<T>): Promise<T> => {
    try {
      return await Promise.race([work, limit]);
    } catch (error) {
      if (error instanceof FetchFailure) throw error;
      throw new FetchFailure(`네트워크 오류: ${describeError(error)}`);
    }
  };
  try {
    const response = await network(
      fetchLike(downloadUrl(file), {
        method: "GET",
        headers: REQUEST_HEADERS,
        redirect: "manual",
        signal: controller.signal,
      }),
    );
    checkHead(response, file);
    const reader = response.body?.getReader();
    let received = 0;
    while (reader !== undefined) {
      const { done, value } = await network(reader.read());
      if (done) break;
      received += value.byteLength;
      if (received > file.bytes) {
        reader.cancel().catch(() => undefined);
        throw new FetchFailure(
          `목록보다 많이 와서 끊었습니다(받은 것 ${count(received)}바이트, 목록은 ${count(file.bytes)}바이트)`,
        );
      }
      writeFileSync(fd, value);
    }
    if (received !== file.bytes) {
      throw new FetchFailure(`받은 것이 ${count(received)}바이트입니다(목록은 ${count(file.bytes)}바이트)`);
    }
  } finally {
    clearTimeout(timer);
    // 중간에 멈췄으면 남은 응답을 끊는다. 다 받았으면 아무 일도 없다.
    controller.abort();
  }
}

/** 한 파일을 받아 확인하고 제자리에 둔 뒤 해시를 돌려준다. 실패하면 `.part`를 지우고 던진다. */
async function downloadFile(file: SourceFile, deps: FetchDeps): Promise<string> {
  const target = savedPath(deps.rawDir, file);
  const part = `${target}.part`;
  mkdirSync(path.dirname(target), { recursive: true });
  rmSync(part, { force: true }); // 앞 실행이 강제로 꺼져 남은 것
  try {
    const fd = openSync(part, "wx");
    try {
      await requestInto(fd, file, deps.fetch);
    } finally {
      closeSync(fd);
    }
    const result = inspect(part, file);
    if ("reason" in result) throw new FetchFailure(`받은 것의 ${result.reason}`);
    renameSync(part, target);
    return result.sha256;
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
}

// ---- 명령 ----

const USAGE = "쓰는 법: npm run content:fetch [-- --download]";

/**
 * 명령 하나를 돌리고 종료 코드를 돌려준다.
 * 0 어긋난 것 없음(`--download`이면 모두 받음) / 1 어긋남이 있거나 받다가 실패함 / 2 인자나 목록이 잘못됨.
 */
export async function runFetchCommand(args: readonly string[], deps: FetchDeps): Promise<number> {
  const { rawDir, manifestPath, say } = deps;
  const download = args.length === 1 && args[0] === "--download";
  if (args.length > 0 && !download) {
    say(`모르는 인자입니다: ${args.join(" ")}\n${USAGE}`);
    return 2;
  }

  const read = readJsonAt(manifestPath);
  if (!read.ok) {
    say(`${manifestPath}: ${read.reason}`);
    return 2;
  }
  const { files, errors } = validateSources(read.data);
  if (errors.length > 0) {
    for (const error of errors) say(`${manifestPath}: ${error.path}: ${error.message}`);
    say(`목록에 어긋난 곳이 ${errors.length}건 있어 아무것도 하지 않았습니다`);
    return 2;
  }

  // 최근 연도부터. 같은 연도 안에서는 목록의 차례 그대로다.
  const checked = files
    .toSorted((a, b) => b.year - a.year)
    .map((file) => ({ file, state: stateOf(rawDir, file) }));
  for (const { file, state } of checked) {
    const tail = state.kind === "어긋남" ? `: ${state.reason}` : ` (${count(file.bytes)}바이트)`;
    say(`${state.kind}  ${shownPath(file)}${tail}`);
  }
  const wanted = checked.filter(({ state }) => state.kind === "받을 것").map(({ file }) => file);
  const wrong = checked.filter(({ state }) => state.kind === "어긋남").length;
  const wantedBytes = wanted.reduce((sum, file) => sum + file.bytes, 0);
  say(
    `있음 ${checked.length - wanted.length - wrong}개, 받을 것 ${wanted.length}개, ${count(wantedBytes)}바이트` +
      (wrong > 0 ? `, 어긋남 ${wrong}개` : ""),
  );
  if (!download) return wrong > 0 ? 1 : 0;
  if (wrong > 0) {
    say("어긋난 파일이 있어 요청을 보내지 않았습니다. 그 파일은 그대로 두었습니다");
    return 1;
  }

  let received = 0;
  let current = "";
  try {
    for (const { file, state } of checked) {
      if (state.kind !== "있음(해시 없음)") continue;
      current = shownPath(file);
      recordSha256(manifestPath, file.fileSeq, state.sha256);
      say(`해시 적음  ${current}`);
    }
    for (const [index, file] of wanted.entries()) {
      if (index > 0) await deps.sleep(REST_MS);
      current = shownPath(file);
      const sha256 = await downloadFile(file, deps);
      received += 1;
      recordSha256(manifestPath, file.fileSeq, sha256);
      say(`받음  ${current} (${count(file.bytes)}바이트)`);
    }
  } catch (error) {
    say(`실패  ${current}: ${describeError(error)}`);
    say(`멈췄습니다. 받은 것 ${received}개, 남은 것 ${wanted.length - received}개`);
    return 1;
  }
  say(`받은 것 ${received}개, 남은 것 0개`);
  return 0;
}
