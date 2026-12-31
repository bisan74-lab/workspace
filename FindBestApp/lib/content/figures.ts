import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ChoiceFigure, ContentError, Question, SessionFile } from "./types.ts";

// 문항 안의 그림(`figure` 블록과 보기의 `choiceFigures`)이 가리키는 PNG 파일을 읽고 보는 일(C-2l). 그림은 교시 파일과 같은 폴더에 있다.
// 검사 명령(scripts/content-files.ts)과 화면의 읽기 계층(lib/exams/read-folder.ts)이 같이 쓴다. 그래서 두 쪽의 오류 줄이 같다.
// 파일을 읽으므로 `index.ts`에서 내보내지 않는다. 파일 이름이 폴더 안의 이름인지는 검증기(./validate.ts)가 먼저 본다.

/** 화면이 그릴 그림 하나. 바이트가 `src` 안에 다 들어 있어 따로 받을 주소가 없다. */
export interface FigureImage {
  /** `data:image/png;base64,…` */
  src: string;
  /** PNG 머리에 적힌 픽셀 수. */
  width: number;
  height: number;
}

/** 한 교시의 그림들. 열쇠는 그림의 `file`이다. */
export type FigureImages = ReadonlyMap<string, FigureImage>;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG 머리(표식 8바이트와 첫 조각 `IHDR`)에서 크기를 읽는다. PNG가 아니면 null. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width === 0 || height === 0 ? null : { width, height };
}

/** 폴더 안의 보통 파일만 읽는다(다른 곳을 가리키는 링크는 읽지 않는다). 읽지 못하면 까닭을 돌려준다. */
function readBytes(file: string): Buffer | string {
  try {
    if (!lstatSync(file).isFile()) return "그림이 보통 파일이 아닙니다";
    return readFileSync(file);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "알 수 없는 오류";
    return code === "ENOENT" ? "그림 파일이 없습니다" : `그림 파일을 읽지 못했습니다(${code})`;
  }
}

/** 문항의 그림 전부(블록의 그림, 보기의 그림 차례)와 문항 안의 자리. */
function questionFigures(question: Question): [place: string, figure: ChoiceFigure][] {
  const found: [string, ChoiceFigure][] = [];
  question.blocks.forEach((block, b) => {
    if (block.type === "figure") found.push([`blocks[${b}]`, block]);
  });
  if (question.choiceHeaders === undefined) {
    question.choiceFigures?.forEach((figure, c) => found.push([`choiceFigures[${c}]`, figure]));
  }
  return found;
}

/** 형식 검사를 통과한 교시 파일의 그림을 모두 읽는다. `dir`은 그 교시 파일이 있는 폴더다. */
export function readFigures(session: SessionFile, dir: string): { images: FigureImages; errors: ContentError[] } {
  const images = new Map<string, FigureImage>();
  const errors: ContentError[] = [];
  session.questions.forEach((question, q) => {
    for (const [place, figure] of questionFigures(question)) {
      const report = (key: "file" | "sha256", message: string) =>
        errors.push({ path: `questions[${q}].${place}.${key}`, message: `${question.number}번: ${message}` });
      const bytes = readBytes(path.join(dir, figure.file));
      if (typeof bytes === "string") {
        report("file", `${bytes}(교시 파일과 같은 폴더의 ${figure.file})`);
        continue;
      }
      const size = pngSize(bytes);
      if (size === null) report("file", `PNG 파일이 아닙니다(${figure.file})`);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (sha256 !== figure.sha256) report("sha256", `그림 파일 ${figure.file}의 SHA-256과 다릅니다(파일은 ${sha256})`);
      if (size !== null) images.set(figure.file, { src: `data:image/png;base64,${bytes.toString("base64")}`, ...size });
    }
  });
  return { images, errors };
}
