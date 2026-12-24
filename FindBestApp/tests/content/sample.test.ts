// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { BoxItem, SessionFile } from "@/lib/content";
import { PILOT_PATH, readJson, ROOT, SAMPLE_PATH } from "./helpers";

// 정식 형식 표본 S가 V-4 표본 P의 글을 한 글자도 바꾸지 않고 구조만 옮겼는지 본다.

interface PilotBlock {
  type: "text" | "table";
  text?: string;
  rows?: string[][];
}
interface PilotQuestion {
  number: number;
  page: number;
  stem: string;
  box: PilotBlock[] | null;
  choices: string[];
}

const pilot = readJson(PILOT_PATH) as { questions: PilotQuestion[] };

function loadSample(): SessionFile {
  const result = validateSessionFile(readJson(SAMPLE_PATH));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const sample = loadSample();

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

test("content/pilot의 두 파일은 바뀌지 않았다", () => {
  expect(sha256(path.join(ROOT, "content", "pilot", "gongin-2024-s1.json"))).toBe(
    "c23a2568bb32d0ed26ac1031a4f9e71ad471c7852dda6e8961334d3620850497",
  );
  expect(sha256(PILOT_PATH)).toBe(
    "1464534bba11bb8c3551623ef68d1d39a74b3ddf42e2c88848a1518df2b9777c",
  );
});

test("S의 머리 값", () => {
  const { questions, note, ...head } = sample;
  expect(questions.length).toBeGreaterThan(0);
  expect(head).toEqual({
    kind: "session",
    schemaVersion: 1,
    exam: { id: "gongin", name: "공인중개사", year: 2026, round: 37, publisher: "한국산업인력공단" },
    session: { stage: 1, period: 1, form: null },
    source: {
      artlSeq: 5281124,
      download: "2026년 제37회 공인중개사 시험문제지.zip",
      sha256: "0d7239f615045e20481cb97af2671d1285cf9e99b5cbf7793fca17b8805da841",
      pdf: "2026년 제37회 공인중개사 1차 1교시 문제지.pdf",
      pageCount: 12,
    },
    method: "image",
    complete: false,
    subjects: [
      { name: "부동산학개론", from: 1, to: 40 },
      { name: "민법 및 민사특별법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
    ],
  });
  expect(note).toContain("콘텐츠가 아니다");
});

test("S의 문항은 19개이고 번호는 1~9, 31~40이다", () => {
  expect(sample.questions.map((question) => question.number)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
  ]);
  expect(pilot.questions).toHaveLength(19);
});

describe.each(sample.questions.map((question, index) => ({ question, index })))(
  "S의 $question.number번",
  ({ question, index }) => {
    const source = pilot.questions[index];

    test("number·page가 P와 같고 verification은 none이다", () => {
      expect(question.number).toBe(source.number);
      expect(question.page).toBe(source.page);
      expect(question.verification).toBe("none");
    });

    test("stem·choices가 P와 문자열까지 같다", () => {
      expect(question.stem).toBe(source.stem);
      expect(question.choices).toEqual(source.choices);
    });

    test("blocks가 P의 box와 개수·순서·글까지 같다", () => {
      if (source.box === null) {
        expect(question.blocks).toEqual([]);
        return;
      }
      expect(question.blocks).toHaveLength(1);
      const box = question.blocks[0];
      expect(box.type).toBe("box");
      if (box.type !== "box") return;
      expect(box.items).toHaveLength(source.box.length);
      box.items.forEach((item, i) => {
        const from = source.box![i];
        expect(item.type).toBe(from.type);
        if (item.type === "text") {
          expect(item.text).toBe(from.text);
        } else {
          expect(item.rows.map((row) => row.map((cell) => cell.text))).toEqual(from.rows);
        }
      });
    });
  },
);

test("P에서 box가 없는 문항과 있는 문항, 항목 수", () => {
  const withoutBox = pilot.questions.filter((q) => q.box === null).map((q) => q.number);
  expect(withoutBox).toEqual([5, 7, 8, 9, 33, 36, 37, 38]);
  const counts = Object.fromEntries(
    sample.questions
      .filter((question) => question.blocks.length > 0)
      .map((question) => {
        const box = question.blocks[0];
        return [question.number, box.type === "box" ? box.items.length : -1];
      }),
  );
  expect(counts).toEqual({ 1: 2, 2: 5, 3: 3, 4: 2, 6: 4, 31: 5, 32: 2, 34: 4, 35: 1, 39: 4, 40: 15 });
});

function boxItems(number: number): BoxItem[] {
  const question = sample.questions.find((candidate) => candidate.number === number);
  const box = question?.blocks[0];
  if (box?.type !== "box") throw new Error(`${number}번에 글상자가 없다`);
  return box.items;
}

test("40번 글상자의 level과 표", () => {
  const items = boxItems(40);
  expect(items.map((item) => item.level)).toEqual([0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
  expect(items.map((item) => item.type).indexOf("table")).toBe(7);

  const table = items[7];
  if (table.type !== "table") throw new Error("items[7]이 표가 아니다");
  expect(table.headerRows).toBe(1);
  expect(table.headerCols).toBe(0);
  expect(table.rows).toHaveLength(3);
  for (const row of table.rows) {
    expect(row).toHaveLength(5);
    for (const cell of row) expect(Object.keys(cell)).toEqual(["text"]);
  }
});

test("40번이 아닌 문항의 글상자 항목은 level이 모두 0이다", () => {
  for (const question of sample.questions) {
    if (question.number === 40) continue;
    for (const block of question.blocks) {
      if (block.type !== "box") throw new Error(`${question.number}번에 글상자가 아닌 블록이 있다`);
      for (const item of block.items) expect(item.level).toBe(0);
    }
  }
});
