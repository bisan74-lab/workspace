import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isRecord, show } from "../lib/content/fields.ts";
import {
  type CheckedContent,
  checkExamsFolder,
  CONTENT_KINDS,
  type ContentKind,
  type FolderEntry,
} from "../lib/content/folder.ts";
import { readFigures } from "../lib/content/figures.ts";
import {
  type ContentError,
  validateAnswersFile,
  validateExamDefinition,
  validateSessionFile,
} from "../lib/content/index.ts";
import {
  type StructureFile,
  type StructurePdf,
  validateStructureFile,
} from "../lib/content/structure.ts";

// 교시 파일·정답 파일·종목 정의와 구조 요약을 디스크에서 읽는 일. 명령(scripts/content-check.ts,
// content-structure.ts, content-diff.ts, content-merge.ts)과 테스트가 같이 쓴다.
// 파일을 읽으므로 화면 쪽 코드(lib/)에 두지 않는다.

/** 저장소 루트. */
export const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/**
 * 실제 콘텐츠 자리(회차 폴더). 교시 파일 `content/exams/<종목>/<연도>/<차수>-<교시>.json`,
 * 정답 파일 `content/exams/<종목>/<연도>/answers.json`, 종목 정의 `content/exams/<종목>/exam.json`.
 */
export const EXAMS_DIR = path.join(REPO_ROOT, "content", "exams");

/**
 * 구조 요약 자리. zip이 하나인 회차는 `content/structure/<종목>/<연도>.json`, 교시마다 zip이 따로인 회차는
 * `<연도>-<차수>-<교시>.json`이다. 찾는 것은 파일 이름이 아니라 `sha256`과 PDF 이름이다.
 */
export const STRUCTURE_DIR = path.join(REPO_ROOT, "content", "structure");

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** 폴더 아래의 모든 `.json` 파일(하위 폴더 포함)을 경로 순으로 돌려준다. 폴더가 없으면 빈 배열. */
export function listJsonFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") return [];
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listJsonFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(full);
    }
  }
  return files.sort();
}

const READ_FAILURES: Record<string, string | undefined> = {
  ENOENT: "파일이 없습니다",
  EISDIR: "파일이 아니라 폴더입니다",
  EACCES: "읽을 권한이 없습니다",
};

export type JsonRead = { ok: true; data: unknown } | { ok: false; reason: string };

/** 파일을 읽어 JSON으로 푼다. 읽지 못했거나 JSON이 아니면 까닭을 한 줄로 돌려준다(던지지 않는다). */
export function readJsonAt(filePath: string): JsonRead {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    const code = errorCode(error);
    const known = code === undefined ? undefined : READ_FAILURES[code];
    return { ok: false, reason: known ?? `읽지 못했습니다(${code ?? "알 수 없는 오류"})` };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `JSON으로 읽을 수 없습니다(${detail})` };
  }
}

/**
 * 파일 하나를 교시 파일로 검사해 오류 줄을 돌려준다. 맞으면 빈 배열이다.
 * 줄은 `<파일 경로>: <path>: <메시지>` 꼴이고, 파일 경로는 `shownPath`를 그대로 쓴다.
 * 읽지 못했거나 JSON이 아니면 path 자리에 `(파일)`을 적는다.
 */
export function checkSessionFileAt(filePath: string, shownPath: string = filePath): string[] {
  const read = readJsonAt(filePath);
  if (!read.ok) return [`${shownPath}: (파일): ${read.reason}`];
  const result = validateSessionFile(read.data);
  if (result.ok) return [];
  return result.errors.map((error) => `${shownPath}: ${error.path}: ${error.message}`);
}

/** 파일에 적힌 `kind`가 세 종류 가운데 하나이면 그 값, 아니면 null. */
export function contentKindOf(data: unknown): ContentKind | null {
  if (!isRecord(data)) return null;
  return CONTENT_KINDS.find((kind) => kind === data.kind) ?? null;
}

type KindCheck = { errors: ContentError[] } & CheckedContent;

/**
 * JSON으로 푼 값을 `kind`로 갈라 그 종류의 검증기로 본다(`session`·`answers`·`exam`).
 * `kind`가 없거나 다른 값이면 오류 한 줄이다(어느 형식으로 볼지 알 수 없어 더 보지 않는다).
 * 객체가 아닌 값은 교시 파일의 검증기가 내는 `(맨 위)` 한 줄 그대로다.
 */
function checkByKind(data: unknown): KindCheck {
  const kind = contentKindOf(data);
  if (kind === "session") {
    const result = validateSessionFile(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (kind === "answers") {
    const result = validateAnswersFile(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (kind === "exam") {
    const result = validateExamDefinition(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (!isRecord(data)) {
    const result = validateSessionFile(data);
    return { kind: null, value: null, errors: result.ok ? [] : result.errors };
  }
  const list = CONTENT_KINDS.map((name) => JSON.stringify(name)).join(", ");
  const message = Object.hasOwn(data, "kind")
    ? `${list} 가운데 하나여야 합니다(지금 ${show(data.kind)})`
    : `필요한 키가 없습니다(${list} 가운데 하나를 적습니다)`;
  return { kind: null, value: null, errors: [{ path: "kind", message }] };
}

/**
 * 파일 하나를 `kind`에 맞는 형식(교시 파일·정답 파일·종목 정의)으로 검사해 오류 줄을 돌려준다. 맞으면 빈 배열이다.
 * 줄의 꼴은 `checkSessionFileAt`과 같다. 교시 파일(`kind: "session"`)에 대한 줄은 `checkSessionFileAt`과 한 글자도 다르지 않다.
 */
export function checkContentFileAt(filePath: string, shownPath: string = filePath): string[] {
  const read = readJsonAt(filePath);
  if (!read.ok) return [`${shownPath}: (파일): ${read.reason}`];
  return checkByKind(read.data).errors.map((error) => `${shownPath}: ${error.path}: ${error.message}`);
}

/** 회차 폴더 검사에서 나온 오류 줄 하나. `shown`은 그 줄이 가리키는 파일의 경로(줄의 머리)다. */
export interface ExamsDirLine {
  shown: string;
  line: string;
}

export interface ExamsDirCheck {
  /** 검사한 파일(폴더 아래의 모든 `.json`)을 보일 경로. */
  files: string[];
  /** 오류 줄. 파일마다의 형식 오류가 파일 순서대로 먼저 오고, 폴더 교차 검사의 줄이 뒤에 온다. */
  problems: ExamsDirLine[];
  /** 오류가 아닌 알림 줄(옮기는 중인 회차). `알림: <폴더 경로>: <메시지>` 꼴이다. */
  notices: string[];
}

/**
 * 회차 폴더 하나를 검사한다: 그 아래의 모든 `.json`을 `kind`에 맞는 형식으로 보고,
 * 교시 파일이 가리키는 그림 파일(lib/content/figures.ts)을 보고,
 * 폴더 교차 검사(lib/content/folder.ts: 자리, 종목 정의, 교시 파일과 정답 파일의 짝)를 한다.
 * `npm run content:check`를 인자 없이 돌릴 때와 tests/content/exams.test.ts가 `content/exams/`에 이것을 부른다.
 * 폴더를 매개변수로 받으므로 테스트는 임시 폴더에 지어낸 회차를 두고 부른다.
 * 줄의 파일 경로는 `shownDir` 아래의 경로로 적는다(기본은 저장소 루트에서 본 `dir`).
 */
export function checkExamsDir(
  dir: string = EXAMS_DIR,
  shownDir: string = path.relative(REPO_ROOT, dir),
): ExamsDirCheck {
  const shownAt = (segments: readonly string[]) => path.join(shownDir, ...segments);
  const files: string[] = [];
  const problems: ExamsDirLine[] = [];
  const entries: FolderEntry[] = [];
  for (const file of listJsonFiles(dir)) {
    const segments = path.relative(dir, file).split(path.sep);
    const shown = shownAt(segments);
    files.push(shown);
    const read = readJsonAt(file);
    if (!read.ok) {
      problems.push({ shown, line: `${shown}: (파일): ${read.reason}` });
      entries.push({ segments, kind: null, value: null });
      continue;
    }
    const { errors, ...body } = checkByKind(read.data);
    if (body.kind === "session" && body.value !== null) {
      errors.push(...readFigures(body.value, path.dirname(file)).errors);
    }
    for (const error of errors) {
      problems.push({ shown, line: `${shown}: ${error.path}: ${error.message}` });
    }
    entries.push({ segments, ...body });
  }
  const folder = checkExamsFolder(entries);
  for (const problem of folder.problems) {
    const shown = shownAt(problem.segments);
    problems.push({ shown, line: `${shown}: ${problem.path}: ${problem.message}` });
  }
  const notices = folder.notices.map(
    (notice) => `알림: ${shownAt(notice.segments)}: ${notice.message}`,
  );
  return { files, problems, notices };
}

export type StructureLookup =
  | { ok: true; file: string; structure: StructureFile; pdf: StructurePdf }
  | { ok: false; reason: string };

/**
 * `dir` 아래의 구조 요약 가운데 받은 파일의 SHA-256이 `sha256`이고 그 안에 `pdfName`이 있는 것을 찾는다.
 * 요약 파일이 형식에 어긋나면 찾지 못한 것으로 치지 않고 그 까닭을 돌려준다(조용히 건너뛰지 않는다).
 */
export function findStructure(sha256: string, pdfName: string, dir: string = STRUCTURE_DIR): StructureLookup {
  const files = listJsonFiles(dir);
  let sameDownload: string | null = null;
  for (const file of files) {
    const shown = path.relative(REPO_ROOT, file);
    const read = readJsonAt(file);
    if (!read.ok) return { ok: false, reason: `구조 요약 ${shown}: ${read.reason}` };
    const result = validateStructureFile(read.data);
    if (!result.ok) {
      const first = result.errors[0];
      return {
        ok: false,
        reason: `구조 요약 ${shown}이 형식에 어긋납니다(${result.errors.length}건. 첫 오류: ${first.path}: ${first.message})`,
      };
    }
    if (result.value.sha256 !== sha256) continue;
    sameDownload = shown;
    const pdf = result.value.pdfs.find((candidate) => candidate.pdf === pdfName);
    if (pdf !== undefined) return { ok: true, file, structure: result.value, pdf };
  }
  const where = path.relative(REPO_ROOT, dir);
  if (sameDownload !== null) {
    return {
      ok: false,
      reason: `구조 요약 ${sameDownload}에 source.pdf와 이름이 같은 PDF가 없습니다(${pdfName})`,
    };
  }
  return {
    ok: false,
    reason: `${where}/ 아래의 구조 요약 ${files.length}개 가운데 source.sha256이 같은 것이 없습니다(${sha256}). scripts/py/page_structure.py로 먼저 만듭니다(docs/transcription.md)`,
  };
}
