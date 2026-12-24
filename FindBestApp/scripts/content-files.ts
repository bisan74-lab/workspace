import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateSessionFile } from "../lib/content/index.ts";
import {
  type StructureFile,
  type StructurePdf,
  validateStructureFile,
} from "../lib/content/structure.ts";

// 교시 파일과 구조 요약을 디스크에서 읽는 일. 명령(scripts/content-check.ts, content-structure.ts,
// content-diff.ts)과 테스트가 같이 쓴다. 파일을 읽으므로 화면 쪽 코드(lib/)에 두지 않는다.

/** 저장소 루트. */
export const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** 실제 콘텐츠 자리. `content/exams/<종목>/<연도>/<차수>-<교시>.json`. */
export const EXAMS_DIR = path.join(REPO_ROOT, "content", "exams");

/** 구조 요약 자리. `content/structure/<종목>/<연도>.json`. */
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
