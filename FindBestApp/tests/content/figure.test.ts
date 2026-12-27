// @vitest-environment node
import { mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type SessionFile, validateSessionFile } from "@/lib/content";
import { diffSessionFiles } from "@/lib/content/diff";
import { type MergeBundle, mergeParts } from "@/lib/content/merge";
import { countTranscribedPages } from "@/lib/content/structure";
import { readExamsFolder } from "@/lib/exams/read-folder";
import { checkExamsDir, findStructure } from "@/scripts/content-files";
import { addFigure, editJson, EXAM_ID, makeInventedRound, makeTempRoot, removeDir } from "../exams/helpers";
import { fakePng, FIGURE_ALT, figureBlock } from "../fake-figure";
import { type Draft, questionIndex, runCheck, sampleDraft } from "./helpers";

// 문항 안의 그림(`figure` 블록. C-2l 수용 기준 1·2). 그림은 모두 지어낸 것이다.

const png = fakePng();

/** 표본 S의 5번(블록이 없는 문항)에 그림을 둔 사본. */
function withFigure(change: (block: Draft) => void = () => {}): Draft {
  const draft = sampleDraft();
  delete draft.note;
  const block: Draft = figureBlock(png);
  change(block);
  draft.questions[questionIndex(draft, 5)].blocks = [block];
  return draft;
}

function errorsOf(draft: Draft) {
  const result = validateSessionFile(draft);
  return result.ok ? [] : result.errors;
}

describe("형식", () => {
  test("그림이 있는 문항이 통과한다", () => {
    expect(errorsOf(withFigure())).toEqual([]);
  });

  test.each([
    "../1-1-1.png",
    "../../2026/1-1-1.png",
    "/etc/1-1-1.png",
    "sub/1-1-1.png",
    "sub\\1-1-1.png",
    "..",
    ".png",
    "..png",
    "C:1.png",
    "1-1-1.png\n",
    "1-1-1.png\u0000",
    "%2e%2e%2f1.png",
    "1-1-1.PNG",
    "1-1-1.svg",
    "1-1.json",
    "",
    7,
    null,
  ])("파일 이름 %j는 막는다", (file) => {
    const errors = errorsOf(withFigure((block) => (block.file = file)));
    expect(errors.map((error) => error.path)).toEqual(["questions[4].blocks[0].file"]);
    expect(errors[0].message).toContain("5번: 같은 폴더의 PNG 파일 이름이어야 합니다");
  });

  test.each<[string, (block: Draft) => void, string, string]>([
    ["alt가 비었다", (block) => (block.alt = ""), "alt", "비어 있으면 안 됩니다"],
    ["alt가 공백뿐이다", (block) => (block.alt = " "), "alt", "비어 있으면 안 됩니다"],
    ["alt가 없다", (block) => delete block.alt, "alt", "필요한 키가 없습니다"],
    ["alt에 태그가 있다", (block) => (block.alt = "넓이 70m<sup>2</sup>"), "alt", "태그와 수식을 쓰지 않습니다"],
    ["alt에 수식이 있다", (block) => (block.alt = "$x$만큼"), "alt", "태그와 수식을 쓰지 않습니다"],
    ["alt가 글 규칙에 어긋난다", (block) => (block.alt = "넓이 70㎡"), "alt", "글 규칙에 어긋납니다"],
    ["해시의 꼴이 아니다", (block) => (block.sha256 = "ABC"), "sha256", "소문자 16진수 64자"],
    ["해시가 없다", (block) => delete block.sha256, "sha256", "필요한 키가 없습니다"],
    ["파일 이름이 없다", (block) => delete block.file, "file", "필요한 키가 없습니다"],
    ["모르는 키", (block) => (block.width = 3), "width", "모르는 키입니다"],
  ])("%s", (_what, change, key, message) => {
    const errors = errorsOf(withFigure(change));
    expect(errors.map((error) => error.path)).toContain(`questions[4].blocks[0].${key}`);
    expect(errors.map((error) => error.message).join("\n")).toContain(message);
  });
});

describe("회차 폴더의 검사", () => {
  let root = "";
  beforeAll(() => {
    root = makeTempRoot("figure");
  });
  afterAll(() => {
    removeDir(root);
  });

  const SESSION = `${EXAM_ID}/2016/1-1.json`;
  const image = (dir: string) => path.join(dir, EXAM_ID, "2016", "1-1-1.png");
  const edit = (change: (block: Draft) => void) => (dir: string) =>
    editJson(dir, SESSION, (draft) => change(draft.questions[0].blocks[0]));

  const SHAPES: { name: string; apply: (dir: string) => void; key?: string; message?: string }[] = [
    { name: "맞는 그림", apply: () => {} },
    { name: "파일이 없다", apply: (dir) => rmSync(image(dir)), key: "file", message: "그림 파일이 없습니다" },
    {
      name: "파일이 다른 폴더에 있다",
      apply: (dir) => {
        mkdirSync(path.join(dir, EXAM_ID, "2016", "sub"));
        renameSync(image(dir), path.join(dir, EXAM_ID, "2016", "sub", "1-1-1.png"));
      },
      key: "file",
      message: "그림 파일이 없습니다",
    },
    {
      name: "해시가 다르다",
      apply: (dir) => writeFileSync(image(dir), fakePng(840, 360, 1)),
      key: "sha256",
      message: "SHA-256과 다릅니다",
    },
    {
      name: "PNG가 아니다(해시는 맞다)",
      apply: (dir) => {
        const text = Buffer.from("그림이 아닌 글이다. ".repeat(9));
        writeFileSync(image(dir), text);
        edit((block) => (block.sha256 = figureBlock(text).sha256))(dir);
      },
      key: "file",
      message: "PNG 파일이 아닙니다",
    },
    {
      name: "폴더 밖을 가리키는 링크다",
      apply: (dir) => {
        renameSync(image(dir), path.join(dir, "..", "outside.png"));
        symlinkSync(path.join(dir, "..", "outside.png"), image(dir));
      },
      key: "file",
      message: "보통 파일이 아닙니다",
    },
    { name: "alt가 비었다", apply: edit((block) => (block.alt = "")), key: "alt", message: "비어 있으면 안 됩니다" },
    {
      name: "폴더 밖을 가리키는 이름이다",
      apply: edit((block) => (block.file = "../2016/1-1-1.png")),
      key: "file",
      message: "같은 폴더의 PNG 파일 이름이어야 합니다",
    },
  ];

  test.each(SHAPES)("$name", ({ name, apply, key, message }) => {
    const dir = makeInventedRound(path.join(root, String(SHAPES.findIndex((shape) => shape.name === name)), "exams"));
    addFigure(dir, 2016);
    apply(dir);
    // 인자 없는 검사와 같은 길이다(폴더만 다르다).
    const result = runCheck(["--dir", dir]);
    const lines = checkExamsDir(dir, dir).problems.map(({ line }) => line);
    // 화면의 읽기 계층도 같은 줄을 낸다(그때는 빌드가 실패한다).
    expect(readExamsFolder(dir, dir).problems).toEqual(lines);
    if (key === undefined) {
      expect(result.output).toContain("오류 0건");
      expect(result.status).toBe(0);
      expect(lines).toEqual([]);
      return;
    }
    expect(result.status).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(`${path.join(dir, SESSION)}: questions[0].blocks[0].${key}: 1번: `);
    expect(lines[0]).toContain(message);
    expect(result.stdout).toContain(lines[0]);
  });

  test("파일만 주면 형식만 본다(부분 파일은 그림과 다른 폴더에 있다)", () => {
    const file = path.join(root, "part-p01-03.json");
    writeFileSync(file, JSON.stringify(withFigure()));
    expect(runCheck([file]).status).toBe(0);
  });
});

describe("견주기, 구조 세기, 합치기", () => {
  const diff = (change: (block: Draft) => void) =>
    diffSessionFiles(withFigure() as SessionFile, withFigure(change) as SessionFile).entries.map(
      ({ number, place, kind }) => `${number}번 ${place} ${kind}`,
    );

  test("alt, 해시, 파일 이름이 다르면 불일치다", () => {
    expect(diff(() => {})).toEqual([]);
    expect(diff((block) => (block.alt = FIGURE_ALT.replace("4km", "5km")))).toEqual(["5번 blocks[0].alt 글자"]);
    expect(diff((block) => (block.alt = FIGURE_ALT.replace("3천 명", "3천명")))).toEqual(["5번 blocks[0].alt 띄어쓰기"]);
    expect(diff((block) => (block.sha256 = "0".repeat(64)))).toEqual(["5번 blocks[0].sha256 구조"]);
    expect(diff((block) => (block.file = "1-1-5.png"))).toEqual(["5번 blocks[0].file 구조"]);
  });

  test("한쪽에만 그림이 있으면 불일치다", () => {
    const { entries } = diffSessionFiles(withFigure() as SessionFile, sampleDraft());
    expect(entries).toMatchObject([{ number: 5, place: "blocks", a: "블록 1개(figure)", b: "블록 0개" }]);
  });

  test("구조 견주기의 세 수(글상자, 표, 밑줄)가 그림이 없을 때와 같다", () => {
    expect(countTranscribedPages(withFigure() as SessionFile)).toEqual(countTranscribedPages(sampleDraft()));
  });

  test("합친 파일에 그림이 그대로 있고, 키의 순서가 정해져 있다", () => {
    const part = (change?: (block: Draft) => void) => {
      const draft = withFigure(change);
      draft.questions = draft.questions.filter((question: Draft) => question.page === 1);
      return draft;
    };
    const merge = (one: Draft, other: Draft) => {
      const bundle: MergeBundle = { range: { first: 1, last: 1 }, part: one, recheck: other };
      return mergeParts([bundle], findStructure);
    };
    const merged = merge(part(), part());
    if (!merged.ok) throw new Error(JSON.stringify(merged.problems));
    const block = merged.file.questions.find(({ number }) => number === 5)?.blocks[0];
    expect(block).toEqual(figureBlock(png));
    expect(Object.keys(block ?? {})).toEqual(["type", "file", "sha256", "alt"]);
    const reversed = part();
    const { blocks } = reversed.questions[questionIndex(reversed, 5)];
    blocks[0] = Object.fromEntries(Object.entries(blocks[0]).reverse());
    expect(merge(reversed, part())).toMatchObject({ ok: true, text: merged.text });

    const refused = merge(part(), part((figure) => (figure.sha256 = "0".repeat(64))));
    expect(JSON.stringify(refused)).toContain("blocks[0].sha256");
    expect(refused.ok).toBe(false);
  });
});
