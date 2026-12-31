import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { ChoiceFigure, FigureBlock } from "../lib/content/types.ts";

// 시험에 쓰는 지어낸 그림. 파일로 두지 않고 그때 만든다. Vitest와 Playwright(CommonJS로 읽는다)가 같이 쓴다.

/** 지어낸 회색 PNG: 흰 바탕에 검은 테두리와 빗금. `seed`가 다르면 다른 그림이다. */
export function fakePng(width = 840, height = 360, seed = 0): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // 픽셀마다 8비트 회색
  // 줄마다 첫 바이트는 거르개 번호 0이다.
  const rows = Buffer.alloc((width + 1) * height, 255);
  for (let y = 0; y < height; y += 1) {
    rows[y * (width + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const edge = x < 4 || y < 4 || x >= width - 4 || y >= height - 4;
      if (edge || (x * 7 + y * y + seed) % 97 === 0) rows[y * (width + 1) + 1 + x] = 0;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const FIGURE_ALT = "가마을(인구: 3천 명). 나시장(넓이: 70제곱미터). 가마을과 나시장을 잇는 선: 4km.";

const sha256Of = (png: Buffer) => createHash("sha256").update(png).digest("hex");

/** 그림 파일을 가리키는 블록. */
export function figureBlock(png: Buffer, file = "1-1-1.png", alt = FIGURE_ALT): FigureBlock {
  return { type: "figure", file, sha256: sha256Of(png), alt };
}

/** 보기 그림 다섯의 `alt`. 모양만 적는다. */
export const CHOICE_ALTS = [
  "원 안에 글자 Z.",
  "물결 모양의 선 하나.",
  "사각형 안에 빗금 하나.",
  "세로선 둘 사이에 점 하나.",
  "삼각형 위에 놓인 가로선 하나.",
];

/** 보기에 그림이 있는 두 꼴의 그림 크기. `가`는 글과 그림, `나`는 그림만 있다. */
const CHOICE_SIZES = {
  가: [[130, 145], [150, 110], [190, 120], [140, 130], [170, 115]],
  나: Array.from({ length: 5 }, () => [570, 85]),
} as const;

/**
 * 보기에 그림이 있는 문항의 보기, 그림을 가리키는 값, 그림의 바이트. 파일 이름은 `<교시>-<번호>-<보기>.png`다.
 * `mark`는 글과 `alt`의 끝에 붙어 다른 회차의 것과 가른다. `seed`가 다르면 그림도 다르다.
 */
export function figuredChoices(kind: "가" | "나", number: number, { session = "1-1", mark = "", seed = 0 } = {}) {
  const pngs = CHOICE_SIZES[kind].map(([width, height], i) => fakePng(width, height, seed + i + 1));
  const choiceFigures: ChoiceFigure[] = pngs.map((png, i) => ({
    file: `${session}-${number}-${i + 1}.png`,
    sha256: sha256Of(png),
    alt: `${CHOICE_ALTS[i]}${mark}`,
  }));
  const choices = pngs.map((_, i) => (kind === "나" ? "" : `지어낸 보기 이름${i + 1}${mark}`));
  return { choices, choiceFigures, pngs };
}
