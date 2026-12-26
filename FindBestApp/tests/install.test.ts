import { readFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { afterEach, expect, test, vi } from "vitest";
import manifest from "@/app/manifest";
import { SITE_DESCRIPTION, SITE_NAME, SITE_SHORT_NAME } from "@/lib/site";

// 설치(W-7a): manifest, 아이콘, 파비콘. 그림은 커밋한 파일을 그대로 읽는다.

const read = (file: string) => readFileSync(path.join(process.cwd(), file));

const PNG_SIGNATURE = "89504e470d0a1a0a";
/** PNG의 색 꼴. 2는 알파가 없는 RGB, 6은 RGBA다. */
const RGB = 2;
const RGBA = 6;

interface Png {
  width: number;
  height: number;
  /** 가로세로 자리의 [빨강, 초록, 파랑, 알파]. */
  at: (x: number, y: number) => number[];
}

/** 8비트 RGB·RGBA PNG를 푼다. 다른 꼴이면 던진다. */
function decodePng(file: Buffer): Png {
  expect(file.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const [depth, color, , , interlace] = file.subarray(24, 29);
  if (depth !== 8 || (color !== RGB && color !== RGBA) || interlace !== 0) throw new Error("읽지 못하는 PNG다");
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    const type = file.toString("latin1", at + 4, at + 8);
    if (type === "tRNS") throw new Error("투명한 색이 있다");
    if (type === "IDAT") parts.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(parts));
  const bytes = color === RGB ? 3 : 4;
  const stride = width * bytes;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const kind = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bytes ? pixels[y * stride + i - bytes] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const corner = y > 0 && i >= bytes ? pixels[(y - 1) * stride + i - bytes] : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][kind];
      pixels[y * stride + i] = raw[y * (stride + 1) + 1 + i] + guess;
    }
  }
  return {
    width,
    height,
    at: (x, y) => {
      const from = y * stride + x * bytes;
      return [...pixels.subarray(from, from + 3), color === RGBA ? pixels[from + 3] : 255];
    },
  };
}

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [a, b, c] = [left, up, corner].map((value) => Math.abs(guess - value));
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

/** 모든 점이 불투명한지와, 바탕(왼쪽 위 점)과 다른 점이 가운데에서 가장 먼 거리(너비에 대한 비율). */
function measure({ width, height, at }: Png): { opaque: boolean; reach: number } {
  const back = at(0, 0).join();
  let opaque = true;
  let reach = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = at(x, y);
      if (color[3] !== 255) opaque = false;
      if (color.join() !== back) reach = Math.max(reach, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) / width);
    }
  }
  return { opaque, reach };
}

afterEach(() => {
  vi.doUnmock("@/lib/site");
  vi.resetModules();
});

test("manifest는 설치에 필요한 값을 갖추고 이름은 lib/site의 값이다", () => {
  const made = manifest();
  expect(made).toMatchObject({
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ko",
    name: SITE_NAME,
    short_name: SITE_SHORT_NAME,
    description: SITE_DESCRIPTION,
  });
  expect(made).not.toHaveProperty("prefer_related_applications");
  expect([...SITE_SHORT_NAME].length).toBeLessThanOrEqual(12);
  expect(JSON.stringify(made)).not.toMatch(/공단|산업인력|큐넷|Q-?Net|HRDK|공식/i);
});

test("아이콘은 192·512(any)와 512(maskable)이고, 적은 크기가 파일의 크기와 같다", () => {
  const icons = manifest().icons ?? [];
  expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
    "192x192 any",
    "512x512 any",
    "512x512 maskable",
  ]);
  expect(new Set(icons.map((icon) => icon.src)).size).toBe(3);
  for (const icon of icons) {
    const png = decodePng(read(`public${icon.src}`));
    expect(`${png.width}x${png.height}`).toBe(icon.sizes);
    expect(icon.type).toBe("image/png");
    const { opaque, reach } = measure(png);
    expect(opaque).toBe(true);
    expect(reach).toBeGreaterThan(0.2); // 빈 그림이 아니다
  }
});

test("maskable의 글자는 가운데 원(반지름은 너비의 40%) 안에 든다", () => {
  const masked = manifest().icons?.find((icon) => icon.purpose === "maskable");
  expect(measure(decodePng(read(`public${masked?.src}`))).reach).toBeLessThan(0.4);
});

test("apple-icon은 180이고 투명하지 않다", () => {
  const png = decodePng(read("app/apple-icon.png"));
  expect([png.width, png.height]).toEqual([180, 180]);
  expect(measure(png).opaque).toBe(true);
});

test("favicon.ico는 16·32·48·96을 담는다", () => {
  const ico = read("app/favicon.ico");
  expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const entry = 6 + 16 * i;
    const from = ico.readUInt32LE(entry + 12);
    const png = decodePng(ico.subarray(from, from + ico.readUInt32LE(entry + 8)));
    expect([ico[entry], ico[entry + 1]]).toEqual([png.width, png.height]);
    const { opaque, reach } = measure(png);
    expect(opaque).toBe(true);
    expect(reach).toBeGreaterThan(0.2);
    return png.width;
  });
  expect(sizes).toEqual([16, 32, 48, 96]);
});

test("lib/site의 이름 둘만 바꾸면 manifest와 제목이 함께 바뀐다", async () => {
  vi.resetModules();
  vi.doMock("@/lib/site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/site")>()),
    SITE_NAME: "바꾼 이름",
    SITE_SHORT_NAME: "바꾼 짧은 이름",
  }));
  const made = (await import("@/app/manifest")).default();
  expect([made.name, made.short_name]).toEqual(["바꾼 이름", "바꾼 짧은 이름"]);
  expect((await import("@/app/layout")).metadata.title).toEqual({ default: "바꾼 이름", template: "%s | 바꾼 이름" });
  expect((await import("@/app/page")).generateMetadata().title).toEqual({ absolute: "바꾼 이름" });
});
